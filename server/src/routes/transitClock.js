import { Router } from "express";
import mongoose from "mongoose";
import PerishableTransitClock from "../models/PerishableTransitClock.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);

// Perishability classification helper
export function classifyPerishability(productName) {
  const p = String(productName || "").toLowerCase();
  if (["milk", "spinach", "palak", "coriander", "lettuce", "fish", "paneer", "strawberry", "berries", "leafy", "mushrooms"].some((k) => p.includes(k))) {
    return { category: "HIGHLY_PERISHABLE", label: "Highly Perishable", defaultMaxHours: 6 };
  }
  if (["potato", "onion", "garlic", "ginger", "wheat", "rice", "chana", "cotton", "soybean", "grains", "pulses"].some((k) => p.includes(k))) {
    return { category: "LESS_PERISHABLE", label: "Less Perishable", defaultMaxHours: 72 };
  }
  return { category: "PERISHABLE", label: "Perishable", defaultMaxHours: 24 };
}

// Live Transit Status Calculation Engine
export function computeTransitStatus(clock, referenceTime = new Date()) {
  const start = new Date(clock.pickedUpAt).getTime();
  const end = clock.isDelivered && clock.deliveredAt ? new Date(clock.deliveredAt).getTime() : new Date(referenceTime).getTime();

  const elapsedMs = Math.max(0, end - start);
  const elapsedMinutes = Math.floor(elapsedMs / 60000);
  const elapsedHours = Math.round((elapsedMinutes / 60) * 10) / 10;

  const thresholdMinutes = Math.round((Number(clock.maxTransitHours) || 24) * 60);
  const remainingMinutes = thresholdMinutes - elapsedMinutes;
  const progressPercentage = Math.round((elapsedMinutes / thresholdMinutes) * 100);

  let spoilageRiskStatus = "SAFE";
  let statusNote = "Transit time is well within safe threshold.";

  if (progressPercentage > 100) {
    spoilageRiskStatus = "EXCEEDED";
    statusNote = `Threshold exceeded by ${elapsedMinutes - thresholdMinutes} mins! High spoilage risk warning.`;
  } else if (progressPercentage >= 90) {
    spoilageRiskStatus = "CRITICAL";
    statusNote = `Critical: Only ${remainingMinutes} mins remaining before transit threshold. Expedite delivery immediately!`;
  } else if (progressPercentage >= 70) {
    spoilageRiskStatus = "WARNING";
    statusNote = `Warning: Approaching transit threshold (${progressPercentage}% consumed). ${remainingMinutes} mins left.`;
  }

  return {
    elapsedMinutes,
    elapsedHours,
    thresholdMinutes,
    remainingMinutes,
    progressPercentage,
    spoilageRiskStatus,
    statusNote,
  };
}

// In-memory fallback store
const FALLBACK_CLOCKS = [
  {
    id: "clk_demo_1",
    _id: "clk_demo_1",
    shipmentId: "SH-MILK-701",
    orderId: "ORD-9910",
    productName: "Fresh Organic Milk",
    perishabilityCategory: "HIGHLY_PERISHABLE",
    maxTransitHours: 6,
    pickedUpAt: new Date(Date.now() - 3600000 * 4.5).toISOString(), // 4.5 hrs ago -> 75% -> WARNING
    deliveredAt: null,
    isDelivered: false,
    totalTransitMinutes: null,
    spoilageRiskStatus: "WARNING",
    statusNote: "Warning: Approaching transit threshold (75% consumed). 90 mins left.",
    driverName: "Sanjay Shinde",
    vehicleNumber: "MH12-MK-900",
    route: "Dairy Farm, Pune -> City Distribution Hub, Mumbai",
    createdAt: new Date().toISOString(),
  },
  {
    id: "clk_demo_2",
    _id: "clk_demo_2",
    shipmentId: "SH-BERRY-802",
    orderId: "ORD-9911",
    productName: "Strawberries (Mahabaleshwar)",
    perishabilityCategory: "HIGHLY_PERISHABLE",
    maxTransitHours: 4,
    pickedUpAt: new Date(Date.now() - 3600000 * 4.8).toISOString(), // 4.8 hrs ago -> 120% -> EXCEEDED
    deliveredAt: null,
    isDelivered: false,
    totalTransitMinutes: null,
    spoilageRiskStatus: "EXCEEDED",
    statusNote: "Threshold exceeded by 48 mins! High spoilage risk warning.",
    driverName: "Vijay Patil",
    vehicleNumber: "MH14-BR-200",
    route: "Farm, Mahabaleshwar -> Pune APMC",
    createdAt: new Date().toISOString(),
  },
];

// GET /api/transit-clock
// List all active and completed perishable transit clocks with live verified statuses
router.get("/", async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    try {
      const dbClocks = await PerishableTransitClock.find().sort({ createdAt: -1 });
      if (dbClocks.length > 0) {
        const liveClocks = dbClocks.map((c) => {
          const live = computeTransitStatus(c);
          return { ...c.toJSON(), ...live };
        });
        return res.json({ success: true, count: liveClocks.length, clocks: liveClocks });
      }
    } catch (err) {
      console.error("Fetch transit clocks DB error:", err.message);
    }
  }

  const liveFallback = FALLBACK_CLOCKS.map((c) => {
    const live = computeTransitStatus(c);
    return { ...c, ...live };
  });

  return res.json({ success: true, count: liveFallback.length, clocks: liveFallback });
});

// GET /api/transit-clock/:shipmentId
// Get real-time verified status for a specific shipment transit clock
router.get("/:shipmentId", async (req, res) => {
  const { shipmentId } = req.params;

  if (mongoose.connection.readyState === 1) {
    try {
      const clock = await PerishableTransitClock.findOne({ shipmentId });
      if (clock) {
        const live = computeTransitStatus(clock);
        return res.json({ success: true, clock: { ...clock.toJSON(), ...live } });
      }
    } catch {
      // ignore
    }
  }

  const found = FALLBACK_CLOCKS.find((c) => c.shipmentId === shipmentId || String(c.id || c._id) === shipmentId);
  if (found) {
    const live = computeTransitStatus(found);
    return res.json({ success: true, clock: { ...found, ...live } });
  }

  return res.status(404).json({ error: "not_found", message: "Transit clock not found for this shipment." });
});

// POST /api/transit-clock/start
// Start / record transit clock for a perishable shipment
router.post("/start", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { shipmentId, orderId, productName, maxTransitHours, pickedUpAt, vehicleNumber, driverName, route } = body;

  const errors = [];
  if (!shipmentId || !shipmentId.trim()) errors.push("shipmentId is required.");
  if (!productName || !productName.trim()) errors.push("productName is required.");

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const classification = classifyPerishability(productName);
  const maxHours = Number(maxTransitHours) > 0 ? Number(maxTransitHours) : classification.defaultMaxHours;
  const pickupTimestamp = pickedUpAt ? new Date(pickedUpAt) : new Date();

  const payload = {
    shipmentId: shipmentId.trim(),
    orderId: orderId?.trim() || `ORD-${Date.now()}`,
    productName: productName.trim(),
    perishabilityCategory: classification.category,
    maxTransitHours: maxHours,
    pickedUpAt: pickupTimestamp,
    deliveredAt: null,
    isDelivered: false,
    driverName: driverName?.trim() || "Logistics Driver",
    vehicleNumber: (vehicleNumber || "MH12-LOG-100").trim().toUpperCase(),
    route: route?.trim() || "Farm -> Delivery Hub",
  };

  const initialStatus = computeTransitStatus(payload);
  payload.spoilageRiskStatus = initialStatus.spoilageRiskStatus;
  payload.statusNote = initialStatus.statusNote;

  if (mongoose.connection.readyState === 1) {
    try {
      const clock = await PerishableTransitClock.findOneAndUpdate(
        { shipmentId: payload.shipmentId },
        payload,
        { upsert: true, new: true }
      );
      return res.status(201).json({
        success: true,
        clock: { ...clock.toJSON(), ...initialStatus },
        message: `Transit clock started for ${productName} (Max threshold: ${maxHours} hours, Category: ${classification.label}).`,
      });
    } catch (err) {
      console.error("Start transit clock DB error:", err.message);
    }
  }

  const fallbackId = `clk_${Date.now()}`;
  const fallbackClock = {
    ...payload,
    id: fallbackId,
    _id: fallbackId,
    createdAt: new Date().toISOString(),
  };

  const existingIdx = FALLBACK_CLOCKS.findIndex((c) => c.shipmentId === payload.shipmentId);
  if (existingIdx >= 0) {
    FALLBACK_CLOCKS[existingIdx] = fallbackClock;
  } else {
    FALLBACK_CLOCKS.unshift(fallbackClock);
  }

  return res.status(201).json({
    success: true,
    clock: { ...fallbackClock, ...initialStatus },
    message: `Transit clock started for ${productName} (Max threshold: ${maxHours} hours, Category: ${classification.label}).`,
  });
});

// POST /api/transit-clock/:shipmentId/deliver
// Stop the transit clock upon delivery and save total transit duration & final risk status
router.post("/:shipmentId/deliver", async (req, res) => {
  const { shipmentId } = req.params;
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const deliveryTime = body.deliveredAt ? new Date(body.deliveredAt) : new Date();

  // DB update
  if (mongoose.connection.readyState === 1) {
    try {
      const clock = await PerishableTransitClock.findOne({ shipmentId });
      if (clock) {
        clock.deliveredAt = deliveryTime;
        clock.isDelivered = true;

        const finalStatus = computeTransitStatus(clock, deliveryTime);
        clock.totalTransitMinutes = finalStatus.elapsedMinutes;
        clock.spoilageRiskStatus = finalStatus.spoilageRiskStatus;
        clock.statusNote = `Delivered in ${finalStatus.elapsedMinutes} mins (${finalStatus.elapsedHours} hrs). Final Status: ${finalStatus.spoilageRiskStatus}`;

        await clock.save();

        return res.json({
          success: true,
          clock: { ...clock.toJSON(), ...finalStatus },
          message: `Delivery completed! Transit clock stopped. Total duration: ${finalStatus.elapsedMinutes} mins. Final Status: ${finalStatus.spoilageRiskStatus}.`,
        });
      }
    } catch (err) {
      console.error("Deliver transit clock DB error:", err.message);
    }
  }

  // Fallback update
  const clock = FALLBACK_CLOCKS.find((c) => c.shipmentId === shipmentId || String(c.id || c._id) === shipmentId);
  if (!clock) {
    return res.status(404).json({ error: "not_found", message: "Transit clock not found for this shipment." });
  }

  clock.deliveredAt = deliveryTime.toISOString();
  clock.isDelivered = true;

  const finalStatus = computeTransitStatus(clock, deliveryTime);
  clock.totalTransitMinutes = finalStatus.elapsedMinutes;
  clock.spoilageRiskStatus = finalStatus.spoilageRiskStatus;
  clock.statusNote = `Delivered in ${finalStatus.elapsedMinutes} mins (${finalStatus.elapsedHours} hrs). Final Status: ${finalStatus.spoilageRiskStatus}`;

  return res.json({
    success: true,
    clock: { ...clock, ...finalStatus },
    message: `Delivery completed! Transit clock stopped. Total duration: ${finalStatus.elapsedMinutes} mins. Final Status: ${finalStatus.spoilageRiskStatus}.`,
  });
});

export default router;
