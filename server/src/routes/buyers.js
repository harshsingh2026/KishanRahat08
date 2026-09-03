import { Router } from "express";
import mongoose from "mongoose";
import { authenticate, authorize } from "../middleware/auth.js";
import User from "../models/User.js";
import { findDevUserById } from "../models/DevUserStore.js";
import { verifyWholesaler } from "../services/verificationService.js";

const router = Router();

// All wholesale buyer routes require an authenticated wholesaler.
router.use(authenticate, authorize("wholesaler"));

// Return the authenticated wholesaler's dashboard info (safe fields only).
router.get("/", (req, res) => {
  res.json({
    success: true,
    role: "wholesaler",
    user: req.user.toSafeJSON(),
  });
});

// GET /api/buyers/verification-status
// Returns the wholesaler's current verification status and timestamp
router.get("/verification-status", (req, res) => {
  const wp = req.user.wholesalerProfile || {};
  res.json({
    success: true,
    verificationStatus: wp.verificationStatus || "PENDING",
    verifiedAt: wp.verifiedAt || null,
    verificationResult: wp.verificationResult || null,
  });
});

// POST /api/buyers/verify
// Runs the statutory & external verification workflow for the wholesaler
router.post("/verify", async (req, res) => {
  try {
    let user = req.user;
    if (mongoose.connection.readyState === 1 && user._id) {
      const fullUser = await User.findById(user._id).select("+wholesalerProfile.pan");
      if (fullUser) user = fullUser;
    }

    if (!user.wholesalerProfile) {
      return res.status(400).json({ error: "no_wholesaler_profile", message: "Wholesaler profile not found." });
    }

    const verification = await verifyWholesaler(user);

    user.wholesalerProfile.verificationStatus = verification.status;
    user.wholesalerProfile.verifiedAt = verification.verifiedAt;
    user.wholesalerProfile.verificationResult = verification.verificationResult;

    if (mongoose.connection.readyState === 1 && typeof user.save === "function") {
      await user.save();
    } else {
      const devUser = findDevUserById(user.id || user._id);
      if (devUser && devUser.wholesalerProfile) {
        devUser.wholesalerProfile.verificationStatus = verification.status;
        devUser.wholesalerProfile.verifiedAt = verification.verifiedAt;
        devUser.wholesalerProfile.verificationResult = verification.verificationResult;
      }
    }

    return res.json({
      success: true,
      verificationStatus: verification.status,
      verifiedAt: verification.verifiedAt,
      verificationResult: verification.verificationResult,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    return res.status(500).json({
      error: "server_error",
      message: "Verification could not be completed. Please try again later.",
    });
  }
});

export default router;
