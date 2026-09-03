/**
 * Wholesaler GSTIN / PAN Statutory Verification Service.
 *
 * Requirements:
 * 1. Statutory structure & checksum verification for Indian GSTIN and PAN.
 * 2. Cross-consistency check: GSTIN's embedded PAN (chars 3-12) must match submitted PAN.
 * 3. Verify submitted GSTIN/PAN using legitimate external verification API if configured.
 * 4. Never mark a wholesaler VERIFIED just because format/checksum is correct.
 * 5. If external verification is unavailable, keep status PENDING and clearly indicate "Verification Pending".
 * 6. Statuses: PENDING / VERIFIED / REJECTED.
 * 7. Store verification timestamp (verifiedAt) and result (verificationResult).
 * 8. Never log PAN/GSTIN or API secrets.
 */

const CHARS_BASE36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// Valid Indian State/UT Codes for GSTIN
const VALID_STATE_CODES = new Set([
  "01", "02", "03", "04", "05", "06", "07", "08", "09", "10",
  "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
  "21", "22", "23", "24", "25", "26", "27", "28", "29", "30",
  "31", "32", "33", "34", "35", "36", "37", "38", "97", "99"
]);

// Valid 4th character entity types in Indian PAN
const VALID_PAN_ENTITIES = new Set([
  "C", // Company
  "P", // Person / Individual
  "H", // Hindu Undivided Family (HUF)
  "F", // Firm / Partnership
  "A", // Association of Persons (AOP)
  "T", // Trust
  "B", // Body of Individuals (BOI)
  "L", // Local Authority
  "J", // Artificial Juridical Person
  "G", // Government
]);

/**
 * Calculates statutory GSTIN 15th check digit using standard Luhn mod-36 algorithm.
 * @param {string} gstin14 First 14 characters of the GSTIN
 * @returns {string|null} The expected 15th character
 */
export function calculateGstinChecksum(gstin14) {
  if (!gstin14 || gstin14.length !== 14) return null;
  const upper = gstin14.toUpperCase();
  let sum = 0;

  for (let i = 0; i < 14; i++) {
    const char = upper[i];
    const val = CHARS_BASE36.indexOf(char);
    if (val === -1) return null;

    const weight = (i % 2 === 0) ? 1 : 2;
    const product = val * weight;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += (quotient + remainder);
  }

  const checkValue = (36 - (sum % 36)) % 36;
  return CHARS_BASE36[checkValue];
}

/**
 * Retrieves configured external verification provider from environment variables.
 */
function getExternalVerifierFromEnv() {
  const apiUrl = process.env.GST_VERIFY_API_URL || process.env.VERIFICATION_API_URL;
  const apiKey = process.env.GST_VERIFY_API_KEY || process.env.VERIFICATION_API_KEY;

  if (!apiUrl) {
    return null;
  }

  return async function externalApiVerifier({ gstin, pan, businessName }) {
    const headers = { "Content-Type": "application/json" };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
      headers["x-api-key"] = apiKey;
    }

    const res = await fetch(apiUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ gstin, pan, businessName }),
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      if (res.status === 404 || res.status === 400 || res.status === 422) {
        const body = await res.json().catch(() => ({}));
        return {
          valid: false,
          error: "taxpayer_not_found",
          message: body.message || "Taxpayer record not found with authority.",
        };
      }
      throw new Error(`External verification service error HTTP ${res.status}`);
    }

    const data = await res.json();
    // Accept valid status indicators like status === "Active" or valid === true
    const isValid = data.valid === true ||
      data.status === "Active" ||
      data.status === "ACTIVE" ||
      data.status === "VERIFIED";

    return {
      valid: isValid,
      source: "external_api",
      legalName: data.legalName || data.taxpayerName || undefined,
      tradeName: data.tradeName || undefined,
      message: data.message,
    };
  };
}

/**
 * Executes the complete GSTIN/PAN verification workflow.
 *
 * @param {object} userOrProfile User object or wholesalerProfile object
 * @param {object} [options]
 * @param {Function} [options.externalVerifier] Optional custom verifier function for testing/injection
 * @returns {Promise<{ status: "PENDING"|"VERIFIED"|"REJECTED", verifiedAt: Date|null, verificationResult: object }>}
 */
export async function verifyWholesaler(userOrProfile, options = {}) {
  const profile = (userOrProfile && userOrProfile.wholesalerProfile) ? userOrProfile.wholesalerProfile : (userOrProfile || {});
  const gstin = profile.gstin ? String(profile.gstin).trim().toUpperCase() : "";
  const pan = profile.pan ? String(profile.pan).trim().toUpperCase() : "";
  const businessName = profile.businessName ? String(profile.businessName).trim() : "";

  // 1. Missing credentials check
  if (!gstin && !pan) {
    return {
      status: "PENDING",
      verifiedAt: null,
      verificationResult: {
        status: "PENDING",
        message: "Awaiting submission of GSTIN or PAN.",
      },
    };
  }

  // 2. Structural consistency checks
  // 2a. Cross-consistency: If both GSTIN and PAN provided, verify PAN matches GSTIN's embedded PAN
  if (gstin && pan) {
    if (gstin.length >= 12) {
      const gstinPan = gstin.slice(2, 12);
      if (gstinPan !== pan) {
        return {
          status: "REJECTED",
          verifiedAt: new Date(),
          verificationResult: {
            status: "REJECTED",
            error: "pan_gstin_mismatch",
            message: "Submitted PAN does not match the PAN embedded within the GSTIN.",
          },
        };
      }
    }
  }

  // 2b. PAN structural validation
  if (pan) {
    if (pan.length !== 10) {
      return {
        status: "REJECTED",
        verifiedAt: new Date(),
        verificationResult: {
          status: "REJECTED",
          error: "invalid_pan_length",
          message: "PAN must be exactly 10 characters.",
        },
      };
    }
    const entityChar = pan.charAt(3);
    if (!VALID_PAN_ENTITIES.has(entityChar)) {
      return {
        status: "REJECTED",
        verifiedAt: new Date(),
        verificationResult: {
          status: "REJECTED",
          error: "invalid_pan_entity",
          message: "Invalid PAN structure: entity code character does not match Indian Income Tax standards.",
        },
      };
    }
  }

  // 2c. GSTIN statutory validation
  if (gstin) {
    if (gstin.length !== 15) {
      return {
        status: "REJECTED",
        verifiedAt: new Date(),
        verificationResult: {
          status: "REJECTED",
          error: "invalid_gstin_length",
          message: "GSTIN must be exactly 15 characters.",
        },
      };
    }

    const stateCode = gstin.slice(0, 2);
    if (!VALID_STATE_CODES.has(stateCode)) {
      return {
        status: "REJECTED",
        verifiedAt: new Date(),
        verificationResult: {
          status: "REJECTED",
          error: "invalid_gstin_state_code",
          message: "GSTIN contains an invalid state/UT code.",
        },
      };
    }

    // 14th character of GSTIN must always be 'Z'
    if (gstin.charAt(13) !== "Z") {
      return {
        status: "REJECTED",
        verifiedAt: new Date(),
        verificationResult: {
          status: "REJECTED",
          error: "invalid_gstin_structure",
          message: "14th character of GSTIN must be 'Z'.",
        },
      };
    }

    // Checksum check
    const expectedChecksum = calculateGstinChecksum(gstin.slice(0, 14));
    if (expectedChecksum && gstin.charAt(14) !== expectedChecksum) {
      return {
        status: "REJECTED",
        verifiedAt: new Date(),
        verificationResult: {
          status: "REJECTED",
          error: "invalid_gstin_checksum",
          message: "GSTIN fails statutory checksum verification.",
        },
      };
    }
  }

  // 3. Legitimate External Verification
  // Check if an external verifier is provided or configured in env
  const externalVerifier = options.externalVerifier || getExternalVerifierFromEnv();

  if (!externalVerifier) {
    // External verification is unavailable / not configured
    // CRITICAL REQUIREMENT: Never mark a wholesaler VERIFIED just because format is correct!
    // Keep status PENDING and clearly show "Verification Pending".
    return {
      status: "PENDING",
      verifiedAt: null,
      verificationResult: {
        status: "PENDING",
        message: "External verification service unavailable. Verification Pending.",
      },
    };
  }

  try {
    const apiResult = await externalVerifier({ gstin, pan, businessName });
    if (apiResult && (apiResult.valid === true || apiResult.status === "VERIFIED")) {
      return {
        status: "VERIFIED",
        verifiedAt: new Date(),
        verificationResult: {
          status: "VERIFIED",
          verifiedVia: apiResult.source || "external_api",
          legalName: apiResult.legalName || undefined,
          tradeName: apiResult.tradeName || undefined,
          message: "Credentials successfully validated with tax authority.",
        },
      };
    } else {
      return {
        status: "REJECTED",
        verifiedAt: new Date(),
        verificationResult: {
          status: "REJECTED",
          error: (apiResult && apiResult.error) || "external_verification_failed",
          message: (apiResult && apiResult.message) || "Tax authority returned invalid or inactive business status.",
        },
      };
    }
  } catch (err) {
    // If the external call fails or is unreachable, status must remain PENDING
    return {
      status: "PENDING",
      verifiedAt: null,
      verificationResult: {
        status: "PENDING",
        message: "External verification service temporarily unavailable. Verification Pending.",
      },
    };
  }
}
