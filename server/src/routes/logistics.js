import { Router } from "express";
import mongoose from "mongoose";
import LogisticsFare from "../models/LogisticsFare.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

// Allow authenticated logistics partners, wholesalers, and retailers to access fare tools
router.use(authenticate);

// Configurable Weight Tiers
export const WEIGHT_TIERS = [
  { min: 0, max: 100, charge: 50, label: "0-100 kg Tier (₹50)" },
  { min: 101, max: 500, charge: 200, label: "101-500 kg Tier (₹200)" },
  { min: 501, max: 1000, charge: 450, label: "501-1000 kg Tier (₹450)" },
  { min: 1001, max: Infinity, charge: 800, label: "1000+ kg Tier (₹800)" },
];

const FALLBACK_FARES = [];

/**
 * Deterministic, auditable standard fare calculation formula:
 * Standard Fare = Base Fare + (Distance * Fuel Rate) + Weight Tier Charge
 * Allowed Band = Standard Fare ± 10%
 */
export function calculateStandardFare({ baseFare = 150, distanceKm, fuelRatePerKm = 12, weightKg }) {
  const dist = Number(distanceKm);
  const weight = Number(weightKg);
  const base = Number(baseFare);
  const fuelRate = Number(fuelRatePerKm);

  if (!Number.isFinite(dist) || dist <= 0) {
    const err = new Error("Distance must be a positive number greater than 0 km.");
    err.code = "INVALID_DISTANCE";
    throw err;
  }
  if (!Number.isFinite(weight) || weight <= 0) {
    const err = new Error("Shipment weight must be a positive number greater than 0 kg.");
    err.code = "INVALID_WEIGHT";
    throw err;
  }
  if (!Number.isFinite(base) || base < 0) {
    const err = new Error("Base fare cannot be negative.");
    err.code = "INVALID_BASE_FARE";
    throw err;
  }
  if (!Number.isFinite(fuelRate) || fuelRate < 0) {
    const err = new Error("Fuel rate per km cannot be negative.");
    err.code = "INVALID_FUEL_RATE";
    throw err;
  }

  const distanceCharge = Math.round(dist * fuelRate * 100) / 100;
  const tier = WEIGHT_TIERS.find((t) => weight >= t.min && weight <= t.max) || WEIGHT_TIERS[WEIGHT_TIERS.length - 1];
  const weightTierCharge = tier.charge;

  const standardFare = Math.round((base + distanceCharge + weightTierCharge) * 100) / 100;
  const minAllowedFare = Math.round(standardFare * 0.90 * 100) / 100;
  const maxAllowedFare = Math.round(standardFare * 1.10 * 100) / 100;

  return {
    distanceKm: dist,
    shipmentWeightKg: weight,
    baseFare: base,
    fuelRatePerKm: fuelRate,
    distanceCharge,
    weightTierCharge,
    weightTierLabel: tier.label,
    standardFare,
    minAllowedFare,
    maxAllowedFare,
  };
}

// GET /api/logistics
router.get("/", (req, res) => {
  res.json({
    success: true,
    role: "logistics",
    user: req.user.toSafeJSON ? req.user.toSafeJSON() : req.user,
  });
});

// POST /api/logistics/fare/calculate
// Calculate standard fare and ±10% allowed pricing band
router.post("/fare/calculate", (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { distanceKm, weightKg, baseFare = 150, fuelRatePerKm = 12, proposedFare } = body;

  try {
    const fare = calculateStandardFare({ baseFare, distanceKm, fuelRatePerKm, weightKg });
    let finalApprovedFare = fare.standardFare;

    if (proposedFare !== undefined && proposedFare !== null && proposedFare !== "") {
      const propNum = Number(proposedFare);
      if (!Number.isFinite(propNum)) {
        return res.status(400).json({ error: "validation", message: "Proposed fare must be a valid number." });
      }

      // STRICT BACKEND ENFORCEMENT OF ±10% PRICING BAND
      if (propNum < fare.minAllowedFare || propNum > fare.maxAllowedFare) {
        return res.status(400).json({
          error: "out_of_band",
          message: "Proposed fare ₹" + propNum.toFixed(2) + " is outside the platform-enforced ±10% pricing band (Allowed: ₹" + fare.minAllowedFare.toFixed(2) + " to ₹" + fare.maxAllowedFare.toFixed(2) + ") for standard fare ₹" + fare.standardFare.toFixed(2) + ".",
          fare,
        });
      }
      finalApprovedFare = Math.round(propNum * 100) / 100;
    }

    return res.json({
      success: true,
      fare: { ...fare, finalApprovedFare },
    });
  } catch (err) {
    return res.status(400).json({ error: "validation", message: err.message });
  }
});

// POST /api/logistics/fare/save
// Calculate, enforce ±10% limit, and save persisted fare record to MongoDB
router.post("/fare/save", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { orderId = "ORD-GENERAL", shipmentId, distanceKm, weightKg, baseFare = 150, fuelRatePerKm = 12, proposedFare } = body;

  try {
    const fare = calculateStandardFare({ baseFare, distanceKm, fuelRatePerKm, weightKg });
    const userId = String(req.user._id || req.user.id);

    let finalApprovedFare = fare.standardFare;
    if (proposedFare !== undefined && proposedFare !== null && proposedFare !== "") {
      const propNum = Number(proposedFare);
      if (!Number.isFinite(propNum)) {
        return res.status(400).json({ error: "validation", message: "Proposed fare must be a valid number." });
      }

      // STRICT BACKEND ENFORCEMENT OF ±10% PRICING BAND
      if (propNum < fare.minAllowedFare || propNum > fare.maxAllowedFare) {
        return res.status(400).json({
          error: "out_of_band",
          message: "Proposed fare ₹" + propNum.toFixed(2) + " is outside the platform-enforced ±10% pricing band (Allowed: ₹" + fare.minAllowedFare.toFixed(2) + " to ₹" + fare.maxAllowedFare.toFixed(2) + ") for standard fare ₹" + fare.standardFare.toFixed(2) + ".",
          fare,
        });
      }
      finalApprovedFare = Math.round(propNum * 100) / 100;
    }

    const payload = {
      orderId: String(orderId),
      shipmentId: shipmentId ? String(shipmentId) : null,
      distanceKm: fare.distanceKm,
      shipmentWeightKg: fare.shipmentWeightKg,
      baseFare: fare.baseFare,
      fuelRatePerKm: fare.fuelRatePerKm,
      distanceCharge: fare.distanceCharge,
      weightTierCharge: fare.weightTierCharge,
      weightTierLabel: fare.weightTierLabel,
      standardFare: fare.standardFare,
      minAllowedFare: fare.minAllowedFare,
      maxAllowedFare: fare.maxAllowedFare,
      finalApprovedFare,
      createdBy: userId,
    };

    if (mongoose.connection.readyState === 1) {
      try {
        const savedFare = await LogisticsFare.create(payload);
        return res.status(201).json({ success: true, fare: savedFare, message: "Standard fare approved and saved to database." });
      } catch (err) {
        console.error("Save fare DB error:", err.message);
      }
    }

    // Fallback store for offline resilience
    const fallbackId = "fare_" + Date.now();
    const fallbackRecord = {
      ...payload,
      id: fallbackId,
      _id: fallbackId,
      createdAt: new Date().toISOString(),
    };
    FALLBACK_FARES.unshift(fallbackRecord);

    return res.status(201).json({
      success: true,
      fare: fallbackRecord,
      message: "Standard fare approved and saved (offline mode).",
    });
  } catch (err) {
    return res.status(400).json({ error: "validation", message: err.message });
  }
});

// GET /api/logistics/fare/history
// Get saved fare calculation history for authenticated user
router.get("/fare/history", async (req, res) => {
  const userId = String(req.user._id || req.user.id);

  if (mongoose.connection.readyState === 1) {
    try {
      const dbFares = await LogisticsFare.find({ createdBy: userId }).sort({ createdAt: -1 }).limit(50);
      return res.json({ success: true, count: dbFares.length, fares: dbFares });
    } catch (err) {
      console.error("Fetch fare history DB error:", err.message);
    }
  }

  const myFares = FALLBACK_FARES.filter((f) => String(f.createdBy) === userId);
  return res.json({ success: true, count: myFares.length, fares: myFares });
});

export default router;
