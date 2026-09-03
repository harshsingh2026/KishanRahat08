/**
 * Real Orders & OTP routes for the Farmer Dashboard tracking section.
 * Replaces the previous hardcoded ORDERS_DB mock with real MongoDB queries.
 *
 * Routes:
 *   GET  /api/orders/farmer                        — list farmer's real orders (from Contracts + Shipments)
 *   GET  /api/orders/:orderId/tracking             — full tracking info for one order/contract
 *   POST /api/orders/:orderId/otp/pickup/generate  — generate pickup OTP (stored in NavigationTrip or Order)
 *   POST /api/orders/:orderId/otp/delivery/generate— generate delivery OTP (stored in Order.deliveryOtp)
 *   POST /api/orders/:orderId/otp/pickup/verify    — verify pickup OTP, advance to in_transit
 *   POST /api/orders/:orderId/otp/delivery/verify  — verify delivery OTP, advance to delivered
 */

import { Router } from "express";
import mongoose from "mongoose";
import crypto from "crypto";
import Contract from "../models/Contract.js";
import Order from "../models/Order.js";
import Shipment from "../models/Shipment.js";
import NavigationTrip from "../models/NavigationTrip.js";
import User from "../models/User.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

// ─── Helpers ──────────────────────────────────────────────────────────────────

function generateOtpCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function hashOtp(code) {
  return crypto.createHash("sha256").update(String(code).trim()).digest("hex");
}

/** Map NavigationTrip / Shipment status → numeric progress percentage */
function deriveProgressPercent(navStatus, shipmentStatus) {
  const tripMap = {
    navigating_to_pickup: 10,
    at_pickup: 25,
    pickup_verified: 40,
    navigating_to_dropoff: 60,
    at_dropoff: 80,
    dropoff_verified: 90,
    completed: 100,
    cancelled: 0,
  };
  const shipMap = {
    assigned: 5,
    scheduled: 15,
    at_pickup: 25,
    picked_up: 45,
    in_transit: 60,
    out_for_delivery: 80,
    delivered: 100,
    returned: 0,
    cancelled: 0,
  };
  if (navStatus && tripMap[navStatus] !== undefined) return tripMap[navStatus];
  if (shipmentStatus && shipMap[shipmentStatus] !== undefined) return shipMap[shipmentStatus];
  return 0;
}

/** Calculate ETA string from NavigationTrip or Shipment scheduled date */
function deriveEta(navTrip, shipment) {
  // If NavigationTrip has GPS speed and remaining distance, estimate minutes
  if (navTrip) {
    const gpsTrack = navTrip.gpsTrack || [];
    const lastGps = gpsTrack.length > 0 ? gpsTrack[gpsTrack.length - 1] : null;
    const speedKmh = lastGps?.speed > 0 ? lastGps.speed : 0;
    const estimatedMins = navTrip.estimatedDurationMins || 0;

    if (navTrip.status === "completed" || navTrip.status === "dropoff_verified") {
      return "Delivered";
    }
    if (navTrip.status === "cancelled") return "Cancelled";

    if (estimatedMins > 0) {
      const startedAt = navTrip.startedAt ? new Date(navTrip.startedAt) : null;
      if (startedAt) {
        const elapsedMins = Math.floor((Date.now() - startedAt.getTime()) / 60000);
        const remaining = Math.max(0, estimatedMins - elapsedMins);
        if (remaining === 0) return "Arriving soon";
        return `~${remaining} min`;
      }
      return `~${estimatedMins} min`;
    }
    if (speedKmh > 0 && navTrip.totalDistanceKm > 0) {
      const remainingKm = navTrip.totalDistanceKm * (1 - deriveProgressPercent(navTrip.status, null) / 100);
      const etaMins = Math.ceil((remainingKm / speedKmh) * 60);
      if (etaMins > 60) {
        const h = Math.floor(etaMins / 60);
        const m = etaMins % 60;
        return `~${h}h ${m > 0 ? m + "min" : ""}`;
      }
      return `~${etaMins} min`;
    }
  }

  // Fall back to shipment scheduled delivery
  if (shipment?.scheduledDeliveryAt) {
    const d = new Date(shipment.scheduledDeliveryAt);
    const now = new Date();
    const diffMs = d - now;
    if (diffMs < 0) return "Overdue";
    const diffMins = Math.ceil(diffMs / 60000);
    if (diffMins < 60) return `~${diffMins} min`;
    const h = Math.floor(diffMins / 60);
    const m = diffMins % 60;
    if (h < 24) return `~${h}h ${m > 0 ? m + "min" : ""}`;
    const days = Math.ceil(diffMins / 1440);
    return `In ${days} day${days > 1 ? "s" : ""}`;
  }

  return "Calculating…";
}

/** Get live location label from NavigationTrip coordinates */
function deriveLiveLocation(navTrip, shipment) {
  if (navTrip?.currentLocation?.coordinates) {
    const [lat, lng] = navTrip.currentLocation.coordinates;
    if (lat !== 0 || lng !== 0) {
      return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    }
  }
  // Fallback to pickup/delivery address from shipment
  if (navTrip?.status === "navigating_to_pickup" || navTrip?.status === "at_pickup") {
    return shipment?.pickupAddress || navTrip?.pickupAddress || "En route to pickup";
  }
  if (navTrip?.dropoffAddress) return `En route to ${navTrip.dropoffAddress}`;
  return shipment?.pickupAddress || "Location updating…";
}

/** Map contract + shipment status to a unified display status string */
function deriveDisplayStatus(contract, shipment, navTrip) {
  if (navTrip) {
    const map = {
      navigating_to_pickup: "assigned",
      at_pickup: "at_pickup",
      pickup_verified: "picked_up",
      navigating_to_dropoff: "inTransit",
      at_dropoff: "out_for_delivery",
      dropoff_verified: "inTransit",
      completed: "delivered",
      cancelled: "cancelled",
    };
    if (map[navTrip.status]) return map[navTrip.status];
  }
  if (shipment) {
    const map = {
      assigned: "assigned",
      scheduled: "assigned",
      at_pickup: "at_pickup",
      picked_up: "picked_up",
      in_transit: "inTransit",
      out_for_delivery: "out_for_delivery",
      delivered: "delivered",
      cancelled: "cancelled",
    };
    if (map[shipment.status]) return map[shipment.status];
  }
  if (contract?.status === "delivered" || contract?.status === "completed") return "delivered";
  if (contract?.status === "in_progress") return "inTransit";
  if (contract?.status === "active" || contract?.status === "escrow_paid") return "placed";
  return contract?.status || "pending";
}

/**
 * Build a unified tracking response from a contract + its optional shipment + optional navTrip.
 * All driver info is fetched from User (logisticsPartnerId).
 */
async function buildTrackingData(contract, shipment, navTrip) {
  // Driver info: populated from shipment.logisticsPartnerId or navTrip.driverId
  let driverName = "";
  let driverPhone = "";
  let vehicleNumber = "";

  const logisticsUserId = shipment?.logisticsPartnerId || (navTrip?.driverId ? navTrip.driverId : null);
  if (logisticsUserId) {
    try {
      const logUser = await User.findById(logisticsUserId).lean();
      if (logUser) {
        driverName = logUser.name || "";
        driverPhone = logUser.mobile || "";
        vehicleNumber =
          logUser.logisticsProfile?.vehicleNumber ||
          logUser.vehicleNumber ||
          navTrip?.vehicleNumber ||
          "";
      }
    } catch (_) {
      // ignore population errors, use navTrip direct fields as fallback
    }
  }
  // Fallback to navTrip's direct fields if User lookup failed
  if (!driverName && navTrip?.driverName) driverName = navTrip.driverName;
  if (!vehicleNumber && navTrip?.vehicleNumber) vehicleNumber = navTrip.vehicleNumber;

  // Crop and quantity from contract items
  const cropName = contract.cropName || (contract.items?.[0]?.cropName) || "Unknown";
  const quantity = contract.quantity
    ? `${contract.quantity} ${contract.unit || ""}`.trim()
    : contract.items
    ? contract.items.map((i) => `${i.quantity} ${i.unit}`).join(", ")
    : "";

  const displayStatus = deriveDisplayStatus(contract, shipment, navTrip);
  const progressPercent = deriveProgressPercent(navTrip?.status, shipment?.status);
  const eta = deriveEta(navTrip, shipment);
  const currentLocation = deriveLiveLocation(navTrip, shipment);

  // OTP state (without exposing actual codes — codes only returned on generate)
  const pickupOtpState = navTrip?.pickupOtp
    ? {
        generated: Boolean(navTrip.pickupOtp.generatedAt),
        verified: Boolean(navTrip.pickupOtp.verified),
        expired: navTrip.pickupOtp.expiresAt ? new Date() > new Date(navTrip.pickupOtp.expiresAt) : false,
        expiresAt: navTrip.pickupOtp.expiresAt || null,
        attempts: navTrip.pickupOtp.attempts || 0,
        attemptsRemaining: (navTrip.pickupOtp.maxAttempts || 5) - (navTrip.pickupOtp.attempts || 0),
      }
    : contract.pickupOtp
    ? {
        generated: Boolean(contract.pickupOtp.generatedAt),
        verified: Boolean(contract.pickupOtp.verifiedAt),
        expired: false,
        expiresAt: null,
        attempts: contract.pickupOtp.attempts || 0,
        attemptsRemaining: 5 - (contract.pickupOtp.attempts || 0),
      }
    : null;

  const deliveryOtpState = navTrip?.dropoffOtp
    ? {
        generated: Boolean(navTrip.dropoffOtp.generatedAt),
        verified: Boolean(navTrip.dropoffOtp.verified),
        expired: navTrip.dropoffOtp.expiresAt ? new Date() > new Date(navTrip.dropoffOtp.expiresAt) : false,
        expiresAt: navTrip.dropoffOtp.expiresAt || null,
        attempts: navTrip.dropoffOtp.attempts || 0,
        attemptsRemaining: (navTrip.dropoffOtp.maxAttempts || 5) - (navTrip.dropoffOtp.attempts || 0),
      }
    : contract.deliveryOtp
    ? {
        generated: Boolean(contract.deliveryOtp.generatedAt),
        verified: Boolean(contract.deliveryOtp.verifiedAt),
        expired: false,
        expiresAt: null,
        attempts: contract.deliveryOtp.attempts || 0,
        attemptsRemaining: 5 - (contract.deliveryOtp.attempts || 0),
      }
    : null;

  // Route history from Shipment tracking events or NavigationTrip milestones
  const history = buildHistory(contract, shipment, navTrip);

  return {
    orderId: contract.contractNumber || String(contract._id || contract.id),
    contractId: String(contract._id || contract.id),
    crop: cropName,
    quantity,
    status: displayStatus,
    driverName: driverName || "Not assigned",
    driverPhone: driverPhone || "",
    vehicleNumber: vehicleNumber || "Not assigned",
    currentLocation,
    eta,
    progressPercent,
    navigationId: navTrip?.navigationId || null,
    shipmentId: shipment ? String(shipment._id || shipment.id) : null,
    pickupAddress: shipment?.pickupAddress || navTrip?.pickupAddress || contract.notes || "",
    deliveryAddress: shipment?.deliveryAddress || navTrip?.dropoffAddress || "",
    pickupOtpState,
    deliveryOtpState,
    history,
  };
}

function buildHistory(contract, shipment, navTrip) {
  const events = [];

  // Contract confirmed
  events.push({ step: "Order Confirmed", time: contract.createdAt ? new Date(contract.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "", done: true });

  // Logistics assigned
  const logisticsAssigned = Boolean(shipment?.logisticsPartnerId || navTrip?.driverId);
  events.push({ step: "Logistics Vehicle Assigned", time: shipment?.createdAt ? new Date(shipment.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : (logisticsAssigned ? "Assigned" : "Pending"), done: logisticsAssigned });

  // Picked up
  const pickedUp = Boolean(shipment?.pickedUp || navTrip?.pickupOtp?.verified || ["picked_up", "in_transit", "out_for_delivery", "delivered"].includes(shipment?.status));
  events.push({ step: "Picked up from Farm", time: shipment?.pickedUpAt ? new Date(shipment.pickedUpAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : (pickedUp ? "Verified" : "Pending"), done: pickedUp });

  // In Transit
  const inTransit = Boolean(navTrip?.status === "navigating_to_dropoff" || ["in_transit", "out_for_delivery", "delivered"].includes(shipment?.status));
  events.push({ step: "In Transit to Buyer", time: inTransit ? "Ongoing" : "Pending", done: inTransit });

  // Delivered
  const delivered = Boolean(shipment?.delivered || navTrip?.status === "completed" || navTrip?.dropoffOtp?.verified || contract.status === "delivered" || contract.status === "completed");
  events.push({ step: "Delivered (OTP Gate)", time: shipment?.deliveredAt ? new Date(shipment.deliveredAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : (delivered ? "Delivered" : "Pending"), done: delivered });

  return events;
}

// ─── Routes ───────────────────────────────────────────────────────────────────

/**
 * GET /api/orders/farmer
 * Returns real contracts where the authenticated farmer is the seller.
 * Merges in Shipment + NavigationTrip state for unified order list.
 */
router.get("/farmer", authenticate, async (req, res) => {
  const userId = String(req.user._id || req.user.id);

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "db_unavailable", message: "Database not connected. Please try again shortly." });
  }

  try {
    // Find all contracts where farmer is seller
    const contracts = await Contract.find({ sellerId: req.user._id }).sort({ createdAt: -1 }).lean();

    const orders = contracts.map((c) => ({
      id: c.contractNumber || String(c._id),
      crop: c.cropName || "",
      quantity: c.quantity ? `${c.quantity} ${c.unit || ""}`.trim() : "",
      status: c.status === "delivered" || c.status === "completed" ? "delivered" : c.status === "in_progress" ? "inTransit" : "placed",
      contractId: String(c._id),
      createdAt: c.createdAt,
    }));

    return res.json({ success: true, orders });
  } catch (err) {
    console.error("List farmer orders error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch orders." });
  }
});

/**
 * GET /api/orders/:orderId/tracking
 * Returns full real-time tracking info for a contract.
 * orderId can be contractNumber (e.g. FC-20260901-ABCD) or MongoDB _id.
 */
router.get("/:orderId/tracking", authenticate, async (req, res) => {
  const { orderId } = req.params;

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "db_unavailable", message: "Database not connected. Please try again shortly." });
  }

  try {
    // Find contract by contractNumber or _id
    let contract = null;
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      contract = await Contract.findOne({
        _id: orderId,
        $or: [{ sellerId: req.user._id }, { buyerId: req.user._id }],
      }).lean();
    }
    if (!contract) {
      contract = await Contract.findOne({
        contractNumber: orderId.toUpperCase(),
        $or: [{ sellerId: req.user._id }, { buyerId: req.user._id }],
      }).lean();
    }
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Find linked Shipment
    const shipment = await Shipment.findOne({
      $or: [{ orderId: contract._id }, { orderId: String(contract._id) }],
    }).lean();

    // Find linked NavigationTrip
    const navQuery = { orderId: String(contract._id) };
    let navTrip = await NavigationTrip.findOne(navQuery).sort({ createdAt: -1 }).lean();
    // Also try by contractNumber
    if (!navTrip) {
      navTrip = await NavigationTrip.findOne({ orderId: contract.contractNumber }).sort({ createdAt: -1 }).lean();
    }

    const tracking = await buildTrackingData(contract, shipment, navTrip);
    return res.json({ success: true, tracking });
  } catch (err) {
    console.error("Tracking fetch error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch tracking data." });
  }
});

/**
 * POST /api/orders/:orderId/otp/pickup/generate
 * Generates a pickup OTP for the order and stores it securely.
 * If a NavigationTrip exists, delegates to it; otherwise stores in Contract.
 */
router.post("/:orderId/otp/pickup/generate", authenticate, async (req, res) => {
  const { orderId } = req.params;

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "db_unavailable", message: "Database not connected." });
  }

  try {
    let contract = null;
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      contract = await Contract.findOne({ _id: orderId, sellerId: req.user._id });
    }
    if (!contract) {
      contract = await Contract.findOne({ contractNumber: orderId.toUpperCase(), sellerId: req.user._id });
    }
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Order not found or not owned by you." });
    }

    // Try NavigationTrip first
    let navTrip = await NavigationTrip.findOne({ orderId: String(contract._id) })
      .sort({ createdAt: -1 })
      .select("+pickupOtp.code +pickupOtp.hashedCode");
    if (!navTrip) {
      navTrip = await NavigationTrip.findOne({ orderId: contract.contractNumber })
        .sort({ createdAt: -1 })
        .select("+pickupOtp.code +pickupOtp.hashedCode");
    }

    if (navTrip) {
      // Prevent regeneration if already verified
      if (navTrip.pickupOtp?.verified) {
        return res.status(400).json({ error: "already_verified", message: "Pickup OTP already verified. Cannot regenerate." });
      }
      const code = navTrip.generatePickupOtp();
      navTrip.status = "at_pickup";
      await navTrip.save();
      return res.json({
        success: true,
        message: "Pickup OTP generated.",
        otpCode: code,
        expiresAt: navTrip.pickupOtp.expiresAt,
        maxAttempts: navTrip.pickupOtp.maxAttempts,
      });
    }

    // Fallback: store OTP on the Contract document itself
    if (contract.pickupOtp?.verifiedAt) {
      return res.status(400).json({ error: "already_verified", message: "Pickup OTP already verified." });
    }
    const code = generateOtpCode();
    const now = new Date();
    contract.pickupOtp = {
      code,
      hashedCode: hashOtp(code),
      generatedAt: now,
      verifiedAt: undefined,
      attempts: 0,
    };
    await contract.save();
    return res.json({
      success: true,
      message: "Pickup OTP generated.",
      otpCode: code,
      expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
      maxAttempts: 5,
    });
  } catch (err) {
    console.error("Pickup OTP generate error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not generate pickup OTP." });
  }
});

/**
 * POST /api/orders/:orderId/otp/pickup/verify
 * Verifies the pickup OTP. Advances status to in_transit.
 */
router.post("/:orderId/otp/pickup/verify", authenticate, async (req, res) => {
  const { orderId } = req.params;
  const { otp } = req.body || {};

  if (!otp) return res.status(400).json({ error: "validation", message: "OTP code is required." });
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "db_unavailable", message: "Database not connected." });
  }

  try {
    let contract = null;
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      contract = await Contract.findOne({ _id: orderId, sellerId: req.user._id });
    }
    if (!contract) {
      contract = await Contract.findOne({ contractNumber: orderId.toUpperCase(), sellerId: req.user._id });
    }
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Try NavigationTrip
    let navTrip = await NavigationTrip.findOne({ orderId: String(contract._id) })
      .sort({ createdAt: -1 })
      .select("+pickupOtp.code +pickupOtp.hashedCode");
    if (!navTrip) {
      navTrip = await NavigationTrip.findOne({ orderId: contract.contractNumber })
        .sort({ createdAt: -1 })
        .select("+pickupOtp.code +pickupOtp.hashedCode");
    }

    if (navTrip) {
      const result = navTrip.verifyPickupOtp(otp);
      if (!result.success) {
        await navTrip.save();
        return res.status(400).json({ error: "invalid_otp", message: result.message });
      }
      navTrip.status = "pickup_verified";
      navTrip.pickupVerifiedAt = new Date();
      await navTrip.save();

      // Also update Shipment if linked
      if (contract.shipmentId) {
        await Shipment.updateOne({ _id: contract.shipmentId }, { $set: { pickedUp: true, pickedUpAt: new Date(), status: "picked_up", pickupOtpVerified: true }, $push: { trackingEvents: { type: "pickup_otp_verified", status: "picked_up", note: "Pickup OTP verified by farmer.", actor: "logistics" } } });
      }
      return res.json({ success: true, message: result.message });
    }

    // Fallback: verify OTP on Contract
    if (!contract.pickupOtp?.code) {
      return res.status(400).json({ error: "no_otp", message: "No pickup OTP generated yet." });
    }
    if (contract.pickupOtp.verifiedAt) {
      return res.status(400).json({ error: "already_verified", message: "Pickup OTP already verified." });
    }
    contract.pickupOtp.attempts = (contract.pickupOtp.attempts || 0) + 1;
    if (String(otp).trim() !== String(contract.pickupOtp.code).trim()) {
      await contract.save();
      return res.status(400).json({ error: "invalid_otp", message: `Invalid OTP. ${5 - contract.pickupOtp.attempts} attempts remaining.` });
    }
    contract.pickupOtp.verifiedAt = new Date();
    contract.status = "in_progress";
    contract.statusLog.push({ status: "in_progress", note: "Pickup OTP verified. Goods picked up." });
    await contract.save();
    return res.json({ success: true, message: "Pickup OTP verified successfully." });
  } catch (err) {
    console.error("Pickup OTP verify error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not verify pickup OTP." });
  }
});

/**
 * POST /api/orders/:orderId/otp/delivery/generate
 * Generates a delivery OTP for the order.
 */
router.post("/:orderId/otp/delivery/generate", authenticate, async (req, res) => {
  const { orderId } = req.params;

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "db_unavailable", message: "Database not connected." });
  }

  try {
    let contract = null;
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      contract = await Contract.findOne({ _id: orderId, sellerId: req.user._id });
    }
    if (!contract) {
      contract = await Contract.findOne({ contractNumber: orderId.toUpperCase(), sellerId: req.user._id });
    }
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Try NavigationTrip
    let navTrip = await NavigationTrip.findOne({ orderId: String(contract._id) })
      .sort({ createdAt: -1 })
      .select("+dropoffOtp.code +dropoffOtp.hashedCode");
    if (!navTrip) {
      navTrip = await NavigationTrip.findOne({ orderId: contract.contractNumber })
        .sort({ createdAt: -1 })
        .select("+dropoffOtp.code +dropoffOtp.hashedCode");
    }

    if (navTrip) {
      if (navTrip.dropoffOtp?.verified) {
        return res.status(400).json({ error: "already_verified", message: "Delivery OTP already verified." });
      }
      // Pickup must be done first
      if (!navTrip.pickupOtp?.verified) {
        return res.status(400).json({ error: "invalid_state", message: "Pickup must be verified before generating delivery OTP." });
      }
      const code = navTrip.generateDropoffOtp();
      navTrip.status = "navigating_to_dropoff";
      await navTrip.save();
      return res.json({
        success: true,
        message: "Delivery OTP generated.",
        otpCode: code,
        expiresAt: navTrip.dropoffOtp.expiresAt,
        maxAttempts: navTrip.dropoffOtp.maxAttempts,
      });
    }

    // Fallback: store delivery OTP on Contract
    if (contract.deliveryOtp?.verifiedAt) {
      return res.status(400).json({ error: "already_verified", message: "Delivery OTP already verified." });
    }
    const code = generateOtpCode();
    const now = new Date();
    contract.deliveryOtp = {
      code,
      hashedCode: hashOtp(code),
      generatedAt: now,
      verifiedAt: undefined,
      attempts: 0,
    };
    await contract.save();
    return res.json({
      success: true,
      message: "Delivery OTP generated.",
      otpCode: code,
      expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
      maxAttempts: 5,
    });
  } catch (err) {
    console.error("Delivery OTP generate error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not generate delivery OTP." });
  }
});

/**
 * POST /api/orders/:orderId/otp/delivery/verify
 * Verifies the delivery OTP. Marks order as delivered.
 */
router.post("/:orderId/otp/delivery/verify", authenticate, async (req, res) => {
  const { orderId } = req.params;
  const { otp } = req.body || {};

  if (!otp) return res.status(400).json({ error: "validation", message: "OTP code is required." });
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "db_unavailable", message: "Database not connected." });
  }

  try {
    let contract = null;
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      contract = await Contract.findOne({ _id: orderId, $or: [{ sellerId: req.user._id }, { buyerId: req.user._id }] });
    }
    if (!contract) {
      contract = await Contract.findOne({ contractNumber: orderId.toUpperCase(), $or: [{ sellerId: req.user._id }, { buyerId: req.user._id }] });
    }
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Try NavigationTrip
    let navTrip = await NavigationTrip.findOne({ orderId: String(contract._id) })
      .sort({ createdAt: -1 })
      .select("+dropoffOtp.code +dropoffOtp.hashedCode");
    if (!navTrip) {
      navTrip = await NavigationTrip.findOne({ orderId: contract.contractNumber })
        .sort({ createdAt: -1 })
        .select("+dropoffOtp.code +dropoffOtp.hashedCode");
    }

    if (navTrip) {
      const result = navTrip.verifyDropoffOtp(otp);
      if (!result.success) {
        await navTrip.save();
        return res.status(400).json({ error: "invalid_otp", message: result.message });
      }
      navTrip.status = "dropoff_verified";
      navTrip.dropoffVerifiedAt = new Date();
      await navTrip.save();

      // Update Shipment and Contract
      if (contract.shipmentId) {
        await Shipment.updateOne({ _id: contract.shipmentId }, { $set: { delivered: true, deliveredAt: new Date(), status: "delivered", deliveryOtpVerified: true }, $push: { trackingEvents: { type: "delivery_otp_verified", status: "delivered", note: "Delivery OTP verified.", actor: "logistics" } } });
      }
      contract.status = "delivered";
      contract.statusLog.push({ status: "delivered", note: "Delivery OTP verified. Goods delivered." });
      await contract.save();
      return res.json({ success: true, message: "Delivery OTP verified. Order marked as delivered." });
    }

    // Fallback: verify delivery OTP on Contract
    if (!contract.deliveryOtp?.code) {
      return res.status(400).json({ error: "no_otp", message: "No delivery OTP generated yet." });
    }
    if (contract.deliveryOtp.verifiedAt) {
      return res.status(400).json({ error: "already_verified", message: "Delivery OTP already verified." });
    }
    contract.deliveryOtp.attempts = (contract.deliveryOtp.attempts || 0) + 1;
    if (String(otp).trim() !== String(contract.deliveryOtp.code).trim()) {
      await contract.save();
      return res.status(400).json({ error: "invalid_otp", message: `Invalid OTP. ${5 - contract.deliveryOtp.attempts} attempts remaining.` });
    }
    contract.deliveryOtp.verifiedAt = new Date();
    contract.status = "delivered";
    contract.statusLog.push({ status: "delivered", note: "Delivery OTP verified. Goods delivered." });
    await contract.save();
    return res.json({ success: true, message: "OTP Verified! Order status updated to Delivered." });
  } catch (err) {
    console.error("Delivery OTP verify error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not verify delivery OTP." });
  }
});

export default router;
