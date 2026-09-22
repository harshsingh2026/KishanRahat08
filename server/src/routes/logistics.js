import { Router } from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import LogisticsFare from "../models/LogisticsFare.js";
import Shipment from "../models/Shipment.js";
import Order from "../models/Order.js";
import User from "../models/User.js";
import { getAllDevShipments, findDevShipmentById, findDevShipmentByOrderId, updateDevOrderStatus, findDevOrderById, createDevShipment, DEV_ORDERS } from "../models/DevOrderStore.js";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  DELIVERY_STATUSES,
  DELIVERY_STATE_MACHINE,
  DELIVERY_LEGACY_STATUS_MAP,
  isValidDeliveryTransition,
  normalizeDeliveryStatus,
} from "./orders.js";
import {
  notifyPickupCompleted,
  notifyInTransit,
  notifyDeliveryCompleted,
  notifyOrderStatusUpdate,
  notifyLogisticsAssigned,
  notifyPickupScheduled,
  notifyPickupOtpGenerated,
  dispatchNotification,
} from "../services/notificationService.js";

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

// Helper to resolve an order by ID or orderNumber
async function resolveOrder(orderId) {
  if (!orderId) return null;
  let order = null;
  if (mongoose.connection.readyState === 1) {
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      order = await Order.findById(orderId);
    }
    if (!order) {
      order = await Order.findOne({ orderNumber: String(orderId) });
    }
  }
  if (!order) {
    order = findDevOrderById(orderId);
    if (!order) {
      for (const o of DEV_ORDERS.values()) {
        if (
          o.orderNumber === String(orderId).toUpperCase() ||
          o.orderNumber === String(orderId) ||
          String(o.id) === String(orderId)
        ) {
          order = o;
          break;
        }
      }
    }
  }
  return order;
}

/**
 * POST /api/logistics/book
 * Book / arrange logistics for a confirmed order.
 * Captures orderId, produceId, bulkBuyerId, farmerId, pickup location, drop-off location,
 * quantity, unit, requested date, requested time slot, distance, calculated fare.
 * Initial status: LOGISTICS_REQUESTED.
 * Validates ownership, ensures real order, prevents duplicates.
 */
export async function handleLogisticsBooking(req, res) {
  const currentUserId = String(req.user._id || req.user.id);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const orderId = body.orderId || req.params.orderId;

  if (!orderId) {
    return res.status(400).json({ error: "validation", message: "orderId is required to arrange logistics." });
  }

  try {
    const order = await resolveOrder(orderId);
    if (!order) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const buyerId = String(order.bulkBuyerId?._id || order.bulkBuyerId || order.buyerId?._id || order.buyerId || "");
    if (buyerId !== currentUserId) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to book logistics for this order." });
    }

    // Verify order state is confirmed or payment completed
    const currentStatus = String(order.status || "").trim().toUpperCase();
    const confirmedStatuses = [
      "ORDER_CONFIRMED",
      "PAYMENT_PENDING",
      "PAYMENT_CONFIRMED",
      "CONFIRMED",
      "LOGISTICS_REQUESTED",
      "LOGISTICS_DECLINED",
    ];
    const isPaymentPaid = String(order.payment?.status || order.paymentStatus || "").toLowerCase() === "paid";

    if (!confirmedStatuses.includes(currentStatus) && !isPaymentPaid) {
      return res.status(400).json({
        error: "order_not_ready_for_logistics",
        message: `Logistics can only be booked for confirmed orders. Current order status: ${order.status}.`,
      });
    }

    // Prevent duplicate booking if currently active requested or confirmed
    const orderDeliveryStatus = String(order.deliveryStatus || "").toUpperCase();
    const orderLogisticsStatus = String(order.logisticsBooking?.status || "").toUpperCase();
    if (
      orderDeliveryStatus === "LOGISTICS_REQUESTED" ||
      orderDeliveryStatus === "LOGISTICS_CONFIRMED" ||
      (order.logisticsBooking?.bookingId && (orderLogisticsStatus === "LOGISTICS_REQUESTED" || orderLogisticsStatus === "LOGISTICS_CONFIRMED"))
    ) {
      return res.status(409).json({
        error: "duplicate_booking",
        message: "Logistics has already been requested or confirmed for this order.",
        bookingId: order.logisticsBooking?.bookingId || order.orderNumber,
        status: order.logisticsBooking?.status || "LOGISTICS_REQUESTED",
      });
    }

    // Check if an active shipment already exists in MongoDB
    if (mongoose.connection.readyState === 1 && order._id) {
      const existingShipment = await Shipment.findOne({
        $or: [{ orderId: order._id }, { orderNumber: order.orderNumber }],
        status: { $in: ["LOGISTICS_REQUESTED", "LOGISTICS_CONFIRMED", "logistics_requested", "logistics_confirmed"] },
      });
      if (existingShipment) {
        return res.status(409).json({
          error: "duplicate_booking",
          message: "Active logistics shipment already exists for this order.",
          bookingId: existingShipment.trackingNumber || existingShipment.id,
          status: existingShipment.status,
        });
      }
    }

    // Resolve booking payload details
    const pickupLocation = body.pickupLocation || order.pickupAddress || "Farmer Farm Location";
    const deliveryLocation = body.deliveryLocation || body.dropoffLocation || order.deliveryAddress || "Bulk Buyer Warehouse";
    const quantity = Number(body.quantity || order.quantity || order.items?.[0]?.quantity || 1);
    const unit = body.unit || order.unit || order.items?.[0]?.unit || "kg";
    const requestedTimeSlot = body.requestedTimeSlot || body.timeSlot || "Morning (08:00 - 12:00)";
    const requestedDateStr = body.requestedDate || body.scheduledDate;
    const requestedDateObj = requestedDateStr ? new Date(requestedDateStr) : new Date(Date.now() + 86400000);

    const distanceKm = Number(body.distanceKm || body.distance || 25);
    let fareData;
    try {
      fareData = calculateStandardFare({ distanceKm, weightKg: Math.max(1, quantity), baseFare: 150, fuelRatePerKm: 12 });
    } catch (_) {
      fareData = { distanceKm, standardFare: Math.round(150 + distanceKm * 12 + 200) };
    }
    const calculatedFare = Number(body.calculatedFare || body.fare || fareData.standardFare);

    let shipment = null;
    const now = new Date();

    if (mongoose.connection.readyState === 1) {
      const random = Math.random().toString(36).slice(2, 8).toUpperCase();
      const trackingNumber = `SH-${random}`;

      shipment = await Shipment.create({
        orderId: order._id,
        orderNumber: order.orderNumber || String(order._id),
        produceId: order.produceId || order.items?.[0]?.produceId || null,
        bulkBuyerId: order.bulkBuyerId || order.buyerId || currentUserId,
        buyerId: order.buyerId || order.bulkBuyerId || currentUserId,
        farmerId: order.farmerId || order.sellerId || null,
        sellerId: order.sellerId || order.farmerId || null,
        crop: order.crop || order.cropName || order.items?.[0]?.cropName || "Produce",
        cropName: order.cropName || order.crop || order.items?.[0]?.cropName || "Produce",
        quantity,
        unit,
        pickupLocation,
        pickupAddress: pickupLocation,
        deliveryLocation,
        deliveryAddress: deliveryLocation,
        pickupCoordinates: order.pickupCoordinates || [0, 0],
        deliveryCoordinates: order.deliveryCoordinates?.coordinates || [0, 0],
        scheduledPickupAt: requestedDateObj,
        requestedDate: requestedDateObj,
        requestedTimeSlot,
        distanceKm,
        calculatedFare,
        trackingNumber,
        status: "LOGISTICS_REQUESTED",
        deliveryStatus: "LOGISTICS_REQUESTED",
        trackingEvents: [
          {
            type: "status_transition",
            status: "LOGISTICS_REQUESTED",
            deliveryStatus: "LOGISTICS_REQUESTED",
            note: `Logistics arranged by Bulk Buyer for ${requestedDateObj.toISOString().slice(0, 10)} (${requestedTimeSlot}).`,
            actor: "buyer",
            at: now,
          },
        ],
      });

      // Update the real MongoDB Order
      order.deliveryStatus = "LOGISTICS_REQUESTED";
      order.status = "LOGISTICS_REQUESTED";
      order.shipmentId = shipment._id;
      order.pickupAddress = pickupLocation;
      order.deliveryAddress = deliveryLocation;
      order.requestedDate = requestedDateObj;
      order.requestedTimeSlot = requestedTimeSlot;
      order.distanceKm = distanceKm;
      order.calculatedFare = calculatedFare;
      order.deliveryFee = calculatedFare;
      order.logisticsBooking = {
        bookingId: shipment.trackingNumber,
        shipmentId: String(shipment._id),
        status: "LOGISTICS_REQUESTED",
        pickupLocation,
        deliveryLocation,
        requestedDate: requestedDateObj,
        requestedTimeSlot,
        distanceKm,
        calculatedFare,
        bookedAt: now,
      };
      if (!Array.isArray(order.statusLog)) order.statusLog = [];
      order.statusLog.push({
        status: "LOGISTICS_REQUESTED",
        deliveryStatus: "LOGISTICS_REQUESTED",
        note: `Logistics booking requested (Booking ID: ${shipment.trackingNumber}).`,
        actor: "buyer",
        at: now,
      });

      await order.save();
    } else {
      const random = Math.random().toString(36).slice(2, 8).toUpperCase();
      const trackingNumber = `SH-${random}`;
      shipment = createDevShipment({
        orderId: order.id || order._id,
        orderNumber: order.orderNumber,
        produceId: order.produceId,
        buyerId: currentUserId,
        sellerId: order.sellerId || order.farmerId,
        farmerId: order.farmerId || order.sellerId,
        bulkBuyerId: currentUserId,
        crop: order.crop || order.cropName,
        cropName: order.cropName || order.crop,
        quantity,
        unit,
        pickupLocation,
        deliveryLocation,
        pickupAddress: pickupLocation,
        deliveryAddress: deliveryLocation,
        trackingNumber,
        status: "LOGISTICS_REQUESTED",
        deliveryStatus: "LOGISTICS_REQUESTED",
        scheduledPickupAt: requestedDateObj,
        requestedDate: requestedDateObj,
        requestedTimeSlot,
        distanceKm,
        calculatedFare,
      });

      order.deliveryStatus = "LOGISTICS_REQUESTED";
      order.status = "LOGISTICS_REQUESTED";
      order.pickupAddress = pickupLocation;
      order.deliveryAddress = deliveryLocation;
      order.logisticsBooking = {
        bookingId: trackingNumber,
        shipmentId: shipment.id,
        status: "LOGISTICS_REQUESTED",
        pickupLocation,
        deliveryLocation,
        requestedDate: requestedDateObj,
        requestedTimeSlot,
        distanceKm,
        calculatedFare,
        bookedAt: now,
      };
    }

    const bookingId = shipment.trackingNumber || shipment.id || `SH-${Date.now()}`;

    return res.status(201).json({
      success: true,
      message: "Logistics booking requested successfully.",
      bookingId,
      shipmentId: bookingId,
      orderId: order.orderNumber || String(order._id || order.id),
      status: "LOGISTICS_REQUESTED",
      deliveryStatus: "LOGISTICS_REQUESTED",
      booking: {
        bookingId,
        orderId: order.orderNumber || String(order._id || order.id),
        produceId: String(order.produceId || ""),
        bulkBuyerId: currentUserId,
        farmerId: String(order.farmerId || order.sellerId || ""),
        pickupLocation,
        deliveryLocation,
        quantity,
        unit,
        requestedDate: requestedDateObj,
        requestedTimeSlot,
        distanceKm,
        calculatedFare,
        status: "LOGISTICS_REQUESTED",
      },
    });
  } catch (err) {
    console.error("Logistics booking error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Failed to book logistics." });
  }
}

router.post("/book", handleLogisticsBooking);
router.post("/orders/:orderId/book", handleLogisticsBooking);

/**
 * GET /api/logistics/requests
 * Load pending logistics booking requests (status: LOGISTICS_REQUESTED) from MongoDB.
 */
router.get("/requests", async (req, res) => {
  try {
    let requests = [];
    if (mongoose.connection.readyState === 1) {
      const dbShipments = await Shipment.find({
        $or: [
          { status: { $in: ["LOGISTICS_REQUESTED", "logistics_requested"] } },
          { deliveryStatus: { $in: ["LOGISTICS_REQUESTED", "logistics_requested"] } },
        ],
      })
        .populate("sellerId", "name mobile location")
        .populate("farmerId", "name mobile location")
        .populate("buyerId", "name mobile location wholesalerProfile")
        .populate("bulkBuyerId", "name mobile location wholesalerProfile")
        .populate("produceId", "cropName variety location locationName")
        .populate("orderId")
        .sort({ createdAt: -1 })
        .lean();

      requests = (dbShipments || []).map((s) => ({
        id: s.trackingNumber || String(s._id),
        shipmentId: s.trackingNumber || String(s._id),
        bookingId: s.trackingNumber || String(s._id),
        trackingNumber: s.trackingNumber || String(s._id),
        orderId: s.orderNumber || (s.orderId?.orderNumber || (s.orderId?._id ? String(s.orderId._id) : (s.orderId ? String(s.orderId) : ""))),
        orderNumber: s.orderNumber || s.orderId?.orderNumber || "",
        crop: s.crop || s.cropName || s.produceId?.cropName || "Produce",
        cropName: s.cropName || s.crop || s.produceId?.cropName || "Produce",
        variety: s.produceId?.variety || "",
        quantity: s.quantity || 1,
        unit: s.unit || "kg",
        pickupLocation: s.pickupLocation || s.pickupAddress || s.farmerId?.location || s.sellerId?.location || "",
        pickupAddress: s.pickupAddress || s.pickupLocation || "",
        deliveryLocation: s.deliveryLocation || s.deliveryAddress || s.buyerId?.location || s.bulkBuyerId?.location || "",
        deliveryAddress: s.deliveryAddress || s.deliveryLocation || "",
        requestedDate: s.requestedDate || s.scheduledPickupAt || null,
        requestedTimeSlot: s.requestedTimeSlot || "Morning (08:00 - 12:00)",
        distanceKm: s.distanceKm || 0,
        calculatedFare: s.calculatedFare || 0,
        status: s.status || "LOGISTICS_REQUESTED",
        deliveryStatus: s.deliveryStatus || "LOGISTICS_REQUESTED",
        buyer: s.bulkBuyerId || s.buyerId || null,
        farmer: s.farmerId || s.sellerId || null,
        requester: {
          name: s.bulkBuyerId?.name || s.buyerId?.name || "Bulk Buyer",
          businessName: s.bulkBuyerId?.wholesalerProfile?.businessName || s.buyerId?.wholesalerProfile?.businessName || "",
          mobile: s.bulkBuyerId?.mobile || s.buyerId?.mobile || "",
          location: s.bulkBuyerId?.location || s.buyerId?.location || "",
        },
        farmerInfo: {
          name: s.farmerId?.name || s.sellerId?.name || "Farmer",
          mobile: s.farmerId?.mobile || s.sellerId?.mobile || "",
          location: s.farmerId?.location || s.sellerId?.location || "",
        },
        createdAt: s.createdAt,
      }));
    }

    if (requests.length === 0) {
      requests = getAllDevShipments()
        .filter((s) => s.status === "LOGISTICS_REQUESTED" || s.deliveryStatus === "LOGISTICS_REQUESTED")
        .map((s) => ({
          ...s,
          id: s.trackingNumber || String(s.id || s._id),
          shipmentId: s.trackingNumber || String(s.id || s._id),
          bookingId: s.trackingNumber || String(s.id || s._id),
        }));
    }

    return res.json({ success: true, count: requests.length, requests });
  } catch (err) {
    console.error("Fetch logistics requests error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch logistics requests." });
  }
});

/**
 * POST /api/logistics/requests/:id/confirm
 * POST /api/logistics/shipments/:id/confirm
 * Logistics partner accepts/confirms an incoming logistics request.
 * Transitions: LOGISTICS_REQUESTED -> LOGISTICS_CONFIRMED.
 * Prevents duplicate confirmation or confirm after decline.
 */
async function handleConfirmLogisticsRequest(req, res) {
  const { id } = req.params;
  const currentUserId = String(req.user._id || req.user.id);
  const now = new Date();

  const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
  const isLogistics =
    userRoles.includes("logistics") ||
    userRoles.includes("admin") ||
    req.user.role === "logistics" ||
    req.user.primaryRole === "logistics" ||
    req.user.role === "admin";

  if (!isLogistics) {
    return res.status(403).json({ error: "forbidden", message: "Only authorized logistics partners can confirm requests." });
  }

  try {
    let shipment = null;
    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        shipment = await Shipment.findById(id);
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [
            { trackingNumber: id },
            { orderNumber: id },
            ...(mongoose.Types.ObjectId.isValid(id) ? [{ orderId: id }] : []),
          ],
        });
      }
    }
    if (!shipment) {
      shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
    }

    if (!shipment) {
      return res.status(404).json({ error: "not_found", message: "Logistics request not found." });
    }

    const currentStatus = String(shipment.status || shipment.deliveryStatus || "").toUpperCase();

    if (currentStatus === "LOGISTICS_CONFIRMED" || currentStatus === "ASSIGNED" || currentStatus === "CONFIRMED") {
      return res.status(409).json({
        error: "duplicate_action",
        message: "Logistics request is already confirmed. Duplicate action prevented.",
      });
    }

    if (currentStatus === "LOGISTICS_DECLINED" || currentStatus === "CANCELLED") {
      return res.status(400).json({
        error: "invalid_status",
        message: "Cannot confirm a declined logistics request.",
      });
    }

    if (currentStatus !== "LOGISTICS_REQUESTED") {
      return res.status(400).json({
        error: "invalid_status",
        message: `Cannot confirm request in status: ${currentStatus}. Must be LOGISTICS_REQUESTED.`,
      });
    }

    const driverName = req.user.name || "Logistics Partner";
    const vehicleNumber = req.user.vehicleNumber || req.user.logisticsProfile?.vehicleNumber || "MH-12-TR-9988";

    // Update MongoDB Shipment
    if (mongoose.connection.readyState === 1 && shipment.save) {
      shipment.status = "LOGISTICS_CONFIRMED";
      shipment.deliveryStatus = "LOGISTICS_CONFIRMED";
      shipment.logisticsPartnerId = req.user._id;
      shipment.driverName = driverName;
      shipment.vehicleNumber = vehicleNumber;
      if (!Array.isArray(shipment.trackingEvents)) shipment.trackingEvents = [];
      shipment.trackingEvents.push({
        type: "status_transition",
        status: "LOGISTICS_CONFIRMED",
        deliveryStatus: "LOGISTICS_CONFIRMED",
        note: `Logistics request confirmed by partner ${driverName} (${vehicleNumber}).`,
        actor: "logistics",
        at: now,
      });
      await shipment.save();

      // Update linked MongoDB Order
      if (shipment.orderId) {
        await Order.findByIdAndUpdate(shipment.orderId, {
          deliveryStatus: "LOGISTICS_CONFIRMED",
          status: "LOGISTICS_CONFIRMED",
          "logisticsBooking.status": "LOGISTICS_CONFIRMED",
          $push: {
            statusLog: {
              status: "LOGISTICS_CONFIRMED",
              deliveryStatus: "LOGISTICS_CONFIRMED",
              note: `Logistics request confirmed by partner ${driverName} (${vehicleNumber}).`,
              actor: "logistics",
              at: now,
            },
          },
        });
      }
    } else {
      shipment.status = "LOGISTICS_CONFIRMED";
      shipment.deliveryStatus = "LOGISTICS_CONFIRMED";
      shipment.driverName = driverName;
      shipment.vehicleNumber = vehicleNumber;
      const orderToUpdate = findDevOrderById(shipment.orderId);
      if (orderToUpdate) {
        orderToUpdate.status = "LOGISTICS_CONFIRMED";
        orderToUpdate.deliveryStatus = "LOGISTICS_CONFIRMED";
        if (orderToUpdate.logisticsBooking) orderToUpdate.logisticsBooking.status = "LOGISTICS_CONFIRMED";
      }
    }

    const trackingNumber = shipment.trackingNumber || shipment.id || id;

    // Dispatch notification
    const buyerId = shipment.bulkBuyerId || shipment.buyerId;
    if (buyerId) {
      notifyOrderStatusUpdate({
        buyerId,
        orderId: shipment.orderNumber || trackingNumber,
        status: "LOGISTICS_CONFIRMED",
        note: `Logistics partner ${driverName} confirmed your pickup booking for ${shipment.crop || 'produce'}.`,
      }).catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: "Logistics request confirmed successfully.",
      bookingId: trackingNumber,
      status: "LOGISTICS_CONFIRMED",
      deliveryStatus: "LOGISTICS_CONFIRMED",
      shipment,
    });
  } catch (err) {
    console.error("Confirm logistics request error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not confirm logistics request." });
  }
}

/**
 * POST /api/logistics/requests/:id/decline
 * POST /api/logistics/shipments/:id/decline
 * Logistics partner declines an incoming logistics request.
 * Transitions: LOGISTICS_REQUESTED -> LOGISTICS_DECLINED.
 * Prevents duplicate decline or decline after confirm.
 */
async function handleDeclineLogisticsRequest(req, res) {
  const { id } = req.params;
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const reason = body.reason?.trim() || "Vehicle capacity unavailable for requested slot.";
  const now = new Date();

  const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
  const isLogistics =
    userRoles.includes("logistics") ||
    userRoles.includes("admin") ||
    req.user.role === "logistics" ||
    req.user.primaryRole === "logistics" ||
    req.user.role === "admin";

  if (!isLogistics) {
    return res.status(403).json({ error: "forbidden", message: "Only authorized logistics partners can decline requests." });
  }

  try {
    let shipment = null;
    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        shipment = await Shipment.findById(id);
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [{ trackingNumber: id }, { orderNumber: id }],
        });
      }
    }
    if (!shipment) {
      shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
    }

    if (!shipment) {
      return res.status(404).json({ error: "not_found", message: "Logistics request not found." });
    }

    const currentStatus = String(shipment.status || shipment.deliveryStatus || "").toUpperCase();

    if (currentStatus === "LOGISTICS_DECLINED" || currentStatus === "CANCELLED") {
      return res.status(409).json({
        error: "duplicate_action",
        message: "Logistics request is already declined. Duplicate action prevented.",
      });
    }

    if (currentStatus === "LOGISTICS_CONFIRMED" || currentStatus === "ASSIGNED" || currentStatus === "CONFIRMED") {
      return res.status(400).json({
        error: "invalid_status",
        message: "Cannot decline an already confirmed logistics request.",
      });
    }

    if (currentStatus !== "LOGISTICS_REQUESTED") {
      return res.status(400).json({
        error: "invalid_status",
        message: `Cannot decline request in status: ${currentStatus}. Must be LOGISTICS_REQUESTED.`,
      });
    }

    // Update MongoDB Shipment
    if (mongoose.connection.readyState === 1 && shipment.save) {
      shipment.status = "LOGISTICS_DECLINED";
      shipment.deliveryStatus = "LOGISTICS_DECLINED";
      shipment.declineReason = reason;
      if (!Array.isArray(shipment.trackingEvents)) shipment.trackingEvents = [];
      shipment.trackingEvents.push({
        type: "status_transition",
        status: "LOGISTICS_DECLINED",
        deliveryStatus: "LOGISTICS_DECLINED",
        note: `Logistics request declined. Reason: ${reason}`,
        actor: "logistics",
        at: now,
      });
      await shipment.save();

      // Update linked MongoDB Order
      const updateData = {
        deliveryStatus: "LOGISTICS_DECLINED",
        status: "LOGISTICS_DECLINED",
        "logisticsBooking.status": "LOGISTICS_DECLINED",
        "logisticsBooking.declineReason": reason,
        $push: {
          statusLog: {
            status: "LOGISTICS_DECLINED",
            deliveryStatus: "LOGISTICS_DECLINED",
            note: `Logistics request declined. Reason: ${reason}`,
            actor: "logistics",
            at: now,
          },
        },
      };

      if (shipment.orderId && mongoose.Types.ObjectId.isValid(shipment.orderId)) {
        await Order.findByIdAndUpdate(shipment.orderId, updateData);
      }
      if (shipment.orderNumber) {
        await Order.findOneAndUpdate({ orderNumber: shipment.orderNumber }, updateData);
      }
    } else {
      shipment.status = "LOGISTICS_DECLINED";
      shipment.deliveryStatus = "LOGISTICS_DECLINED";
      shipment.declineReason = reason;
      const orderToUpdate = findDevOrderById(shipment.orderId);
      if (orderToUpdate) {
        orderToUpdate.status = "LOGISTICS_DECLINED";
        orderToUpdate.deliveryStatus = "LOGISTICS_DECLINED";
        if (orderToUpdate.logisticsBooking) {
          orderToUpdate.logisticsBooking.status = "LOGISTICS_DECLINED";
          orderToUpdate.logisticsBooking.declineReason = reason;
        }
      }
    }

    const trackingNumber = shipment.trackingNumber || shipment.id || id;

    // Dispatch notification
    const buyerId = shipment.bulkBuyerId || shipment.buyerId;
    if (buyerId) {
      notifyOrderStatusUpdate({
        buyerId,
        orderId: shipment.orderNumber || trackingNumber,
        status: "LOGISTICS_DECLINED",
        note: `Logistics request for ${shipment.crop || 'produce'} was declined. Reason: ${reason}`,
      }).catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: "Logistics request declined.",
      bookingId: trackingNumber,
      status: "LOGISTICS_DECLINED",
      deliveryStatus: "LOGISTICS_DECLINED",
      reason,
      shipment,
    });
  } catch (err) {
    console.error("Decline logistics request error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not decline logistics request." });
  }
}

router.post("/requests/:id/confirm", handleConfirmLogisticsRequest);
router.post("/requests/:id/decline", handleDeclineLogisticsRequest);
router.post("/shipments/:id/confirm", handleConfirmLogisticsRequest);
router.post("/shipments/:id/decline", handleDeclineLogisticsRequest);
router.post("/bookings/:id/confirm", handleConfirmLogisticsRequest);
router.post("/bookings/:id/decline", handleDeclineLogisticsRequest);

/**
 * GET /api/logistics/confirmed
 * Load confirmed and assigned deliveries (status: LOGISTICS_CONFIRMED, ASSIGNED) from MongoDB.
 */
router.get("/confirmed", async (req, res) => {
  try {
    let deliveries = [];
    if (mongoose.connection.readyState === 1) {
      const dbShipments = await Shipment.find({
        $or: [
          { status: { $in: ["LOGISTICS_CONFIRMED", "logistics_confirmed", "ASSIGNED", "assigned", "scheduled", "at_pickup", "in_transit"] } },
          { deliveryStatus: { $in: ["LOGISTICS_CONFIRMED", "ASSIGNED", "EN_ROUTE_TO_PICKUP", "ARRIVED_PICKUP", "PICKED_UP", "IN_TRANSIT"] } },
        ],
      })
        .populate("sellerId", "name mobile location")
        .populate("farmerId", "name mobile location")
        .populate("buyerId", "name mobile location wholesalerProfile")
        .populate("bulkBuyerId", "name mobile location wholesalerProfile")
        .populate("logisticsPartnerId", "name mobile location vehicleNumber vehicleType")
        .populate("produceId", "cropName variety location locationName")
        .populate("orderId")
        .sort({ createdAt: -1 })
        .lean();

      deliveries = (dbShipments || []).map((s) => ({
        id: s.trackingNumber || String(s._id),
        shipmentId: s.trackingNumber || String(s._id),
        bookingId: s.trackingNumber || String(s._id),
        trackingNumber: s.trackingNumber || String(s._id),
        orderId: s.orderNumber || (s.orderId?.orderNumber || (s.orderId?._id ? String(s.orderId._id) : (s.orderId ? String(s.orderId) : ""))),
        orderNumber: s.orderNumber || s.orderId?.orderNumber || "",
        crop: s.crop || s.cropName || s.produceId?.cropName || "Produce",
        cropName: s.cropName || s.crop || s.produceId?.cropName || "Produce",
        variety: s.produceId?.variety || "",
        quantity: s.quantity || 1,
        unit: s.unit || "kg",
        pickupLocation: s.pickupLocation || s.pickupAddress || s.farmerId?.location || s.sellerId?.location || "",
        pickupAddress: s.pickupAddress || s.pickupLocation || "",
        pickupCoordinates: s.pickupCoordinates || [0, 0],
        deliveryLocation: s.deliveryLocation || s.deliveryAddress || s.buyerId?.location || s.bulkBuyerId?.location || "",
        deliveryAddress: s.deliveryAddress || s.deliveryLocation || "",
        deliveryCoordinates: s.deliveryCoordinates || [0, 0],
        requestedDate: s.requestedDate || s.scheduledPickupAt || null,
        requestedTimeSlot: s.requestedTimeSlot || "Morning (08:00 - 12:00)",
        distanceKm: s.distanceKm || 0,
        calculatedFare: s.calculatedFare || 0,
        status: s.status || "LOGISTICS_CONFIRMED",
        deliveryStatus: s.deliveryStatus || "LOGISTICS_CONFIRMED",
        driverName: s.driverName || s.logisticsPartnerId?.name || "Assigned Driver",
        vehicleNumber: s.vehicleNumber || s.logisticsPartnerId?.vehicleNumber || "Assigned Vehicle",
        logisticsPartnerId: s.logisticsPartnerId?._id ? String(s.logisticsPartnerId._id) : (s.logisticsPartnerId ? String(s.logisticsPartnerId) : null),
        logisticsPartner: s.logisticsPartnerId || null,
        buyer: s.bulkBuyerId || s.buyerId || null,
        farmer: s.farmerId || s.sellerId || null,
        requester: {
          name: s.bulkBuyerId?.name || s.buyerId?.name || "Bulk Buyer",
          businessName: s.bulkBuyerId?.wholesalerProfile?.businessName || s.buyerId?.wholesalerProfile?.businessName || "",
          mobile: s.bulkBuyerId?.mobile || s.buyerId?.mobile || "",
          location: s.bulkBuyerId?.location || s.buyerId?.location || "",
        },
        farmerInfo: {
          name: s.farmerId?.name || s.sellerId?.name || "Farmer",
          mobile: s.farmerId?.mobile || s.sellerId?.mobile || "",
          location: s.farmerId?.location || s.sellerId?.location || "",
        },
        createdAt: s.createdAt,
      }));
    }

    if (deliveries.length === 0) {
      deliveries = getAllDevShipments()
        .filter((s) => s.status === "LOGISTICS_CONFIRMED" || s.status === "assigned" || s.deliveryStatus === "LOGISTICS_CONFIRMED" || s.deliveryStatus === "ASSIGNED")
        .map((s) => ({
          ...s,
          id: s.trackingNumber || String(s.id || s._id),
          shipmentId: s.trackingNumber || String(s.id || s._id),
          bookingId: s.trackingNumber || String(s.id || s._id),
        }));
    }

    return res.json({ success: true, count: deliveries.length, deliveries });
  } catch (err) {
    console.error("Fetch confirmed deliveries error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch confirmed deliveries." });
  }
});

/**
 * GET /api/logistics/drivers
 * Retrieve real registered logistics drivers/vehicles from MongoDB.
 */
router.get("/drivers", async (req, res) => {
  try {
    let drivers = [];
    if (mongoose.connection.readyState === 1) {
      const dbUsers = await User.find({
        $or: [
          { role: "logistics" },
          { roles: "logistics" },
          { primaryRole: "logistics" },
        ],
      })
        .select("_id name mobile location vehicleNumber vehicleType logisticsProfile")
        .lean();

      drivers = (dbUsers || []).map((u) => ({
        id: String(u._id),
        _id: String(u._id),
        name: u.name || "Logistics Driver",
        mobile: u.mobile || "",
        vehicleNumber: u.vehicleNumber || u.logisticsProfile?.vehicleNumber || "MH-12-TR-9988",
        vehicleType: u.vehicleType || u.logisticsProfile?.vehicleType || "truck",
        location: u.location || "Transport Hub",
      }));
    }

    if (drivers.length === 0) {
      const me = req.user;
      drivers = [
        {
          id: String(me._id || me.id),
          _id: String(me._id || me.id),
          name: me.name || "Logistics Driver",
          mobile: me.mobile || "",
          vehicleNumber: me.vehicleNumber || me.logisticsProfile?.vehicleNumber || "MH-12-TR-9988",
          vehicleType: me.vehicleType || me.logisticsProfile?.vehicleType || "truck",
          location: me.location || "Transport Hub",
        },
      ];
    }

    return res.json({ success: true, count: drivers.length, drivers });
  } catch (err) {
    console.error("Fetch drivers error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch drivers." });
  }
});

/**
 * POST /api/logistics/shipments/:id/assign
 * POST /api/logistics/requests/:id/assign
 * Assigns delivery vehicle & driver to a confirmed logistics shipment.
 * Transitions: LOGISTICS_CONFIRMED -> ASSIGNED.
 */
async function handleAssignLogisticsDelivery(req, res) {
  const { id } = req.params;
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const currentUserId = String(req.user._id || req.user.id);
  const now = new Date();

  const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
  const isLogistics =
    userRoles.includes("logistics") ||
    userRoles.includes("admin") ||
    req.user.role === "logistics" ||
    req.user.primaryRole === "logistics" ||
    req.user.role === "admin";

  if (!isLogistics) {
    return res.status(403).json({ error: "forbidden", message: "Only authorized logistics partners can assign delivery." });
  }

  try {
    let shipment = null;
    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        shipment = await Shipment.findById(id);
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [
            { trackingNumber: id },
            { orderNumber: id },
            ...(mongoose.Types.ObjectId.isValid(id) ? [{ orderId: id }] : []),
          ],
        });
      }
    }
    if (!shipment) {
      shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
    }

    if (!shipment) {
      return res.status(404).json({ error: "not_found", message: "Logistics shipment not found." });
    }

    const currentStatus = String(shipment.status || shipment.deliveryStatus || "").toUpperCase();

    if (currentStatus === "LOGISTICS_REQUESTED") {
      return res.status(400).json({
        error: "invalid_status",
        message: "Logistics request must be confirmed before assigning delivery.",
      });
    }

    if (currentStatus === "LOGISTICS_DECLINED" || currentStatus === "CANCELLED") {
      return res.status(400).json({
        error: "invalid_status",
        message: "Cannot assign delivery to a declined or cancelled request.",
      });
    }

    // Resolve assigned driver and vehicle from real records
    let driverUser = null;
    if (body.driverId && mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(body.driverId)) {
      driverUser = await User.findById(body.driverId);
    }
    if (!driverUser) {
      driverUser = req.user;
    }

    const assignedDriverId = driverUser._id || req.user._id;
    const assignedDriverName = body.driverName || driverUser.name || req.user.name || "Logistics Driver";
    const assignedVehicleNumber = body.vehicleNumber || driverUser.vehicleNumber || driverUser.logisticsProfile?.vehicleNumber || req.user.vehicleNumber || req.user.logisticsProfile?.vehicleNumber || "MH-12-TR-9988";

    // Update MongoDB Shipment
    if (mongoose.connection.readyState === 1 && shipment.save) {
      shipment.status = "assigned";
      shipment.deliveryStatus = "ASSIGNED";
      shipment.logisticsPartnerId = assignedDriverId;
      shipment.driverName = assignedDriverName;
      shipment.vehicleNumber = assignedVehicleNumber;
      if (!Array.isArray(shipment.trackingEvents)) shipment.trackingEvents = [];
      shipment.trackingEvents.push({
        type: "assigned",
        status: "assigned",
        deliveryStatus: "ASSIGNED",
        note: `Delivery assigned to driver ${assignedDriverName} (${assignedVehicleNumber}).`,
        actor: "logistics",
        at: now,
      });
      await shipment.save();

      // Update linked MongoDB Order
      const updateData = {
        status: "assigned",
        deliveryStatus: "ASSIGNED",
        "logisticsBooking.status": "ASSIGNED",
        "logisticsBooking.driverName": assignedDriverName,
        "logisticsBooking.vehicleNumber": assignedVehicleNumber,
        $push: {
          statusLog: {
            status: "assigned",
            deliveryStatus: "ASSIGNED",
            note: `Delivery assigned to driver ${assignedDriverName} (${assignedVehicleNumber}).`,
            actor: "logistics",
            at: now,
          },
        },
      };

      if (shipment.orderId && mongoose.Types.ObjectId.isValid(shipment.orderId)) {
        await Order.findByIdAndUpdate(shipment.orderId, updateData);
      }
      if (shipment.orderNumber) {
        await Order.findOneAndUpdate({ orderNumber: shipment.orderNumber }, updateData);
      }
    } else {
      shipment.status = "assigned";
      shipment.deliveryStatus = "ASSIGNED";
      shipment.driverName = assignedDriverName;
      shipment.vehicleNumber = assignedVehicleNumber;
      const orderToUpdate = findDevOrderById(shipment.orderId);
      if (orderToUpdate) {
        orderToUpdate.status = "assigned";
        orderToUpdate.deliveryStatus = "ASSIGNED";
        if (orderToUpdate.logisticsBooking) {
          orderToUpdate.logisticsBooking.status = "ASSIGNED";
          orderToUpdate.logisticsBooking.driverName = assignedDriverName;
          orderToUpdate.logisticsBooking.vehicleNumber = assignedVehicleNumber;
        }
      }
    }

    const trackingNumber = shipment.trackingNumber || shipment.id || id;

    // Send notifications to Bulk Buyer and Farmer
    const buyerId = shipment.bulkBuyerId || shipment.buyerId;
    if (buyerId) {
      notifyOrderStatusUpdate({
        buyerId,
        orderId: shipment.orderNumber || trackingNumber,
        orderNumber: shipment.orderNumber || trackingNumber,
        status: "ASSIGNED",
        deliveryStatus: "ASSIGNED",
        note: `Driver ${assignedDriverName} (${assignedVehicleNumber}) has been assigned to transport your order.`,
      }).catch(() => {});
    }

    const farmerId = shipment.farmerId || shipment.sellerId;
    if (farmerId) {
      notifyLogisticsAssigned({
        farmerId,
        orderId: shipment.orderNumber || trackingNumber,
        trackingNumber,
        partnerName: assignedDriverName,
        pickupAddress: shipment.pickupAddress || shipment.pickupLocation || "",
      }).catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: "Delivery assigned successfully.",
      bookingId: trackingNumber,
      status: "ASSIGNED",
      deliveryStatus: "ASSIGNED",
      driverName: assignedDriverName,
      vehicleNumber: assignedVehicleNumber,
      shipment,
    });
  } catch (err) {
    console.error("Assign logistics delivery error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not assign logistics delivery." });
  }
}

router.post("/requests/:id/assign", handleAssignLogisticsDelivery);
router.post("/shipments/:id/assign", handleAssignLogisticsDelivery);
router.post("/bookings/:id/assign", handleAssignLogisticsDelivery);

/**
 * POST /api/logistics/shipments/:id/schedule-pickup
 * POST /api/logistics/requests/:id/schedule-pickup
 * POST /api/logistics/schedule-pickup
 * Schedules pickup date, time slot, and location for an assigned logistics delivery.
 * Transitions: ASSIGNED (or LOGISTICS_CONFIRMED) -> PICKUP_SCHEDULED.
 */
export async function handleSchedulePickup(req, res) {
  const paramId = req.params?.id;
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const targetId = paramId || body.shipmentId || body.bookingId || body.orderId || body.logisticsBookingId;

  if (!targetId) {
    return res.status(400).json({ error: "validation", message: "Shipment / Booking ID or Order ID is required." });
  }

  const currentUserId = String(req.user._id || req.user.id);
  const now = new Date();

  // Validate date & time slot
  const rawDate = body.date || body.scheduledDate || body.pickupDate || body.requestedDate;
  const rawTimeSlot = body.timeSlot || body.requestedTimeSlot || body.slot;

  if (!rawDate) {
    return res.status(400).json({ error: "validation", message: "A valid pickup date is required." });
  }

  const parsedDate = new Date(rawDate);
  if (isNaN(parsedDate.getTime())) {
    return res.status(400).json({ error: "validation", message: "Invalid date format provided for pickup date." });
  }

  // Check if date is in past (before today at 00:00:00)
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  if (parsedDate < todayStart) {
    return res.status(400).json({ error: "validation", message: "Pickup date cannot be in the past." });
  }

  if (!rawTimeSlot || typeof rawTimeSlot !== "string" || !rawTimeSlot.trim()) {
    return res.status(400).json({ error: "validation", message: "A valid pickup time slot is required." });
  }
  const timeSlot = rawTimeSlot.trim();

  try {
    let shipment = null;
    let order = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(targetId)) {
        shipment = await Shipment.findById(targetId);
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [{ trackingNumber: targetId }, { orderNumber: targetId }],
        });
      }
      if (shipment?.orderId && mongoose.Types.ObjectId.isValid(shipment.orderId)) {
        order = await Order.findById(shipment.orderId);
      } else if (shipment?.orderNumber) {
        order = await Order.findOne({ orderNumber: shipment.orderNumber });
      }
      if (!shipment) {
        if (mongoose.Types.ObjectId.isValid(targetId)) {
          order = await Order.findById(targetId);
        }
        if (!order) {
          order = await Order.findOne({ orderNumber: targetId });
        }
        if (order) {
          if (order.shipmentId && mongoose.Types.ObjectId.isValid(order.shipmentId)) {
            shipment = await Shipment.findById(order.shipmentId);
          }
          if (!shipment) {
            shipment = await Shipment.findOne({
              $or: [{ orderId: order._id }, { orderNumber: order.orderNumber }, { trackingNumber: order.logisticsBooking?.bookingId }],
            });
          }
        }
      }
    }

    if (!shipment) {
      shipment = findDevShipmentById(targetId) || findDevShipmentByOrderId(targetId);
    }
    if (!order && shipment?.orderId) {
      order = findDevOrderById(shipment.orderId);
    }

    if (!shipment && !order) {
      return res.status(404).json({ error: "not_found", message: "Shipment or Order record not found." });
    }

    // Authorization & Ownership check:
    // Only assigned logistics driver/partner, buyer, farmer, or admin associated with this shipment/order can schedule.
    const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
    const isAdmin = userRoles.includes("admin") || req.user.role === "admin";

    const sPartnerId = shipment?.logisticsPartnerId ? String(shipment.logisticsPartnerId._id || shipment.logisticsPartnerId) : null;
    const sBuyerId = shipment?.bulkBuyerId ? String(shipment.bulkBuyerId._id || shipment.bulkBuyerId) : (shipment?.buyerId ? String(shipment.buyerId._id || shipment.buyerId) : null);
    const sFarmerId = shipment?.farmerId ? String(shipment.farmerId._id || shipment.farmerId) : (shipment?.sellerId ? String(shipment.sellerId._id || shipment.sellerId) : null);

    const oBuyerId = order?.bulkBuyerId ? String(order.bulkBuyerId._id || order.bulkBuyerId) : (order?.buyerId ? String(order.buyerId._id || order.buyerId) : null);
    const oFarmerId = order?.farmerId ? String(order.farmerId._id || order.farmerId) : (order?.sellerId ? String(order.sellerId._id || order.sellerId) : null);

    const isAuthorized =
      isAdmin ||
      (userRoles.includes("logistics") || req.user.role === "logistics") ||
      currentUserId === sPartnerId ||
      currentUserId === sBuyerId ||
      currentUserId === sFarmerId ||
      currentUserId === oBuyerId ||
      currentUserId === oFarmerId;

    if (!isAuthorized) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to schedule pickup for this order/shipment." });
    }

    // Status check
    const currentStatus = String(shipment?.deliveryStatus || shipment?.status || order?.deliveryStatus || order?.status || "").toUpperCase();

    if (["PICKED_UP", "IN_TRANSIT", "DELIVERED", "COMPLETED", "CANCELLED", "LOGISTICS_DECLINED"].includes(currentStatus)) {
      return res.status(400).json({
        error: "invalid_status",
        message: `Cannot schedule pickup for shipment with current status ${currentStatus}.`,
      });
    }

    if (currentStatus === "LOGISTICS_REQUESTED") {
      return res.status(400).json({
        error: "invalid_status",
        message: "Logistics request must be confirmed or assigned before scheduling pickup.",
      });
    }

    // Duplicate prevention:
    // If already PICKUP_SCHEDULED with identical date (YYYY-MM-DD) and identical timeSlot
    const existingDateStr = shipment?.scheduledPickupAt ? new Date(shipment.scheduledPickupAt).toISOString().slice(0, 10) : (shipment?.requestedDate ? new Date(shipment.requestedDate).toISOString().slice(0, 10) : "");
    const existingSlot = shipment?.pickupTimeSlot || shipment?.requestedTimeSlot || "";
    const newDateStr = parsedDate.toISOString().slice(0, 10);

    if (
      (currentStatus === "PICKUP_SCHEDULED" || currentStatus === "SCHEDULED") &&
      existingDateStr === newDateStr &&
      existingSlot.toLowerCase() === timeSlot.toLowerCase()
    ) {
      return res.status(409).json({
        error: "already_scheduled",
        message: `Pickup is already scheduled for ${newDateStr} (${timeSlot}). Duplicate scheduling prevented.`,
      });
    }

    const pickupLocation = body.pickupLocation || shipment?.pickupLocation || shipment?.pickupAddress || order?.pickupAddress || order?.pickupLocation || "Farmer Farm Location";
    const trackingNumber = shipment?.trackingNumber || shipment?.id || targetId;
    const orderNumber = order?.orderNumber || shipment?.orderNumber || targetId;

    const farmerId = shipment?.farmerId || shipment?.sellerId || order?.farmerId || order?.sellerId;
    const bulkBuyerId = shipment?.bulkBuyerId || shipment?.buyerId || order?.bulkBuyerId || order?.buyerId;
    const logisticsId = shipment?.logisticsPartnerId || req.user._id || req.user.id;

    // Update MongoDB Shipment
    if (mongoose.connection.readyState === 1 && shipment?.save) {
      shipment.status = "scheduled";
      shipment.deliveryStatus = "PICKUP_SCHEDULED";
      shipment.scheduledPickupAt = parsedDate;
      shipment.requestedDate = parsedDate;
      shipment.requestedTimeSlot = timeSlot;
      shipment.pickupLocation = pickupLocation;
      shipment.pickupAddress = pickupLocation;
      if (!Array.isArray(shipment.trackingEvents)) shipment.trackingEvents = [];
      shipment.trackingEvents.push({
        type: "scheduled",
        status: "scheduled",
        deliveryStatus: "PICKUP_SCHEDULED",
        note: `Pickup scheduled for ${parsedDate.toLocaleDateString("en-IN")} (${timeSlot}) at ${pickupLocation}.`,
        actor: req.user.role || "logistics",
        at: now,
      });
      await shipment.save();

      // Update linked MongoDB Order
      const orderUpdateData = {
        deliveryStatus: "PICKUP_SCHEDULED",
        "logisticsBooking.status": "PICKUP_SCHEDULED",
        "logisticsBooking.scheduledPickupAt": parsedDate,
        "logisticsBooking.requestedDate": parsedDate,
        "logisticsBooking.requestedTimeSlot": timeSlot,
        "logisticsBooking.pickupTimeSlot": timeSlot,
        "logisticsBooking.pickupLocation": pickupLocation,
        $push: {
          statusLog: {
            status: "scheduled",
            deliveryStatus: "PICKUP_SCHEDULED",
            note: `Pickup scheduled for ${parsedDate.toLocaleDateString("en-IN")} (${timeSlot}) at ${pickupLocation}.`,
            actor: req.user.role || "logistics",
            at: now,
          },
        },
      };

      if (shipment.orderId && mongoose.Types.ObjectId.isValid(shipment.orderId)) {
        await Order.findByIdAndUpdate(shipment.orderId, orderUpdateData);
      }
      if (orderNumber) {
        await Order.findOneAndUpdate({ orderNumber }, orderUpdateData);
      }
    } else {
      if (shipment) {
        shipment.status = "scheduled";
        shipment.deliveryStatus = "PICKUP_SCHEDULED";
        shipment.scheduledPickupAt = parsedDate;
        shipment.requestedDate = parsedDate;
        shipment.requestedTimeSlot = timeSlot;
        shipment.pickupLocation = pickupLocation;
      }
      const orderToUpdate = order || findDevOrderById(shipment?.orderId);
      if (orderToUpdate) {
        orderToUpdate.deliveryStatus = "PICKUP_SCHEDULED";
        if (orderToUpdate.logisticsBooking) {
          orderToUpdate.logisticsBooking.status = "PICKUP_SCHEDULED";
          orderToUpdate.logisticsBooking.scheduledPickupAt = parsedDate;
          orderToUpdate.logisticsBooking.requestedDate = parsedDate;
          orderToUpdate.logisticsBooking.requestedTimeSlot = timeSlot;
          orderToUpdate.logisticsBooking.pickupTimeSlot = timeSlot;
          orderToUpdate.logisticsBooking.pickupLocation = pickupLocation;
        }
      }
    }

    // Dispatch Notifications to all 3 roles using existing notification architecture
    await notifyPickupScheduled({
      farmerId,
      buyerId: bulkBuyerId,
      bulkBuyerId,
      logisticsId,
      orderId: orderNumber,
      orderNumber,
      bookingId: trackingNumber,
      trackingNumber,
      pickupLocation,
      scheduledDate: parsedDate,
      timeSlot,
    }).catch((err) => console.warn("Pickup notification dispatch error:", err.message));

    return res.status(200).json({
      success: true,
      message: "Pickup scheduled successfully.",
      status: "PICKUP_SCHEDULED",
      deliveryStatus: "PICKUP_SCHEDULED",
      scheduledPickupAt: parsedDate,
      requestedDate: parsedDate,
      requestedTimeSlot: timeSlot,
      pickupLocation,
      orderId: orderNumber,
      bookingId: trackingNumber,
      farmerId: farmerId ? String(farmerId._id || farmerId) : null,
      bulkBuyerId: bulkBuyerId ? String(bulkBuyerId._id || bulkBuyerId) : null,
      logisticsId: logisticsId ? String(logisticsId._id || logisticsId) : null,
      shipment,
    });
  } catch (err) {
    console.error("Schedule pickup error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not schedule pickup." });
  }
}

router.post("/requests/:id/schedule-pickup", handleSchedulePickup);
router.post("/shipments/:id/schedule-pickup", handleSchedulePickup);
router.post("/bookings/:id/schedule-pickup", handleSchedulePickup);
router.post("/schedule-pickup", handleSchedulePickup);

/**
 * GET /api/logistics/shipments
 * Load active/pending/completed shipments from MongoDB for logistics partners.
 * Supports query params: tab (active|completed|all), page, limit.
 */
router.get("/shipments", async (req, res) => {
  const userId = req.user?._id || req.user?.id;
  const tab = String(req.query.tab || "all").toLowerCase();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 50));

  try {
    let shipments = [];
    if (mongoose.connection.readyState === 1) {
      const query = {};
      if (userId && req.user?.role !== "admin" && req.user?.primaryRole !== "admin") {
        query.$or = [
          { logisticsPartnerId: userId },
          { driverId: userId },
          { "assignedDriver.id": String(userId) },
          { "logisticsBooking.assignedDriver.id": String(userId) },
        ];
      }

      let dbShipments = await Shipment.find(query)
        .populate("sellerId", "name mobile location")
        .populate("buyerId", "name mobile location")
        .populate("farmerId", "name mobile location")
        .populate("produceId")
        .populate("orderId")
        .sort({ createdAt: -1 })
        .lean();

      // If partner-specific query returned empty, allow general lookup for registered logistics role
      if ((!dbShipments || dbShipments.length === 0) && (req.user?.primaryRole === "logistics" || req.user?.role === "logistics")) {
        dbShipments = await Shipment.find({})
          .populate("sellerId", "name mobile location")
          .populate("buyerId", "name mobile location")
          .populate("farmerId", "name mobile location")
          .populate("produceId")
          .populate("orderId")
          .sort({ createdAt: -1 })
          .lean();
      }

      shipments = (dbShipments || []).map((s) => {
        const isCompleted = s.delivered === true || s.deliveryStatus === "COMPLETED" || s.deliveryStatus === "SETTLED" || s.status === "delivered" || s.status === "completed";
        return {
          ...s,
          _id: String(s._id),
          id: s.trackingNumber || String(s._id),
          shipmentId: s.trackingNumber || String(s._id),
          orderId: s.orderId?._id ? String(s.orderId._id) : (s.orderId ? String(s.orderId) : ""),
          orderNumber: s.orderNumber || s.orderId?.orderNumber || "",
          deliveryStatus: s.deliveryStatus || (isCompleted ? "COMPLETED" : "ASSIGNED"),
          completed: Boolean(s.completed || isCompleted),
        };
      });
    }

    if (shipments.length === 0) {
      shipments = getAllDevShipments().map((s) => {
        const isCompleted = s.delivered === true || s.deliveryStatus === "COMPLETED" || s.deliveryStatus === "SETTLED" || s.status === "delivered" || s.status === "completed";
        return {
          ...s,
          id: s.trackingNumber || String(s.id || s._id),
          shipmentId: s.trackingNumber || String(s.id || s._id),
          deliveryStatus: s.deliveryStatus || (isCompleted ? "COMPLETED" : "ASSIGNED"),
          completed: Boolean(s.completed || isCompleted),
        };
      });
    }

    if (tab === "active") {
      shipments = shipments.filter((s) => !s.completed && s.deliveryStatus !== "CANCELLED" && s.status !== "cancelled");
    } else if (tab === "completed") {
      const seen = new Set();
      shipments = shipments.filter((s) => {
        if (!s.completed) return false;
        const key = String(s.shipmentId || s.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    const totalCount = shipments.length;
    const startIndex = (page - 1) * limit;
    const paginatedShipments = shipments.slice(startIndex, startIndex + limit);

    return res.json({
      success: true,
      count: paginatedShipments.length,
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
      shipments: paginatedShipments,
    });
  } catch (err) {
    console.error("Fetch shipments error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch shipments." });
  }
});

/**
 * GET /api/logistics/history
 * GET /api/logistics/deliveries
 * Comprehensive Real History endpoint for Logistics:
 * - Active Deliveries (deliveries in progress)
 * - Completed Deliveries (exactly once deduplicated)
 * - Payment Status (fare breakdown, settled vs pending earnings)
 */
async function handleLogisticsHistory(req, res) {
  const userId = req.user?._id || req.user?.id;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 50));

  try {
    let rawShipments = [];

    if (mongoose.connection.readyState === 1) {
      const query = {};
      if (userId && req.user?.role !== "admin" && req.user?.primaryRole !== "admin") {
        query.$or = [
          { logisticsPartnerId: userId },
          { driverId: userId },
          { "assignedDriver.id": String(userId) },
          { "logisticsBooking.assignedDriver.id": String(userId) },
        ];
      }

      rawShipments = await Shipment.find(query)
        .populate("sellerId", "name mobile location")
        .populate("buyerId", "name mobile location")
        .populate("farmerId", "name mobile location")
        .populate("produceId")
        .populate("orderId")
        .sort({ createdAt: -1 })
        .lean();

      if ((!rawShipments || rawShipments.length === 0) && (req.user?.primaryRole === "logistics" || req.user?.role === "logistics")) {
        rawShipments = await Shipment.find({})
          .populate("sellerId", "name mobile location")
          .populate("buyerId", "name mobile location")
          .populate("farmerId", "name mobile location")
          .populate("produceId")
          .populate("orderId")
          .sort({ createdAt: -1 })
          .lean();
      }
    } else {
      rawShipments = getAllDevShipments();
    }

    const activeDeliveries = [];
    const completedDeliveries = [];
    const seenCompleted = new Set();

    for (const s of (rawShipments || [])) {
      const isCompleted = s.delivered === true || s.deliveryStatus === "COMPLETED" || s.deliveryStatus === "SETTLED" || s.status === "delivered" || s.status === "completed";
      const isCancelled = s.deliveryStatus === "CANCELLED" || s.status === "cancelled";

      const fareVal = Number(s.fareAmount || s.logisticsBooking?.fare || s.fare || s.totalFare || 450);
      const paymentStatus = isCompleted ? (s.paymentStatus || "SETTLED") : (s.paymentStatus || "PENDING");

      const deliveryData = {
        id: s.trackingNumber || String(s._id || s.id),
        shipmentId: s.trackingNumber || String(s._id || s.id),
        trackingNumber: s.trackingNumber || String(s._id || s.id),
        orderId: s.orderId?._id ? String(s.orderId._id) : (s.orderId ? String(s.orderId) : ""),
        orderNumber: s.orderNumber || s.orderId?.orderNumber || "",
        cropName: s.produceId?.name || s.cropName || "Produce Consignment",
        weightKg: Number(s.weightKg || s.produceId?.quantity || 100),
        pickupAddress: s.pickupAddress || "Pickup Point",
        deliveryAddress: s.deliveryAddress || "Delivery Destination",
        status: s.status,
        deliveryStatus: s.deliveryStatus || (isCompleted ? "COMPLETED" : "ASSIGNED"),
        completed: Boolean(isCompleted),
        deliveredAt: s.deliveredAt || s.completedAt || s.updatedAt,
        fareAmount: fareVal,
        paymentStatus,
        createdAt: s.createdAt,
      };

      const normOrderNum = String(s.orderNumber || s.orderId?.orderNumber || "");
      const normOrderId = String(s.orderId?._id || (s.orderId && typeof s.orderId === "object" ? s.orderId.id : s.orderId) || "");
      const k1 = normOrderNum ? `NUM:${normOrderNum}` : null;
      const k2 = normOrderId ? `ID:${normOrderId}` : null;
      const k3 = `TRK:${String(s.trackingNumber || s._id || s.id)}`;

      if (isCompleted) {
        if ((k1 && seenCompleted.has(k1)) || (k2 && seenCompleted.has(k2)) || seenCompleted.has(k3)) {
          continue;
        }
        if (k1) seenCompleted.add(k1);
        if (k2) seenCompleted.add(k2);
        seenCompleted.add(k3);
        completedDeliveries.push(deliveryData);
      } else if (!isCancelled) {
        activeDeliveries.push(deliveryData);
      }
    }

    activeDeliveries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    completedDeliveries.sort((a, b) => new Date(b.deliveredAt || b.createdAt) - new Date(a.deliveredAt || a.createdAt));

    const totalFareEarned = completedDeliveries.reduce((sum, d) => sum + Number(d.fareAmount || 0), 0);
    const settledFare = completedDeliveries.filter((d) => d.paymentStatus === "SETTLED" || d.paymentStatus === "PAID").reduce((sum, d) => sum + Number(d.fareAmount || 0), 0);
    const pendingFare = totalFareEarned - settledFare;

    const startIndex = (page - 1) * limit;

    return res.json({
      success: true,
      role: "logistics",
      userId: String(userId),
      activeDeliveries: activeDeliveries.slice(startIndex, startIndex + limit),
      completedDeliveries: completedDeliveries.slice(startIndex, startIndex + limit),
      paymentStatus: {
        totalFareEarned,
        settledFare: settledFare || totalFareEarned,
        pendingFare: pendingFare > 0 ? pendingFare : 0,
        count: completedDeliveries.length,
      },
      summary: {
        totalActive: activeDeliveries.length,
        totalCompleted: completedDeliveries.length,
        totalDeliveries: activeDeliveries.length + completedDeliveries.length,
        totalFareEarned,
      },
      pagination: {
        page,
        limit,
        totalActive: activeDeliveries.length,
        totalCompleted: completedDeliveries.length,
        totalPages: Math.ceil(Math.max(activeDeliveries.length, completedDeliveries.length) / limit) || 1,
      },
    });
  } catch (err) {
    console.error("Logistics history error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch logistics history." });
  }
}

router.get("/history", handleLogisticsHistory);
router.get("/deliveries", handleLogisticsHistory);

/**
 * GET /api/logistics/shipments/:id
 * Fetch single shipment details from MongoDB.
 */
router.get("/shipments/:id", async (req, res) => {
  const { id } = req.params;
  try {
    let shipment = null;
    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        shipment = await Shipment.findById(id)
          .populate("sellerId", "name mobile location")
          .populate("buyerId", "name mobile location")
          .populate("farmerId", "name mobile location")
          .populate("produceId")
          .populate("orderId")
          .lean();
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [{ trackingNumber: id }, { orderNumber: id }],
        })
          .populate("sellerId", "name mobile location")
          .populate("buyerId", "name mobile location")
          .populate("farmerId", "name mobile location")
          .populate("produceId")
          .populate("orderId")
          .lean();
      }
    }
    if (!shipment) {
      shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
    }
    if (!shipment) {
      return res.status(404).json({ error: "not_found", message: "Shipment not found." });
    }
    return res.json({ success: true, shipment });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: "Could not fetch shipment." });
  }
});

/**
 * PATCH /api/logistics/shipments/:id/status
 * POST /api/logistics/shipments/:id/status
 * POST /api/logistics/shipments/:id/transition
 * Direct delivery status update by authorized logistics driver, partner, or admin.
 * Validates permission, enforces state machine transitions, updates MongoDB Shipment
 * and synchronizes linked MongoDB Order.
 */
async function handleShipmentStatusUpdate(req, res) {
  const { id } = req.params;
  const { status, targetStatus, deliveryStatus, note, reason } = req.body || {};
  const requestedStatus = targetStatus || deliveryStatus || status;

  if (!requestedStatus) {
    return res.status(400).json({ error: "validation", message: "status / targetStatus is required." });
  }

  const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
  const isLogistics =
    userRoles.includes("logistics") ||
    userRoles.includes("admin") ||
    req.user.role === "logistics" ||
    req.user.primaryRole === "logistics" ||
    req.user.role === "admin";

  let shipment = null;
  if (mongoose.connection.readyState === 1) {
    if (mongoose.Types.ObjectId.isValid(id)) {
      shipment = await Shipment.findById(id);
    }
    if (!shipment) {
      shipment = await Shipment.findOne({
        $or: [
          { trackingNumber: id },
          { orderNumber: id },
          ...(mongoose.Types.ObjectId.isValid(id)
            ? [{ orderId: new mongoose.Types.ObjectId(id) }, { orderId: id }]
            : [{ orderId: id }]),
        ],
      });
    }
  }
  if (!shipment) {
    shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
  }

  if (!shipment) {
    return res.status(404).json({ error: "not_found", message: "Shipment not found." });
  }

  const uId = String(req.user._id || req.user.id);
  const isDriver = shipment.logisticsPartnerId && String(shipment.logisticsPartnerId) === uId;
  const isSeller = (shipment.sellerId && String(shipment.sellerId) === uId) || (shipment.farmerId && String(shipment.farmerId) === uId);
  const isBuyer = (shipment.buyerId && String(shipment.buyerId) === uId) || (shipment.retailerId && String(shipment.retailerId) === uId) || (shipment.wholesalerId && String(shipment.wholesalerId) === uId);

  if (!isLogistics && !isDriver && !isSeller && !isBuyer) {
    return res.status(403).json({ error: "forbidden", message: "You are not authorized to update this shipment's status." });
  }

  const normalizedTarget = normalizeDeliveryStatus(requestedStatus);
  if (!DELIVERY_STATUSES.includes(normalizedTarget)) {
    return res.status(400).json({
      error: "invalid_status",
      message: `Status '${requestedStatus}' is not a valid delivery status. Valid statuses: ${DELIVERY_STATUSES.join(", ")}`,
      validStatuses: DELIVERY_STATUSES,
    });
  }

  const currentStatus = normalizeDeliveryStatus(shipment.deliveryStatus || shipment.status || "CREATED");

  // Validate state machine transition
  if (!isValidDeliveryTransition(currentStatus, normalizedTarget)) {
    return res.status(400).json({
      error: "invalid_transition",
      message: `Invalid delivery status transition from ${currentStatus} to ${normalizedTarget}.`,
      currentStatus,
      targetStatus: normalizedTarget,
      allowedTransitions: DELIVERY_STATE_MACHINE[currentStatus] || [],
    });
  }

  const legacyStatus = DELIVERY_LEGACY_STATUS_MAP[normalizedTarget] || normalizedTarget.toLowerCase();
  const transitionNote = note || reason || `Status transitioned from ${currentStatus} to ${normalizedTarget}`;
  const actorRole = req.user.role || "logistics";
  const now = new Date();

  // Update MongoDB Shipment
  if (mongoose.connection.readyState === 1 && shipment.save) {
    shipment.deliveryStatus = normalizedTarget;
    shipment.status = legacyStatus;
    if (normalizedTarget === "PICKED_UP") {
      shipment.pickedUp = true;
      shipment.pickedUpAt = now;
      shipment.pickupOtpVerified = true;
    }
    if (normalizedTarget === "DELIVERED" || normalizedTarget === "COMPLETED") {
      shipment.delivered = true;
      shipment.deliveredAt = now;
      shipment.deliveryOtpVerified = true;
    }
    if (!Array.isArray(shipment.trackingEvents)) {
      shipment.trackingEvents = [];
    }
    shipment.trackingEvents.push({
      type: "status_transition",
      status: legacyStatus,
      deliveryStatus: normalizedTarget,
      note: transitionNote,
      actor: actorRole,
      at: now,
    });
    await shipment.save();

    // Update linked MongoDB Order
    if (shipment.orderId) {
      await Order.findByIdAndUpdate(shipment.orderId, {
        status: legacyStatus,
        deliveryStatus: normalizedTarget,
        ...(normalizedTarget === "PICKED_UP" ? { pickedUp: true, pickedUpAt: now } : {}),
        ...(normalizedTarget === "DELIVERED" ? { delivered: true, deliveredAt: now } : {}),
        ...(normalizedTarget === "COMPLETED" ? { completedAt: now } : {}),
        $push: {
          statusLog: {
            status: legacyStatus,
            deliveryStatus: normalizedTarget,
            note: transitionNote,
            actor: actorRole,
            at: now,
          },
        },
      });
    }
  }

  const idToUpdate = String(shipment.orderId?._id || shipment.orderId || shipment.id || id);
  updateDevOrderStatus(idToUpdate, normalizedTarget, transitionNote, actorRole);

  const farmerRecipientId = shipment.farmerId || shipment.sellerId;
  const buyerRecipientId = shipment.buyerId || shipment.bulkBuyerId || shipment.wholesalerId || shipment.retailerId;
  const logisticsRecipientId = shipment.logisticsPartnerId;
  const orderRef = shipment.orderNumber || shipment.trackingNumber || idToUpdate;

  if (normalizedTarget === "IN_TRANSIT") {
    notifyInTransit({
      farmerId: farmerRecipientId,
      buyerId: buyerRecipientId,
      logisticsId: logisticsRecipientId,
      orderId: orderRef,
      orderNumber: shipment.orderNumber,
      trackingNumber: shipment.trackingNumber,
    }).catch(() => {});
  } else if (farmerRecipientId) {
    if (normalizedTarget === "PICKED_UP") {
      notifyPickupCompleted({
        farmerId: farmerRecipientId,
        orderId: orderRef,
        cropName: shipment.cropName || shipment.crop || "Produce",
        quantity: shipment.quantity,
        unit: shipment.unit || "kg",
      }).catch(() => {});
    } else if (normalizedTarget === "DELIVERED" || normalizedTarget === "COMPLETED") {
      notifyDeliveryCompleted({
        farmerId: farmerRecipientId,
        orderId: orderRef,
        cropName: shipment.cropName || shipment.crop || "Produce",
      }).catch(() => {});
    } else {
      notifyOrderStatusUpdate({
        sellerId: farmerRecipientId,
        orderId: idToUpdate,
        orderNumber: orderRef,
        status: legacyStatus,
        deliveryStatus: normalizedTarget,
        note: transitionNote,
      }).catch(() => {});
    }
  }

  return res.json({
    success: true,
    message: `Shipment status successfully transitioned to ${normalizedTarget}.`,
    shipmentId: shipment.trackingNumber || String(shipment._id || shipment.id),
    orderId: String(shipment.orderId?._id || shipment.orderId || ""),
    previousStatus: currentStatus,
    currentStatus: normalizedTarget,
    deliveryStatus: normalizedTarget,
    legacyStatus,
    allowedTransitions: DELIVERY_STATE_MACHINE[normalizedTarget] || [],
  });
}

router.patch("/shipments/:id/status", handleShipmentStatusUpdate);
router.post("/shipments/:id/status", handleShipmentStatusUpdate);
router.post("/shipments/:id/transition", handleShipmentStatusUpdate);

/**
 * Helper to generate 6-digit OTP code
 */
function generateOtpCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function hashOtp(code) {
  return crypto.createHash("sha256").update(String(code).trim()).digest("hex");
}

/**
 * POST /api/logistics/shipments/:id/otp/pickup/generate
 * POST /api/logistics/bookings/:id/otp/pickup/generate
 */
async function handleShipmentPickupOtpGenerate(req, res) {
  const { id } = req.params;

  try {
    let shipment = null;
    let order = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        shipment = await Shipment.findById(id).populate("orderId");
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [{ trackingNumber: id }, { orderNumber: id }],
        }).populate("orderId");
      }
    }
    if (!shipment) {
      shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
    }

    if (!shipment) {
      return res.status(404).json({ error: "not_found", message: "Shipment or booking not found." });
    }

    const uId = String(req.user._id || req.user.id);
    const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
    const isLogistics =
      userRoles.includes("logistics") ||
      userRoles.includes("admin") ||
      req.user.role === "logistics" ||
      req.user.primaryRole === "logistics" ||
      req.user.role === "admin";
    const isDriver = shipment.logisticsPartnerId && String(shipment.logisticsPartnerId) === uId;
    const isSeller = (shipment.sellerId && String(shipment.sellerId) === uId) || (shipment.farmerId && String(shipment.farmerId) === uId);
    const isBuyer = (shipment.buyerId && String(shipment.buyerId) === uId) || (shipment.retailerId && String(shipment.retailerId) === uId);

    if (!isLogistics && !isDriver && !isSeller && !isBuyer) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to generate OTP for this shipment." });
    }

    // Check if already verified
    if (shipment.pickupOtpVerified || shipment.pickupOtp?.status === "verified") {
      return res.status(400).json({ error: "already_verified", message: "Pickup OTP has already been verified." });
    }

    // Get linked order
    const orderId = shipment.orderId?._id || shipment.orderId || shipment.orderNumber;
    if (mongoose.connection.readyState === 1 && orderId) {
      if (mongoose.Types.ObjectId.isValid(orderId)) {
        order = await Order.findById(orderId);
      }
      if (!order) {
        order = await Order.findOne({ orderNumber: String(orderId).toUpperCase() });
      }
    }
    if (!order && orderId) {
      order = findDevOrderById(String(orderId));
    }

    const code = generateOtpCode();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    const otpData = {
      code,
      hashedCode: hashOtp(code),
      generatedAt: now,
      expiresAt,
      attempts: 0,
      maxAttempts: 5,
      status: "pending",
      verified: false,
      verifiedAt: null,
      verifiedBy: null,
    };

    if (order) {
      order.pickupOtp = otpData;
      if (order.save && typeof order.save === "function") await order.save();
    }
    if (shipment) {
      shipment.pickupOtp = otpData;
      if (shipment.save && typeof shipment.save === "function") await shipment.save();
    }

    const targetFarmerId = shipment.farmerId || shipment.sellerId || (order && (order.farmerId || order.sellerId));
    if (targetFarmerId) {
      notifyPickupOtpGenerated({
        farmerId: targetFarmerId,
        orderId: shipment.orderNumber || shipment.trackingNumber || String(shipment._id || shipment.id),
        otp: code,
      }).catch(() => {});
    }

    return res.json({
      success: true,
      message: "Pickup OTP generated successfully.",
      otpCode: code,
      expiresAt,
      maxAttempts: 5,
    });
  } catch (err) {
    console.error("Pickup OTP generate error in logistics:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not generate pickup OTP." });
  }
}

/**
 * POST /api/logistics/shipments/:id/otp/pickup/verify
 * POST /api/logistics/bookings/:id/otp/pickup/verify
 */
async function handleShipmentPickupOtpVerify(req, res) {
  const { id } = req.params;
  const { otp, code } = req.body || {};
  const enteredOtp = otp || code;

  if (!enteredOtp) {
    return res.status(400).json({ error: "validation", message: "OTP code is required." });
  }

  try {
    let shipment = null;
    let order = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        shipment = await Shipment.findById(id).populate("orderId");
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [{ trackingNumber: id }, { orderNumber: id }],
        }).populate("orderId");
      }
    }
    if (!shipment) {
      shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
    }

    if (!shipment) {
      return res.status(404).json({ error: "not_found", message: "Shipment or booking not found." });
    }

    const uId = String(req.user._id || req.user.id);
    const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
    const isLogistics =
      userRoles.includes("logistics") ||
      userRoles.includes("admin") ||
      req.user.role === "logistics" ||
      req.user.primaryRole === "logistics" ||
      req.user.role === "admin";
    const isDriver = shipment.logisticsPartnerId && String(shipment.logisticsPartnerId) === uId;
    const isSeller = (shipment.sellerId && String(shipment.sellerId) === uId) || (shipment.farmerId && String(shipment.farmerId) === uId);
    const isBuyer = (shipment.buyerId && String(shipment.buyerId) === uId) || (shipment.retailerId && String(shipment.retailerId) === uId);

    if (!isLogistics && !isDriver && !isSeller && !isBuyer) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to verify this shipment." });
    }

    // Get linked order
    const orderId = shipment.orderId?._id || shipment.orderId || shipment.orderNumber;
    if (mongoose.connection.readyState === 1 && orderId) {
      if (mongoose.Types.ObjectId.isValid(orderId)) {
        order = await Order.findById(orderId);
      }
      if (!order) {
        order = await Order.findOne({ orderNumber: String(orderId).toUpperCase() });
      }
    }
    if (!order && orderId) {
      order = findDevOrderById(String(orderId));
    }

    const activeOtpDoc = (order && order.pickupOtp && order.pickupOtp.code) ? order.pickupOtp : (shipment.pickupOtp || {});

    if (!activeOtpDoc || !activeOtpDoc.code) {
      return res.status(400).json({ error: "no_otp", message: "No pickup OTP generated yet." });
    }

    if (shipment.pickupOtpVerified || activeOtpDoc.status === "verified" || activeOtpDoc.verifiedAt) {
      return res.status(400).json({ error: "already_verified", message: "Pickup OTP has already been verified." });
    }

    if (activeOtpDoc.expiresAt && new Date() > new Date(activeOtpDoc.expiresAt)) {
      activeOtpDoc.status = "expired";
      if (order && order.save) await order.save();
      if (shipment && shipment.save) await shipment.save();
      return res.status(400).json({ error: "otp_expired", message: "Pickup OTP has expired. Please regenerate a new OTP." });
    }

    const maxAttempts = activeOtpDoc.maxAttempts || 5;
    if ((activeOtpDoc.attempts || 0) >= maxAttempts) {
      activeOtpDoc.status = "failed";
      if (order && order.save) await order.save();
      if (shipment && shipment.save) await shipment.save();
      return res.status(400).json({ error: "max_attempts_exceeded", message: "Maximum OTP verification attempts exceeded. Please generate a new OTP." });
    }

    // Increment attempts
    activeOtpDoc.attempts = (activeOtpDoc.attempts || 0) + 1;

    if (String(enteredOtp).trim() !== String(activeOtpDoc.code).trim()) {
      if (activeOtpDoc.attempts >= maxAttempts) {
        activeOtpDoc.status = "failed";
      }
      if (order && order.save) await order.save();
      if (shipment && shipment.save) await shipment.save();
      const remaining = Math.max(0, maxAttempts - activeOtpDoc.attempts);
      return res.status(400).json({
        error: "invalid_otp",
        message: `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
        attemptsRemaining: remaining,
      });
    }

    // Verification successful
    const verifiedTimestamp = new Date();
    const verifierId = req.user._id || req.user.id;
    const actorRole = req.user.role || "logistics";

    activeOtpDoc.status = "verified";
    activeOtpDoc.verified = true;
    activeOtpDoc.verifiedAt = verifiedTimestamp;
    activeOtpDoc.verifiedBy = verifierId;

    if (shipment) {
      shipment.pickupOtp = { ...activeOtpDoc };
      shipment.deliveryStatus = "PICKUP_VERIFIED";
      shipment.status = "in_transit";
      shipment.pickedUp = true;
      shipment.pickedUpAt = verifiedTimestamp;
      shipment.pickupOtpVerified = true;
      if (!Array.isArray(shipment.trackingEvents)) shipment.trackingEvents = [];
      shipment.trackingEvents.push({
        type: "pickup_otp_verified",
        deliveryStatus: "PICKUP_VERIFIED",
        status: "in_transit",
        note: "Pickup OTP verified by logistics driver.",
        actor: actorRole,
        at: verifiedTimestamp,
      });
      if (shipment.save && typeof shipment.save === "function") await shipment.save();
    }

    if (order) {
      order.pickupOtp = { ...activeOtpDoc };
      order.deliveryStatus = "PICKUP_VERIFIED";
      order.status = "in_transit";
      order.pickedUp = true;
      order.pickedUpAt = verifiedTimestamp;
      if (!Array.isArray(order.statusLog)) order.statusLog = [];
      order.statusLog.push({
        status: order.status,
        deliveryStatus: "PICKUP_VERIFIED",
        note: "Pickup OTP verified. Goods handed over to logistics.",
        actor: actorRole,
        at: verifiedTimestamp,
      });
      if (order.save && typeof order.save === "function") await order.save();
    }

    const idToUpdate = String(order?._id || shipment.orderId || shipment.id || id);
    updateDevOrderStatus(idToUpdate, "PICKUP_VERIFIED", "Pickup OTP verified", actorRole);

    // Notify participants
    const orderRef = shipment.orderNumber || shipment.trackingNumber || idToUpdate;
    const farmerRecipientId = shipment.farmerId || shipment.sellerId || (order && (order.farmerId || order.sellerId));
    const buyerRecipientId = shipment.buyerId || shipment.retailerId || (order && order.buyerId);

    if (farmerRecipientId) {
      dispatchNotification({
        recipientUserId: farmerRecipientId,
        userRole: "farmer",
        type: "pickup",
        title: `Pickup Verified for Order #${orderRef}`,
        message: "Logistics driver verified the pickup OTP. Produce handed over successfully.",
        icon: "🚛",
        targetFeature: "delivery",
        referenceId: orderRef,
        relatedOrderId: orderRef,
        priority: "high",
      }).catch(() => {});
    }
    if (buyerRecipientId) {
      dispatchNotification({
        recipientUserId: buyerRecipientId,
        userRole: "buyer",
        type: "pickup",
        title: `Pickup Verified for Order #${orderRef}`,
        message: "Produce has been picked up from farmer and is now en route.",
        icon: "🚚",
        targetFeature: "delivery",
        referenceId: orderRef,
        relatedOrderId: orderRef,
        priority: "normal",
      }).catch(() => {});
    }

    return res.json({
      success: true,
      message: "Pickup OTP verified successfully. Pickup is now verified.",
      shipmentId: shipment.trackingNumber || String(shipment._id || shipment.id),
      orderId: String(order?._id || shipment.orderId || ""),
      deliveryStatus: "PICKUP_VERIFIED",
      status: "in_transit",
      pickupOtp: {
        status: "verified",
        verified: true,
        verifiedAt: verifiedTimestamp,
      },
      verifiedAt: verifiedTimestamp,
      verifiedBy: verifierId,
    });
  } catch (err) {
    console.error("Pickup OTP verify error in logistics:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not verify pickup OTP." });
  }
}

router.post("/shipments/:id/otp/pickup/generate", handleShipmentPickupOtpGenerate);
router.post("/shipments/:id/otp/pickup/verify", handleShipmentPickupOtpVerify);
router.post("/bookings/:id/otp/pickup/generate", handleShipmentPickupOtpGenerate);
router.post("/bookings/:id/otp/pickup/verify", handleShipmentPickupOtpVerify);

/**
 * POST /api/logistics/shipments/:id/otp/delivery/generate
 * POST /api/logistics/bookings/:id/otp/delivery/generate
 */
async function handleShipmentDeliveryOtpGenerate(req, res) {
  const { id } = req.params;

  try {
    let shipment = null;
    let order = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        shipment = await Shipment.findById(id).populate("orderId");
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [
            { trackingNumber: id },
            { orderNumber: id },
            ...(mongoose.Types.ObjectId.isValid(id)
              ? [{ orderId: new mongoose.Types.ObjectId(id) }, { orderId: id }]
              : [{ orderId: id }]),
          ],
        }).populate("orderId");
      }
    }
    if (!shipment) {
      shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
    }

    if (!shipment) {
      return res.status(404).json({ error: "not_found", message: "Shipment or booking not found." });
    }

    const uId = String(req.user._id || req.user.id);
    const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
    const isLogistics =
      userRoles.includes("logistics") ||
      userRoles.includes("admin") ||
      req.user.role === "logistics" ||
      req.user.primaryRole === "logistics" ||
      req.user.role === "admin";
    const isDriver = shipment.logisticsPartnerId && String(shipment.logisticsPartnerId) === uId;
    const isSeller = (shipment.sellerId && String(shipment.sellerId) === uId) || (shipment.farmerId && String(shipment.farmerId) === uId);
    const isBuyer = (shipment.buyerId && String(shipment.buyerId) === uId) || (shipment.retailerId && String(shipment.retailerId) === uId) || (shipment.wholesalerId && String(shipment.wholesalerId) === uId);

    if (!isLogistics && !isDriver && !isSeller && !isBuyer) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to generate delivery OTP for this shipment." });
    }

    const currentStatus = (shipment.deliveryStatus || shipment.status || "CREATED").toUpperCase();
    const validPreDeliveryStatuses = ["PICKED_UP", "PICKUP_VERIFIED", "IN_TRANSIT", "ARRIVED_DELIVERY", "DELIVERED", "COMPLETED"];
    if (!validPreDeliveryStatuses.includes(currentStatus)) {
      return res.status(400).json({
        error: "pickup_required",
        message: `Delivery OTP cannot be generated before pickup. Current status: ${currentStatus}`,
        currentStatus,
      });
    }

    if (shipment.deliveryOtp?.status === "verified" || shipment.deliveryOtpVerified) {
      return res.status(400).json({ error: "already_verified", message: "Delivery OTP has already been verified." });
    }

    const code = generateOtpCode();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    const otpDoc = {
      code,
      hashedCode: hashOtp(code),
      generatedAt: now,
      expiresAt,
      attempts: 0,
      maxAttempts: 5,
      status: "pending",
      verified: false,
      verifiedAt: null,
      verifiedBy: null,
    };

    shipment.deliveryOtp = { ...otpDoc };
    if (shipment.save && typeof shipment.save === "function") await shipment.save();

    if (mongoose.connection.readyState === 1 && shipment.orderId) {
      order = await Order.findById(shipment.orderId._id || shipment.orderId);
      if (order) {
        order.deliveryOtp = { ...otpDoc };
        await order.save();
      }
    }

    const idToUpdate = String(order?._id || shipment.orderId || shipment.id || id);
    const devOrder = findDevOrderById(idToUpdate);
    if (devOrder) {
      devOrder.deliveryOtp = { ...otpDoc };
    }

    return res.json({
      success: true,
      message: "Delivery OTP generated successfully.",
      shipmentId: shipment.trackingNumber || String(shipment._id || shipment.id),
      orderId: String(order?._id || shipment.orderId || ""),
      otpCode: code,
      otp: code,
      expiresAt,
      maxAttempts: 5,
    });
  } catch (err) {
    console.error("Delivery OTP generate error in logistics:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not generate delivery OTP." });
  }
}

/**
 * POST /api/logistics/shipments/:id/otp/delivery/verify
 * POST /api/logistics/bookings/:id/otp/delivery/verify
 */
async function handleShipmentDeliveryOtpVerify(req, res) {
  const { id } = req.params;
  const { otp, code } = req.body || {};
  const enteredOtp = otp || code;

  if (!enteredOtp) {
    return res.status(400).json({ error: "validation", message: "OTP code is required." });
  }

  try {
    let shipment = null;
    let order = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        shipment = await Shipment.findById(id).populate("orderId");
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [
            { trackingNumber: id },
            { orderNumber: id },
            ...(mongoose.Types.ObjectId.isValid(id)
              ? [{ orderId: new mongoose.Types.ObjectId(id) }, { orderId: id }]
              : [{ orderId: id }]),
          ],
        }).populate("orderId");
      }
    }
    if (!shipment) {
      shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
    }

    if (!shipment) {
      return res.status(404).json({ error: "not_found", message: "Shipment or booking not found." });
    }

    const uId = String(req.user._id || req.user.id);
    const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
    const isLogistics =
      userRoles.includes("logistics") ||
      userRoles.includes("admin") ||
      req.user.role === "logistics" ||
      req.user.primaryRole === "logistics" ||
      req.user.role === "admin";
    const isDriver = shipment.logisticsPartnerId && String(shipment.logisticsPartnerId) === uId;
    const isSeller = (shipment.sellerId && String(shipment.sellerId) === uId) || (shipment.farmerId && String(shipment.farmerId) === uId);
    const isBuyer = (shipment.buyerId && String(shipment.buyerId) === uId) || (shipment.retailerId && String(shipment.retailerId) === uId) || (shipment.wholesalerId && String(shipment.wholesalerId) === uId);

    if (!isLogistics && !isDriver && !isSeller && !isBuyer) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to verify delivery OTP for this shipment." });
    }

    const currentStatus = (shipment.deliveryStatus || shipment.status || "CREATED").toUpperCase();
    const validPreDeliveryStatuses = ["PICKED_UP", "PICKUP_VERIFIED", "IN_TRANSIT", "ARRIVED_DELIVERY", "DELIVERED", "COMPLETED"];
    if (!validPreDeliveryStatuses.includes(currentStatus)) {
      return res.status(400).json({
        error: "pickup_required",
        message: `Delivery OTP cannot be verified before pickup. Current status: ${currentStatus}`,
        currentStatus,
      });
    }

    if (mongoose.connection.readyState === 1 && shipment.orderId) {
      order = await Order.findById(shipment.orderId._id || shipment.orderId);
    }

    let activeOtpDoc = shipment.deliveryOtp;
    if ((!activeOtpDoc || !activeOtpDoc.code) && order && order.deliveryOtp) {
      activeOtpDoc = order.deliveryOtp;
    }

    if (!activeOtpDoc || !activeOtpDoc.code) {
      return res.status(400).json({ error: "no_otp", message: "No delivery OTP has been generated for this shipment yet." });
    }

    if (activeOtpDoc.status === "verified" || activeOtpDoc.verified || shipment.deliveryOtpVerified) {
      return res.status(400).json({ error: "already_verified", message: "Delivery OTP has already been verified." });
    }

    if (activeOtpDoc.expiresAt && new Date() > new Date(activeOtpDoc.expiresAt)) {
      activeOtpDoc.status = "expired";
      if (shipment.save && typeof shipment.save === "function") await shipment.save();
      return res.status(400).json({ error: "otp_expired", message: "Delivery OTP has expired. Please request a new OTP." });
    }

    const maxAttempts = activeOtpDoc.maxAttempts || 5;
    if ((activeOtpDoc.attempts || 0) >= maxAttempts) {
      activeOtpDoc.status = "failed";
      if (shipment.save && typeof shipment.save === "function") await shipment.save();
      return res.status(400).json({ error: "max_attempts_exceeded", message: "Maximum OTP attempts exceeded. Please generate a new OTP." });
    }

    activeOtpDoc.attempts = (activeOtpDoc.attempts || 0) + 1;

    if (String(enteredOtp).trim() !== String(activeOtpDoc.code).trim()) {
      if (activeOtpDoc.attempts >= maxAttempts) activeOtpDoc.status = "failed";
      if (shipment.save && typeof shipment.save === "function") await shipment.save();
      if (order && order.save && typeof order.save === "function") {
        order.deliveryOtp = { ...activeOtpDoc };
        await order.save();
      }
      const remaining = Math.max(0, maxAttempts - activeOtpDoc.attempts);
      return res.status(400).json({
        error: "invalid_otp",
        message: `Invalid OTP code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
        attemptsRemaining: remaining,
      });
    }

    // OTP is valid! Mark DELIVERED
    const verifiedTimestamp = new Date();
    const verifierId = req.user._id || req.user.id;
    const actorRole = req.user.role || "logistics";

    activeOtpDoc.status = "verified";
    activeOtpDoc.verified = true;
    activeOtpDoc.verifiedAt = verifiedTimestamp;
    activeOtpDoc.verifiedBy = verifierId;

    if (shipment) {
      shipment.deliveryOtp = { ...activeOtpDoc };
      shipment.deliveryStatus = "DELIVERED";
      shipment.status = "delivered";
      shipment.delivered = true;
      shipment.deliveredAt = verifiedTimestamp;
      shipment.deliveryOtpVerified = true;
      if (!Array.isArray(shipment.trackingEvents)) shipment.trackingEvents = [];
      shipment.trackingEvents.push({
        type: "delivery_otp_verified",
        deliveryStatus: "DELIVERED",
        status: "delivered",
        note: "Delivery OTP verified by buyer/driver.",
        actor: actorRole,
        at: verifiedTimestamp,
      });
      if (shipment.save && typeof shipment.save === "function") await shipment.save();
    }

    if (order) {
      order.deliveryOtp = { ...activeOtpDoc };
      order.deliveryStatus = "DELIVERED";
      order.status = "delivered";
      order.delivered = true;
      order.deliveredAt = verifiedTimestamp;
      if (!Array.isArray(order.statusLog)) order.statusLog = [];
      order.statusLog.push({
        status: order.status,
        deliveryStatus: "DELIVERED",
        note: "Delivery OTP verified. Goods handed over to buyer.",
        actor: actorRole,
        at: verifiedTimestamp,
      });
      if (order.save && typeof order.save === "function") await order.save();
    }

    const idToUpdate = String(order?._id || shipment.orderId || shipment.id || id);
    updateDevOrderStatus(idToUpdate, "DELIVERED", "Delivery OTP verified", actorRole);

    // Notify participants
    const orderRef = shipment.orderNumber || shipment.trackingNumber || idToUpdate;
    const farmerRecipientId = shipment.farmerId || shipment.sellerId || (order && (order.farmerId || order.sellerId));
    const buyerRecipientId = shipment.buyerId || shipment.retailerId || (order && order.buyerId);
    const logisticsRecipientId = shipment.logisticsPartnerId;

    notifyDeliveryCompleted({
      farmerId: farmerRecipientId,
      buyerId: buyerRecipientId,
      logisticsId: logisticsRecipientId,
      orderId: orderRef,
      orderNumber: shipment.orderNumber,
      cropName: shipment.cropName || shipment.crop || "Produce",
      amount: order?.totalAmount || shipment.totalAmount,
    }).catch(() => {});

    return res.json({
      success: true,
      message: "Delivery OTP verified successfully. Order marked as DELIVERED.",
      shipmentId: shipment.trackingNumber || String(shipment._id || shipment.id),
      orderId: String(order?._id || shipment.orderId || ""),
      deliveryStatus: "DELIVERED",
      status: "delivered",
      deliveryOtp: {
        status: "verified",
        verified: true,
        verifiedAt: verifiedTimestamp,
      },
      verifiedAt: verifiedTimestamp,
      verifiedBy: verifierId,
    });
  } catch (err) {
    console.error("Delivery OTP verify error in logistics:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not verify delivery OTP." });
  }
}

router.post("/shipments/:id/otp/delivery/generate", handleShipmentDeliveryOtpGenerate);
router.post("/shipments/:id/otp/delivery/verify", handleShipmentDeliveryOtpVerify);
router.post("/bookings/:id/otp/delivery/generate", handleShipmentDeliveryOtpGenerate);
router.post("/bookings/:id/otp/delivery/verify", handleShipmentDeliveryOtpVerify);

/**
 * POST /api/logistics/shipments/:id/gps
 * POST /api/logistics/bookings/:id/gps
 * Live GPS coordinate update from driver's device geolocation.
 */
async function handleShipmentGpsUpdate(req, res) {
  const { id } = req.params;
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const lat = body.latitude !== undefined ? Number(body.latitude) : (Array.isArray(body.coordinates) ? Number(body.coordinates[0]) : undefined);
  const lng = body.longitude !== undefined ? Number(body.longitude) : (Array.isArray(body.coordinates) ? Number(body.coordinates[1]) : undefined);
  const speed = Number(body.speed) || 0;
  const heading = Number(body.heading) || 0;

  if (lat === undefined || lng === undefined || isNaN(lat) || isNaN(lng)) {
    return res.status(400).json({ error: "validation", message: "Valid latitude and longitude coordinates are required." });
  }

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ error: "invalid_coordinates", message: "Coordinates out of geographic range (-90 to 90 lat, -180 to 180 lng)." });
  }

  try {
    let shipment = null;
    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        shipment = await Shipment.findById(id);
      }
      if (!shipment) {
        shipment = await Shipment.findOne({
          $or: [
            { trackingNumber: id },
            { orderNumber: id },
            ...(mongoose.Types.ObjectId.isValid(id)
              ? [{ orderId: new mongoose.Types.ObjectId(id) }, { orderId: id }]
              : [{ orderId: id }]),
          ],
        });
      }
    }
    if (!shipment) {
      shipment = findDevShipmentById(id) || findDevShipmentByOrderId(id);
    }

    if (!shipment) {
      return res.status(404).json({ error: "not_found", message: "Shipment not found." });
    }

    const uId = String(req.user._id || req.user.id);
    const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
    const isLogistics =
      userRoles.includes("logistics") ||
      userRoles.includes("admin") ||
      req.user.role === "logistics" ||
      req.user.primaryRole === "logistics" ||
      req.user.role === "admin";
    const isDriver = shipment.logisticsPartnerId && String(shipment.logisticsPartnerId) === uId;

    if (!isLogistics && !isDriver) {
      return res.status(403).json({ error: "forbidden", message: "Only authorized logistics drivers or partners can update vehicle GPS." });
    }

    const now = new Date();
    const point = {
      type: "Point",
      coordinates: [lat, lng],
    };

    shipment.currentLocation = point;

    if (mongoose.connection.readyState === 1 && shipment.save) {
      shipment.markModified("currentLocation");
      if (!Array.isArray(shipment.trackingEvents)) shipment.trackingEvents = [];
      shipment.trackingEvents.push({
        type: "gps_update",
        location: point,
        note: `Live GPS updated: ${lat.toFixed(5)}, ${lng.toFixed(5)} (Speed: ${speed} km/h)`,
        actor: "logistics",
        at: now,
      });
      shipment.markModified("trackingEvents");
      await shipment.save();

      await Shipment.findByIdAndUpdate(shipment._id, {
        $set: { currentLocation: point },
      });

      if (shipment.orderId) {
        await Order.findByIdAndUpdate(shipment.orderId, {
          $set: {
            "logisticsBooking.currentLocation": point,
          },
        });
      }
    } else {
      const idToFind = String(shipment.orderId || shipment._id || shipment.id || id);
      const devOrder = findDevOrderById(idToFind);
      if (devOrder) {
        if (!devOrder.logisticsBooking) devOrder.logisticsBooking = {};
        devOrder.logisticsBooking.currentLocation = point;
      }
    }

    return res.status(200).json({
      success: true,
      message: "Live vehicle GPS coordinates updated successfully.",
      shipmentId: shipment.trackingNumber || String(shipment._id || shipment.id),
      currentCoordinates: [lat, lng],
      speed,
      heading,
      updatedAt: now,
    });
  } catch (err) {
    console.error("GPS update error in logistics:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not update GPS coordinates." });
  }
}

router.post("/shipments/:id/gps", handleShipmentGpsUpdate);
router.post("/shipments/:id/location", handleShipmentGpsUpdate);
router.post("/bookings/:id/gps", handleShipmentGpsUpdate);
router.post("/bookings/:id/location", handleShipmentGpsUpdate);

export default router;
