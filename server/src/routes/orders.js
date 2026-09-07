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
import { toLatLng } from "../utils/coords.js";
import {
  createDevOrder,
  findDevOrderById,
  findDevOrdersByBuyer,
  findDevOrdersBySeller,
  createDevShipment,
  findDevShipmentByOrderId,
  findDevShipmentById,
  getAllDevShipments,
  updateDevOrderStatus,
  DEV_ORDERS,
} from "../models/DevOrderStore.js";
import { findDevUserById } from "../models/DevUserStore.js";

const router = Router();

// ─── Delivery Status State Machine (PART 6) ──────────────────────────────────

export const DELIVERY_STATUSES = [
  "CREATED",
  "ASSIGNED",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_PICKUP",
  "PICKED_UP",
  "IN_TRANSIT",
  "ARRIVED_DELIVERY",
  "DELIVERED",
  "COMPLETED",
  "CANCELLED",
];

export const DELIVERY_STATE_MACHINE = {
  CREATED: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["EN_ROUTE_TO_PICKUP", "CANCELLED"],
  EN_ROUTE_TO_PICKUP: ["ARRIVED_PICKUP", "CANCELLED"],
  ARRIVED_PICKUP: ["PICKED_UP", "CANCELLED"],
  PICKED_UP: ["IN_TRANSIT", "CANCELLED"],
  IN_TRANSIT: ["ARRIVED_DELIVERY", "CANCELLED"],
  ARRIVED_DELIVERY: ["DELIVERED", "CANCELLED"],
  DELIVERED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export const DELIVERY_LEGACY_STATUS_MAP = {
  CREATED: "confirmed",
  ASSIGNED: "assigned",
  EN_ROUTE_TO_PICKUP: "at_pickup",
  ARRIVED_PICKUP: "at_pickup",
  PICKED_UP: "in_transit",
  IN_TRANSIT: "in_transit",
  ARRIVED_DELIVERY: "out_for_delivery",
  DELIVERED: "delivered",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
};

export function isValidDeliveryTransition(currentStatus, targetStatus) {
  if (!currentStatus || !targetStatus) return false;
  const current = String(currentStatus).toUpperCase();
  const target = String(targetStatus).toUpperCase();
  const allowed = DELIVERY_STATE_MACHINE[current];
  if (!allowed) return false;
  return allowed.includes(target);
}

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
  const shipLoc = shipment?.currentLocation;
  if (shipLoc) {
    const [lat, lng] = Array.isArray(shipLoc) ? shipLoc : (shipLoc.coordinates || [0, 0]);
    if (lat !== 0 || lng !== 0) {
      return `${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`;
    }
  }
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
  let driverName = "";
  let driverPhone = "";
  let vehicleNumber = "";

  const logisticsUserId = shipment?.logisticsPartnerId || (navTrip?.driverId ? navTrip.driverId : null);
  if (logisticsUserId) {
    if (mongoose.connection.readyState === 1) {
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
    } else {
      const logUser = findDevUserById(logisticsUserId);
      if (logUser) {
        driverName = logUser.name || "";
        driverPhone = logUser.mobile || "";
        vehicleNumber =
          logUser.logisticsProfile?.vehicleNumber ||
          logUser.vehicleNumber ||
          shipment?.vehicleNumber ||
          "";
      }
    }
  }
  // Fallback to shipment/navTrip's direct fields if User lookup failed
  if (!driverName && (shipment?.driverName || navTrip?.driverName)) driverName = shipment?.driverName || navTrip?.driverName;
  if (!vehicleNumber && (shipment?.vehicleNumber || navTrip?.vehicleNumber)) vehicleNumber = shipment?.vehicleNumber || navTrip?.vehicleNumber;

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

  // Real coordinates (Leaflet [lat, lng]) for the live map — never fabricated.
  const currentCoordinates =
    toLatLng(navTrip?.currentLocation?.coordinates) ||
    toLatLng(navTrip?.currentLocation) ||
    toLatLng(shipment?.currentLocation);
  const pickupCoordinates =
    toLatLng(navTrip?.pickupCoordinates) ||
    toLatLng(shipment?.pickupCoordinates) ||
    toLatLng(contract?.pickupCoordinates) ||
    null;
  const dropoffCoordinates =
    toLatLng(navTrip?.dropoffCoordinates) ||
    toLatLng(shipment?.deliveryCoordinates) ||
    toLatLng(contract?.deliveryCoordinates) ||
    null;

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
        verified: Boolean(contract.pickupOtp.verified || contract.pickupOtp.verifiedAt),
        expired: contract.pickupOtp.expiresAt ? new Date() > new Date(contract.pickupOtp.expiresAt) : false,
        expiresAt: contract.pickupOtp.expiresAt || null,
        attempts: contract.pickupOtp.attempts || 0,
        attemptsRemaining: Math.max(0, (contract.pickupOtp.maxAttempts || 5) - (contract.pickupOtp.attempts || 0)),
      }
    : null;

  const deliveryOtpState = navTrip?.dropoffOtp
    ? {
        generated: Boolean(navTrip.dropoffOtp.generatedAt),
        verified: Boolean(navTrip.dropoffOtp.verified),
        expired: navTrip.dropoffOtp.expiresAt ? new Date() > new Date(navTrip.dropoffOtp.expiresAt) : false,
        expiresAt: navTrip.dropoffOtp.expiresAt || null,
        attempts: navTrip.dropoffOtp.attempts || 0,
        attemptsRemaining: Math.max(0, (navTrip.dropoffOtp.maxAttempts || 5) - (navTrip.dropoffOtp.attempts || 0)),
      }
    : contract.deliveryOtp
    ? {
        generated: Boolean(contract.deliveryOtp.generatedAt),
        verified: Boolean(contract.deliveryOtp.verified || contract.deliveryOtp.verifiedAt),
        expired: contract.deliveryOtp.expiresAt ? new Date() > new Date(contract.deliveryOtp.expiresAt) : false,
        expiresAt: contract.deliveryOtp.expiresAt || null,
        attempts: contract.deliveryOtp.attempts || 0,
        attemptsRemaining: Math.max(0, (contract.deliveryOtp.maxAttempts || 5) - (contract.deliveryOtp.attempts || 0)),
      }
    : null;

  // Route history from Shipment tracking events or NavigationTrip milestones
  const history = buildHistory(contract, shipment, navTrip);

  return {
    orderId: contract.orderNumber || contract.contractNumber || String(contract._id || contract.id),
    contractId: String(contract._id || contract.id),
    crop: cropName,
    quantity,
    status: displayStatus,
    deliveryStatus: contract.deliveryStatus || shipment?.deliveryStatus || "CREATED",
    driverName: driverName || "Not assigned",
    driverPhone: driverPhone || "",
    vehicleNumber: vehicleNumber || "Not assigned",
    currentLocation,
    currentCoordinates,
    pickupCoordinates,
    dropoffCoordinates,
    eta,
    progressPercent,
    navigationId: navTrip?.navigationId || null,
    shipmentId: shipment ? String(shipment._id || shipment.id) : null,
    pickupAddress: shipment?.pickupAddress || navTrip?.pickupAddress || contract.pickupAddress || contract.notes || "",
    deliveryAddress: shipment?.deliveryAddress || navTrip?.dropoffAddress || contract.deliveryAddress || "",
    pickupOtpState,
    deliveryOtpState,
    pickupOtpVerified: Boolean(navTrip?.pickupOtp?.verified || contract.pickupOtp?.verifiedAt || contract.pickupOtp?.verified || shipment?.pickedUp),
    deliveryOtpVerified: Boolean(navTrip?.dropoffOtp?.verified || contract.deliveryOtp?.verifiedAt || contract.deliveryOtp?.verified || shipment?.delivered),
    history,
  };
}

function buildHistory(contract, shipment, navTrip) {
  const events = [];

  // Order/Contract confirmed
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
 * POST /api/orders
 * Create a new real order and automatically create its linked logistics task (Shipment).
 * Prevents duplicate orders and duplicate logistics tasks.
 */
router.post("/", authenticate, async (req, res) => {
  const buyerId = req.user._id || req.user.id;
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const {
    sellerId,
    items,
    pickupAddress,
    deliveryAddress,
    pickupCoordinates,
    deliveryCoordinates,
    notes,
    deliveryFee = 0,
    sourcingMode = "STANDARD",
  } = body;

  if (!sellerId) {
    return res.status(400).json({ error: "validation", message: "sellerId is required." });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "validation", message: "items must contain at least one item." });
  }

  // Deduplication check: same buyer, seller, and first crop item within last 15 seconds on a pending/created order
  const firstCrop = String(items[0]?.cropName || "").trim().toLowerCase();
  const fifteenSecsAgo = new Date(Date.now() - 15000);
  let duplicateOrder = null;
  if (mongoose.connection.readyState === 1) {
    try {
      duplicateOrder = await Order.findOne({
        buyerId,
        sellerId,
        "items.0.cropName": items[0]?.cropName,
        deliveryStatus: "CREATED",
        createdAt: { $gte: fifteenSecsAgo },
      }).sort({ createdAt: -1 });
    } catch (_) {}
  }
  if (!duplicateOrder) {
    const recentDev = findDevOrdersByBuyer(buyerId).find(
      (o) =>
        String(o.sellerId) === String(sellerId) &&
        (o.deliveryStatus === "CREATED" || !o.deliveryStatus) &&
        String(o.items?.[0]?.cropName || "").trim().toLowerCase() === firstCrop &&
        new Date(o.createdAt) >= fifteenSecsAgo
    );
    if (recentDev) duplicateOrder = recentDev;
  }

  if (duplicateOrder) {
    // Return existing order to prevent duplicate orders
    let existingShipment = null;
    if (mongoose.connection.readyState === 1) {
      existingShipment = await Shipment.findOne({ orderId: duplicateOrder._id });
    }
    if (!existingShipment) {
      existingShipment = findDevShipmentByOrderId(duplicateOrder._id ? duplicateOrder._id.toString() : duplicateOrder.id);
    }
    return res.status(200).json({
      success: true,
      message: "Order already placed recently. Returning existing order.",
      isDuplicate: true,
      order: duplicateOrder,
      shipment: existingShipment,
    });
  }

  // Calculate totals and validate items
  let subtotal = 0;
  const validatedItems = [];
  for (const it of items) {
    const qty = Number(it.quantity) || 1;
    const price = Number(it.unitPrice) || 0;
    const lineTotal = qty * price;
    subtotal += lineTotal;
    validatedItems.push({
      listingId: (it.listingId && mongoose.Types.ObjectId.isValid(it.listingId))
        ? new mongoose.Types.ObjectId(String(it.listingId))
        : new mongoose.Types.ObjectId(),
      cropName: String(it.cropName || "Produce").trim(),
      quantity: qty,
      unit: it.unit || "kg",
      unitPrice: price,
      lineTotal,
    });
  }

  const totalAmount = subtotal + Number(deliveryFee || 0);

  // Normalize coordinates: Leaflet uses [lat, lng]
  let normPickupCoords = [0, 0];
  if (Array.isArray(pickupCoordinates) && pickupCoordinates.length === 2) {
    normPickupCoords = [Number(pickupCoordinates[0]), Number(pickupCoordinates[1])];
  }
  let normDeliveryCoords = [0, 0];
  if (Array.isArray(deliveryCoordinates) && deliveryCoordinates.length === 2) {
    normDeliveryCoords = [Number(deliveryCoordinates[0]), Number(deliveryCoordinates[1])];
  }

  const orderPayload = {
    buyerId,
    sellerId,
    items: validatedItems,
    subtotal,
    deliveryFee: Number(deliveryFee) || 0,
    totalAmount,
    status: "confirmed",
    deliveryStatus: "CREATED",
    pickupAddress: pickupAddress || "Farmer Farm Gate",
    deliveryAddress: deliveryAddress || req.user.location || "Buyer Receiving Facility",
    deliveryCoordinates: {
      type: "Point",
      coordinates: normDeliveryCoords,
    },
    pickupCoordinates: normPickupCoords,
    notes: notes || "",
    payment: { status: "unpaid", amount: totalAmount, method: "cash" },
    statusLog: [{ status: "confirmed", deliveryStatus: "CREATED", note: "Order placed." }],
  };

  let order = null;
  if (mongoose.connection.readyState === 1) {
    try {
      order = await Order.create(orderPayload);
    } catch (err) {
      console.error("Order creation DB error:", err.message);
    }
  }
  if (!order) {
    order = createDevOrder(orderPayload);
  } else {
    createDevOrder({
      ...orderPayload,
      _id: order._id,
      id: order._id.toString(),
      orderNumber: order.orderNumber,
      createdAt: order.createdAt,
    });
  }

  // Auto-create linked Shipment logistics task
  // Requirement 5: Do not create duplicate logistics tasks
  let shipment = null;
  const orderIdStr = order._id ? order._id.toString() : order.id;

  if (mongoose.connection.readyState === 1) {
    try {
      shipment = await Shipment.findOne({ orderId: order._id });
    } catch (_) {}
  }
  if (!shipment) {
    shipment = findDevShipmentByOrderId(orderIdStr);
  }

  if (!shipment) {
    const shipmentPayload = {
      orderId: order._id,
      sellerId: order.sellerId,
      buyerId: order.buyerId,
      status: "assigned",
      deliveryStatus: "CREATED",
      pickupAddress: order.pickupAddress,
      deliveryAddress: order.deliveryAddress,
      pickupCoordinates: normPickupCoords,
      deliveryCoordinates: normDeliveryCoords,
      trackingEvents: [
        {
          type: "created",
          status: "assigned",
          note: `Logistics task created for Order ${order.orderNumber || orderIdStr}.`,
          actor: "system",
          at: new Date(),
        },
      ],
    };

    if (mongoose.connection.readyState === 1) {
      try {
        shipment = await Shipment.create(shipmentPayload);
      } catch (shipErr) {
        console.error("Shipment DB create error:", shipErr.message);
      }
    }
    if (!shipment) {
      shipment = createDevShipment(shipmentPayload);
    } else {
      createDevShipment({
        ...shipmentPayload,
        _id: shipment._id,
        id: shipment._id.toString(),
        trackingNumber: shipment.trackingNumber,
        createdAt: shipment.createdAt,
      });
    }
  }

  return res.status(201).json({
    success: true,
    message: "Order placed and logistics task assigned.",
    order: typeof order.toJSON === "function" ? order.toJSON() : order,
    shipment: typeof shipment.toJSON === "function" ? shipment.toJSON() : shipment,
  });
});

/**
 * GET /api/orders/farmer
 * Returns all orders where the authenticated farmer is the seller.
 * Combines direct Orders (from retailers/consumers/wholesalers) AND Forward Contracts.
 */
router.get("/farmer", authenticate, async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    const devOrders = findDevOrdersBySeller(req.user._id);
    const formatted = devOrders.map((o) => {
      const items = o.items || [];
      const crop = items.map((i) => i.cropName).join(", ") || "Fresh Produce";
      const qty = items.map((i) => `${i.quantity} ${i.unit || "kg"}`).join(", ");
      const buyer = findDevUserById(o.buyerId);
      return {
        id: o.orderNumber || String(o.id || o._id),
        orderId: o.orderNumber || String(o.id || o._id),
        crop,
        quantity: qty,
        status: o.status || "placed",
        deliveryStatus: o.deliveryStatus || "CREATED",
        rawStatus: o.status,
        buyerName: buyer?.name || "Verified Buyer",
        buyerMobile: buyer?.mobile || "",
        buyerLocation: o.deliveryAddress || buyer?.location || "",
        totalAmount: o.totalAmount,
        createdAt: o.createdAt,
        type: "direct_order",
      };
    });
    return res.json({ success: true, count: formatted.length, orders: formatted });
  }

  try {
    const [realOrders, contracts] = await Promise.all([
      Order.find({ sellerId: req.user._id }).populate("buyerId", "name mobile location").sort({ createdAt: -1 }).lean(),
      Contract.find({ sellerId: req.user._id }).populate("buyerId", "name mobile location").sort({ createdAt: -1 }).lean(),
    ]);

    const statusMap = {
      pending: "placed",
      confirmed: "placed",
      payment_pending: "placed",
      payment_received_escrow: "placed",
      ready_for_pickup: "assigned",
      in_transit: "inTransit",
      out_for_delivery: "out_for_delivery",
      delivered: "delivered",
      completed: "delivered",
      cancelled: "cancelled",
      active: "placed",
      in_progress: "inTransit",
    };

    const formattedOrders = (realOrders || []).map((o) => {
      const items = o.items || [];
      const crop = items.map((i) => i.cropName).join(", ") || "Fresh Produce";
      const qty = items.map((i) => `${i.quantity} ${i.unit || "kg"}`).join(", ");
      return {
        id: o.orderNumber || String(o._id),
        orderId: o.orderNumber || String(o._id),
        crop,
        quantity: qty,
        status: statusMap[o.status] || o.status || "placed",
        deliveryStatus: o.deliveryStatus || "CREATED",
        rawStatus: o.status,
        buyerName: o.buyerId?.name || "Verified Buyer",
        buyerMobile: o.buyerId?.mobile || "",
        buyerLocation: o.deliveryAddress || o.buyerId?.location || "",
        totalAmount: o.totalAmount,
        createdAt: o.createdAt,
        type: "direct_order",
      };
    });

    const formattedContracts = (contracts || []).map((c) => ({
      id: c.contractNumber || String(c._id),
      orderId: c.contractNumber || String(c._id),
      contractId: String(c._id),
      crop: c.cropName || "",
      quantity: c.quantity ? `${c.quantity} ${c.unit || ""}`.trim() : "",
      status: statusMap[c.status] || (c.status === "delivered" || c.status === "completed" ? "delivered" : c.status === "in_progress" ? "inTransit" : "placed"),
      deliveryStatus: c.deliveryStatus || "CREATED",
      rawStatus: c.status,
      buyerName: c.buyerId?.name || "Verified Wholesaler",
      buyerMobile: c.buyerId?.mobile || "",
      buyerLocation: c.deliveryAddress || c.buyerId?.location || "",
      totalAmount: c.contractValue,
      createdAt: c.createdAt,
      type: "forward_contract",
    }));

    const allOrders = [...formattedOrders, ...formattedContracts].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    return res.json({ success: true, count: allOrders.length, orders: allOrders });
  } catch (err) {
    console.error("List farmer orders error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch orders." });
  }
});

/**
 * GET /api/orders/buyer
 * Returns orders placed by the authenticated buyer.
 */
router.get("/buyer", authenticate, async (req, res) => {
  try {
    let orders = [];
    if (mongoose.connection.readyState === 1) {
      const dbOrders = await Order.find({ buyerId: req.user._id })
        .populate("sellerId", "name mobile location")
        .sort({ createdAt: -1 })
        .lean();
      orders = (dbOrders || []).map((o) => ({
        ...o,
        deliveryStatus: o.deliveryStatus || "CREATED",
      }));
    } else {
      orders = findDevOrdersByBuyer(req.user._id).map((o) => {
        const seller = findDevUserById(o.sellerId);
        return {
          ...o,
          deliveryStatus: o.deliveryStatus || "CREATED",
          sellerId: seller ? { name: seller.name, mobile: seller.mobile, location: seller.location } : { name: "Farmer Seller" },
        };
      });
    }
    return res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: "Could not fetch buyer orders." });
  }
});

/**
 * GET /api/orders/:orderId/tracking
 * Returns full real-time tracking info for an Order or Contract.
 */
router.get("/:orderId/tracking", authenticate, async (req, res) => {
  const { orderId } = req.params;

  try {
    const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
    const isLogistics =
      userRoles.includes("logistics") ||
      userRoles.includes("admin") ||
      req.user.role === "logistics" ||
      req.user.primaryRole === "logistics" ||
      req.user.role === "admin";
    const userAccessQuery = isLogistics ? {} : { $or: [{ sellerId: req.user._id }, { buyerId: req.user._id }] };

    let doc = null;
    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(orderId)) {
        doc = await Order.findOne({ _id: orderId, ...userAccessQuery }).lean();
        if (!doc) {
          doc = await Contract.findOne({ _id: orderId, ...userAccessQuery }).lean();
        }
      }
      if (!doc) {
        doc = await Order.findOne({ orderNumber: orderId.toUpperCase(), ...userAccessQuery }).lean();
        if (!doc) {
          doc = await Contract.findOne({ contractNumber: orderId.toUpperCase(), ...userAccessQuery }).lean();
        }
      }
    } else {
      doc = findDevOrderById(orderId);
      if (!doc) {
        for (const o of DEV_ORDERS.values()) {
          if (o.orderNumber === orderId.toUpperCase() || String(o.id) === orderId) {
            doc = o;
            break;
          }
        }
      }
    }
    if (!doc) {
      // Order not found for this caller. Distinguish "does not exist" from
      // "exists but caller is not a party" (mirrors the dev-store fallback and
      // the OTP helper so access control is consistent across both paths).
      if (!isLogistics && mongoose.connection.readyState === 1) {
        let existingAny = null;
        if (mongoose.Types.ObjectId.isValid(orderId)) {
          existingAny = (await Order.findOne({ _id: orderId })) || (await Contract.findOne({ _id: orderId }));
        }
        if (!existingAny) {
          existingAny = (await Order.findOne({ orderNumber: orderId.toUpperCase() })) || (await Contract.findOne({ contractNumber: orderId.toUpperCase() }));
        }
        if (existingAny) {
          return res.status(403).json({ error: "forbidden", message: "You are not authorized to view tracking for this order." });
        }
      }
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    if (!isLogistics) {
      const uId = String(req.user._id || req.user.id);
      const sId = String(doc.sellerId?._id || doc.sellerId);
      const bId = String(doc.buyerId?._id || doc.buyerId);
      if (sId !== uId && bId !== uId) {
        return res.status(403).json({ error: "forbidden", message: "You are not authorized to view tracking for this order." });
      }
    }

    // Find linked Shipment
    let shipment = null;
    if (mongoose.connection.readyState === 1) {
      shipment = await Shipment.findOne({
        $or: [{ orderId: doc._id }, { orderId: String(doc._id) }, { _id: doc.shipmentId }],
      }).lean();
    }
    if (!shipment) {
      shipment = findDevShipmentByOrderId(doc._id ? doc._id.toString() : doc.id);
    }

    // Find linked NavigationTrip
    let navTrip = null;
    if (mongoose.connection.readyState === 1) {
      navTrip = await NavigationTrip.findOne({
        $or: [
          { orderId: String(doc._id) },
          { orderId: doc.orderNumber },
          { orderId: doc.contractNumber },
          { shipmentId: shipment?._id ? String(shipment._id) : null },
        ],
      })
        .sort({ createdAt: -1 })
        .lean();
    }

    const tracking = await buildTrackingData(doc, shipment, navTrip);
    return res.json({ success: true, tracking });
  } catch (err) {
    console.error("Tracking fetch error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch tracking data." });
  }
});

/**
 * POST /api/orders/:orderId/transition
 * Delivery status state machine transition.
 * Validates target status against current status allowed transitions.
 * Prevents invalid status jumps.
 */
router.post("/:orderId/transition", authenticate, async (req, res) => {
  const { orderId } = req.params;
  const { targetStatus, note, reason } = req.body || {};

  if (!targetStatus) {
    return res.status(400).json({ error: "validation", message: "targetStatus is required." });
  }

  const normalizedTarget = String(targetStatus).toUpperCase();
  if (!DELIVERY_STATUSES.includes(normalizedTarget)) {
    return res.status(400).json({
      error: "invalid_status",
      message: `Status '${targetStatus}' is not a valid delivery status. Valid statuses: ${DELIVERY_STATUSES.join(", ")}`,
      validStatuses: DELIVERY_STATUSES,
    });
  }

  const userRoles = req.user.roles || [req.user.role, req.user.primaryRole].filter(Boolean);
  const isLogistics =
    userRoles.includes("logistics") ||
    userRoles.includes("admin") ||
    req.user.role === "logistics" ||
    req.user.primaryRole === "logistics" ||
    req.user.role === "admin";
  const userAccessQuery = isLogistics ? {} : { $or: [{ sellerId: req.user._id }, { buyerId: req.user._id }] };

  let doc = null;

  if (mongoose.connection.readyState === 1) {
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      doc = await Order.findOne({ _id: orderId, ...userAccessQuery });
      if (!doc) {
        doc = await Contract.findOne({ _id: orderId, ...userAccessQuery });
      }
    }
    if (!doc) {
      doc = await Order.findOne({ orderNumber: orderId.toUpperCase(), ...userAccessQuery });
      if (!doc) {
        doc = await Contract.findOne({ contractNumber: orderId.toUpperCase(), ...userAccessQuery });
      }
    }
  }

  if (!doc) {
    doc = findDevOrderById(orderId);
    if (!doc) {
      for (const o of DEV_ORDERS.values()) {
        if (o.orderNumber === orderId.toUpperCase() || String(o.id) === orderId) {
          doc = o;
          break;
        }
      }
    }
    if (doc && !isLogistics) {
      const uId = String(req.user._id || req.user.id);
      const sId = String(doc.sellerId?._id || doc.sellerId);
      const bId = String(doc.buyerId?._id || doc.buyerId);
      if (sId !== uId && bId !== uId) {
        return res.status(403).json({ error: "forbidden", message: "Access denied to order." });
      }
    }
  }

  if (!doc) {
    return res.status(404).json({ error: "not_found", message: "Order not found or access denied." });
  }

  const currentStatus = (doc.deliveryStatus || "CREATED").toUpperCase();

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
  const transitionNote = note || reason || `Transitioned from ${currentStatus} to ${normalizedTarget}`;
  const actorRole = req.user.role || "user";

  // Update Mongo document
  if (doc.save && typeof doc.save === "function") {
    doc.deliveryStatus = normalizedTarget;
    doc.status = legacyStatus;
    if (normalizedTarget === "DELIVERED") {
      doc.deliveredAt = new Date();
    }
    if (normalizedTarget === "COMPLETED") {
      doc.completedAt = new Date();
    }
    if (!Array.isArray(doc.statusLog)) {
      doc.statusLog = [];
    }
    doc.statusLog.push({
      status: legacyStatus,
      deliveryStatus: normalizedTarget,
      note: transitionNote,
      actor: actorRole,
      at: new Date(),
    });
    await doc.save();

    // Update linked Shipment
    await Shipment.updateMany(
      { $or: [{ orderId: doc._id }, { orderId: String(doc._id) }, { _id: doc.shipmentId }] },
      {
        $set: {
          deliveryStatus: normalizedTarget,
          status: legacyStatus,
          ...(normalizedTarget === "PICKED_UP" ? { pickedUp: true, pickedUpAt: new Date() } : {}),
          ...(normalizedTarget === "DELIVERED" ? { delivered: true, deliveredAt: new Date() } : {}),
        },
        $push: {
          trackingEvents: {
            type: "status_transition",
            deliveryStatus: normalizedTarget,
            status: legacyStatus,
            note: transitionNote,
            actor: actorRole,
            at: new Date(),
          },
        },
      }
    );
  }

  // Update DevOrderStore in memory
  const idToUpdate = doc._id ? String(doc._id) : String(doc.id || doc.orderNumber);
  updateDevOrderStatus(idToUpdate, normalizedTarget, transitionNote, actorRole);
  if (doc.orderNumber && doc.orderNumber !== idToUpdate) {
    updateDevOrderStatus(doc.orderNumber, normalizedTarget, transitionNote, actorRole);
  }

  return res.json({
    success: true,
    message: `Delivery status successfully transitioned to ${normalizedTarget}.`,
    orderId: doc.orderNumber || doc.contractNumber || String(doc._id || doc.id),
    previousStatus: currentStatus,
    currentStatus: normalizedTarget,
    deliveryStatus: normalizedTarget,
    legacyStatus,
    allowedTransitions: DELIVERY_STATE_MACHINE[normalizedTarget] || [],
  });
});

/**
 * Helper to find Order or Contract by orderId for OTP routes.
 * Supports MongoDB and DevOrderStore fallback, checking caller permissions.
 */
async function findOrderOrContract(orderId, user) {
  let doc = null;
  let isOrder = true;
  let unauthorized = false;

  const uId = String(user?._id || user?.id || "");
  const userRoles = user?.roles || [user?.role, user?.primaryRole].filter(Boolean);
  const isLogistics =
    userRoles.includes("logistics") ||
    userRoles.includes("admin") ||
    user?.role === "logistics" ||
    user?.primaryRole === "logistics" ||
    user?.role === "admin";

  const userAccessQuery = isLogistics ? {} : { $or: [{ sellerId: user?._id }, { buyerId: user?._id }] };

  if (mongoose.connection.readyState === 1) {
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      doc = await Order.findOne({ _id: orderId, ...userAccessQuery });
      if (!doc) {
        doc = await Contract.findOne({ _id: orderId, ...userAccessQuery });
        if (doc) isOrder = false;
      }
    }
    if (!doc) {
      doc = await Order.findOne({ orderNumber: orderId.toUpperCase(), ...userAccessQuery });
      if (!doc) {
        doc = await Contract.findOne({ contractNumber: orderId.toUpperCase(), ...userAccessQuery });
        if (doc) isOrder = false;
      }
    }
    // If not found with user filter, check if order exists to detect unauthorized caller
    if (!doc && !isLogistics) {
      let existingAny = null;
      if (mongoose.Types.ObjectId.isValid(orderId)) {
        existingAny = (await Order.findOne({ _id: orderId })) || (await Contract.findOne({ _id: orderId }));
      }
      if (!existingAny) {
        existingAny = (await Order.findOne({ orderNumber: orderId.toUpperCase() })) || (await Contract.findOne({ contractNumber: orderId.toUpperCase() }));
      }
      if (existingAny) {
        unauthorized = true;
      }
    }
  }

  if (!doc) {
    doc = findDevOrderById(orderId);
    if (!doc) {
      for (const o of DEV_ORDERS.values()) {
        if (o.orderNumber === orderId.toUpperCase() || String(o.id) === orderId) {
          doc = o;
          break;
        }
      }
    }
    if (doc && !isLogistics && uId) {
      const sId = String(doc.sellerId?._id || doc.sellerId);
      const bId = String(doc.buyerId?._id || doc.buyerId);
      if (sId !== uId && bId !== uId) {
        unauthorized = true;
        doc = null;
      }
    }
  }

  return { doc, isOrder, unauthorized };
}

/**
 * POST /api/orders/:orderId/otp/pickup/generate
 * Generates a pickup OTP for the order.
 */
router.post("/:orderId/otp/pickup/generate", authenticate, async (req, res) => {
  const { orderId } = req.params;

  try {
    const { doc, isOrder, unauthorized } = await findOrderOrContract(orderId, req.user);
    if (unauthorized) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to generate OTP for this order." });
    }
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Check if pickup is already verified
    if (doc.pickupOtp?.status === "verified" || doc.pickupOtp?.verifiedAt) {
      return res.status(400).json({ error: "already_verified", message: "Pickup OTP has already been verified." });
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

    doc.pickupOtp = otpData;
    if (doc.save && typeof doc.save === "function") {
      await doc.save();
    }

    // Sync DevOrderStore
    const idToUpdate = doc._id ? String(doc._id) : String(doc.id || doc.orderNumber);
    const devOrder = findDevOrderById(idToUpdate) || (doc.orderNumber ? findDevOrderById(doc.orderNumber) : null);
    if (devOrder) {
      devOrder.pickupOtp = { ...otpData };
    }

    // Also sync NavigationTrip if present
    try {
      if (mongoose.connection.readyState === 1) {
        await NavigationTrip.updateOne(
          {
            $or: [
              { orderId: String(doc._id) },
              { orderId: doc.orderNumber },
              { orderId: doc.contractNumber },
            ],
          },
          {
            $set: {
              pickupOtp: {
                code,
                hashedCode: hashOtp(code),
                generatedAt: now,
                expiresAt,
                attempts: 0,
                maxAttempts: 5,
                verified: false,
              },
            },
          }
        );
      }
    } catch (_) {}

    return res.json({
      success: true,
      message: "Pickup OTP generated successfully.",
      otpCode: code,
      expiresAt,
      maxAttempts: 5,
    });
  } catch (err) {
    console.error("Pickup OTP generate error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not generate pickup OTP." });
  }
});

/**
 * POST /api/orders/:orderId/otp/pickup/verify
 * Verifies the pickup OTP. Advances status across Order and Shipment to PICKED_UP.
 */
router.post("/:orderId/otp/pickup/verify", authenticate, async (req, res) => {
  const { orderId } = req.params;
  const { otp, code } = req.body || {};
  const enteredOtp = otp || code;

  if (!enteredOtp) return res.status(400).json({ error: "validation", message: "OTP code is required." });

  try {
    const { doc, isOrder, unauthorized } = await findOrderOrContract(orderId, req.user);
    if (unauthorized) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to verify this order." });
    }
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Check if OTP was generated
    if (!doc.pickupOtp?.code) {
      return res.status(400).json({ error: "no_otp", message: "No pickup OTP generated yet." });
    }

    // Requirement 14: Do not allow repeated successful verification
    if (doc.pickupOtp.status === "verified" || doc.pickupOtp.verifiedAt) {
      return res.status(400).json({ error: "already_verified", message: "Pickup OTP has already been verified." });
    }

    // Requirement 6: Expired OTP must fail
    if (doc.pickupOtp.expiresAt && new Date() > new Date(doc.pickupOtp.expiresAt)) {
      doc.pickupOtp.status = "expired";
      if (doc.save && typeof doc.save === "function") await doc.save();
      return res.status(400).json({ error: "otp_expired", message: "Pickup OTP has expired. Please regenerate a new OTP." });
    }

    // Requirement 7: Limit failed attempts
    const maxAttempts = doc.pickupOtp.maxAttempts || 5;
    if ((doc.pickupOtp.attempts || 0) >= maxAttempts) {
      doc.pickupOtp.status = "failed";
      if (doc.save && typeof doc.save === "function") await doc.save();
      return res.status(400).json({ error: "max_attempts_exceeded", message: "Maximum OTP verification attempts exceeded. Please generate a new OTP." });
    }

    // Increment attempts
    doc.pickupOtp.attempts = (doc.pickupOtp.attempts || 0) + 1;

    // Requirement 5: Wrong OTP must fail
    if (String(enteredOtp).trim() !== String(doc.pickupOtp.code).trim()) {
      if (doc.pickupOtp.attempts >= maxAttempts) {
        doc.pickupOtp.status = "failed";
      }
      if (doc.save && typeof doc.save === "function") await doc.save();
      const devOrder = findDevOrderById(doc._id ? String(doc._id) : String(doc.id || doc.orderNumber));
      if (devOrder && devOrder.pickupOtp) {
        devOrder.pickupOtp.attempts = doc.pickupOtp.attempts;
        devOrder.pickupOtp.status = doc.pickupOtp.status;
      }
      const remaining = Math.max(0, maxAttempts - doc.pickupOtp.attempts);
      return res.status(400).json({
        error: "invalid_otp",
        message: `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
        attemptsRemaining: remaining,
      });
    }

    // Correct OTP verified!
    const verifiedTimestamp = new Date();
    const verifierId = req.user._id || req.user.id;
    const actorRole = req.user.role || "logistics";

    // Requirement 8, 9, 10: Save timestamp, status, authenticated verifier
    doc.pickupOtp.status = "verified";
    doc.pickupOtp.verified = true;
    doc.pickupOtp.verifiedAt = verifiedTimestamp;
    doc.pickupOtp.verifiedBy = verifierId;

    // Requirement 11: Successful pickup OTP -> PICKED_UP
    doc.deliveryStatus = "PICKED_UP";
    doc.status = isOrder ? "in_transit" : "in_progress";
    doc.pickedUp = true;
    doc.pickedUpAt = verifiedTimestamp;
    if (!Array.isArray(doc.statusLog)) doc.statusLog = [];
    doc.statusLog.push({
      status: doc.status,
      deliveryStatus: "PICKED_UP",
      note: "Pickup OTP verified. Goods handed over.",
      actor: actorRole,
      at: verifiedTimestamp,
    });

    if (doc.save && typeof doc.save === "function") {
      await doc.save();
    }

    // Update linked Shipment
    if (mongoose.connection.readyState === 1) {
      await Shipment.updateMany(
        { $or: [{ orderId: doc._id }, { orderId: String(doc._id) }, { _id: doc.shipmentId }] },
        {
          $set: {
            deliveryStatus: "PICKED_UP",
            status: "in_transit",
            pickedUp: true,
            pickedUpAt: verifiedTimestamp,
            pickupOtpVerified: true,
          },
          $push: {
            trackingEvents: {
              type: "pickup_otp_verified",
              deliveryStatus: "PICKED_UP",
              status: "in_transit",
              note: "Pickup OTP verified by driver.",
              actor: actorRole,
              at: verifiedTimestamp,
            },
          },
        }
      );
    }

    // Update in-memory dev store
    const idToUpdate = doc._id ? String(doc._id) : String(doc.id || doc.orderNumber);
    updateDevOrderStatus(idToUpdate, "PICKED_UP", "Pickup OTP verified", actorRole);
    const devOrder = findDevOrderById(idToUpdate) || (doc.orderNumber ? findDevOrderById(doc.orderNumber) : null);
    if (devOrder) {
      devOrder.pickupOtp = { ...doc.pickupOtp };
      devOrder.deliveryStatus = "PICKED_UP";
      devOrder.pickedUp = true;
      devOrder.pickedUpAt = verifiedTimestamp;
    }

    return res.json({
      success: true,
      message: "Pickup OTP verified successfully. Goods marked as PICKED_UP.",
      orderId: doc.orderNumber || doc.contractNumber || String(doc._id || doc.id),
      deliveryStatus: "PICKED_UP",
      verifiedAt: verifiedTimestamp,
      verifiedBy: verifierId,
    });
  } catch (err) {
    console.error("Pickup OTP verify error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not verify pickup OTP." });
  }
});

/**
 * POST /api/orders/:orderId/otp/delivery/generate
 * Generates a delivery OTP for the order.
 * Requirement 13: Delivery OTP cannot be generated before pickup.
 */
router.post("/:orderId/otp/delivery/generate", authenticate, async (req, res) => {
  const { orderId } = req.params;

  try {
    const { doc, isOrder, unauthorized } = await findOrderOrContract(orderId, req.user);
    if (unauthorized) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to generate delivery OTP for this order." });
    }
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Requirement 13: Do not allow delivery OTP before pickup
    const currentDeliveryStatus = (doc.deliveryStatus || "CREATED").toUpperCase();
    const validPreDeliveryStatuses = ["PICKED_UP", "IN_TRANSIT", "ARRIVED_DELIVERY", "DELIVERED", "COMPLETED"];
    if (!validPreDeliveryStatuses.includes(currentDeliveryStatus)) {
      return res.status(400).json({
        error: "pickup_required",
        message: `Delivery OTP cannot be generated before order pickup. Current status is ${currentDeliveryStatus}.`,
        currentStatus: currentDeliveryStatus,
      });
    }

    // Requirement 14: Do not allow if already verified
    if (doc.deliveryOtp?.status === "verified" || doc.deliveryOtp?.verifiedAt) {
      return res.status(400).json({ error: "already_verified", message: "Delivery OTP has already been verified." });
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

    doc.deliveryOtp = otpData;
    if (doc.save && typeof doc.save === "function") {
      await doc.save();
    }

    // Sync DevOrderStore
    const idToUpdate = doc._id ? String(doc._id) : String(doc.id || doc.orderNumber);
    const devOrder = findDevOrderById(idToUpdate) || (doc.orderNumber ? findDevOrderById(doc.orderNumber) : null);
    if (devOrder) {
      devOrder.deliveryOtp = { ...otpData };
    }

    // Sync NavigationTrip if present
    try {
      if (mongoose.connection.readyState === 1) {
        await NavigationTrip.updateOne(
          {
            $or: [
              { orderId: String(doc._id) },
              { orderId: doc.orderNumber },
              { orderId: doc.contractNumber },
            ],
          },
          {
            $set: {
              dropoffOtp: {
                code,
                hashedCode: hashOtp(code),
                generatedAt: now,
                expiresAt,
                attempts: 0,
                maxAttempts: 5,
                verified: false,
              },
            },
          }
        );
      }
    } catch (_) {}

    return res.json({
      success: true,
      message: "Delivery OTP generated successfully.",
      otpCode: code,
      expiresAt,
      maxAttempts: 5,
    });
  } catch (err) {
    console.error("Delivery OTP generate error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not generate delivery OTP." });
  }
});

/**
 * POST /api/orders/:orderId/otp/delivery/verify
 * Verifies the delivery OTP. Marks order as DELIVERED across Order and Shipment.
 * Requirement 13: Delivery OTP cannot be verified before pickup.
 */
router.post("/:orderId/otp/delivery/verify", authenticate, async (req, res) => {
  const { orderId } = req.params;
  const { otp, code } = req.body || {};
  const enteredOtp = otp || code;

  if (!enteredOtp) return res.status(400).json({ error: "validation", message: "OTP code is required." });

  try {
    const { doc, isOrder, unauthorized } = await findOrderOrContract(orderId, req.user);
    if (unauthorized) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to verify this order." });
    }
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Requirement 13: Do not allow delivery OTP before pickup
    const currentDeliveryStatus = (doc.deliveryStatus || "CREATED").toUpperCase();
    const validPreDeliveryStatuses = ["PICKED_UP", "IN_TRANSIT", "ARRIVED_DELIVERY", "DELIVERED", "COMPLETED"];
    if (!validPreDeliveryStatuses.includes(currentDeliveryStatus)) {
      return res.status(400).json({
        error: "pickup_required",
        message: `Delivery OTP cannot be verified before order pickup. Current status is ${currentDeliveryStatus}.`,
        currentStatus: currentDeliveryStatus,
      });
    }

    // Check if delivery OTP was generated
    if (!doc.deliveryOtp?.code) {
      return res.status(400).json({ error: "no_otp", message: "No delivery OTP generated yet." });
    }

    // Requirement 14: Do not allow repeated successful verification
    if (doc.deliveryOtp.status === "verified" || doc.deliveryOtp.verifiedAt) {
      return res.status(400).json({ error: "already_verified", message: "Delivery OTP has already been verified." });
    }

    // Requirement 6: Expired OTP must fail
    if (doc.deliveryOtp.expiresAt && new Date() > new Date(doc.deliveryOtp.expiresAt)) {
      doc.deliveryOtp.status = "expired";
      if (doc.save && typeof doc.save === "function") await doc.save();
      return res.status(400).json({ error: "otp_expired", message: "Delivery OTP has expired. Please regenerate a new OTP." });
    }

    // Requirement 7: Limit failed attempts
    const maxAttempts = doc.deliveryOtp.maxAttempts || 5;
    if ((doc.deliveryOtp.attempts || 0) >= maxAttempts) {
      doc.deliveryOtp.status = "failed";
      if (doc.save && typeof doc.save === "function") await doc.save();
      return res.status(400).json({ error: "max_attempts_exceeded", message: "Maximum OTP verification attempts exceeded. Please generate a new OTP." });
    }

    // Increment attempts
    doc.deliveryOtp.attempts = (doc.deliveryOtp.attempts || 0) + 1;

    // Requirement 5: Wrong OTP must fail
    if (String(enteredOtp).trim() !== String(doc.deliveryOtp.code).trim()) {
      if (doc.deliveryOtp.attempts >= maxAttempts) {
        doc.deliveryOtp.status = "failed";
      }
      if (doc.save && typeof doc.save === "function") await doc.save();
      const devOrder = findDevOrderById(doc._id ? String(doc._id) : String(doc.id || doc.orderNumber));
      if (devOrder && devOrder.deliveryOtp) {
        devOrder.deliveryOtp.attempts = doc.deliveryOtp.attempts;
        devOrder.deliveryOtp.status = doc.deliveryOtp.status;
      }
      const remaining = Math.max(0, maxAttempts - doc.deliveryOtp.attempts);
      return res.status(400).json({
        error: "invalid_otp",
        message: `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
        attemptsRemaining: remaining,
      });
    }

    // Correct OTP verified!
    const verifiedTimestamp = new Date();
    const verifierId = req.user._id || req.user.id;
    const actorRole = req.user.role || "logistics";

    // Requirement 8, 9, 10: Save timestamp, status, authenticated verifier
    doc.deliveryOtp.status = "verified";
    doc.deliveryOtp.verified = true;
    doc.deliveryOtp.verifiedAt = verifiedTimestamp;
    doc.deliveryOtp.verifiedBy = verifierId;

    // Requirement 12: Successful delivery OTP -> DELIVERED
    doc.deliveryStatus = "DELIVERED";
    doc.status = "delivered";
    doc.delivered = true;
    doc.deliveredAt = verifiedTimestamp;
    if (!Array.isArray(doc.statusLog)) doc.statusLog = [];
    doc.statusLog.push({
      status: "delivered",
      deliveryStatus: "DELIVERED",
      note: "Delivery OTP verified. Goods delivered to buyer.",
      actor: actorRole,
      at: verifiedTimestamp,
    });

    if (doc.save && typeof doc.save === "function") {
      await doc.save();
    }

    // Update linked Shipment
    if (mongoose.connection.readyState === 1) {
      await Shipment.updateMany(
        { $or: [{ orderId: doc._id }, { orderId: String(doc._id) }, { _id: doc.shipmentId }] },
        {
          $set: {
            deliveryStatus: "DELIVERED",
            status: "delivered",
            delivered: true,
            deliveredAt: verifiedTimestamp,
            deliveryOtpVerified: true,
          },
          $push: {
            trackingEvents: {
              type: "delivery_otp_verified",
              deliveryStatus: "DELIVERED",
              status: "delivered",
              note: "Delivery OTP verified by buyer.",
              actor: actorRole,
              at: verifiedTimestamp,
            },
          },
        }
      );
    }

    // Update in-memory dev store
    const idToUpdate = doc._id ? String(doc._id) : String(doc.id || doc.orderNumber);
    updateDevOrderStatus(idToUpdate, "DELIVERED", "Delivery OTP verified", actorRole);
    const devOrder = findDevOrderById(idToUpdate) || (doc.orderNumber ? findDevOrderById(doc.orderNumber) : null);
    if (devOrder) {
      devOrder.deliveryOtp = { ...doc.deliveryOtp };
      devOrder.deliveryStatus = "DELIVERED";
      devOrder.delivered = true;
      devOrder.deliveredAt = verifiedTimestamp;
    }

    return res.json({
      success: true,
      message: "Delivery OTP verified successfully. Order marked as DELIVERED.",
      orderId: doc.orderNumber || doc.contractNumber || String(doc._id || doc.id),
      deliveryStatus: "DELIVERED",
      verifiedAt: verifiedTimestamp,
      verifiedBy: verifierId,
    });
  } catch (err) {
    console.error("Delivery OTP verify error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not verify delivery OTP." });
  }
});

export default router;
