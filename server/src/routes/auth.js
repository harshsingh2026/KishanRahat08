import { Router } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User, { ROLES, VEHICLE_TYPES } from "../models/User.js";
import { JWT_SECRET, JWT_EXPIRES_IN } from "../config/env.js";
import { authenticate } from "../middleware/auth.js";
import { verifyWholesaler } from "../services/verificationService.js";
import { createDevUser, findDevUserByMobile, findDevUserById } from "../models/DevUserStore.js";

const router = Router();

const LANGUAGE_CODES = ["en", "hi", "or", "mr"];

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
    if (mongoose.connection.readyState === 1) {
      // Check MongoDB for existing account with this mobile
      const existing = await User.findOne({ mobile: cleanMobile }).select("+passwordHash").catch(() => null);
      if (existing) {
        if (Array.isArray(existing.roles) && existing.roles.includes(role)) {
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
        createDevUser(existing.toSafeJSON());
        return res.status(201).json({ success: true, message: "Role added successfully to your account." });
      }

      await User.create(data);
      // Keep in-memory dev store synchronized
      createDevUser(data);
      return res.status(201).json({ success: true, message: "Registration successful" });
    }

    // Fallback: In-memory store when MongoDB is offline
    const existingDev = findDevUserByMobile(cleanMobile);
    if (existingDev) {
      if (Array.isArray(existingDev.roles) && existingDev.roles.includes(role)) {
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
      return res.status(201).json({ success: true, message: "Role added successfully to your account." });
    }
    createDevUser(data);
    return res.status(201).json({ success: true, message: "Registration successful" });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({ error: "mobile_in_use", message: "An account with this mobile number already exists." });
    }
    if (err && err.name === "ValidationError") {
      return res.status(400).json({ error: "validation", message: err.message });
    }
    console.error("Registration error:", err.message);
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
    if (mongoose.connection.readyState === 1) {
      let user = await User.findOne({ mobile: cleanMobile }).select("+passwordHash");
      if (!user) {
        return res.status(404).json({ error: "user_not_found", message: "No account found with this mobile number." });
      }
      user.passwordHash = String(newPassword);
      await user.save();
      const devUser = findDevUserByMobile(cleanMobile);
      if (devUser) devUser.passwordHash = String(newPassword);
      return res.status(200).json({ success: true, message: "Password reset successfully." });
    }

    const devUser = findDevUserByMobile(cleanMobile);
    if (!devUser) {
      return res.status(404).json({ error: "user_not_found", message: "No account found with this mobile number." });
    }
    devUser.passwordHash = String(newPassword);
    return res.status(200).json({ success: true, message: "Password reset successfully." });
  } catch (err) {
    console.error("Forgot-password error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not reset your password. Please try again later." });
  }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  const { mobile, password } = req.body || {};
  let reqRole = req.body && (req.body.role || req.body.module);
  if (reqRole === "buyer") reqRole = "wholesaler";

  if (!mobile || !password) {
    return res.status(400).json({ error: "invalid_credentials", message: "Please enter your mobile number and password." });
  }
  const cleanMobile = String(mobile).replace(/[^0-9]/g, "");

  try {
    let user = null;
    if (mongoose.connection.readyState === 1) {
      try {
        user = await User.findOne({ mobile: cleanMobile }).select("+passwordHash");
      } catch (dbErr) {
        console.error("Login DB lookup error:", dbErr.message);
      }
    }

    if (!user) {
      user = findDevUserByMobile(cleanMobile);
    }

    if (!user) {
      return res.status(401).json({ error: "invalid_credentials", message: "Invalid mobile number or password." });
    }

    const passwordMatch = await user.comparePassword(String(password));
    if (!passwordMatch) {
      return res.status(401).json({ error: "invalid_credentials", message: "Incorrect password. Please try again." });
    }

    // Multi-role activation: If the user requested a specific valid role, ensure they have access to it
    const validRoles = ["farmer", "wholesaler", "retailer", "logistics"];
    let activeRole = reqRole && validRoles.includes(reqRole) ? reqRole : (user.primaryRole || user.roles?.[0] || "farmer");

    if (reqRole && validRoles.includes(reqRole)) {
      if (!Array.isArray(user.roles)) user.roles = [user.primaryRole || "farmer"];
      if (!user.roles.includes(reqRole)) {
        user.roles.push(reqRole);
      }
      user.primaryRole = reqRole;

      // Ensure profile object exists for the requested role
      if (reqRole === "wholesaler" && !user.wholesalerProfile) {
        user.wholesalerProfile = { businessName: user.name || "Wholesale Business", verificationStatus: "PENDING" };
      } else if (reqRole === "retailer" && !user.retailerProfile) {
        user.retailerProfile = { shopName: user.name || "Retail Shop" };
      } else if (reqRole === "logistics" && !user.logisticsProfile) {
        user.logisticsProfile = { vehicleNumber: "", vehicleType: "tempo", serviceRadiusKm: 50 };
      } else if (reqRole === "farmer" && !user.farmerProfile) {
        user.farmerProfile = { farmSizeAcres: 0, primaryCrops: [] };
      }

      if (mongoose.connection.readyState === 1 && typeof user.save === "function") {
        await user.save();
      }
      const devUser = findDevUserByMobile(cleanMobile);
      if (devUser) {
        devUser.roles = user.roles;
        devUser.primaryRole = reqRole;
      }
    }

    const token = signToken(user, activeRole);
    return res.json({ success: true, token, user: user.toSafeJSON(activeRole) });
  } catch (err) {
    console.error("Login error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not log you in. Please try again later." });
  }
});

router.get("/me", authenticate, (req, res) => {
  const reqRole = req.query && req.query.role;
  res.json({ success: true, user: req.user.toSafeJSON(reqRole) });
});

export default router;
