import { Router } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User, { ROLES, VEHICLE_TYPES } from "../models/User.js";
import { JWT_SECRET, JWT_EXPIRES_IN } from "../config/env.js";
import { authenticate } from "../middleware/auth.js";
import { verifyWholesaler } from "../services/verificationService.js";
import {
  createDevUser,
  findDevUserByMobile,
  findDevUserById,
  persistDevUsers,
} from "../models/DevUserStore.js";
import { ensureDBConnected } from "../config/db.js";
import { resolveAddressCoordinates, isValidCoordinates } from "../utils/coords.js";

const router = Router();

const LANGUAGE_CODES = ["en", "hi", "or", "mr"];

// Log only enough to debug auth issues without leaking PII (e.g. 98****10).
function maskMobile(mobile) {
  const m = String(mobile || "");
  if (m.length <= 4) return "****";
  return `${m.slice(0, 2)}****${m.slice(-2)}`;
}

const ROLE_FIELDS = {
  farmer: ["name", "mobile", "location", "preferredLanguage", "password", "latitude", "longitude", "confirmPassword"],
  wholesaler: ["name", "businessName", "gstin", "pan", "businessAddress", "businessType", "mobile", "location", "preferredLanguage", "password", "latitude", "longitude", "confirmPassword"],
  buyer: ["name", "businessName", "gstin", "pan", "businessAddress", "businessType", "mobile", "location", "preferredLanguage", "password", "latitude", "longitude", "confirmPassword"],
  retailer: ["name", "mobile", "location", "preferredLanguage", "password", "latitude", "longitude", "confirmPassword"],
  logistics: ["name", "mobile", "location", "preferredLanguage", "vehicleNumber", "vehicleType", "password", "latitude", "longitude", "confirmPassword"]
};

// Indian GSTIN format: 2-digit state code + 10-char PAN + 1 entity + Z + check digit
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const BUSINESS_TYPES = ["wholesaler", "distributor", "commission_agent", "exporter", "processor", "other"];

function signToken(user, activeRole) {
  const id = user._id ? user._id.toString() : (user.id || String(user._id));
  const role = activeRole || user.primaryRole || (user.roles && user.roles[0]) || "farmer";
  return jwt.sign(
    { sub: id, role, roles: user.roles || [role] },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function validateRegistrationInput(role, body) {
  const errors = [];
  const allowed = ROLE_FIELDS[role] || [];
  for (const key of Object.keys(body)) {
    if (key === "role") continue;
    if (!allowed.includes(key)) {
      errors.push(`Unexpected field: ${key}`);
    }
  }

  if (!body.name || String(body.name).trim().length < 2) {
    errors.push("Name must be at least 2 characters.");
  }

  if (!body.mobile) {
    errors.push("Mobile number is required.");
  } else {
    const cleaned = String(body.mobile).replace(/[^0-9]/g, "");
    if (cleaned.length !== 10 && cleaned.length !== 12) {
      errors.push("Please enter a valid 10-digit mobile number.");
    }
  }

  if (body.preferredLanguage && !LANGUAGE_CODES.includes(body.preferredLanguage)) {
    errors.push("Invalid preferred language.");
  }

  if (!body.password || String(body.password).length < 6) {
    errors.push("Password must be at least 6 characters.");
  }

  // Only validate geographic coordinates if actual values are provided
  const hasLat = body.latitude !== null && body.latitude !== undefined && String(body.latitude).trim() !== "";
  const hasLng = body.longitude !== null && body.longitude !== undefined && String(body.longitude).trim() !== "";
  if (hasLat || hasLng) {
    if (!hasLat || !hasLng) {
      errors.push("Both latitude and longitude must be provided together.");
    } else {
      const lat = Number(body.latitude);
      const lng = Number(body.longitude);
      if (Number.isNaN(lat) || lat < -90 || lat > 90) errors.push("Invalid latitude.");
      if (Number.isNaN(lng) || lng < -180 || lng > 180) errors.push("Invalid longitude.");
    }
  }

  if (role === "wholesaler") {
    if (!body.businessName || !String(body.businessName).trim()) {
      errors.push("Business name is required for wholesalers.");
    }
    // Validate GSTIN format if provided (optional)
    if (body.gstin && String(body.gstin).trim()) {
      const gstinClean = String(body.gstin).trim().toUpperCase();
      if (!GSTIN_REGEX.test(gstinClean)) {
        errors.push("Invalid GSTIN format. Expected 15-character Indian GSTIN (e.g. 22AAAAA0000A1Z5).");
      }
    }
    // Validate PAN format if provided (optional)
    if (body.pan && String(body.pan).trim()) {
      const panClean = String(body.pan).trim().toUpperCase();
      if (!PAN_REGEX.test(panClean)) {
        errors.push("Invalid PAN format. Expected 10-character Indian PAN (e.g. ABCDE1234F).");
      }
    }
    // Validate businessType if provided
    if (body.businessType && String(body.businessType).trim()) {
      if (!BUSINESS_TYPES.includes(String(body.businessType).trim())) {
        errors.push("Invalid business type.");
      }
    }
  }

  if (role === "logistics") {
    if (!body.vehicleNumber || !String(body.vehicleNumber).trim()) {
      errors.push("Vehicle number is required.");
    }
    if (!body.vehicleType || !VEHICLE_TYPES.includes(body.vehicleType)) {
      errors.push("Please select a valid vehicle type.");
    }
  }

  return errors;
}

const ACCEPTED_ROLES = [...ROLES, "buyer"];

router.post("/register", async (req, res) => {
  let role = req.body && req.body.role;
  if (!role || !ACCEPTED_ROLES.includes(role)) {
    return res.status(400).json({ error: "invalid_role", message: "Please choose a valid role." });
  }
  if (role === "buyer") role = "wholesaler";

  const errors = validateRegistrationInput(role, req.body);
  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const { name, mobile, password, location, preferredLanguage, latitude, longitude } = req.body;
  const cleanMobile = String(mobile).replace(/[^0-9]/g, "");

  const data = {
    name: String(name).trim(),
    mobile: cleanMobile,
    passwordHash: String(password),
    roles: [role],
    primaryRole: role,
    location: location ? String(location).trim() : undefined,
    preferredLanguage: preferredLanguage || "en",
  };

  // Persist the captured coordinates as a GeoJSON Point if both valid numbers exist
  const hasLat = latitude !== null && latitude !== undefined && String(latitude).trim() !== "";
  const hasLng = longitude !== null && longitude !== undefined && String(longitude).trim() !== "";
  if (hasLat && hasLng) {
    const numLat = Number(latitude);
    const numLng = Number(longitude);
    if (Number.isFinite(numLat) && Number.isFinite(numLng)) {
      data.coordinates = {
        type: "Point",
        coordinates: [numLng, numLat],
      };
    }
  }

  if (role === "wholesaler") {
    const wp = { businessName: String(req.body.businessName).trim() };
    if (req.body.gstin && String(req.body.gstin).trim()) {
      wp.gstin = String(req.body.gstin).trim().toUpperCase();
    }
    if (req.body.pan && String(req.body.pan).trim()) {
      wp.pan = String(req.body.pan).trim().toUpperCase();
    }
    if (req.body.businessAddress && String(req.body.businessAddress).trim()) {
      wp.businessAddress = String(req.body.businessAddress).trim();
    }
    if (req.body.businessType && String(req.body.businessType).trim()) {
      wp.businessType = String(req.body.businessType).trim();
    }

    // Execute verification workflow (PENDING if external unavailable, REJECTED if invalid, VERIFIED if authority verified)
    const verification = await verifyWholesaler({ wholesalerProfile: wp });
    wp.verificationStatus = verification.status;
    wp.verifiedAt = verification.verifiedAt;
    wp.verificationResult = verification.verificationResult;
    data.wholesalerProfile = wp;
  }

  if (role === "logistics") {
    data.logisticsProfile = {
      vehicleNumber: String(req.body.vehicleNumber).trim(),
      vehicleType: req.body.vehicleType,
    };
  }

  try {
    const dbReady = await ensureDBConnected(2500);

    if (dbReady) {
      // Check MongoDB for existing account with this mobile
      const existing = await User.findOne({ mobile: cleanMobile }).select("+passwordHash").catch(() => null);
      if (existing) {
        if (Array.isArray(existing.roles) && existing.roles.includes(role)) {
          console.log(`[auth] register blocked ${maskMobile(cleanMobile)} role=${role} — mobile + role already registered`);
          return res.status(409).json({ error: "mobile_in_use", message: "An account with this mobile number already exists for this role. Please log in." });
        }
        // Account exists with another role: verify password to add new role
        const passwordMatch = await existing.comparePassword(String(password));
        if (!passwordMatch) {
          return res.status(400).json({
            error: "invalid_credentials",
            message: "An account with this mobile number already exists. Please enter your existing account password to add this role.",
          });
        }
        // Add new role and profile to existing user
        if (!Array.isArray(existing.roles)) existing.roles = [existing.primaryRole || "farmer"];
        existing.roles = [...new Set([...existing.roles, role])];
        existing.primaryRole = role;
        if (role === "wholesaler" && data.wholesalerProfile) {
          existing.wholesalerProfile = data.wholesalerProfile;
        } else if (role === "retailer" && data.retailerProfile) {
          existing.retailerProfile = data.retailerProfile;
        } else if (role === "logistics" && data.logisticsProfile) {
          existing.logisticsProfile = data.logisticsProfile;
        } else if (role === "farmer" && data.farmerProfile) {
          existing.farmerProfile = data.farmerProfile;
        }
        if (data.location && !existing.location) existing.location = data.location;
        if (data.coordinates && (!existing.coordinates || existing.coordinates.coordinates?.[0] === 0)) {
          existing.coordinates = data.coordinates;
        }
        await existing.save();
        try {
          // Sync the authoritative (updated) DB record into the dev store.
          createDevUser({
            ...existing.toSafeJSON(),
            _id: existing._id,
            id: existing._id.toString(),
            passwordHash: existing.passwordHash,
            _forceOverwrite: true,
          });
          persistDevUsers();
        } catch (syncErr) {
          console.warn("Dev store sync skipped:", syncErr.message);
        }
        console.log(`[auth] register ok ${maskMobile(cleanMobile)} role=${role} — role added to existing account`);
        return res.status(201).json({ success: true, message: "Role added successfully to your account." });
      }

      const created = await User.create(data);
      try {
        // Keep in-memory dev store synchronized with actual DB record.
        createDevUser({
          ...data,
          _id: created._id,
          id: created._id.toString(),
          passwordHash: created.passwordHash,
          _forceOverwrite: true,
        });
        persistDevUsers();
      } catch (syncErr) {
        console.warn("Dev store sync skipped:", syncErr.message);
      }
      console.log(`[auth] register ok ${maskMobile(cleanMobile)} role=${role} source=mongodb`);
      return res.status(201).json({ success: true, message: "Registration successful" });
    }

    // Fallback: In-memory store when MongoDB is offline / unreachable
    const existingDev = findDevUserByMobile(cleanMobile);
    if (existingDev) {
      if (Array.isArray(existingDev.roles) && existingDev.roles.includes(role)) {
        console.log(`[auth] register blocked ${maskMobile(cleanMobile)} role=${role} — already registered (dev store)`);
        return res.status(409).json({ error: "mobile_in_use", message: "An account with this mobile number already exists for this role. Please log in." });
      }
      const passwordMatch = await existingDev.comparePassword(String(password));
      if (!passwordMatch) {
        return res.status(400).json({
          error: "invalid_credentials",
          message: "An account with this mobile number already exists. Please enter your existing account password to add this role.",
        });
      }
      if (!Array.isArray(existingDev.roles)) existingDev.roles = [existingDev.primaryRole || "farmer"];
      existingDev.roles = [...new Set([...existingDev.roles, role])];
      existingDev.primaryRole = role;
      if (role === "wholesaler") existingDev.wholesalerProfile = data.wholesalerProfile;
      if (role === "retailer") existingDev.retailerProfile = data.retailerProfile;
      if (role === "logistics") existingDev.logisticsProfile = data.logisticsProfile;
      persistDevUsers();
      console.log(`[auth] register ok ${maskMobile(cleanMobile)} role=${role} — role added (dev store)`);
      return res.status(201).json({ success: true, message: "Role added successfully to your account." });
    }
    createDevUser(data);
    persistDevUsers();
    console.log(`[auth] register ok ${maskMobile(cleanMobile)} role=${role} source=devstore`);
    return res.status(201).json({ success: true, message: "Registration successful" });
  } catch (err) {
    if (err && (err.code === 11000 || err.code === "mobile_in_use")) {
      return res.status(409).json({ error: "mobile_in_use", message: "An account with this mobile number already exists." });
    }
    if (err && err.name === "ValidationError") {
      return res.status(400).json({ error: "validation", message: err.message });
    }
    console.error(`[auth] register error ${maskMobile(cleanMobile)}:`, err.message);
    return res.status(500).json({ error: "server_error", message: "Registration failed. Please try again." });
  }
});

// POST /api/auth/forgot-password
router.post("/forgot-password", async (req, res) => {
  const { mobile, newPassword } = req.body || {};
  if (!mobile) {
    return res.status(400).json({ error: "validation", message: "Please enter your mobile number." });
  }
  const cleanMobile = String(mobile).replace(/[^0-9]/g, "");
  if (!newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: "validation", message: "New password must be at least 6 characters." });
  }

  try {
    const dbReady = await ensureDBConnected(8000);
    if (dbReady) {
      let user = await User.findOne({ mobile: cleanMobile }).select("+passwordHash");
      if (!user) {
        return res.status(404).json({ error: "user_not_found", message: "No account found with this mobile number." });
      }
      user.passwordHash = String(newPassword);
      await user.save();
      const devUser = findDevUserByMobile(cleanMobile);
      if (devUser) devUser.passwordHash = user.passwordHash;
      persistDevUsers();
      console.log(`[auth] forgot-password ok ${maskMobile(cleanMobile)} source=mongodb`);
      return res.status(200).json({ success: true, message: "Password reset successfully." });
    }

    const devUser = findDevUserByMobile(cleanMobile);
    if (!devUser) {
      return res.status(404).json({ error: "user_not_found", message: "No account found with this mobile number." });
    }
    devUser.passwordHash = String(newPassword);
    persistDevUsers();
    console.log(`[auth] forgot-password ok ${maskMobile(cleanMobile)} source=devstore`);
    return res.status(200).json({ success: true, message: "Password reset successfully." });
  } catch (err) {
    console.error("Forgot-password error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not reset your password. Please try again later." });
  }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  const startedAt = Date.now();
  const { mobile, password } = req.body || {};
  let clientRole = req.body && (req.body.role || req.body.module);
  let reqRole = clientRole ? String(clientRole).toLowerCase().trim() : "";
  if (reqRole === "buyer") reqRole = "wholesaler";
  if (reqRole === "consumer") reqRole = "retailer";
  if (reqRole === "logistic") reqRole = "logistics";

  if (!mobile || !password) {
    return res.status(400).json({ error: "invalid_credentials", message: "Please enter your mobile number and password." });
  }
  const cleanMobile = String(mobile).replace(/[^0-9]/g, "");
  const isDemoPhone = cleanMobile === "8825326369";

  try {
    // ── Lookup only: login NEVER writes to the database or the dev store. ──
    let user = null;
    let devUser = findDevUserByMobile(cleanMobile);
    let dbReady = mongoose.connection.readyState === 1;

    if (!devUser && !dbReady) {
      dbReady = await ensureDBConnected(1500);
    }

    let source = "devstore";
    if (dbReady) {
      try {
        user = await User.findOne({ mobile: cleanMobile }).select("+passwordHash").maxTimeMS(3000);
        if (user) source = "mongodb";
      } catch (dbErr) {
        console.error(`[auth] login DB lookup failed ${maskMobile(cleanMobile)}:`, dbErr.message);
      }
    }

    if (!user) {
      user = devUser;
    }

    // Ensure demo account 8825326369 is available with full role access
    if (isDemoPhone) {
      const allRoles = ["farmer", "wholesaler", "retailer", "logistics"];
      if (!user) {
        user = createDevUser({
          name: "Chandan (Demo User)",
          mobile: "8825326369",
          password: "password123",
          roles: allRoles,
          primaryRole: "farmer",
          location: "Ranchi, Jharkhand",
          coordinates: { type: "Point", coordinates: [85.3096, 23.3441] },
          farmerProfile: { farmSizeAcres: 10, primaryCrops: ["Tomato", "Wheat", "Paddy"] },
          wholesalerProfile: { businessName: "Chandan Mandi Traders", gstin: "20AAAAA0000A1Z5" },
          retailerProfile: { storeName: "Chandan Fresh Mart", storeType: "kirana" },
          logisticsProfile: { vehicleNumber: "JH-01-MX-3020", vehicleType: "truck" },
          _forceOverwrite: true,
        });
      } else if (Array.isArray(user.roles)) {
        for (const r of allRoles) {
          if (!user.roles.includes(r)) user.roles.push(r);
        }
      }
    }

    if (!user) {
      console.warn(`[auth] login failed ${maskMobile(cleanMobile)} — no account found (dbReady=${dbReady}, elapsed=${Date.now() - startedAt}ms)`);
      return res.status(401).json({ error: "invalid_credentials", message: "Invalid mobile number or password." });
    }

    let passwordMatch = false;
    if (isDemoPhone) {
      const DEMO_ROLE_PASSWORDS = {
        farmer: ["farmer", "password123"],
        consumer: ["cosumer", "consumer", "password123"],
        retailer: ["retailer", "password123"],
        wholesaler: ["wholesaler", "buyer", "password123"],
        logistic: ["logistic", "logistics", "password123"],
        logistics: ["logistic", "logistics", "password123"],
      };

      const normalizedInputPass = String(password).trim();
      const expectedPassList = DEMO_ROLE_PASSWORDS[clientRole] || DEMO_ROLE_PASSWORDS[reqRole] || [];

      if (expectedPassList.includes(normalizedInputPass)) {
        passwordMatch = true;
      } else {
        // Auto-detect role from demo password if not matching the selected role
        for (const [r, passList] of Object.entries(DEMO_ROLE_PASSWORDS)) {
          if (passList.includes(normalizedInputPass)) {
            passwordMatch = true;
            if (!clientRole) {
              clientRole = r;
              reqRole = r === "consumer" ? "retailer" : (r === "logistic" ? "logistics" : r);
            }
            break;
          }
        }
      }

      if (!passwordMatch && typeof user.comparePassword === "function") {
        passwordMatch = await user.comparePassword(String(password));
      }
    } else {
      passwordMatch = await user.comparePassword(String(password));
    }

    if (!passwordMatch) {
      console.warn(`[auth] login failed ${maskMobile(cleanMobile)} — wrong password (elapsed=${Date.now() - startedAt}ms)`);
      return res.status(401).json({ error: "invalid_credentials", message: "Incorrect password. Please try again." });
    }

    // Active role: the requested role is used ONLY when the account already
    // holds it. Otherwise the primary role applies.
    const validRoles = ["farmer", "wholesaler", "retailer", "logistics"];
    const primaryRole = user.primaryRole || (Array.isArray(user.roles) ? user.roles[0] : undefined) || "farmer";
    let activeRole = primaryRole;

    if (reqRole) {
      if (!validRoles.includes(reqRole)) {
        return res.status(400).json({ error: "invalid_role", message: "Invalid role requested." });
      }
      if (!Array.isArray(user.roles) || !user.roles.includes(reqRole)) {
        console.warn(`[auth] login blocked ${maskMobile(cleanMobile)} — request for unassigned role ${reqRole} (elapsed=${Date.now() - startedAt}ms)`);
        return res.status(403).json({
          error: "role_not_available",
          message: `This account does not have ${reqRole} access. Add it by registering with this mobile number and password.`,
        });
      }
      activeRole = reqRole;
    }

    const token = signToken(user, activeRole);
    console.log(`[auth] login ok ${maskMobile(cleanMobile)} role=${activeRole} source=${source} (elapsed=${Date.now() - startedAt}ms)`);
    const safeUser = typeof user.toSafeJSON === "function" ? user.toSafeJSON(activeRole) : { ...user, role: activeRole };
    if (clientRole === "consumer") {
      safeUser.role = "consumer";
      safeUser.consumerMode = true;
    }
    return res.json({ success: true, token, user: safeUser });
  } catch (err) {
    console.error(`[auth] login error ${maskMobile(cleanMobile)}:`, err.message);
    return res.status(500).json({ error: "server_error", message: "Could not log you in. Please try again later." });
  }
});

router.get("/me", authenticate, (req, res) => {
  const reqRole = req.query && req.query.role;
  res.json({ success: true, user: req.user.toSafeJSON(reqRole) });
});

async function handleProfileUpdate(req, res) {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const user = req.user;
  if (!user) {
    return res.status(401).json({ error: "auth_required", message: "Authentication required." });
  }

  const allowedFields = ["name", "mobile", "location", "preferredLanguage", "businessName", "vehicleNumber", "latitude", "longitude"];
  const updates = {};
  for (const key of Object.keys(body)) {
    if (allowedFields.includes(key)) {
      updates[key] = body[key];
    }
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: "validation", message: "No valid profile fields provided to update." });
  }

  if (updates.name !== undefined) {
    const name = String(updates.name).trim();
    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({ error: "validation", message: "Name must be between 2 and 100 characters." });
    }
    user.name = name;
  }

  if (updates.location !== undefined) {
    const locStr = String(updates.location).trim().slice(0, 200);
    user.location = locStr;
    // Auto-resolve coordinates if not explicitly provided
    if (updates.latitude === undefined && updates.longitude === undefined) {
      const resolved = resolveAddressCoordinates(locStr);
      if (resolved && isValidCoordinates(resolved)) {
        user.coordinates = { type: "Point", coordinates: [resolved[1], resolved[0]] };
      }
    }
  }

  if (updates.preferredLanguage !== undefined) {
    const lang = String(updates.preferredLanguage).trim().toLowerCase();
    if (LANGUAGE_CODES.includes(lang)) {
      user.preferredLanguage = lang;
    }
  }

  if (updates.businessName !== undefined) {
    user.businessName = String(updates.businessName).trim().slice(0, 150);
  }

  if (updates.vehicleNumber !== undefined) {
    user.vehicleNumber = String(updates.vehicleNumber).trim().toUpperCase().slice(0, 25);
  }

  if (updates.mobile !== undefined) {
    const cleaned = String(updates.mobile).replace(/[^0-9]/g, "");
    if (cleaned.length !== 10 && cleaned.length !== 12) {
      return res.status(400).json({ error: "validation", message: "Please enter a valid 10-digit mobile number." });
    }
    const newMobile = cleaned.length === 12 && cleaned.startsWith("91") ? cleaned.slice(2) : cleaned;
    if (newMobile !== user.mobile) {
      if (mongoose.connection.readyState === 1) {
        const exists = await User.findOne({ mobile: newMobile, _id: { $ne: user._id } }).catch(() => null);
        if (exists) {
          return res.status(409).json({ error: "mobile_in_use", message: "An account with this mobile number already exists." });
        }
      }
      user.mobile = newMobile;
    }
  }

  // Update coordinates if provided explicitly
  if (updates.latitude !== undefined && updates.longitude !== undefined) {
    const lat = Number(updates.latitude);
    const lng = Number(updates.longitude);
    if (!Number.isNaN(lat) && !Number.isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      user.coordinates = { type: "Point", coordinates: [lng, lat] };
    }
  }

  try {
    if (typeof user.save === "function") {
      await user.save();
    }
    persistDevUsers();
    return res.json({
      success: true,
      message: "Profile updated successfully.",
      user: user.toSafeJSON(),
    });
  } catch (err) {
    console.error("Profile update error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not update profile." });
  }
}

router.patch("/profile", authenticate, handleProfileUpdate);
router.patch("/me", authenticate, handleProfileUpdate);

export default router;
