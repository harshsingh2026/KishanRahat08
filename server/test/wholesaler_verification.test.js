import { test } from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import app from "../src/app.js";
import User from "../src/models/User.js";
import { calculateGstinChecksum, verifyWholesaler } from "../src/services/verificationService.js";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../src/config/env.js";

const request = supertest(app);

function makeToken(user) {
  return jwt.sign(
    { sub: user._id ? user._id.toString() : user.id, role: "wholesaler" },
    JWT_SECRET,
    { expiresIn: "1h" }
  );
}

// 1. Statutory Checksum & Integrity
test("Step 2.1: GSTIN Checksum calculation adheres to statutory Luhn mod-36 standard", () => {
  // Real known Indian GSTIN: 27AAPFU0939F1ZV
  const check1 = calculateGstinChecksum("27AAPFU0939F1Z");
  assert.equal(check1, "V", "Checksum for 27AAPFU0939F1Z must be 'V'");

  // Tampered GSTIN checksum must differ
  assert.notEqual(check1, "X");
});

// 2. Format valid alone NEVER yields VERIFIED (Must be PENDING)
test("Step 2.2: Never mark a wholesaler VERIFIED just because format is correct (stays PENDING when external API unavailable)", async () => {
  const result = await verifyWholesaler({
    wholesalerProfile: {
      businessName: "Agro Traders Pune",
      gstin: "27AAPFU0939F1ZV",
      pan: "AAPFU0939F",
      businessAddress: "Market Yard, Pune",
      businessType: "wholesaler",
    },
  });

  assert.equal(result.status, "PENDING", "Without external verification API, status MUST remain PENDING");
  assert.equal(result.verifiedAt, null, "verifiedAt must be null when verification is pending");
  assert.ok(result.verificationResult.message.includes("Verification Pending"), "Message must clearly say Verification Pending");
});

// 3. Invalid details -> REJECTED (GSTIN/PAN Mismatch)
test("Step 2.3: Inconsistent details (PAN does not match GSTIN embedded PAN) -> REJECTED", async () => {
  const result = await verifyWholesaler({
    wholesalerProfile: {
      businessName: "Mismatch Trader",
      gstin: "27AAPFU0939F1ZV", // Embedded PAN is AAPFU0939F
      pan: "BBBBB1111B",        // Different PAN
    },
  });

  assert.equal(result.status, "REJECTED", "Mismatch between GSTIN and PAN must be REJECTED");
  assert.ok(result.verifiedAt instanceof Date, "verifiedAt timestamp must be recorded");
  assert.equal(result.verificationResult.error, "pan_gstin_mismatch");
});

// 4. Invalid details -> REJECTED (Invalid GSTIN Checksum)
test("Step 2.4: Invalid GSTIN statutory checksum -> REJECTED", async () => {
  const result = await verifyWholesaler({
    wholesalerProfile: {
      businessName: "Bad Checksum Corp",
      gstin: "27AAPFU0939F1ZX", // Wrong checksum digit (should be V)
      pan: "AAPFU0939F",
    },
  });

  assert.equal(result.status, "REJECTED", "Tampered GSTIN checksum must be REJECTED");
  assert.ok(result.verifiedAt instanceof Date);
  assert.equal(result.verificationResult.error, "invalid_gstin_checksum");
});

// 5. Invalid details -> REJECTED (Invalid PAN entity code)
test("Step 2.5: Invalid PAN entity structure -> REJECTED", async () => {
  const result = await verifyWholesaler({
    wholesalerProfile: {
      businessName: "Bad PAN Entity",
      pan: "ABCDX1234F", // 'X' is not a valid Indian IT entity code
    },
  });

  assert.equal(result.status, "REJECTED", "Unrecognized PAN entity type must be REJECTED");
  assert.ok(result.verifiedAt instanceof Date);
  assert.equal(result.verificationResult.error, "invalid_pan_entity");
});

// 6. Real Verification Workflow: External API succeeds -> VERIFIED
test("Step 2.6: Verification with legitimate external API -> VERIFIED only after successful validation", async () => {
  // Mock a legitimate external verification API service (e.g. GST Portal / NSDL provider)
  const mockExternalVerifier = async ({ gstin, pan }) => {
    // Legitimate API verifies taxpayer record exists and is active
    return {
      valid: true,
      status: "Active",
      source: "gst_portal_api",
      legalName: "AGRO TRADERS PRIVATE LIMITED",
      tradeName: "Agro Traders Pune",
    };
  };

  const result = await verifyWholesaler(
    {
      wholesalerProfile: {
        businessName: "Agro Traders Pune",
        gstin: "27AAPFU0939F1ZV",
        pan: "AAPFU0939F",
      },
    },
    { externalVerifier: mockExternalVerifier }
  );

  assert.equal(result.status, "VERIFIED", "Status must become VERIFIED after positive authority validation");
  assert.ok(result.verifiedAt instanceof Date, "Verification timestamp must be stored");
  assert.equal(result.verificationResult.status, "VERIFIED");
  assert.equal(result.verificationResult.verifiedVia, "gst_portal_api");
  assert.equal(result.verificationResult.legalName, "AGRO TRADERS PRIVATE LIMITED");
});

// 7. Real Verification Workflow: External API returns inactive/not found -> REJECTED
test("Step 2.7: External API reports invalid/cancelled business -> REJECTED", async () => {
  const mockExternalVerifier = async () => {
    return {
      valid: false,
      error: "taxpayer_inactive",
      message: "GSTIN registration has been cancelled by authorities.",
    };
  };

  const result = await verifyWholesaler(
    {
      wholesalerProfile: {
        businessName: "Cancelled Trader",
        gstin: "27AAPFU0939F1ZV",
        pan: "AAPFU0939F",
      },
    },
    { externalVerifier: mockExternalVerifier }
  );

  assert.equal(result.status, "REJECTED", "Inactive taxpayer must be REJECTED");
  assert.ok(result.verifiedAt instanceof Date);
  assert.equal(result.verificationResult.status, "REJECTED");
});

// 8. No fake verification: External API unavailable / network error -> keeps status PENDING
test("Step 2.8: External API error / timeout -> keeps status PENDING (never marks VERIFIED)", async () => {
  const failingExternalVerifier = async () => {
    throw new Error("Network timeout: authority endpoint unreachable");
  };

  const result = await verifyWholesaler(
    {
      wholesalerProfile: {
        businessName: "Waiting Trader",
        gstin: "27AAPFU0939F1ZV",
        pan: "AAPFU0939F",
      },
    },
    { externalVerifier: failingExternalVerifier }
  );

  assert.equal(result.status, "PENDING", "When external service fails, status must stay PENDING");
  assert.equal(result.verifiedAt, null);
  assert.ok(result.verificationResult.message.includes("Verification Pending"));
});

// 9. Privacy: PAN is never exposed unnecessarily
test("Step 2.9: PAN privacy - raw PAN is not exposed in toSafeJSON or schema defaults", () => {
  const user = new User({
    name: "Confidential Trader",
    mobile: "9988776655",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz123456",
    roles: ["wholesaler"],
    primaryRole: "wholesaler",
    wholesalerProfile: {
      businessName: "Secret Business",
      gstin: "27AAPFU0939F1ZV",
      pan: "AAPFU0939F",
      verificationStatus: "PENDING",
      verifiedAt: null,
      verificationResult: { status: "PENDING", apiKey: "SECRET_KEY_123" },
    },
  });

  const safe = user.toSafeJSON();
  assert.equal(safe.wholesalerProfile.pan, undefined, "Raw PAN must never be exposed");
  assert.equal(safe.wholesalerProfile.panMasked, "*******39F", "PAN must be securely masked");
  assert.equal(safe.wholesalerProfile.gstin, undefined, "Raw GSTIN must never be exposed");
  assert.equal(safe.wholesalerProfile.gstinMasked, "***********F1ZV", "GSTIN must be securely masked");
  assert.equal(safe.wholesalerProfile.verificationResult.apiKey, undefined, "API secrets must never be exposed");
});

// 10. Endpoint: Authenticated Wholesaler can trigger verification via POST /api/buyers/verify
test("Step 2.10: Endpoint POST /api/buyers/verify returns verification result and status", async () => {
  const { createDevUser } = await import("../src/models/DevUserStore.js");
  const dummyUser = createDevUser({
    name: "API Test Wholesaler",
    mobile: "9191919191",
    roles: ["wholesaler"],
    primaryRole: "wholesaler",
    wholesalerProfile: {
      businessName: "API Test Corp",
      gstin: "27AAPFU0939F1ZV",
      pan: "AAPFU0939F",
      verificationStatus: "PENDING",
    },
  });

  const token = makeToken(dummyUser);

  const res = await request
    .post("/api/buyers/verify")
    .set("Authorization", `Bearer ${token}`);

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  // Without external API configured in env, status stays PENDING
  assert.equal(res.body.verificationStatus, "PENDING");
  assert.equal(res.body.user.wholesalerProfile.pan, undefined, "Endpoint response must not leak raw PAN");
  assert.equal(res.body.user.wholesalerProfile.panMasked, "*******39F");
});
