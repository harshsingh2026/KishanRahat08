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
import Listing from "../models/Listing.js";
import Produce from "../models/Produce.js";
import Shipment from "../models/Shipment.js";
import NavigationTrip from "../models/NavigationTrip.js";
import User from "../models/User.js";
import Payment from "../models/Payment.js";
import OrderMessage from "../models/OrderMessage.js";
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
import {
  createDevPayment,
  findDevPaymentById,
  updateDevPaymentStatus,
  findDevPaymentsByBuyer,
  findDevPaymentsBySeller,
} from "../models/DevPaymentStore.js";
import { findDevUserById } from "../models/DevUserStore.js";
import {
  notifyNewOrder,
  notifyOrderCancelled,
  notifyOrderStatusUpdate,
  notifyLogisticsAssigned,
  notifyPickupOtpGenerated,
  notifyPickupCompleted,
  notifyInTransit,
  notifyDeliveryCompleted,
  notifyPaymentSettled,
  notifyOrderCompleted,
  dispatchNotification,
} from "../services/notificationService.js";
import { submitOrderFeedback, getOrderFeedback } from "./feedback.js";

const router = Router();

// ─── Delivery Status State Machine (PART 6 & PHASE 14) ──────────────────────────

export const DELIVERY_STATUSES = [
  "LOGISTICS_REQUESTED",
  "LOGISTICS_CONFIRMED",
  "LOGISTICS_DECLINED",
  "PENDING",
  "CREATED",
  "CONFIRMED",
  "ASSIGNED",
  "PICKUP_SCHEDULED",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_PICKUP",
  "PICKUP_VERIFIED",
  "PICKED_UP",
  "IN_TRANSIT",
  "ARRIVED_DELIVERY",
  "DELIVERED",
  "PAYMENT_SETTLEMENT_PENDING",
  "SETTLED",
  "COMPLETED",
  "CANCELLED",
];

export const DELIVERY_STATE_MACHINE = {
  LOGISTICS_REQUESTED: ["LOGISTICS_CONFIRMED", "LOGISTICS_DECLINED", "CANCELLED"],
  LOGISTICS_CONFIRMED: ["ASSIGNED", "PICKUP_SCHEDULED", "EN_ROUTE_TO_PICKUP", "ARRIVED_PICKUP", "PICKUP_VERIFIED", "PICKED_UP", "CANCELLED"],
  LOGISTICS_DECLINED: ["LOGISTICS_REQUESTED", "CANCELLED"],
  PENDING: ["CONFIRMED", "CANCELLED"],
  CREATED: ["CONFIRMED", "ASSIGNED", "CANCELLED"],
  CONFIRMED: ["ASSIGNED", "PICKUP_SCHEDULED", "EN_ROUTE_TO_PICKUP", "PICKUP_VERIFIED", "PICKED_UP", "CANCELLED"],
  ASSIGNED: ["PICKUP_SCHEDULED", "EN_ROUTE_TO_PICKUP", "ARRIVED_PICKUP", "PICKUP_VERIFIED", "PICKED_UP", "CANCELLED"],
  PICKUP_SCHEDULED: ["EN_ROUTE_TO_PICKUP", "ARRIVED_PICKUP", "PICKUP_VERIFIED", "PICKED_UP", "CANCELLED", "ASSIGNED"],
  EN_ROUTE_TO_PICKUP: ["ARRIVED_PICKUP", "PICKUP_VERIFIED", "PICKED_UP", "CANCELLED"],
  ARRIVED_PICKUP: ["PICKUP_VERIFIED", "PICKED_UP", "CANCELLED"],
  PICKUP_VERIFIED: ["PICKED_UP", "IN_TRANSIT", "ARRIVED_DELIVERY", "DELIVERED", "CANCELLED"],
  PICKED_UP: ["PICKUP_VERIFIED", "IN_TRANSIT", "ARRIVED_DELIVERY", "DELIVERED", "CANCELLED"],
  IN_TRANSIT: ["ARRIVED_DELIVERY", "DELIVERED", "CANCELLED"],
  ARRIVED_DELIVERY: ["DELIVERED", "CANCELLED"],
  DELIVERED: ["PAYMENT_SETTLEMENT_PENDING", "SETTLED", "COMPLETED"],
  PAYMENT_SETTLEMENT_PENDING: ["SETTLED", "COMPLETED", "CANCELLED"],
  SETTLED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export const DELIVERY_LEGACY_STATUS_MAP = {
  LOGISTICS_REQUESTED: "LOGISTICS_REQUESTED",
  LOGISTICS_CONFIRMED: "LOGISTICS_CONFIRMED",
  LOGISTICS_DECLINED: "LOGISTICS_DECLINED",
  PENDING: "pending",
  CREATED: "placed",
  CONFIRMED: "confirmed",
  ASSIGNED: "assigned",
  PICKUP_SCHEDULED: "scheduled",
  EN_ROUTE_TO_PICKUP: "at_pickup",
  ARRIVED_PICKUP: "at_pickup",
  PICKUP_VERIFIED: "pickup_verified",
  PICKED_UP: "in_transit",
  IN_TRANSIT: "in_transit",
  ARRIVED_DELIVERY: "out_for_delivery",
  DELIVERED: "delivered",
  PAYMENT_SETTLEMENT_PENDING: "payment_settlement_pending",
  SETTLED: "settled",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
};

export function normalizeDeliveryStatus(input) {
  if (!input) return "";
  const s = String(input).trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (s === "LOGISTICS_REQUESTED") return "LOGISTICS_REQUESTED";
  if (s === "LOGISTICS_CONFIRMED") return "LOGISTICS_CONFIRMED";
  if (s === "LOGISTICS_DECLINED") return "LOGISTICS_DECLINED";
  if (s === "PENDING") return "PENDING";
  if (s === "CONFIRMED") return "CONFIRMED";
  if (s === "CREATED") return "CREATED";
  if (s === "ASSIGNED") return "ASSIGNED";
  if (s === "PICKUP_SCHEDULED" || s === "SCHEDULED" || s === "PICKUP_SCHEDULE") return "PICKUP_SCHEDULED";
  if (s === "PICKUP_VERIFIED" || s === "PICKUPVERIFIED" || s === "PICKUP_VERIFY") return "PICKUP_VERIFIED";
  if (s === "PICKED_UP" || s === "PICKEDUP") return "PICKED_UP";
  if (s === "IN_TRANSIT" || s === "INTRANSIT") return "IN_TRANSIT";
  if (s === "ARRIVED_PICKUP") return "ARRIVED_PICKUP";
  if (s === "EN_ROUTE_TO_PICKUP") return "EN_ROUTE_TO_PICKUP";
  if (s === "ARRIVED_DELIVERY") return "ARRIVED_DELIVERY";
  if (s === "DELIVERED") return "DELIVERED";
  if (s === "PAYMENT_SETTLEMENT_PENDING" || s === "SETTLEMENT_PENDING" || s === "PAYMENT_SETTLEMENT") return "PAYMENT_SETTLEMENT_PENDING";
  if (s === "SETTLED" || s === "SETTLEMENT") return "SETTLED";
  if (s === "COMPLETED") return "COMPLETED";
  if (s === "CANCELLED" || s === "CANCELED") return "CANCELLED";
  return s;
}

export function isValidDeliveryTransition(currentStatus, targetStatus) {
  if (!currentStatus || !targetStatus) return false;
  const current = normalizeDeliveryStatus(currentStatus);
  const target = normalizeDeliveryStatus(targetStatus);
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
    shipmentId: shipment ? String(shipment.trackingNumber || shipment._id || shipment.id) : null,
    trackingNumber: shipment?.trackingNumber || (shipment ? String(shipment._id || shipment.id) : null),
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
 * Performs safe atomic inventory decrement on Listing & Produce in MongoDB.
 */
router.post("/", authenticate, async (req, res) => {
  const buyerId = req.user._id || req.user.id;
  const buyerRole = req.user.primaryRole || req.user.role || (Array.isArray(req.user.roles) ? req.user.roles[0] : "");
  const body = req.body && typeof req.body === "object" ? req.body : {};
  let {
    sellerId,
    farmerId,
    bulkBuyerId = buyerId,
    produceId,
    listingId,
    items,
    quantity,
    unit,
    price,
    agreedPrice,
    unitPrice,
    crop,
    cropName,
    status = "ORDER_REQUESTED",
    pickupAddress,
    deliveryAddress,
    pickupCoordinates,
    deliveryCoordinates,
    notes,
    deliveryFee = 0,
    sourcingMode = "STANDARD",
  } = body;

  const resolvedUnitPrice = Number(price ?? agreedPrice ?? unitPrice ?? 0);

  // Auto-resolve sellerId / farmerId from produceId or listingId if not directly supplied
  if (!sellerId && produceId && mongoose.Types.ObjectId.isValid(produceId)) {
    if (mongoose.connection.readyState === 1) {
      try {
        const prod = await Produce.findById(produceId);
        if (prod) {
          sellerId = prod.farmerId;
          farmerId = prod.farmerId;
        }
      } catch (_) {}
    }
  }
  if (!sellerId && listingId && mongoose.Types.ObjectId.isValid(listingId)) {
    if (mongoose.connection.readyState === 1) {
      try {
        const list = await Listing.findById(listingId);
        if (list) {
          sellerId = list.sellerId;
          farmerId = list.sellerId;
        }
      } catch (_) {}
    }
  }
  if (!sellerId && farmerId) {
    sellerId = farmerId;
  }

  // Construct single-item array if items not explicitly passed
  if (!Array.isArray(items) || items.length === 0) {
    if (produceId || listingId || crop || cropName) {
      items = [
        {
          produceId: produceId || undefined,
          listingId: listingId || undefined,
          cropName: cropName || crop || "Produce",
          quantity: Number(quantity) || 1,
          unit: unit || "kg",
          unitPrice: resolvedUnitPrice,
          price: resolvedUnitPrice,
        },
      ];
    }
  }

  if (!sellerId) {
    return res.status(400).json({ error: "validation", message: "sellerId or farmerId is required." });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "validation", message: "items must contain at least one item." });
  }

  // Deduplication check: same buyer, seller, first crop item, and exact quantity within last 5 seconds (prevent rapid double-clicks)
  const firstCrop = String(items[0]?.cropName || "").trim().toLowerCase();
  const firstQty = Number(items[0]?.quantity) || 0;
  const fiveSecsAgo = new Date(Date.now() - 5000);
  let duplicateOrder = null;
  if (mongoose.connection.readyState === 1) {
    try {
      duplicateOrder = await Order.findOne({
        buyerId,
        sellerId,
        "items.0.cropName": items[0]?.cropName,
        "items.0.quantity": firstQty,
        createdAt: { $gte: fiveSecsAgo },
      }).sort({ createdAt: -1 });
    } catch (_) {}
  }
  if (!duplicateOrder) {
    const recentDev = findDevOrdersByBuyer(buyerId).find(
      (o) =>
        String(o.sellerId) === String(sellerId) &&
        String(o.items?.[0]?.cropName || "").trim().toLowerCase() === firstCrop &&
        Number(o.items?.[0]?.quantity) === firstQty &&
        new Date(o.createdAt) >= fiveSecsAgo
    );
    if (recentDev) duplicateOrder = recentDev;
  }

  if (duplicateOrder) {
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
      orderId: duplicateOrder.orderNumber || (duplicateOrder._id ? duplicateOrder._id.toString() : duplicateOrder.id),
      order: duplicateOrder,
      shipment: existingShipment,
    });
  }

  // Resolve Seller User & Roles
  let sellerUser = null;
  if (mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(sellerId)) {
    try {
      sellerUser = await User.findById(sellerId).lean();
    } catch (_) {}
  }
  if (!sellerUser) {
    sellerUser = findDevUserById(sellerId);
  }
  const sellerRole = sellerUser?.primaryRole || sellerUser?.role || (Array.isArray(sellerUser?.roles) ? sellerUser?.roles[0] : "");

  let resolvedFarmerId = farmerId || null;
  let wholesalerId = null;
  let retailerId = null;

  if (buyerRole === "farmer") resolvedFarmerId = buyerId;
  else if (buyerRole === "wholesaler") wholesalerId = buyerId;
  else if (buyerRole === "retailer") retailerId = buyerId;

  if (sellerRole === "farmer") resolvedFarmerId = sellerId;
  else if (sellerRole === "wholesaler") wholesalerId = sellerId;
  else if (sellerRole === "retailer") retailerId = sellerId;

  // Step 1: Pre-validation of quantities against original Produce / Listing
  const validatedItems = [];
  let subtotal = 0;
  let primaryProduceId = null;
  let primaryListingId = null;

  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const qty = Number(it.quantity) || 1;
    const price = Number(it.unitPrice ?? it.price ?? 0);
    const lineTotal = qty * price;
    subtotal += lineTotal;

    let listingDoc = null;
    let produceDoc = null;

    if (mongoose.connection.readyState === 1) {
      if (it.listingId && mongoose.Types.ObjectId.isValid(it.listingId)) {
        listingDoc = await Listing.findById(it.listingId);
      }
      if (!listingDoc && it.produceId && mongoose.Types.ObjectId.isValid(it.produceId)) {
        produceDoc = await Produce.findById(it.produceId);
      }
      if (!listingDoc && !produceDoc && it.cropName) {
        listingDoc = await Listing.findOne({
          sellerId,
          cropName: new RegExp(`^${it.cropName.trim()}$`, "i"),
          status: "available",
        });
      }
      if (listingDoc && listingDoc.produceId) {
        produceDoc = await Produce.findById(listingDoc.produceId);
      }
    }

    const availableQty = listingDoc ? listingDoc.quantity : (produceDoc ? produceDoc.quantity : null);
    if (availableQty !== null && qty > availableQty) {
      return res.status(400).json({
        error: "validation",
        message: `Insufficient quantity available for ${it.cropName || "Produce"}. Available: ${availableQty} ${listingDoc?.unit || produceDoc?.unit || it.unit || "kg"}, requested: ${qty}.`,
      });
    }

    const itemListingId = listingDoc?._id || (it.listingId && mongoose.Types.ObjectId.isValid(it.listingId) ? new mongoose.Types.ObjectId(it.listingId) : null);
    const itemProduceId = produceDoc?._id || (it.produceId && mongoose.Types.ObjectId.isValid(it.produceId) ? new mongoose.Types.ObjectId(it.produceId) : null) || (listingDoc?.produceId || null);

    if (!primaryListingId && itemListingId) primaryListingId = itemListingId;
    if (!primaryProduceId && itemProduceId) primaryProduceId = itemProduceId;

    if (!farmerId) {
      if (produceDoc?.farmerId) farmerId = produceDoc.farmerId;
      else if (listingDoc?.sellerId && sellerRole === "farmer") farmerId = listingDoc.sellerId;
    }

    validatedItems.push({
      listingId: itemListingId || undefined,
      produceId: itemProduceId || undefined,
      cropName: String(it.cropName || listingDoc?.cropName || produceDoc?.cropName || "Produce").trim(),
      quantity: qty,
      unit: it.unit || listingDoc?.unit || produceDoc?.unit || "kg",
      unitPrice: price,
      price: price,
      lineTotal,
      _rawListing: listingDoc,
      _rawProduce: produceDoc,
    });
  }

  // Step 2: Atomic Inventory Decrements in MongoDB with Rollback Safeguard
  if (mongoose.connection.readyState === 1) {
    const decrementedListings = [];
    const decrementedProduces = [];

    for (const it of validatedItems) {
      if (it._rawListing) {
        const updatedListing = await Listing.findOneAndUpdate(
          { _id: it._rawListing._id, quantity: { $gte: it.quantity } },
          { $inc: { quantity: -it.quantity } },
          { new: true }
        );
        if (!updatedListing) {
          // Rollback any previous decrements in this order
          for (const d of decrementedListings) {
            await Listing.updateOne({ _id: d.id }, { $inc: { quantity: d.qty }, status: "available" });
          }
          for (const d of decrementedProduces) {
            await Produce.updateOne({ _id: d.id }, { $inc: { quantity: d.qty }, status: "available" });
          }
          return res.status(400).json({
            error: "insufficient_quantity",
            message: `Insufficient quantity available for ${it.cropName}.`,
          });
        }
        decrementedListings.push({ id: updatedListing._id, qty: it.quantity });
        if (updatedListing.quantity === 0) {
          await Listing.updateOne({ _id: updatedListing._id }, { status: "sold" });
        }

        if (updatedListing.produceId) {
          const updatedProd = await Produce.findOneAndUpdate(
            { _id: updatedListing.produceId, quantity: { $gte: it.quantity } },
            { $inc: { quantity: -it.quantity } },
            { new: true }
          );
          if (updatedProd) {
            decrementedProduces.push({ id: updatedProd._id, qty: it.quantity });
            if (updatedProd.quantity === 0) {
              await Produce.updateOne({ _id: updatedProd._id }, { status: "sold" });
            }
          }
        }
      } else if (it._rawProduce) {
        const updatedProd = await Produce.findOneAndUpdate(
          { _id: it._rawProduce._id, quantity: { $gte: it.quantity } },
          { $inc: { quantity: -it.quantity } },
          { new: true }
        );
        if (!updatedProd) {
          // Rollback
          for (const d of decrementedListings) {
            await Listing.updateOne({ _id: d.id }, { $inc: { quantity: d.qty }, status: "available" });
          }
          for (const d of decrementedProduces) {
            await Produce.updateOne({ _id: d.id }, { $inc: { quantity: d.qty }, status: "available" });
          }
          return res.status(400).json({
            error: "insufficient_quantity",
            message: `Insufficient quantity available for ${it.cropName}.`,
          });
        }
        decrementedProduces.push({ id: updatedProd._id, qty: it.quantity });
        if (updatedProd.quantity === 0) {
          await Produce.updateOne({ _id: updatedProd._id }, { status: "sold" });
        }
      }
    }
  }

  // Clean items for persistence (strip temporary helper properties)
  const cleanItems = validatedItems.map(({ _rawListing, _rawProduce, ...rest }) => rest);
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

  const primaryItem = cleanItems[0] || {};
  const orderStatusToSet = status || "ORDER_REQUESTED";
  const orderPayload = {
    buyerId,
    bulkBuyerId: bulkBuyerId || buyerId,
    sellerId,
    farmerId: resolvedFarmerId || farmerId || undefined,
    wholesalerId: wholesalerId || undefined,
    retailerId: retailerId || undefined,
    produceId: primaryProduceId || undefined,
    listingId: primaryListingId || undefined,
    crop: primaryItem.cropName || "Produce",
    cropName: primaryItem.cropName || "Produce",
    quantity: primaryItem.quantity || cleanItems.reduce((acc, i) => acc + (Number(i.quantity) || 0), 0),
    unit: primaryItem.unit || "kg",
    price: primaryItem.unitPrice || primaryItem.price || 0,
    items: cleanItems,
    subtotal,
    deliveryFee: Number(deliveryFee) || 0,
    totalAmount,
    status: orderStatusToSet,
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
    statusLog: [{ status: orderStatusToSet, deliveryStatus: "CREATED", note: "Order request placed by bulk buyer." }],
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

  // Auto-create linked Shipment logistics task (ensuring exactly ONE canonical shipment per order)
  let shipment = null;
  const orderIdStr = order._id ? order._id.toString() : order.id;

  const trackingNumber = `SH-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const shipmentPayload = {
    orderId: order._id,
    orderNumber: order.orderNumber,
    trackingNumber,
    sellerId: order.sellerId,
    buyerId: order.buyerId,
    bulkBuyerId: order.bulkBuyerId || order.buyerId,
    farmerId: order.farmerId || undefined,
    wholesalerId: order.wholesalerId || undefined,
    retailerId: order.retailerId || undefined,
    produceId: order.produceId || undefined,
    crop: order.crop || order.cropName || "Produce",
    cropName: order.cropName || order.crop || "Produce",
    quantity: order.quantity || 0,
    unit: order.unit || "kg",
    pickupAddress: order.pickupAddress || "Farmer Farm Gate",
    pickupLocation: order.pickupAddress || "Farmer Farm Gate",
    deliveryAddress: order.deliveryAddress || "Buyer Receiving Facility",
    deliveryLocation: order.deliveryAddress || "Buyer Receiving Facility",
    pickupCoordinates: normPickupCoords,
    deliveryCoordinates: normDeliveryCoords,
    pickupOtp: order.pickupOtp?.code || "",
    deliveryOtp: order.deliveryOtp?.code || "",
    status: "LOGISTICS_REQUESTED",
    deliveryStatus: "LOGISTICS_REQUESTED",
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

  if (mongoose.connection.readyState === 1 && order._id) {
    try {
      shipment = await Shipment.findOneAndUpdate(
        { orderId: order._id },
        { $setOnInsert: shipmentPayload },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } catch (shipErr) {
      console.warn("Shipment DB upsert fallback:", shipErr.message);
      shipment = await Shipment.findOne({ orderId: order._id });
    }
  }

  if (!shipment) {
    shipment = findDevShipmentByOrderId(orderIdStr);
    if (!shipment) {
      shipment = createDevShipment({
        ...shipmentPayload,
        orderId: orderIdStr,
        orderNumber: order.orderNumber,
      });
    }
  }

  // Dispatch real-time notifications for the seller (farmer)
  const targetSellerId = order.farmerId || order.sellerId || sellerId;
  notifyNewOrder({
    sellerId: targetSellerId,
    buyerName: req.user.name || "A buyer",
    orderId: orderIdStr,
    orderNumber: order.orderNumber,
    cropName: order.cropName || order.crop || order.items?.[0]?.cropName || "Produce",
    quantity: order.quantity || order.items?.[0]?.quantity,
    unit: order.unit || order.items?.[0]?.unit || "kg",
    totalAmount: order.totalAmount || order.totalPrice || order.total,
  }).catch((e) => console.warn("[orders] notifyNewOrder failed:", e.message));

  notifyLogisticsAssigned({
    farmerId: targetSellerId,
    orderId: order.orderNumber || orderIdStr,
    trackingNumber: shipment?.trackingNumber || "",
    pickupAddress: order.pickupAddress,
  }).catch((e) => console.warn("[orders] notifyLogisticsAssigned failed:", e.message));

  return res.status(201).json({
    success: true,
    message: "Order placed successfully.",
    orderId: order.orderNumber || (order._id ? order._id.toString() : order.id),
    order: typeof order.toJSON === "function" ? order.toJSON() : order,
    shipment: typeof shipment?.toJSON === "function" ? shipment.toJSON() : shipment,
  });
});

/**
 * GET /api/orders
 * Returns all orders where the authenticated user is buyer, seller, farmer, wholesaler, or retailer.
 */
router.get("/", authenticate, async (req, res) => {
  const userId = req.user._id || req.user.id;
  try {
    let orders = [];
    if (mongoose.connection.readyState === 1) {
      const dbOrders = await Order.find({
        $or: [
          { buyerId: userId },
          { bulkBuyerId: userId },
          { sellerId: userId },
          { farmerId: userId },
          { wholesalerId: userId },
          { retailerId: userId },
        ],
      })
        .populate("buyerId", "name mobile location primaryRole role")
        .populate("sellerId", "name mobile location primaryRole role")
        .populate("farmerId", "name mobile location")
        .populate("produceId")
        .populate("listingId")
        .sort({ createdAt: -1 })
        .lean();

      orders = (dbOrders || []).map((o) => ({
        ...o,
        id: o.orderNumber || String(o._id),
        orderId: o.orderNumber || String(o._id),
        deliveryStatus: o.deliveryStatus || "CREATED",
      }));
    } else {
      orders = DEV_ORDERS.filter(
        (o) =>
          String(o.buyerId) === String(userId) ||
          String(o.bulkBuyerId) === String(userId) ||
          String(o.sellerId) === String(userId) ||
          String(o.farmerId) === String(userId) ||
          String(o.wholesalerId) === String(userId) ||
          String(o.retailerId) === String(userId)
      ).map((o) => ({
        ...o,
        id: o.orderNumber || String(o.id || o._id),
        orderId: o.orderNumber || String(o.id || o._id),
        deliveryStatus: o.deliveryStatus || "CREATED",
      }));
    }
    return res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    console.error("List orders error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch orders." });
  }
});

/**
 * GET /api/orders/farmer
 * Returns all orders where the authenticated farmer is the seller or farmer.
 * Combines direct Orders (from retailers/consumers/wholesalers) AND Forward Contracts.
 * Supports query params: tab (active|completed|all), page, limit.
 */
router.get("/farmer", authenticate, async (req, res) => {
  const userId = req.user._id || req.user.id;
  const tab = String(req.query.tab || "all").toLowerCase();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 50));

  if (mongoose.connection.readyState !== 1) {
    const devOrders = findDevOrdersBySeller(userId);
    let formatted = devOrders.map((o) => {
      const items = o.items || [];
      const crop = o.crop || items.map((i) => i.cropName).join(", ") || "Fresh Produce";
      const qty = o.quantity ? `${o.quantity} ${o.unit || "kg"}` : items.map((i) => `${i.quantity} ${i.unit || "kg"}`).join(", ");
      const buyer = findDevUserById(o.buyerId);
      const isCompleted = o.completed === true || o.deliveryStatus === "COMPLETED" || o.deliveryStatus === "SETTLED" || o.status === "completed" || o.status === "delivered";
      return {
        id: o.orderNumber || String(o.id || o._id),
        orderId: o.orderNumber || String(o.id || o._id),
        orderNumber: o.orderNumber,
        buyerId: o.buyerId,
        bulkBuyerId: o.bulkBuyerId || o.buyerId,
        sellerId: o.sellerId,
        farmerId: o.farmerId || o.sellerId,
        wholesalerId: o.wholesalerId,
        retailerId: o.retailerId,
        produceId: o.produceId,
        crop,
        quantity: qty,
        unit: o.unit || "kg",
        price: o.price,
        status: o.status === "ORDER_REQUESTED" ? "ORDER_REQUESTED" : (o.status || "placed"),
        orderStatus: o.status,
        deliveryStatus: o.deliveryStatus || "CREATED",
        completed: Boolean(o.completed || isCompleted),
        rawStatus: o.status,
        buyerName: buyer?.name || "Verified Buyer",
        buyerMobile: buyer?.mobile || "",
        buyerLocation: o.deliveryAddress || buyer?.location || "",
        totalAmount: o.totalAmount,
        createdAt: o.createdAt,
        type: "direct_order",
      };
    });

    if (tab === "active") {
      formatted = formatted.filter((o) => !o.completed && o.deliveryStatus !== "CANCELLED" && o.status !== "cancelled");
    } else if (tab === "completed") {
      formatted = formatted.filter((o) => o.completed);
    }

    const totalCount = formatted.length;
    const startIndex = (page - 1) * limit;
    const paginatedOrders = formatted.slice(startIndex, startIndex + limit);

    return res.json({
      success: true,
      count: paginatedOrders.length,
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
      orders: paginatedOrders,
    });
  }

  try {
    const [realOrders, contracts] = await Promise.all([
      Order.find({
        $or: [
          { sellerId: userId },
          { farmerId: userId },
        ],
      })
        .populate("buyerId", "name mobile location primaryRole role")
        .populate("sellerId", "name mobile location primaryRole role")
        .populate("farmerId", "name mobile location")
        .populate("produceId")
        .populate("listingId")
        .sort({ createdAt: -1 })
        .lean(),
      Contract.find({
        $or: [
          { sellerId: userId },
          { farmerId: userId },
        ],
      })
        .populate("buyerId", "name mobile location primaryRole role")
        .sort({ createdAt: -1 })
        .lean(),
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
      const crop = o.crop || items.map((i) => i.cropName).join(", ") || "Fresh Produce";
      const qty = o.quantity ? `${o.quantity} ${o.unit || "kg"}` : items.map((i) => `${i.quantity} ${i.unit || "kg"}`).join(", ");
      const isCompleted = o.completed === true || o.deliveryStatus === "COMPLETED" || o.deliveryStatus === "SETTLED" || o.status === "completed";
      return {
        id: o.orderNumber || String(o._id),
        orderId: o.orderNumber || String(o._id),
        orderNumber: o.orderNumber,
        buyerId: o.buyerId?._id || o.buyerId,
        bulkBuyerId: o.bulkBuyerId?._id || o.bulkBuyerId || o.buyerId?._id || o.buyerId,
        sellerId: o.sellerId?._id || o.sellerId,
        farmerId: o.farmerId?._id || o.farmerId || o.sellerId?._id || o.sellerId,
        wholesalerId: o.wholesalerId,
        retailerId: o.retailerId,
        produceId: o.produceId?._id || o.produceId,
        listingId: o.listingId?._id || o.listingId,
        crop,
        quantity: qty,
        unit: o.unit || "kg",
        price: o.price,
        status: ["ORDER_REQUESTED", "ORDER_CONFIRMED", "ORDER_DECLINED", "order_requested", "order_confirmed", "order_declined"].includes(o.status)
          ? o.status
          : (statusMap[o.status] || o.status || "placed"),
        orderStatus: o.status,
        deliveryStatus: o.deliveryStatus || "CREATED",
        completed: Boolean(o.completed || isCompleted),
        rawStatus: o.status,
        buyerName: o.buyerId?.name || "Verified Buyer",
        buyerMobile: o.buyerId?.mobile || "",
        buyerLocation: o.deliveryAddress || o.buyerId?.location || "",
        totalAmount: o.totalAmount,
        createdAt: o.createdAt,
        type: "direct_order",
      };
    });

    const formattedContracts = (contracts || []).map((c) => {
      const isCompleted = c.completed === true || c.deliveryStatus === "COMPLETED" || c.deliveryStatus === "SETTLED" || c.status === "completed" || c.status === "delivered";
      return {
        id: c.contractNumber || String(c._id),
        orderId: c.contractNumber || String(c._id),
        contractId: String(c._id),
        buyerId: c.buyerId?._id || c.buyerId,
        sellerId: c.sellerId?._id || c.sellerId,
        farmerId: c.sellerId?._id || c.sellerId,
        crop: c.cropName || "",
        quantity: c.quantity ? `${c.quantity} ${c.unit || ""}`.trim() : "",
        unit: c.unit || "kg",
        price: c.unitPrice,
        status: statusMap[c.status] || (c.status === "delivered" || c.status === "completed" ? "delivered" : c.status === "in_progress" ? "inTransit" : "placed"),
        deliveryStatus: c.deliveryStatus || "CREATED",
        completed: Boolean(c.completed || isCompleted),
        rawStatus: c.status,
        buyerName: c.buyerId?.name || "Verified Wholesaler",
        buyerMobile: c.buyerId?.mobile || "",
        buyerLocation: c.deliveryAddress || c.buyerId?.location || "",
        totalAmount: c.contractValue,
        createdAt: c.createdAt,
        type: "forward_contract",
      };
    });

    let allOrders = [...formattedOrders, ...formattedContracts].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    if (tab === "active") {
      allOrders = allOrders.filter((o) => !o.completed && o.deliveryStatus !== "CANCELLED" && o.status !== "cancelled");
    } else if (tab === "completed") {
      // Deduplicate completed orders so each completed sale appears exactly once
      const seen = new Set();
      allOrders = allOrders.filter((o) => {
        if (!o.completed) return false;
        const key = String(o.orderNumber || o.contractId || o.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    const totalCount = allOrders.length;
    const startIndex = (page - 1) * limit;
    const paginatedOrders = allOrders.slice(startIndex, startIndex + limit);

    return res.json({
      success: true,
      count: paginatedOrders.length,
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
      orders: paginatedOrders,
    });
  } catch (err) {
    console.error("List farmer orders error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch orders." });
  }
});

/**
 * GET /api/orders/farmer/history
 * Comprehensive Real History endpoint for Farmers:
 * - Active Orders (active non-completed sales)
 * - Completed Sales (exactly once deduplicated)
 * - Earnings & Transactions (direct from MongoDB Payment collection)
 */
router.get("/farmer/history", authenticate, async (req, res) => {
  const userId = req.user._id || req.user.id;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 50));

  try {
    let rawOrders = [];
    let rawContracts = [];
    let rawPayments = [];

    if (mongoose.connection.readyState === 1) {
      [rawOrders, rawContracts, rawPayments] = await Promise.all([
        Order.find({
          $or: [{ sellerId: userId }, { farmerId: userId }],
        })
          .populate("buyerId", "name mobile location primaryRole role")
          .populate("sellerId", "name mobile location primaryRole role")
          .populate("produceId")
          .populate("listingId")
          .sort({ createdAt: -1 })
          .lean(),
        Contract.find({
          $or: [{ sellerId: userId }, { farmerId: userId }],
        })
          .populate("buyerId", "name mobile location primaryRole role")
          .sort({ createdAt: -1 })
          .lean(),
        Payment.find({
          sellerId: userId,
        })
          .populate("buyerId", "name mobile location")
          .populate("orderId", "orderNumber items totalAmount deliveryStatus")
          .sort({ createdAt: -1 })
          .lean(),
      ]);
    } else {
      rawOrders = findDevOrdersBySeller(userId);
      rawPayments = findDevPaymentsBySeller(userId);
    }

    const activeOrders = [];
    const completedSales = [];
    const seenCompleted = new Set();

    // Process Direct Orders
    for (const o of (rawOrders || [])) {
      const items = o.items || [];
      const crop = o.crop || items.map((i) => i.cropName).join(", ") || "Fresh Produce";
      const qty = o.quantity ? `${o.quantity} ${o.unit || "kg"}` : items.map((i) => `${i.quantity} ${i.unit || "kg"}`).join(", ");
      const isCompleted = o.completed === true || o.deliveryStatus === "COMPLETED" || o.deliveryStatus === "SETTLED" || o.status === "completed";
      const isCancelled = o.deliveryStatus === "CANCELLED" || o.status === "cancelled" || o.status === "ORDER_DECLINED";

      const orderData = {
        id: o.orderNumber || String(o._id || o.id),
        orderId: o.orderNumber || String(o._id || o.id),
        orderNumber: o.orderNumber,
        buyerId: o.buyerId?._id || o.buyerId,
        buyerName: o.buyerId?.name || "Verified Buyer",
        buyerMobile: o.buyerId?.mobile || "",
        crop,
        quantity: qty,
        unit: o.unit || "kg",
        totalAmount: Number(o.totalAmount || o.price || 0),
        status: o.status,
        deliveryStatus: o.deliveryStatus || "CREATED",
        completed: Boolean(isCompleted),
        completedAt: o.completedAt || o.settledAt || o.deliveredAt || o.updatedAt,
        settlementStatus: o.settlementStatus || (isCompleted ? "SETTLED" : "PENDING"),
        transactionRef: o.paymentDetails?.transactionReference || o.paymentDetails?.razorpayPaymentId || `TXN-${o.orderNumber || String(o._id || o.id).slice(-6)}`,
        createdAt: o.createdAt,
        type: "direct_order",
      };

      if (isCompleted) {
        const uniqueKey = String(orderData.orderNumber || orderData.id);
        if (!seenCompleted.has(uniqueKey)) {
          seenCompleted.add(uniqueKey);
          completedSales.push(orderData);
        }
      } else if (!isCancelled) {
        activeOrders.push(orderData);
      }
    }

    // Process Forward Contracts
    for (const c of (rawContracts || [])) {
      const isCompleted = c.completed === true || c.deliveryStatus === "COMPLETED" || c.deliveryStatus === "SETTLED" || c.status === "completed" || c.status === "delivered";
      const isCancelled = c.deliveryStatus === "CANCELLED" || c.status === "cancelled";

      const contractData = {
        id: c.contractNumber || String(c._id || c.id),
        orderId: c.contractNumber || String(c._id || c.id),
        contractId: String(c._id || c.id),
        buyerId: c.buyerId?._id || c.buyerId,
        buyerName: c.buyerId?.name || "Verified Wholesaler",
        buyerMobile: c.buyerId?.mobile || "",
        crop: c.cropName || "Crop",
        quantity: c.quantity ? `${c.quantity} ${c.unit || "kg"}`.trim() : "",
        unit: c.unit || "kg",
        totalAmount: Number(c.contractValue || c.totalAmount || 0),
        status: c.status,
        deliveryStatus: c.deliveryStatus || "CREATED",
        completed: Boolean(isCompleted),
        completedAt: c.completedAt || c.deliveredAt || c.updatedAt,
        settlementStatus: isCompleted ? "SETTLED" : "PENDING",
        transactionRef: `CONTRACT-${c.contractNumber || String(c._id || c.id).slice(-6)}`,
        createdAt: c.createdAt,
        type: "forward_contract",
      };

      if (isCompleted) {
        const uniqueKey = String(contractData.id);
        if (!seenCompleted.has(uniqueKey)) {
          seenCompleted.add(uniqueKey);
          completedSales.push(contractData);
        }
      } else if (!isCancelled) {
        activeOrders.push(contractData);
      }
    }

    // Sort descending by date
    activeOrders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    completedSales.sort((a, b) => new Date(b.completedAt || b.createdAt) - new Date(a.completedAt || a.createdAt));

    // Calculate real earnings from Payments collection
    const transactions = (rawPayments || []).map((p) => ({
      transactionId: p.transactionId || p.paymentRef || p._id || p.id,
      paymentRef: p.paymentRef || p.razorpayPaymentId || `PAY-${String(p._id || p.id).slice(-6)}`,
      orderId: p.orderId?._id || p.orderId,
      orderNumber: p.orderId?.orderNumber || p.orderNumber || "",
      amount: Number(p.amount || 0),
      paymentType: p.paymentType || "MARKETPLACE_ORDER",
      paymentMethod: p.paymentMethod || "ONLINE",
      status: p.status || "PAID",
      buyerName: p.buyerId?.name || "Verified Buyer",
      date: p.paidAt || p.settledAt || p.createdAt,
      createdAt: p.createdAt,
    }));

    const settledPayments = (rawPayments || []).filter((p) => p.status === "PAID" || p.status === "SETTLED");
    const totalEarnings = settledPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const marketplaceTotal = settledPayments
      .filter((p) => p.paymentType === "MARKETPLACE_ORDER" || p.paymentType === "BULK_PURCHASE" || p.paymentType === "SETTLEMENT")
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const contractAdvanceTotal = settledPayments
      .filter((p) => p.paymentType === "FORWARD_CONTRACT_ADVANCE" || p.paymentType === "ADVANCE_PAYMENT")
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    // Fallback if no payment records yet: sum completed sales values
    const finalTotalEarnings = totalEarnings > 0 ? totalEarnings : completedSales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);

    const startIndex = (page - 1) * limit;

    return res.json({
      success: true,
      role: "farmer",
      farmerId: String(userId),
      activeOrders: activeOrders.slice(startIndex, startIndex + limit),
      completedSales: completedSales.slice(startIndex, startIndex + limit),
      earnings: {
        totalEarnings: finalTotalEarnings,
        settledEarnings: finalTotalEarnings,
        pendingEarnings: 0,
        marketplaceTotal: marketplaceTotal || finalTotalEarnings,
        contractAdvanceTotal: contractAdvanceTotal || 0,
        count: settledPayments.length || completedSales.length,
      },
      transactions: transactions.slice(startIndex, startIndex + limit),
      summary: {
        totalActive: activeOrders.length,
        totalCompleted: completedSales.length,
        totalSalesCount: activeOrders.length + completedSales.length,
        totalEarned: finalTotalEarnings,
      },
      pagination: {
        page,
        limit,
        totalActive: activeOrders.length,
        totalCompleted: completedSales.length,
        totalPages: Math.ceil(Math.max(activeOrders.length, completedSales.length) / limit) || 1,
      },
    });
  } catch (err) {
    console.error("Farmer history error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch farmer history." });
  }
});

/**
 * GET /api/orders/buyer
 * Returns orders placed by the authenticated buyer.
 * Supports query params: tab (active|completed|all), page, limit.
 */
router.get("/buyer", authenticate, async (req, res) => {
  const userId = req.user._id || req.user.id;
  const tab = String(req.query.tab || "all").toLowerCase();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 50));

  try {
    let orders = [];
    if (mongoose.connection.readyState === 1) {
      const dbOrders = await Order.find({
        $or: [
          { buyerId: userId },
          { bulkBuyerId: userId },
          { retailerId: userId },
          { wholesalerId: userId },
        ],
      })
        .populate("sellerId", "name mobile location primaryRole role")
        .populate("farmerId", "name mobile location")
        .populate("produceId")
        .populate("listingId")
        .sort({ createdAt: -1 })
        .lean();
      orders = (dbOrders || []).map((o) => {
        const isCompleted = o.completed === true || o.deliveryStatus === "COMPLETED" || o.deliveryStatus === "SETTLED" || o.status === "completed";
        return {
          ...o,
          id: o.orderNumber || String(o._id),
          orderId: o.orderNumber || String(o._id),
          orderStatus: o.status,
          status: o.status,
          bulkBuyerId: o.bulkBuyerId || o.buyerId,
          deliveryStatus: o.deliveryStatus || "CREATED",
          completed: Boolean(o.completed || isCompleted),
        };
      });
    } else {
      orders = findDevOrdersByBuyer(userId).map((o) => {
        const seller = findDevUserById(o.sellerId);
        const isCompleted = o.completed === true || o.deliveryStatus === "COMPLETED" || o.deliveryStatus === "SETTLED" || o.status === "completed";
        return {
          ...o,
          id: o.orderNumber || String(o.id || o._id),
          orderId: o.orderNumber || String(o.id || o._id),
          orderStatus: o.status,
          status: o.status,
          bulkBuyerId: o.bulkBuyerId || o.buyerId,
          deliveryStatus: o.deliveryStatus || "CREATED",
          completed: Boolean(o.completed || isCompleted),
          sellerId: seller ? { name: seller.name, mobile: seller.mobile, location: seller.location } : { name: "Farmer Seller" },
        };
      });
    }

    if (tab === "active") {
      orders = orders.filter((o) => !o.completed && o.deliveryStatus !== "CANCELLED" && o.status !== "cancelled");
    } else if (tab === "completed") {
      const seen = new Set();
      orders = orders.filter((o) => {
        if (!o.completed) return false;
        const key = String(o.orderNumber || o.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    const totalCount = orders.length;
    const startIndex = (page - 1) * limit;
    const paginatedOrders = orders.slice(startIndex, startIndex + limit);

    return res.json({
      success: true,
      count: paginatedOrders.length,
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
      orders: paginatedOrders,
    });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: "Could not fetch buyer orders." });
  }
});

/**
 * GET /api/orders/buyer/history
 * Comprehensive Real History endpoint for Bulk Buyers / Wholesalers / Retailers:
 * - Active Purchases (active non-completed purchases)
 * - Completed Orders (exactly once deduplicated)
 * - Payments breakdown (from Payment collection)
 */
router.get("/buyer/history", authenticate, async (req, res) => {
  const userId = req.user._id || req.user.id;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 50));

  try {
    let rawOrders = [];
    let rawContracts = [];
    let rawPayments = [];

    if (mongoose.connection.readyState === 1) {
      [rawOrders, rawContracts, rawPayments] = await Promise.all([
        Order.find({
          $or: [
            { buyerId: userId },
            { bulkBuyerId: userId },
            { retailerId: userId },
            { wholesalerId: userId },
          ],
        })
          .populate("sellerId", "name mobile location primaryRole role")
          .populate("farmerId", "name mobile location")
          .populate("produceId")
          .populate("listingId")
          .sort({ createdAt: -1 })
          .lean(),
        Contract.find({
          buyerId: userId,
        })
          .populate("sellerId", "name mobile location primaryRole role")
          .sort({ createdAt: -1 })
          .lean(),
        Payment.find({
          buyerId: userId,
        })
          .populate("sellerId", "name mobile location")
          .populate("orderId", "orderNumber items totalAmount deliveryStatus")
          .sort({ createdAt: -1 })
          .lean(),
      ]);
    } else {
      rawOrders = findDevOrdersByBuyer(userId);
      rawPayments = findDevPaymentsByBuyer(userId);
    }

    const activePurchases = [];
    const completedOrders = [];
    const seenCompleted = new Set();

    // Process Direct Orders
    for (const o of (rawOrders || [])) {
      const items = o.items || [];
      const crop = o.crop || items.map((i) => i.cropName).join(", ") || "Fresh Produce";
      const qty = o.quantity ? `${o.quantity} ${o.unit || "kg"}` : items.map((i) => `${i.quantity} ${i.unit || "kg"}`).join(", ");
      const isCompleted = o.completed === true || o.deliveryStatus === "COMPLETED" || o.deliveryStatus === "SETTLED" || o.status === "completed";
      const isCancelled = o.deliveryStatus === "CANCELLED" || o.status === "cancelled" || o.status === "ORDER_DECLINED";

      const orderData = {
        id: o.orderNumber || String(o._id || o.id),
        orderId: o.orderNumber || String(o._id || o.id),
        orderNumber: o.orderNumber,
        sellerId: o.sellerId?._id || o.sellerId,
        sellerName: o.sellerId?.name || "Farmer Seller",
        sellerMobile: o.sellerId?.mobile || "",
        crop,
        quantity: qty,
        unit: o.unit || "kg",
        totalAmount: Number(o.totalAmount || o.price || 0),
        advancePaid: Number(o.paymentDetails?.advanceAmount || o.advanceAmount || 0),
        remainingAmount: Number(o.paymentDetails?.remainingAmount || 0),
        status: o.status,
        deliveryStatus: o.deliveryStatus || "CREATED",
        completed: Boolean(isCompleted),
        completedAt: o.completedAt || o.settledAt || o.deliveredAt || o.updatedAt,
        invoiceNumber: `INV-${o.orderNumber || String(o._id || o.id).slice(-6)}`,
        transactionRef: o.paymentDetails?.transactionReference || o.paymentDetails?.razorpayPaymentId || `TXN-${o.orderNumber || String(o._id || o.id).slice(-6)}`,
        createdAt: o.createdAt,
        type: "direct_order",
      };

      if (isCompleted) {
        const uniqueKey = String(orderData.orderNumber || orderData.id);
        if (!seenCompleted.has(uniqueKey)) {
          seenCompleted.add(uniqueKey);
          completedOrders.push(orderData);
        }
      } else if (!isCancelled) {
        activePurchases.push(orderData);
      }
    }

    // Process Contracts
    for (const c of (rawContracts || [])) {
      const isCompleted = c.completed === true || c.deliveryStatus === "COMPLETED" || c.deliveryStatus === "SETTLED" || c.status === "completed" || c.status === "delivered";
      const isCancelled = c.deliveryStatus === "CANCELLED" || c.status === "cancelled";

      const contractData = {
        id: c.contractNumber || String(c._id || c.id),
        orderId: c.contractNumber || String(c._id || c.id),
        contractId: String(c._id || c.id),
        sellerId: c.sellerId?._id || c.sellerId,
        sellerName: c.sellerId?.name || "Farmer Seller",
        crop: c.cropName || "Crop",
        quantity: c.quantity ? `${c.quantity} ${c.unit || "kg"}`.trim() : "",
        unit: c.unit || "kg",
        totalAmount: Number(c.contractValue || c.totalAmount || 0),
        status: c.status,
        deliveryStatus: c.deliveryStatus || "CREATED",
        completed: Boolean(isCompleted),
        completedAt: c.completedAt || c.deliveredAt || c.updatedAt,
        invoiceNumber: `INV-${c.contractNumber || String(c._id || c.id).slice(-6)}`,
        transactionRef: `CONTRACT-${c.contractNumber || String(c._id || c.id).slice(-6)}`,
        createdAt: c.createdAt,
        type: "forward_contract",
      };

      if (isCompleted) {
        const uniqueKey = String(contractData.id);
        if (!seenCompleted.has(uniqueKey)) {
          seenCompleted.add(uniqueKey);
          completedOrders.push(contractData);
        }
      } else if (!isCancelled) {
        activePurchases.push(contractData);
      }
    }

    activePurchases.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    completedOrders.sort((a, b) => new Date(b.completedAt || b.createdAt) - new Date(a.completedAt || a.createdAt));

    // Process Payments
    const paymentList = (rawPayments || []).map((p) => ({
      paymentId: p.paymentRef || p.razorpayPaymentId || p._id || p.id,
      paymentRef: p.paymentRef || p.razorpayPaymentId || `PAY-${String(p._id || p.id).slice(-6)}`,
      orderId: p.orderId?._id || p.orderId,
      orderNumber: p.orderId?.orderNumber || p.orderNumber || "",
      amount: Number(p.amount || 0),
      paymentType: p.paymentType || "MARKETPLACE_ORDER",
      paymentMethod: p.paymentMethod || "ONLINE",
      status: p.status || "PAID",
      sellerName: p.sellerId?.name || "Farmer Seller",
      date: p.paidAt || p.settledAt || p.createdAt,
      createdAt: p.createdAt,
    }));

    const totalSpent = paymentList.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const advancePaidTotal = paymentList
      .filter((p) => p.paymentType === "FORWARD_CONTRACT_ADVANCE" || p.paymentType === "ADVANCE_PAYMENT")
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const settlementPaidTotal = paymentList
      .filter((p) => p.paymentType === "SETTLEMENT" || p.paymentType === "MARKETPLACE_ORDER" || p.paymentType === "BULK_PURCHASE")
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const finalTotalSpent = totalSpent > 0 ? totalSpent : completedOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

    const startIndex = (page - 1) * limit;

    return res.json({
      success: true,
      role: "bulk_buyer",
      buyerId: String(userId),
      activePurchases: activePurchases.slice(startIndex, startIndex + limit),
      completedOrders: completedOrders.slice(startIndex, startIndex + limit),
      payments: {
        totalSpent: finalTotalSpent,
        advancePaidTotal: advancePaidTotal || 0,
        settlementPaidTotal: settlementPaidTotal || finalTotalSpent,
        count: paymentList.length || completedOrders.length,
        list: paymentList.slice(startIndex, startIndex + limit),
      },
      summary: {
        totalActive: activePurchases.length,
        totalCompleted: completedOrders.length,
        totalOrdersCount: activePurchases.length + completedOrders.length,
        totalSpent: finalTotalSpent,
      },
      pagination: {
        page,
        limit,
        totalActive: activePurchases.length,
        totalCompleted: completedOrders.length,
        totalPages: Math.ceil(Math.max(activePurchases.length, completedOrders.length) / limit) || 1,
      },
    });
  } catch (err) {
    console.error("Buyer history error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch buyer history." });
  }
});

/**
 * GET /api/orders/history
 * Unified history endpoint that adapts response by authenticated user's role.
 */
router.get("/history", authenticate, async (req, res, next) => {
  const role = String(req.user.primaryRole || req.user.role || (Array.isArray(req.user.roles) ? req.user.roles[0] : "")).toLowerCase();
  if (role === "farmer" || role === "seller") {
    req.url = "/farmer/history";
    return router.handle(req, res, next);
  }
  if (role === "logistics" || role === "driver") {
    return res.redirect("/api/logistics/history");
  }
  // Default to buyer / bulk buyer / wholesaler / retailer
  req.url = "/buyer/history";
  return router.handle(req, res, next);
});

/**
 * GET /api/orders/:orderId
 * Fetch single order details by ID or orderNumber.
 */
router.get("/:orderId", authenticate, async (req, res) => {
  const { orderId } = req.params;

  try {
    const { doc, isOrder, unauthorized } = await findOrderOrContract(orderId, req.user);
    if (unauthorized) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to view this order." });
    }
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const orderObj = typeof doc.toObject === "function" ? doc.toObject() : doc;
    return res.json({
      success: true,
      order: orderObj,
      deliveryStatus: orderObj.deliveryStatus || "CREATED",
      status: orderObj.status,
    });
  } catch (err) {
    console.error("Get order details error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch order details." });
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
    const userAccessQuery = isLogistics
      ? {}
      : {
          $or: [
            { sellerId: req.user._id },
            { buyerId: req.user._id },
            { farmerId: req.user._id },
            { retailerId: req.user._id },
            { wholesalerId: req.user._id },
          ],
        };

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
      if (!doc && !isLogistics) {
        // Fallback search by string match
        doc = await Order.findOne({ orderNumber: orderId, ...userAccessQuery }).lean();
      }
    } else {
      doc = findDevOrderById(orderId);
      if (!doc) {
        for (const o of DEV_ORDERS.values()) {
          if (o.orderNumber === orderId.toUpperCase() || o.orderNumber === orderId || String(o.id) === orderId) {
            doc = o;
            break;
          }
        }
      }
    }
    if (!doc) {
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
      const sId = String(doc.sellerId?._id || doc.sellerId || "");
      const bId = String(doc.buyerId?._id || doc.buyerId || "");
      const fId = String(doc.farmerId?._id || doc.farmerId || "");
      const rId = String(doc.retailerId?._id || doc.retailerId || "");
      const wId = String(doc.wholesalerId?._id || doc.wholesalerId || "");
      if (sId !== uId && bId !== uId && fId !== uId && rId !== uId && wId !== uId) {
        return res.status(403).json({ error: "forbidden", message: "You are not authorized to view tracking for this order." });
      }
    }

    // Find linked Shipment
    let shipment = null;
    if (mongoose.connection.readyState === 1) {
      shipment = await Shipment.findOne({
        $or: [
          { orderId: doc._id },
          { orderId: String(doc._id) },
          { orderNumber: doc.orderNumber },
          { orderNumber: orderId },
          { _id: doc.shipmentId },
        ],
      }).lean();
    }
    if (!shipment) {
      shipment =
        findDevShipmentByOrderId(doc._id ? doc._id.toString() : doc.id) ||
        findDevShipmentByOrderId(doc.orderNumber) ||
        findDevShipmentByOrderId(orderId);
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

  const normalizedTarget = normalizeDeliveryStatus(targetStatus);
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
  const userAccessQuery = isLogistics
    ? {}
    : {
        $or: [
          { sellerId: req.user._id },
          { buyerId: req.user._id },
          { farmerId: req.user._id },
          { retailerId: req.user._id },
          { wholesalerId: req.user._id },
        ],
      };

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
    if (!doc && !isLogistics) {
      // Check if order exists to distinguish unauthorized from not found
      let existingAny = null;
      if (mongoose.Types.ObjectId.isValid(orderId)) {
        existingAny = (await Order.findOne({ _id: orderId })) || (await Contract.findOne({ _id: orderId }));
      }
      if (!existingAny) {
        existingAny = (await Order.findOne({ orderNumber: orderId.toUpperCase() })) || (await Contract.findOne({ contractNumber: orderId.toUpperCase() }));
      }
      if (existingAny) {
        return res.status(403).json({ error: "forbidden", message: "You are not authorized to update delivery status for this order." });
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
    return res.status(404).json({ error: "not_found", message: "Order not found." });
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

  // Dispatch notifications to the seller/farmer based on status transition
  const farmerRecipientId = doc.farmerId || doc.sellerId;
  const orderRef = doc.orderNumber || doc.contractNumber || String(doc._id || doc.id);

  if (farmerRecipientId) {
    if (normalizedTarget === "CANCELLED") {
      notifyOrderCancelled({
        sellerId: farmerRecipientId,
        orderId: doc._id || doc.id,
        orderNumber: orderRef,
        reason: transitionNote,
      }).catch(() => {});
    } else if (normalizedTarget === "PICKED_UP") {
      notifyPickupCompleted({
        farmerId: farmerRecipientId,
        orderId: orderRef,
        cropName: doc.cropName || doc.crop || doc.items?.[0]?.cropName || "Produce",
        quantity: doc.quantity || doc.items?.[0]?.quantity,
        unit: doc.unit || doc.items?.[0]?.unit || "kg",
      }).catch(() => {});
    } else if (normalizedTarget === "IN_TRANSIT") {
      const buyerRecipientId = doc.buyerId || doc.bulkBuyerId || doc.wholesalerId || doc.retailerId;
      const logisticsRecipientId = doc.logisticsPartnerId || doc.logisticsBooking?.assignedDriver?.id || doc.assignedDriver?.id;
      notifyInTransit({
        farmerId: farmerRecipientId,
        buyerId: buyerRecipientId,
        logisticsId: logisticsRecipientId,
        orderId: orderRef,
        orderNumber: doc.orderNumber,
      }).catch(() => {});
    } else if (normalizedTarget === "DELIVERED" || normalizedTarget === "COMPLETED") {
      notifyDeliveryCompleted({
        farmerId: farmerRecipientId,
        orderId: orderRef,
        cropName: doc.cropName || doc.crop || doc.items?.[0]?.cropName || "Produce",
        amount: doc.totalAmount || doc.totalPrice || doc.total,
      }).catch(() => {});
    } else {
      notifyOrderStatusUpdate({
        sellerId: farmerRecipientId,
        orderId: doc._id || doc.id,
        orderNumber: orderRef,
        status: legacyStatus,
        deliveryStatus: normalizedTarget,
        note: transitionNote,
      }).catch(() => {});
    }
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

    const targetSellerId = doc.farmerId || doc.sellerId;
    if (targetSellerId) {
      notifyPickupOtpGenerated({
        farmerId: targetSellerId,
        orderId: doc.orderNumber || doc.contractNumber || String(doc._id || doc.id),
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

    // Requirement 11: Successful pickup OTP -> PICKUP_VERIFIED
    doc.deliveryStatus = "PICKUP_VERIFIED";
    doc.status = isOrder ? "in_transit" : "in_progress";
    doc.pickedUp = true;
    doc.pickedUpAt = verifiedTimestamp;
    if (!Array.isArray(doc.statusLog)) doc.statusLog = [];
    doc.statusLog.push({
      status: doc.status,
      deliveryStatus: "PICKUP_VERIFIED",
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
            deliveryStatus: "PICKUP_VERIFIED",
            status: "in_transit",
            pickedUp: true,
            pickedUpAt: verifiedTimestamp,
            pickupOtpVerified: true,
          },
          $push: {
            trackingEvents: {
              type: "pickup_otp_verified",
              deliveryStatus: "PICKUP_VERIFIED",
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
    updateDevOrderStatus(idToUpdate, "PICKUP_VERIFIED", "Pickup OTP verified", actorRole);
    const devOrder = findDevOrderById(idToUpdate) || (doc.orderNumber ? findDevOrderById(doc.orderNumber) : null);
    if (devOrder) {
      devOrder.pickupOtp = { ...doc.pickupOtp };
      devOrder.deliveryStatus = "PICKUP_VERIFIED";
      devOrder.pickedUp = true;
      devOrder.pickedUpAt = verifiedTimestamp;
    }

    // Notify participants
    const orderRef = doc.orderNumber || doc.contractNumber || String(doc._id || doc.id);
    const sellerId = doc.farmerId || doc.sellerId;
    const buyerId = doc.buyerId;
    if (sellerId) {
      dispatchNotification({
        recipientUserId: sellerId,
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
    if (buyerId) {
      dispatchNotification({
        recipientUserId: buyerId,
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
      orderId: doc.orderNumber || doc.contractNumber || String(doc._id || doc.id),
      deliveryStatus: "PICKUP_VERIFIED",
      status: doc.status,
      pickupOtp: {
        status: "verified",
        verified: true,
        verifiedAt: verifiedTimestamp,
      },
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
    const validPreDeliveryStatuses = ["PICKUP_VERIFIED", "PICKED_UP", "IN_TRANSIT", "ARRIVED_DELIVERY", "DELIVERED", "COMPLETED"];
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

    // Notify participants
    const farmerRecipientId = doc.farmerId || doc.sellerId;
    const buyerRecipientId = doc.buyerId || doc.bulkBuyerId || doc.wholesalerId || doc.retailerId;
    let logisticsRecipientId = doc.logisticsPartnerId || doc.logisticsBooking?.assignedDriver?.id || doc.assignedDriver?.id;
    if (!logisticsRecipientId && (req.user.role === "logistics" || req.user.primaryRole === "logistics")) {
      logisticsRecipientId = req.user._id || req.user.id;
    }
    if (!logisticsRecipientId && mongoose.connection.readyState === 1) {
      try {
        const dbShip = await Shipment.findOne({
          $or: [{ orderId: doc._id }, { trackingNumber: doc.orderNumber }],
        }).lean();
        if (dbShip) logisticsRecipientId = dbShip.logisticsPartnerId;
      } catch (_) {}
    }
    const orderRef = doc.orderNumber || doc.contractNumber || String(doc._id || doc.id);

    notifyDeliveryCompleted({
      farmerId: farmerRecipientId,
      buyerId: buyerRecipientId,
      logisticsId: logisticsRecipientId,
      orderId: orderRef,
      orderNumber: doc.orderNumber,
      cropName: doc.cropName || doc.crop || doc.items?.[0]?.cropName || "Produce",
      amount: doc.totalAmount || doc.totalPrice || doc.total,
    }).catch(() => {});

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

// ─── PHASE 14: POST-DELIVERY PAYMENT SETTLEMENT ──────────────────────────────

/**
 * Common handler for processing post-delivery payment settlement:
 * Transitions status: DELIVERED → PAYMENT_SETTLEMENT_PENDING → SETTLED
 */
async function processOrderPaymentSettlement(req, res) {
  const { orderId } = req.params;
  const currentUserId = String(req.user._id || req.user.id);
  const userRole = req.user.role || req.user.primaryRole || "user";

  try {
    const { doc, isOrder, unauthorized } = await findOrderOrContract(orderId, req.user);
    if (unauthorized) {
      return res.status(403).json({
        error: "forbidden",
        message: "You are not authorized to settle payment for this order.",
      });
    }
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const currentDeliveryStatus = String(doc.deliveryStatus || "CREATED").toUpperCase();
    const isDelivered =
      doc.delivered === true ||
      ["DELIVERED", "PAYMENT_SETTLEMENT_PENDING", "SETTLED", "COMPLETED"].includes(currentDeliveryStatus);

    // Requirement: Settlement is only valid after successful delivery
    if (!isDelivered) {
      return res.status(400).json({
        error: "delivery_required",
        message: `Order must be delivered before payment settlement can be processed. Current status is ${currentDeliveryStatus}.`,
        currentStatus: currentDeliveryStatus,
      });
    }

    // Duplicate settlement prevention
    const isAlreadySettled =
      doc.settled === true ||
      currentDeliveryStatus === "SETTLED" ||
      doc.settlement?.status === "SETTLED" ||
      doc.paymentStatus === "settled" ||
      doc.payment?.status === "settled";

    if (isAlreadySettled) {
      return res.status(400).json({
        error: "already_settled",
        message: "Payment has already been settled for this order.",
        settlement: {
          orderTotal: doc.settlement?.orderTotal || doc.totalAmount || 0,
          advancePaid: doc.settlement?.advancePaid || doc.advanceAmount || 0,
          remainingAmount: doc.settlement?.remainingAmount || doc.remainingAmount || 0,
          paymentStatus: "SETTLED",
          transactionReference: doc.settlement?.transactionReference || doc.payment?.transactionReference || "",
          settledAt: doc.settledAt || doc.settlement?.settledAt || new Date(),
        },
      });
    }

    // Calculate Financial Breakdown using existing payment architecture
    const orderTotal = Number(
      doc.totalAmount ||
      doc.totalPrice ||
      doc.total ||
      (doc.items && Array.isArray(doc.items)
        ? doc.items.reduce(
            (sum, item) =>
              sum +
              Number(
                item.lineTotal ||
                (Number(item.quantity || 0) * Number(item.unitPrice || item.price || 0)) ||
                0
              ),
            0
          )
        : 0) ||
      doc.subtotal ||
      0
    );

    // Advance Payment calculation
    let advancePaid = 0;
    if (doc.payment?.advanceAmount && Number(doc.payment.advanceAmount) > 0) {
      advancePaid = Number(doc.payment.advanceAmount);
    } else if (doc.advanceAmount && Number(doc.advanceAmount) > 0) {
      advancePaid = Number(doc.advanceAmount);
    } else if (
      doc.paymentStatus === "paid" ||
      doc.payment?.status === "paid" ||
      doc.payment?.status === "PAID"
    ) {
      advancePaid = Number(doc.payment?.amount || orderTotal);
    } else {
      advancePaid = Math.round(orderTotal * 0.15); // Default 15% standard advance
    }

    const remainingAmount = Math.max(0, orderTotal - advancePaid);
    const logisticsFee = Number(
      doc.deliveryFee || doc.calculatedFare || doc.logisticsBooking?.calculatedFare || 0
    );
    const farmerEarnings = Math.max(0, orderTotal - logisticsFee);
    const transactionReference = `SETTLE-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const settledAt = new Date();

    // Transition lifecycle: DELIVERED → PAYMENT_SETTLEMENT_PENDING → SETTLED
    if (!Array.isArray(doc.statusLog)) doc.statusLog = [];
    doc.statusLog.push({
      status: "payment_settlement_pending",
      deliveryStatus: "PAYMENT_SETTLEMENT_PENDING",
      note: "Post-delivery payment settlement pending.",
      actor: userRole,
      at: new Date(settledAt.getTime() - 100),
    });
    doc.statusLog.push({
      status: "settled",
      deliveryStatus: "SETTLED",
      note: `Post-delivery payment settlement completed. Ref: ${transactionReference}`,
      actor: userRole,
      at: settledAt,
    });

    doc.deliveryStatus = "SETTLED";
    doc.status = "settled";
    doc.paymentStatus = "settled";
    doc.settled = true;
    doc.settledAt = settledAt;
    doc.advanceAmount = advancePaid;
    doc.remainingAmount = remainingAmount;

    const existingPaymentObj = doc.payment
      ? (typeof doc.payment.toObject === "function" ? doc.payment.toObject() : doc.payment)
      : {};
    doc.payment = {
      ...existingPaymentObj,
      status: "settled",
      amount: orderTotal,
      advanceAmount: advancePaid,
      remainingAmount,
      transactionReference,
      settlementTransactionRef: transactionReference,
      settledAt,
      paidAt: existingPaymentObj.paidAt || settledAt,
    };

    doc.settlement = {
      status: "SETTLED",
      orderTotal,
      advancePaid,
      remainingAmount,
      paymentStatus: "SETTLED",
      transactionReference,
      farmerEarnings,
      buyerPayment: orderTotal,
      logisticsFee,
      logisticsPaymentStatus: "SETTLED",
      settledAt,
      settledBy: req.user._id || req.user.id,
    };

    if (doc.save && typeof doc.save === "function") {
      await doc.save();
    }

    // Update linked Shipment in MongoDB
    if (mongoose.connection.readyState === 1) {
      try {
        await Shipment.updateMany(
          { $or: [{ orderId: doc._id }, { orderId: String(doc._id) }, { _id: doc.shipmentId }] },
          {
            $set: {
              deliveryStatus: "SETTLED",
              status: "completed",
              paymentStatus: "paid",
            },
            $push: {
              trackingEvents: {
                type: "status_transition",
                deliveryStatus: "SETTLED",
                status: "completed",
                note: `Payment settlement finalized (${transactionReference}).`,
                actor: userRole,
                at: settledAt,
              },
            },
          }
        );
      } catch (err) {
        console.warn("[settle] Shipment update warning:", err.message);
      }
    }

    // Update or Create Payment Model record in MongoDB
    if (mongoose.connection.readyState === 1) {
      try {
        let paymentRecord = await Payment.findOne({
          $or: [{ orderId: doc._id }, { orderId: String(doc._id) }],
        });
        if (paymentRecord) {
          paymentRecord.status = "SETTLED";
          paymentRecord.paymentStatus = "SETTLED";
          paymentRecord.settledAt = settledAt;
          paymentRecord.transactionReference = transactionReference;
          paymentRecord.advanceAmount = advancePaid;
          paymentRecord.remainingAmount = remainingAmount;
          await paymentRecord.save();
        } else {
          await Payment.create({
            paymentId: `PAY-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
            buyerId: doc.buyerId || doc.bulkBuyerId || currentUserId,
            sellerId: doc.farmerId || doc.sellerId || null,
            orderId: doc._id,
            paymentType: "SETTLEMENT",
            amount: remainingAmount > 0 ? remainingAmount : orderTotal,
            advanceAmount: advancePaid,
            remainingAmount,
            currency: "INR",
            status: "SETTLED",
            paymentStatus: "SETTLED",
            transactionReference,
            paidAt: settledAt,
            settledAt,
            verifiedAt: settledAt,
          });
        }
      } catch (dbPayErr) {
        console.warn("[settle] Payment record DB sync:", dbPayErr.message);
      }
    }

    // Sync In-Memory Dev Stores
    const idToUpdate = doc._id ? String(doc._id) : String(doc.id || doc.orderNumber);
    updateDevOrderStatus(idToUpdate, "SETTLED", `Payment settled: ${transactionReference}`, userRole);
    const devOrder = findDevOrderById(idToUpdate) || (doc.orderNumber ? findDevOrderById(doc.orderNumber) : null);
    if (devOrder) {
      devOrder.deliveryStatus = "SETTLED";
      devOrder.status = "settled";
      devOrder.paymentStatus = "settled";
      devOrder.settled = true;
      devOrder.settledAt = settledAt;
      devOrder.advanceAmount = advancePaid;
      devOrder.remainingAmount = remainingAmount;
      devOrder.payment = {
        ...devOrder.payment,
        status: "settled",
        amount: orderTotal,
        advanceAmount: advancePaid,
        remainingAmount,
        transactionReference,
        settledAt,
      };
      devOrder.settlement = {
        status: "SETTLED",
        orderTotal,
        advancePaid,
        remainingAmount,
        paymentStatus: "SETTLED",
        transactionReference,
        farmerEarnings,
        buyerPayment: orderTotal,
        logisticsFee,
        logisticsPaymentStatus: "SETTLED",
        settledAt,
      };
    }

    // Sync DevPayment
    let devPayment = findDevPaymentById(idToUpdate);
    if (devPayment) {
      updateDevPaymentStatus(devPayment.paymentId, "SETTLED", { paidAt: settledAt });
    } else {
      createDevPayment({
        paymentId: `PAY-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        buyerId: doc.buyerId || doc.bulkBuyerId || currentUserId,
        sellerId: doc.farmerId || doc.sellerId || null,
        orderId: idToUpdate,
        paymentType: "SETTLEMENT",
        amount: remainingAmount > 0 ? remainingAmount : orderTotal,
        status: "SETTLED",
        paidAt: settledAt,
      });
    }

    // Dispatch real-time Notifications
    const farmerRecipientId = doc.farmerId || doc.sellerId;
    const buyerRecipientId = doc.buyerId || doc.bulkBuyerId || doc.wholesalerId || doc.retailerId;
    let logisticsRecipientId = doc.logisticsPartnerId || doc.logisticsBooking?.assignedDriver?.id;
    if (!logisticsRecipientId && (userRole === "logistics" || req.user.primaryRole === "logistics")) {
      logisticsRecipientId = currentUserId;
    }

    notifyPaymentSettled({
      farmerId: farmerRecipientId,
      buyerId: buyerRecipientId,
      logisticsId: logisticsRecipientId,
      orderId: doc.orderNumber || doc.contractNumber || String(doc._id || doc.id),
      orderNumber: doc.orderNumber,
      orderTotal,
      advancePaid,
      remainingAmount,
      farmerEarnings,
      logisticsFee,
      transactionReference,
    }).catch(() => {});

    console.log(`✅ Post-delivery payment settled for order ${doc.orderNumber || idToUpdate}: Total ₹${orderTotal} (Advance ₹${advancePaid}, Remaining ₹${remainingAmount}, Ref: ${transactionReference})`);

    return res.json({
      success: true,
      message: "Post-delivery payment settlement completed successfully.",
      orderId: doc.orderNumber || doc.contractNumber || String(doc._id || doc.id),
      deliveryStatus: "SETTLED",
      status: "settled",
      paymentStatus: "SETTLED",
      orderTotal,
      advancePaid,
      remainingAmount,
      transactionReference,
      settledAt,
      farmerEarnings,
      buyerPayment: orderTotal,
      logisticsFee,
      logisticsPaymentStatus: "SETTLED",
      settlement: {
        status: "SETTLED",
        orderTotal,
        advancePaid,
        remainingAmount,
        paymentStatus: "SETTLED",
        transactionReference,
        settledAt,
      },
    });
  } catch (err) {
    console.error("Order payment settlement error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not process payment settlement." });
  }
}

/**
 * POST /api/orders/:orderId/settle
 * Initiates and executes post-delivery payment settlement.
 */
router.post("/:orderId/settle", authenticate, processOrderPaymentSettlement);
router.post("/:orderId/settlement", authenticate, processOrderPaymentSettlement);

/**
 * GET /api/orders/:orderId/settlement
 * Protected endpoint returning authorized financial breakdown:
 * - Farmer sees their own earnings.
 * - Bulk Buyer sees their own payments.
 * - Logistics sees applicable logistics payment status.
 */
router.get("/:orderId/settlement", authenticate, async (req, res) => {
  const { orderId } = req.params;
  const currentUserId = String(req.user._id || req.user.id);
  const userRole = String(req.user.role || req.user.primaryRole || "").toLowerCase();

  try {
    const { doc, isOrder, unauthorized } = await findOrderOrContract(orderId, req.user);
    if (unauthorized) {
      return res.status(403).json({
        error: "forbidden",
        message: "You are not authorized to view financial settlement details for this order.",
      });
    }
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const orderTotal = Number(
      doc.settlement?.orderTotal ||
      doc.totalAmount ||
      doc.totalPrice ||
      doc.total ||
      (doc.items && Array.isArray(doc.items)
        ? doc.items.reduce(
            (sum, item) =>
              sum +
              Number(
                item.lineTotal ||
                (Number(item.quantity || 0) * Number(item.unitPrice || item.price || 0)) ||
                0
              ),
            0
          )
        : 0) ||
      doc.subtotal ||
      0
    );

    let advancePaid = Number(
      doc.settlement?.advancePaid ||
      doc.payment?.advanceAmount ||
      doc.advanceAmount ||
      (doc.paymentStatus === "paid" || doc.payment?.status === "paid" || doc.payment?.status === "PAID"
        ? (doc.payment?.amount || orderTotal)
        : Math.round(orderTotal * 0.15)) ||
      0
    );

    const remainingAmount = Number(
      doc.settlement?.remainingAmount !== undefined
        ? doc.settlement.remainingAmount
        : (doc.remainingAmount !== undefined ? doc.remainingAmount : Math.max(0, orderTotal - advancePaid))
    );

    const logisticsFee = Number(
      doc.settlement?.logisticsFee || doc.deliveryFee || doc.calculatedFare || doc.logisticsBooking?.calculatedFare || 0
    );
    const farmerEarnings = Number(
      doc.settlement?.farmerEarnings || Math.max(0, orderTotal - logisticsFee)
    );

    const isSettled =
      doc.settled === true ||
      doc.deliveryStatus === "SETTLED" ||
      doc.settlement?.status === "SETTLED" ||
      doc.paymentStatus === "settled" ||
      doc.payment?.status === "settled";

    const paymentStatus = isSettled
      ? "SETTLED"
      : doc.deliveryStatus === "DELIVERED"
      ? "PAYMENT_SETTLEMENT_PENDING"
      : doc.paymentStatus || doc.payment?.status || "Advance Payment";

    const transactionReference =
      doc.settlement?.transactionReference ||
      doc.payment?.transactionReference ||
      doc.payment?.gatewayTransactionId ||
      "";

    const baseSummary = {
      success: true,
      orderId: doc.orderNumber || doc.contractNumber || String(doc._id || doc.id),
      orderNumber: doc.orderNumber,
      deliveryStatus: doc.deliveryStatus || "CREATED",
      paymentStatus,
      orderTotal,
      advancePaid,
      remainingAmount,
      transactionReference,
      settled: isSettled,
      settledAt: doc.settledAt || doc.settlement?.settledAt || null,
    };

    const isFarmer =
      String(doc.farmerId?._id || doc.farmerId || doc.sellerId?._id || doc.sellerId || "") === currentUserId ||
      userRole === "farmer";

    const isBuyer =
      String(doc.buyerId?._id || doc.buyerId || doc.bulkBuyerId?._id || doc.bulkBuyerId || doc.wholesalerId || doc.retailerId || "") === currentUserId ||
      userRole === "buyer" ||
      userRole === "wholesaler" ||
      userRole === "retailer" ||
      userRole === "consumer";

    const isLogistics =
      String(doc.logisticsPartnerId?._id || doc.logisticsPartnerId || doc.logisticsBooking?.assignedDriver?.id || "") === currentUserId ||
      userRole === "logistics";

    // Tailor view according to role
    if (isFarmer && !isBuyer && !isLogistics) {
      return res.json({
        ...baseSummary,
        roleView: "farmer",
        farmerEarnings,
        netEarnings: farmerEarnings,
        settlementStatus: paymentStatus,
      });
    }

    if (isBuyer && !isFarmer && !isLogistics) {
      return res.json({
        ...baseSummary,
        roleView: "buyer",
        buyerPayment: orderTotal,
        totalPaid: isSettled ? orderTotal : advancePaid,
        advancePaid,
        remainingAmount,
      });
    }

    if (isLogistics && !isFarmer && !isBuyer) {
      return res.json({
        ...baseSummary,
        roleView: "logistics",
        logisticsFee,
        deliveryFee: logisticsFee,
        logisticsPaymentStatus: isSettled ? "SETTLED" : "PENDING",
      });
    }

    // Default authenticated view for multi-role or combined user
    return res.json({
      ...baseSummary,
      farmerEarnings,
      buyerPayment: orderTotal,
      logisticsFee,
      logisticsPaymentStatus: isSettled ? "SETTLED" : "PENDING",
    });
  } catch (err) {
    console.error("Get order settlement error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch settlement details." });
  }
});

// Alias for payment summary
router.get("/:orderId/payment-summary", authenticate, async (req, res, next) => {
  req.url = `/${req.params.orderId}/settlement`;
  return router.handle(req, res, next);
});

router.get("/:orderId/payment", authenticate, async (req, res, next) => {
  req.url = `/${req.params.orderId}/settlement`;
  return router.handle(req, res, next);
});

// ─── PHASE 15: FINAL ORDER COMPLETION ────────────────────────────────────────

/**
 * Validates whether all 6 required lifecycle stages are completed:
 * 1. Order Confirmation
 * 2. Required Payment (Advance / Full)
 * 3. Logistics Confirmation
 * 4. Pickup Verification (Pickup OTP verified)
 * 5. Delivery Verification (Delivery OTP verified)
 * 6. Settlement (Payment Settlement processed)
 */
function checkCompletionPrerequisites(doc) {
  const currentDeliveryStatus = String(doc.deliveryStatus || "CREATED").toUpperCase();
  const currentOrderStatus = String(doc.status || "pending").toLowerCase();

  // 1. Order Confirmation
  const orderConfirmed =
    doc.status !== "ORDER_REQUESTED" &&
    doc.status !== "order_requested" &&
    doc.status !== "ORDER_DECLINED" &&
    doc.status !== "order_declined" &&
    doc.status !== "CANCELLED" &&
    doc.status !== "cancelled";

  // 2. Required Payment
  const paymentConfirmed = Boolean(
    doc.settled ||
    doc.paymentStatus === "paid" ||
    doc.paymentStatus === "settled" ||
    doc.payment?.status === "paid" ||
    doc.payment?.status === "settled" ||
    doc.payment?.status === "PAID" ||
    doc.payment?.status === "SETTLED" ||
    (doc.payment?.advanceAmount && doc.payment.advanceAmount > 0) ||
    (doc.advanceAmount && doc.advanceAmount > 0)
  );

  // 3. Logistics Confirmation
  const logisticsConfirmed = Boolean(
    doc.shipmentId ||
    doc.logisticsBooking?.bookingId ||
    doc.logisticsBooking?.status === "LOGISTICS_CONFIRMED" ||
    doc.logisticsBooking?.driverName ||
    !["CREATED", "PENDING", "LOGISTICS_REQUESTED", "LOGISTICS_DECLINED"].includes(currentDeliveryStatus)
  );

  // 4. Pickup Verification
  const pickupVerified = Boolean(
    doc.pickedUp ||
    doc.pickupVerified ||
    doc.pickupOtp?.verified ||
    doc.pickupOtp?.verifiedAt ||
    ["PICKUP_VERIFIED", "PICKED_UP", "IN_TRANSIT", "ARRIVED_DELIVERY", "DELIVERED", "PAYMENT_SETTLEMENT_PENDING", "SETTLED", "COMPLETED"].includes(currentDeliveryStatus)
  );

  // 5. Delivery Verification
  const deliveryVerified = Boolean(
    doc.delivered ||
    doc.deliveryVerified ||
    doc.deliveryOtp?.verified ||
    doc.deliveryOtp?.verifiedAt ||
    ["DELIVERED", "PAYMENT_SETTLEMENT_PENDING", "SETTLED", "COMPLETED"].includes(currentDeliveryStatus)
  );

  // 6. Settlement
  const settlementCompleted = Boolean(
    doc.settled ||
    doc.settlement?.status === "SETTLED" ||
    doc.paymentStatus === "settled" ||
    doc.payment?.status === "settled" ||
    ["SETTLED", "COMPLETED"].includes(currentDeliveryStatus)
  );

  const missing = [];
  if (!orderConfirmed) missing.push("order_confirmation");
  if (!paymentConfirmed) missing.push("required_payment");
  if (!logisticsConfirmed) missing.push("logistics_confirmation");
  if (!pickupVerified) missing.push("pickup_verification");
  if (!deliveryVerified) missing.push("delivery_verification");
  if (!settlementCompleted) missing.push("payment_settlement");

  return {
    allPassed: missing.length === 0,
    missing,
    orderConfirmed,
    paymentConfirmed,
    logisticsConfirmed,
    pickupVerified,
    deliveryVerified,
    settlementCompleted,
  };
}

/**
 * Builds structured completion data tailored by actor role.
 */
function buildCompletionData(doc, reqUser) {
  const currentUserId = String(reqUser._id || reqUser.id);
  const userRole = String(reqUser.role || reqUser.primaryRole || "").toLowerCase();

  const isFarmer =
    String(doc.farmerId?._id || doc.farmerId || doc.sellerId?._id || doc.sellerId || "") === currentUserId ||
    userRole === "farmer";

  const isBuyer =
    String(doc.buyerId?._id || doc.buyerId || doc.bulkBuyerId?._id || doc.bulkBuyerId || doc.wholesalerId || doc.retailerId || "") === currentUserId ||
    userRole === "buyer" ||
    userRole === "wholesaler" ||
    userRole === "retailer" ||
    userRole === "consumer";

  const isLogistics =
    String(doc.logisticsPartnerId?._id || doc.logisticsPartnerId || doc.logisticsBooking?.assignedDriver?.id || "") === currentUserId ||
    userRole === "logistics";

  const orderTotal = Number(
    doc.settlement?.orderTotal ||
    doc.totalAmount ||
    doc.totalPrice ||
    doc.total ||
    (doc.items && Array.isArray(doc.items)
      ? doc.items.reduce(
          (sum, item) =>
            sum +
            Number(
              item.lineTotal ||
              (Number(item.quantity || 0) * Number(item.unitPrice || item.price || 0)) ||
              0
            ),
          0
        )
      : 0) ||
    doc.subtotal ||
    0
  );

  const advancePaid = Number(
    doc.settlement?.advancePaid ||
    doc.payment?.advanceAmount ||
    doc.advanceAmount ||
    (doc.paymentStatus === "paid" || doc.payment?.status === "paid" || doc.payment?.status === "PAID"
      ? (doc.payment?.amount || orderTotal)
      : Math.round(orderTotal * 0.15)) ||
    0
  );

  const remainingAmount = Number(
    doc.settlement?.remainingAmount !== undefined
      ? doc.settlement.remainingAmount
      : (doc.remainingAmount !== undefined ? doc.remainingAmount : Math.max(0, orderTotal - advancePaid))
  );

  const logisticsFee = Number(
    doc.settlement?.logisticsFee || doc.deliveryFee || doc.calculatedFare || doc.logisticsBooking?.calculatedFare || 0
  );

  const farmerEarnings = Number(
    doc.settlement?.farmerEarnings || Math.max(0, orderTotal - logisticsFee)
  );

  const transactionReference =
    doc.settlement?.transactionReference ||
    doc.payment?.transactionReference ||
    doc.payment?.gatewayTransactionId ||
    `SETTLE-${Date.now()}`;

  const isCompleted =
    doc.completed === true ||
    doc.deliveryStatus === "COMPLETED" ||
    doc.status === "completed";

  const baseData = {
    success: true,
    orderId: doc.orderNumber || doc.contractNumber || String(doc._id || doc.id),
    orderNumber: doc.orderNumber,
    deliveryStatus: doc.deliveryStatus || "COMPLETED",
    status: doc.status || "completed",
    completed: isCompleted,
    completedAt: doc.completedAt || new Date(),
    orderTotal,
    advancePaid,
    remainingAmount,
    transactionReference,
    paymentStatus: doc.settled || isCompleted ? "SETTLED" : "PAYMENT_SETTLEMENT_PENDING",
  };

  // 1. Farmer View: Sale Completed, Earnings, Transaction
  const farmerSection = {
    saleCompleted: isCompleted || doc.delivered === true || doc.deliveryStatus === "DELIVERED" || doc.deliveryStatus === "SETTLED",
    saleStatus: isCompleted ? "Sale Completed" : "Settled",
    earnings: {
      totalEarnings: orderTotal,
      netEarnings: farmerEarnings,
      advanceReceived: advancePaid,
      remainingReceived: remainingAmount,
      logisticsDeduction: logisticsFee,
    },
    farmerEarnings,
    transaction: {
      transactionReference,
      paymentStatus: "SETTLED",
      settledAt: doc.settledAt || doc.settlement?.settledAt || doc.completedAt || new Date(),
    },
    crop: {
      cropName: doc.cropName || doc.crop || doc.items?.[0]?.cropName || "Produce",
      quantity: doc.quantity || doc.items?.[0]?.quantity || 0,
      unit: doc.unit || doc.items?.[0]?.unit || "kg",
      unitPrice: doc.price || doc.items?.[0]?.unitPrice || doc.items?.[0]?.price || 0,
    },
  };

  // 2. Bulk Buyer View: Order Completed, Invoice/Order Summary, Transaction
  const buyerSection = {
    orderCompleted: isCompleted,
    orderStatus: isCompleted ? "Order Completed" : "Delivered & Settled",
    invoiceSummary: {
      orderNumber: doc.orderNumber,
      items: doc.items || [
        {
          cropName: doc.cropName || doc.crop || "Produce",
          quantity: doc.quantity || 0,
          unit: doc.unit || "kg",
          unitPrice: doc.price || 0,
          lineTotal: orderTotal - logisticsFee,
        },
      ],
      subtotal: doc.subtotal || orderTotal - logisticsFee,
      deliveryFee: logisticsFee,
      totalAmount: orderTotal,
      advancePaid,
      remainingAmount,
      paymentStatus: "SETTLED",
      paidAt: doc.payment?.paidAt || doc.settledAt || new Date(),
      settledAt: doc.settledAt || doc.settlement?.settledAt || doc.completedAt || new Date(),
      completedAt: doc.completedAt || new Date(),
    },
    orderSummary: {
      orderNumber: doc.orderNumber,
      cropName: doc.cropName || doc.crop || doc.items?.[0]?.cropName || "Produce",
      quantity: doc.quantity || doc.items?.[0]?.quantity || 0,
      unit: doc.unit || doc.items?.[0]?.unit || "kg",
      totalAmount: orderTotal,
      pickupAddress: doc.pickupAddress || "",
      deliveryAddress: doc.deliveryAddress || "",
    },
    transaction: {
      transactionReference,
      paymentStatus: "SETTLED",
      paymentMethod: doc.payment?.method || "upi",
      settledAt: doc.settledAt || doc.settlement?.settledAt || doc.completedAt || new Date(),
    },
  };

  // 3. Logistics View: Delivery Completed, Delivery History, Applicable Payment Status
  const logisticsSection = {
    deliveryCompleted: Boolean(doc.delivered || doc.completed || ["DELIVERED", "SETTLED", "COMPLETED"].includes(doc.deliveryStatus)),
    deliveryStatus: "Delivery Completed",
    deliveryHistory: {
      pickupAddress: doc.pickupAddress || "",
      deliveryAddress: doc.deliveryAddress || "",
      pickupVerifiedAt: doc.pickupVerifiedAt || doc.pickedUpAt || null,
      deliveredAt: doc.deliveredAt || doc.deliveryVerifiedAt || null,
      completedAt: doc.completedAt || null,
      driverName: doc.logisticsBooking?.driverName || "Assigned Driver",
      vehicleNumber: doc.logisticsBooking?.vehicleNumber || "Assigned Vehicle",
      statusLog: doc.statusLog || [],
    },
    applicablePaymentStatus: "SETTLED",
    logisticsFee,
    deliveryFee: logisticsFee,
    paymentStatus: "SETTLED",
    transactionReference,
  };

  if (isFarmer && !isBuyer && !isLogistics) {
    return {
      ...baseData,
      roleView: "farmer",
      ...farmerSection,
    };
  }

  if (isBuyer && !isFarmer && !isLogistics) {
    return {
      ...baseData,
      roleView: "buyer",
      ...buyerSection,
    };
  }

  if (isLogistics && !isFarmer && !isBuyer) {
    return {
      ...baseData,
      roleView: "logistics",
      ...logisticsSection,
    };
  }

  // Combined comprehensive view
  return {
    ...baseData,
    farmer: farmerSection,
    buyer: buyerSection,
    logistics: logisticsSection,
    farmerEarnings,
    buyerPayment: orderTotal,
    logisticsFee,
    logisticsPaymentStatus: "SETTLED",
  };
}

/**
 * POST /api/orders/:orderId/complete
 * Marks the order as COMPLETED after verifying all 6 real prerequisites.
 * Updates the same MongoDB order record without duplicate completion records.
 */
router.post("/:orderId/complete", authenticate, async (req, res) => {
  const { orderId } = req.params;
  const currentUserId = String(req.user._id || req.user.id);
  const actorRole = req.user.role || req.user.primaryRole || "user";

  try {
    const { doc, isOrder, unauthorized } = await findOrderOrContract(orderId, req.user);
    if (unauthorized) {
      return res.status(403).json({
        error: "forbidden",
        message: "You are not authorized to complete this order.",
      });
    }
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Check all 6 prerequisites
    const prereqCheck = checkCompletionPrerequisites(doc);
    if (!prereqCheck.allPassed) {
      return res.status(400).json({
        error: "prerequisites_not_met",
        message: `Cannot complete order. Missing prerequisite stages: ${prereqCheck.missing.join(", ")}.`,
        missing: prereqCheck.missing,
        currentDeliveryStatus: doc.deliveryStatus,
        currentPaymentStatus: doc.paymentStatus,
      });
    }

    // Check duplicate completion
    const currentDeliveryStatus = String(doc.deliveryStatus || "").toUpperCase();
    if (doc.completed === true && (currentDeliveryStatus === "COMPLETED" || doc.status === "completed")) {
      return res.status(400).json({
        error: "already_completed",
        message: "Order has already been completed.",
        completedAt: doc.completedAt || new Date(),
      });
    }

    const completedAt = new Date();

    // Mark the EXACT SAME Order document as COMPLETED
    doc.deliveryStatus = "COMPLETED";
    doc.status = "completed";
    doc.completed = true;
    doc.completedAt = completedAt;

    if (!Array.isArray(doc.statusLog)) doc.statusLog = [];
    doc.statusLog.push({
      status: "completed",
      deliveryStatus: "COMPLETED",
      note: "Final order completion: All stages (order confirmation, required payment, logistics confirmation, pickup verification, delivery verification, and settlement) verified.",
      actor: actorRole,
      at: completedAt,
    });

    if (doc.save && typeof doc.save === "function") {
      await doc.save();
    }

    // Update linked Shipment in MongoDB
    if (mongoose.connection.readyState === 1) {
      try {
        await Shipment.updateMany(
          { $or: [{ orderId: doc._id }, { orderId: String(doc._id) }, { _id: doc.shipmentId }] },
          {
            $set: {
              deliveryStatus: "COMPLETED",
              status: "completed",
              completed: true,
              completedAt,
            },
            $push: {
              trackingEvents: {
                type: "status_transition",
                deliveryStatus: "COMPLETED",
                status: "completed",
                note: "Order delivery and settlement completed.",
                actor: actorRole,
                at: completedAt,
              },
            },
          }
        );
      } catch (err) {
        console.warn("[complete] Shipment DB sync warning:", err.message);
      }
    }

    // Sync In-Memory Dev Store
    const idToUpdate = doc._id ? String(doc._id) : String(doc.id || doc.orderNumber);
    updateDevOrderStatus(idToUpdate, "COMPLETED", "Final order completion verified", actorRole);
    const devOrder = findDevOrderById(idToUpdate) || (doc.orderNumber ? findDevOrderById(doc.orderNumber) : null);
    if (devOrder) {
      devOrder.deliveryStatus = "COMPLETED";
      devOrder.status = "completed";
      devOrder.completed = true;
      devOrder.completedAt = completedAt;
    }

    // Dispatch real-time Notifications
    const farmerRecipientId = doc.farmerId || doc.sellerId;
    const buyerRecipientId = doc.buyerId || doc.bulkBuyerId || doc.wholesalerId || doc.retailerId;
    let logisticsRecipientId = doc.logisticsPartnerId || doc.logisticsBooking?.assignedDriver?.id;
    if (!logisticsRecipientId && (actorRole === "logistics" || req.user.primaryRole === "logistics")) {
      logisticsRecipientId = currentUserId;
    }

    const orderRef = doc.orderNumber || doc.contractNumber || String(doc._id || doc.id);
    const orderTotal = Number(doc.settlement?.orderTotal || doc.totalAmount || 0);
    const farmerEarnings = Number(doc.settlement?.farmerEarnings || orderTotal);
    const transactionReference = doc.settlement?.transactionReference || doc.payment?.transactionReference || "";

    notifyOrderCompleted({
      farmerId: farmerRecipientId,
      buyerId: buyerRecipientId,
      logisticsId: logisticsRecipientId,
      orderId: orderRef,
      orderNumber: doc.orderNumber,
      cropName: doc.cropName || doc.crop || doc.items?.[0]?.cropName || "Produce",
      orderTotal,
      farmerEarnings,
      transactionReference,
    }).catch(() => {});

    console.log(`🎉 Final order completion verified for #${orderRef} at ${completedAt.toISOString()}`);

    const responsePayload = buildCompletionData(doc, req.user);
    return res.json(responsePayload);
  } catch (err) {
    console.error("Order complete error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not complete order." });
  }
});

/**
 * GET /api/orders/:orderId/completion
 * Protected endpoint returning authorized completion view.
 * Farmer: Sale Completed, Earnings, Transaction
 * Bulk Buyer: Order Completed, Invoice/Order Summary, Transaction
 * Logistics: Delivery Completed, Delivery History, Applicable Payment Status
 */
router.get("/:orderId/completion", authenticate, async (req, res) => {
  const { orderId } = req.params;

  try {
    const { doc, isOrder, unauthorized } = await findOrderOrContract(orderId, req.user);
    if (unauthorized) {
      return res.status(403).json({
        error: "forbidden",
        message: "You are not authorized to view completion details for this order.",
      });
    }
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const responsePayload = buildCompletionData(doc, req.user);
    return res.json(responsePayload);
  } catch (err) {
    console.error("Get order completion error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch completion details." });
  }
});

// Aliases for completion and invoice summaries
router.get("/:orderId/summary", authenticate, async (req, res, next) => {
  req.url = `/${req.params.orderId}/completion`;
  return router.handle(req, res, next);
});

router.get("/:orderId/invoice", authenticate, async (req, res, next) => {
  req.url = `/${req.params.orderId}/completion`;
  return router.handle(req, res, next);
});

// ─── Phase 17: Post-Completion Order Feedback ────────────────────────────────
router.post("/:orderId/feedback", authenticate, submitOrderFeedback);
router.get("/:orderId/feedback", authenticate, getOrderFeedback);

// ─── Farmer Accept / Decline Order Request Handlers ──────────────────────────

/**
 * Common handler for Farmer Accept / Decline actions.
 * Verifies:
 * 1. Authenticated user
 * 2. Farmer ownership of order & linked produce
 * 3. Valid initial status (ORDER_REQUESTED) to prevent duplicate action
 * 4. Updates the exact same MongoDB order record (no duplicate documents)
 * 5. Restores produce inventory if declined
 */
async function processFarmerOrderResponse(req, res, targetStatus) {
  const { orderId } = req.params;
  const { reason, note } = req.body || {};
  const currentUserId = String(req.user._id || req.user.id);

  try {
    let order = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(orderId)) {
        order = await Order.findById(orderId);
      }
      if (!order) {
        order = await Order.findOne({ orderNumber: orderId.toUpperCase() });
      }
      if (!order) {
        order = await Order.findOne({ orderNumber: orderId });
      }
    }

    if (!order) {
      order = findDevOrderById(orderId);
      if (!order) {
        for (const o of DEV_ORDERS.values()) {
          if (o.orderNumber === orderId.toUpperCase() || o.orderNumber === orderId || String(o.id) === orderId) {
            order = o;
            break;
          }
        }
      }
    }

    if (!order) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    // Authorization & Ownership Verification:
    // Verify that the authenticated farmer is either order.farmerId, order.sellerId, or owns the linked Produce
    const orderFarmerId = String(order.farmerId?._id || order.farmerId || order.sellerId?._id || order.sellerId || "");
    let ownsOrderOrProduce = orderFarmerId === currentUserId;

    if (!ownsOrderOrProduce && order.produceId && mongoose.connection.readyState === 1) {
      try {
        const prod = await Produce.findById(order.produceId);
        if (prod && String(prod.farmerId) === currentUserId) {
          ownsOrderOrProduce = true;
        }
      } catch (_) {}
    }

    if (!ownsOrderOrProduce) {
      return res.status(403).json({
        error: "forbidden",
        message: "You are not authorized to accept or decline this order. You do not own this order or produce listing.",
      });
    }

    // Status Validation & Duplicate Action Prevention:
    // Status must currently be ORDER_REQUESTED
    const currentStatusNorm = String(order.status || "").trim().toUpperCase();
    if (currentStatusNorm !== "ORDER_REQUESTED") {
      return res.status(400).json({
        error: "invalid_status",
        message: `Cannot ${targetStatus === "ORDER_CONFIRMED" ? "accept" : "decline"} order. Current status is already ${order.status}. Duplicate action prevented.`,
        currentStatus: order.status,
      });
    }

    const actionNote = note || reason || (targetStatus === "ORDER_CONFIRMED" ? "Order accepted by farmer." : "Order declined by farmer.");

    // Update the same MongoDB record
    if (targetStatus === "ORDER_CONFIRMED") {
      order.status = "ORDER_CONFIRMED";
      order.deliveryStatus = "CONFIRMED";
    } else if (targetStatus === "ORDER_DECLINED") {
      order.status = "ORDER_DECLINED";
      order.deliveryStatus = "CANCELLED";

      // Restore inventory in Produce & Listing if declined
      const restoreQty = Number(order.quantity || order.items?.[0]?.quantity || 0);
      if (restoreQty > 0 && order.produceId && mongoose.connection.readyState === 1) {
        try {
          await Produce.findByIdAndUpdate(order.produceId, {
            $inc: { quantity: restoreQty },
            $set: { status: "available" },
          });
        } catch (prodErr) {
          console.warn("Could not restore produce inventory on decline:", prodErr.message);
        }
      }
      if (restoreQty > 0 && order.listingId && mongoose.connection.readyState === 1) {
        try {
          await Listing.findByIdAndUpdate(order.listingId, {
            $inc: { quantity: restoreQty },
            $set: { status: "available" },
          });
        } catch (_) {}
      }
    }

    if (!Array.isArray(order.statusLog)) {
      order.statusLog = [];
    }
    order.statusLog.push({
      status: targetStatus,
      deliveryStatus: order.deliveryStatus,
      note: actionNote,
      actor: "farmer",
      at: new Date(),
    });

    if (order.save && typeof order.save === "function") {
      await order.save();
    }

    // Update linked Shipment
    if (mongoose.connection.readyState === 1 && order._id) {
      try {
        await Shipment.updateMany(
          { $or: [{ orderId: order._id }, { orderId: String(order._id) }, { orderNumber: order.orderNumber }] },
          {
            $set: {
              deliveryStatus: order.deliveryStatus,
              status: targetStatus === "ORDER_CONFIRMED" ? "confirmed" : "cancelled",
            },
            $push: {
              trackingEvents: {
                type: targetStatus === "ORDER_CONFIRMED" ? "order_confirmed" : "order_declined",
                deliveryStatus: order.deliveryStatus,
                status: targetStatus,
                note: actionNote,
                actor: "farmer",
                at: new Date(),
              },
            },
          }
        );
      } catch (_) {}
    }

    // Update in-memory dev store
    const idToUpdate = order._id ? String(order._id) : String(order.id || order.orderNumber);
    updateDevOrderStatus(idToUpdate, order.deliveryStatus, actionNote, "farmer");

    // Notifications to buyer
    const buyerRecipientId = order.bulkBuyerId || order.buyerId;
    if (buyerRecipientId) {
      if (targetStatus === "ORDER_CONFIRMED") {
        notifyOrderStatusUpdate({
          sellerId: buyerRecipientId,
          buyerId: buyerRecipientId,
          orderId: order._id || order.id,
          orderNumber: order.orderNumber,
          status: "ORDER_CONFIRMED",
          deliveryStatus: "CONFIRMED",
          note: actionNote,
        }).catch(() => {});
      } else {
        notifyOrderCancelled({
          sellerId: buyerRecipientId,
          buyerId: buyerRecipientId,
          orderId: order._id || order.id,
          orderNumber: order.orderNumber,
          reason: actionNote,
        }).catch(() => {});
      }
    }

    return res.status(200).json({
      success: true,
      message: `Order successfully ${targetStatus === "ORDER_CONFIRMED" ? "accepted" : "declined"}.`,
      orderId: order.orderNumber || (order._id ? order._id.toString() : order.id),
      status: targetStatus,
      order: typeof order.toJSON === "function" ? order.toJSON() : order,
    });
  } catch (err) {
    console.error("Process farmer order response error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not process order action." });
  }
}

/**
 * POST /api/orders/:orderId/accept
 * PATCH /api/orders/:orderId/accept
 * Farmer accepts incoming order request (ORDER_REQUESTED -> ORDER_CONFIRMED).
 */
router.post("/:orderId/accept", authenticate, (req, res) => processFarmerOrderResponse(req, res, "ORDER_CONFIRMED"));
router.patch("/:orderId/accept", authenticate, (req, res) => processFarmerOrderResponse(req, res, "ORDER_CONFIRMED"));

/**
 * POST /api/orders/:orderId/decline
 * PATCH /api/orders/:orderId/decline
 * Farmer declines incoming order request (ORDER_REQUESTED -> ORDER_DECLINED).
 */
router.post("/:orderId/decline", authenticate, (req, res) => processFarmerOrderResponse(req, res, "ORDER_DECLINED"));
router.patch("/:orderId/decline", authenticate, (req, res) => processFarmerOrderResponse(req, res, "ORDER_DECLINED"));

/**
 * POST /api/orders/:orderId/respond
 * Unified accept/decline endpoint: { action: "accept" | "decline", reason?: string }
 */
router.post("/:orderId/respond", authenticate, (req, res) => {
  const action = String(req.body?.action || "").toLowerCase();
  if (action === "accept" || action === "confirm") {
    return processFarmerOrderResponse(req, res, "ORDER_CONFIRMED");
  } else if (action === "decline" || action === "reject" || action === "cancel") {
    return processFarmerOrderResponse(req, res, "ORDER_DECLINED");
  } else {
    return res.status(400).json({ error: "invalid_action", message: "Action must be 'accept' or 'decline'." });
  }
});

// ─── PHASE 3: Order Contact & Communication (Chat, Voice, Video) ───────────────
const ORDER_SIGNAL_STORE = new Map(); // orderId -> { messages: [], participants: Set }
const DEV_ORDER_MESSAGES = []; // In-memory message store fallback

// Helper to look up an order by ObjectId or orderNumber
async function resolveOrderById(orderId) {
  let order = null;
  if (mongoose.connection.readyState === 1) {
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      order = await Order.findById(orderId);
    }
    if (!order) {
      order = await Order.findOne({ orderNumber: String(orderId).toUpperCase() });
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

// Helper to verify participant and check confirmed state for Farmer, Buyer, and Logistics (Phase 8)
async function verifyOrderContactAccess(order, userId) {
  const currentUserId = String(userId);
  const farmerId = String(order.farmerId?._id || order.farmerId || order.sellerId?._id || order.sellerId || "");
  const buyerId = String(order.bulkBuyerId?._id || order.bulkBuyerId || order.buyerId?._id || order.buyerId || "");

  // Find linked shipment for logistics partner and booking details
  let shipment = null;
  const oIdStr = String(order._id || order.id || "");
  const oNum = order.orderNumber || "";
  const bId = order.logisticsBooking?.bookingId || order.shipmentId || "";

  if (mongoose.connection.readyState === 1) {
    try {
      const q = [];
      if (order._id) q.push({ orderId: order._id });
      if (oIdStr && mongoose.Types.ObjectId.isValid(oIdStr)) q.push({ orderId: new mongoose.Types.ObjectId(oIdStr) });
      if (oNum) q.push({ orderNumber: oNum });
      if (bId) {
        q.push({ trackingNumber: bId });
        if (mongoose.Types.ObjectId.isValid(bId)) q.push({ _id: new mongoose.Types.ObjectId(bId) });
      }
      if (order.shipmentId) {
        if (mongoose.Types.ObjectId.isValid(order.shipmentId)) q.push({ _id: order.shipmentId });
        q.push({ trackingNumber: String(order.shipmentId) });
      }
      if (q.length > 0) {
        shipment = await Shipment.findOne({ $or: q })
          .populate("logisticsPartnerId", "name mobile vehicleNumber vehicleType")
          .populate("farmerId", "name mobile")
          .populate("buyerId", "name mobile")
          .lean();
      }
    } catch (_) {}
  }
  if (!shipment) {
    shipment = findDevShipmentByOrderId(oIdStr) || findDevShipmentByOrderId(oNum) || findDevShipmentById(bId);
  }

  const logisticsPartnerId = String(
    shipment?.logisticsPartnerId?._id ||
    shipment?.logisticsPartnerId ||
    order.logisticsPartnerId ||
    order.logisticsBooking?.logisticsPartnerId ||
    ""
  );

  let isFarmer = farmerId === currentUserId;
  let isBuyer = buyerId === currentUserId;
  let isLogistics = logisticsPartnerId && logisticsPartnerId === currentUserId;

  // Check produce ownership if farmerId check didn't match immediately
  if (!isFarmer && order.produceId && mongoose.connection.readyState === 1) {
    try {
      const prod = await Produce.findById(order.produceId);
      if (prod && String(prod.farmerId) === currentUserId) {
        isFarmer = true;
      }
    } catch (_) {}
  }

  // Also check if user has logistics role and this shipment belongs to logistics
  if (!isLogistics && (shipment || order.logisticsBooking)) {
    try {
      const u = mongoose.connection.readyState === 1 ? await User.findById(currentUserId).select("role roles primaryRole") : findDevUserById(currentUserId);
      const roles = u?.roles || [u?.role, u?.primaryRole].filter(Boolean);
      if (roles.includes("logistics") && (!logisticsPartnerId || logisticsPartnerId === currentUserId)) {
        isLogistics = true;
      }
    } catch (_) {}
  }

  if (!isFarmer && !isBuyer && !isLogistics) {
    return { authorized: false, error: "forbidden", message: "You are not an authorized participant for this order/logistics booking." };
  }

  // Check if order status is confirmed
  const statusNorm = String(order.status || "").trim().toUpperCase();
  const confirmedStatuses = [
    "ORDER_CONFIRMED",
    "CONFIRMED",
    "PAYMENT_CONFIRMED",
    "LOGISTICS_REQUESTED",
    "LOGISTICS_CONFIRMED",
    "LOGISTICS_DECLINED",
    "ASSIGNED",
    "EN_ROUTE_TO_PICKUP",
    "ARRIVED_PICKUP",
    "AT_PICKUP",
    "PICKED_UP",
    "IN_TRANSIT",
    "ARRIVED_DELIVERY",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "COMPLETED",
    "READY_FOR_PICKUP",
    "PAYMENT_RECEIVED_ESCROW",
  ];

  if (!confirmedStatuses.includes(statusNorm)) {
    return {
      authorized: false,
      error: "order_not_confirmed",
      message: `Contact is only available after order reaches ORDER_CONFIRMED. Current status: ${order.status}.`,
    };
  }

  // Check logistics confirmation status
  const logStatusNorm = String(
    shipment?.deliveryStatus ||
    shipment?.status ||
    order.logisticsBooking?.status ||
    order.deliveryStatus ||
    ""
  ).trim().toUpperCase();

  const confirmedLogisticsStatuses = [
    "LOGISTICS_CONFIRMED",
    "ASSIGNED",
    "EN_ROUTE_TO_PICKUP",
    "ARRIVED_PICKUP",
    "AT_PICKUP",
    "PICKED_UP",
    "IN_TRANSIT",
    "ARRIVED_DELIVERY",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "COMPLETED",
  ];
  const isLogisticsConfirmed =
    confirmedLogisticsStatuses.includes(logStatusNorm) ||
    Boolean(order.deliveryStatus && confirmedLogisticsStatuses.includes(String(order.deliveryStatus).toUpperCase()));

  if (isLogistics && !isLogisticsConfirmed) {
    return {
      authorized: false,
      error: "logistics_not_confirmed",
      message: `Logistics communication is only available after logistics is confirmed. Current logistics status: ${logStatusNorm || "NONE"}.`,
    };
  }

  // Resolve participant display names
  let farmerName = "Farmer";
  let buyerName = "Bulk Buyer";
  let logisticsName = shipment?.driverName || order.logisticsBooking?.driverName || "Logistics Driver";
  let vehicleNumber = shipment?.vehicleNumber || order.logisticsBooking?.vehicleNumber || "Assigned Vehicle";

  if (mongoose.connection.readyState === 1) {
    try {
      if (farmerId) {
        const fu = await User.findById(farmerId).select("name");
        if (fu?.name) farmerName = fu.name;
      }
      if (buyerId) {
        const bu = await User.findById(buyerId).select("name wholesalerProfile");
        if (bu) buyerName = bu.name || bu.wholesalerProfile?.businessName || buyerName;
      }
      if (logisticsPartnerId) {
        const lu = await User.findById(logisticsPartnerId).select("name vehicleNumber logisticsProfile");
        if (lu) {
          logisticsName = lu.name || logisticsName;
          vehicleNumber = lu.vehicleNumber || lu.logisticsProfile?.vehicleNumber || vehicleNumber;
        }
      }
    } catch (_) {}
  } else {
    const fu = findDevUserById(farmerId);
    if (fu?.name) farmerName = fu.name;
    const bu = findDevUserById(buyerId);
    if (bu?.name) buyerName = bu.name;
  }

  const callerRole = isFarmer ? "farmer" : isBuyer ? "bulk_buyer" : "logistics";

  return {
    authorized: true,
    isFarmer,
    isBuyer,
    isLogistics,
    callerRole,
    farmerId,
    farmerName,
    buyerId,
    buyerName,
    logisticsPartnerId,
    logisticsName,
    vehicleNumber,
    isLogisticsConfirmed,
    logisticsStatus: logStatusNorm,
    shipment,
  };
}

/**
 * GET /api/orders/:orderId/contact-info
 * Returns contact participant details (WITHOUT exposing raw phone numbers)
 */
router.get("/:orderId/contact-info", authenticate, async (req, res) => {
  try {
    const { orderId } = req.params;
    const currentUserId = String(req.user._id || req.user.id);
    const order = await resolveOrderById(orderId);

    if (!order) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const access = await verifyOrderContactAccess(order, currentUserId);
    if (!access.authorized) {
      const status = access.error === "forbidden" ? 403 : 400;
      return res.status(status).json({ error: access.error, message: access.message });
    }

    const peerRole = req.query.peerRole || req.query.targetRole;

    // Build contacts list
    const contacts = [];
    if (access.isFarmer) {
      contacts.push({
        id: access.buyerId,
        role: "bulk_buyer",
        name: access.buyerName,
        label: "Bulk Buyer",
        channels: ["chat", "voice", "video"],
        available: true,
      });
      if (access.logisticsPartnerId || access.isLogisticsConfirmed) {
        contacts.push({
          id: access.logisticsPartnerId || "logistics_partner",
          role: "logistics",
          name: access.logisticsName,
          label: "Logistics Driver",
          vehicleNumber: access.vehicleNumber,
          channels: ["chat", "voice"],
          available: access.isLogisticsConfirmed,
          status: access.logisticsStatus,
        });
      }
    } else if (access.isBuyer) {
      contacts.push({
        id: access.farmerId,
        role: "farmer",
        name: access.farmerName,
        label: "Farmer",
        channels: ["chat", "voice", "video"],
        available: true,
      });
      if (access.logisticsPartnerId || access.isLogisticsConfirmed) {
        contacts.push({
          id: access.logisticsPartnerId || "logistics_partner",
          role: "logistics",
          name: access.logisticsName,
          label: "Logistics Driver",
          vehicleNumber: access.vehicleNumber,
          channels: ["chat", "voice"],
          available: access.isLogisticsConfirmed,
          status: access.logisticsStatus,
        });
      }
    } else if (access.isLogistics) {
      contacts.push({
        id: access.buyerId,
        role: "bulk_buyer",
        name: access.buyerName,
        label: "Bulk Buyer",
        channels: ["chat", "voice"],
        available: access.isLogisticsConfirmed,
      });
      contacts.push({
        id: access.farmerId,
        role: "farmer",
        name: access.farmerName,
        label: "Farmer",
        channels: ["chat", "voice"],
        available: access.isLogisticsConfirmed,
      });
    }

    // Default otherParticipant for Phase 3 backward compatibility
    let defaultOther = contacts[0] || {};
    if (peerRole === "logistics") {
      defaultOther = contacts.find((c) => c.role === "logistics") || defaultOther;
    } else if (peerRole === "farmer") {
      defaultOther = contacts.find((c) => c.role === "farmer") || defaultOther;
    } else if (peerRole === "buyer" || peerRole === "bulk_buyer") {
      defaultOther = contacts.find((c) => c.role === "bulk_buyer") || defaultOther;
    }

    return res.status(200).json({
      success: true,
      orderId: order._id ? String(order._id) : String(order.id || orderId),
      orderNumber: order.orderNumber,
      bookingId: access.shipment?.trackingNumber || order.logisticsBooking?.bookingId || "",
      produceId: order.produceId ? String(order.produceId) : null,
      crop: order.crop || order.cropName || order.items?.[0]?.cropName || "Produce",
      quantity: order.quantity || order.items?.[0]?.quantity || 0,
      unit: order.unit || order.items?.[0]?.unit || "kg",
      status: order.status,
      deliveryStatus: access.shipment?.deliveryStatus || order.deliveryStatus || "",
      myRole: access.callerRole,
      otherParticipant: {
        id: defaultOther.id,
        name: defaultOther.name,
        role: defaultOther.role === "farmer" ? "Farmer" : defaultOther.role === "logistics" ? "Logistics Partner" : "Bulk Buyer",
        // STRICT PRIVACY: Do NOT expose raw phone number
      },
      contacts,
    });
  } catch (err) {
    console.error("Order contact-info error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not load contact info." });
  }
});

/**
 * GET /api/orders/:orderId/messages
 * Retrieves persisted chat history between authorized participants
 */
router.get("/:orderId/messages", authenticate, async (req, res) => {
  try {
    const { orderId } = req.params;
    const currentUserId = String(req.user._id || req.user.id);
    const order = await resolveOrderById(orderId);

    if (!order) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const access = await verifyOrderContactAccess(order, currentUserId);
    if (!access.authorized) {
      const status = access.error === "forbidden" ? 403 : 400;
      return res.status(status).json({ error: access.error, message: access.message });
    }

    const oIdStr = order._id ? String(order._id) : String(order.id || orderId);
    const channelFilter = req.query.channel;
    const peerRoleFilter = req.query.peerRole || req.query.targetRole;

    let targetChannel = channelFilter || null;
    if (!targetChannel && peerRoleFilter) {
      if (peerRoleFilter === "logistics") {
        targetChannel = access.isFarmer ? "farmer_logistics" : "buyer_logistics";
      } else if (peerRoleFilter === "farmer") {
        targetChannel = access.isLogistics ? "farmer_logistics" : "farmer_buyer";
      } else if (peerRoleFilter === "buyer" || peerRoleFilter === "bulk_buyer") {
        targetChannel = access.isLogistics ? "buyer_logistics" : "farmer_buyer";
      }
    }

    let messages = [];
    if (mongoose.connection.readyState === 1) {
      try {
        const query = {
          $or: [
            ...(mongoose.Types.ObjectId.isValid(oIdStr) ? [{ orderId: oIdStr }] : []),
            { orderNumber: order.orderNumber },
          ],
        };
        if (targetChannel) {
          query.channel = targetChannel;
        } else if (access.isLogistics) {
          query.$or = [
            { senderId: currentUserId },
            { receiverId: currentUserId },
            { channel: { $in: ["buyer_logistics", "farmer_logistics"] } },
          ];
        }
        messages = await OrderMessage.find(query).sort({ createdAt: 1 }).lean();
      } catch (dbErr) {
        console.warn("MongoDB order message fetch fallback:", dbErr.message);
      }
    }

    if (!messages.length) {
      messages = DEV_ORDER_MESSAGES.filter((m) => {
        const matchOrder = String(m.orderId) === oIdStr || (order.orderNumber && m.orderNumber === order.orderNumber);
        if (!matchOrder) return false;
        if (targetChannel) return m.channel === targetChannel;
        if (access.isLogistics) {
          return String(m.senderId) === currentUserId || String(m.receiverId) === currentUserId || m.channel === "buyer_logistics" || m.channel === "farmer_logistics";
        }
        return true;
      });
    }

    return res.status(200).json({
      success: true,
      count: messages.length,
      messages: messages.map((m) => ({
        id: m._id ? String(m._id) : m.id,
        orderId: String(m.orderId),
        orderNumber: m.orderNumber,
        bookingId: m.bookingId || access.shipment?.trackingNumber || "",
        channel: m.channel || "farmer_buyer",
        senderId: String(m.senderId),
        senderRole: m.senderRole,
        senderName: m.senderName,
        receiverId: String(m.receiverId),
        receiverRole: m.receiverRole,
        receiverName: m.receiverName,
        message: m.message,
        createdAt: m.createdAt || m.timestamp || new Date().toISOString(),
      })),
    });
  } catch (err) {
    console.error("Fetch order messages error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch messages." });
  }
});

/**
 * POST /api/orders/:orderId/messages
 * Sends and persists a real chat message
 */
router.post("/:orderId/messages", authenticate, async (req, res) => {
  try {
    const { orderId } = req.params;
    const currentUserId = String(req.user._id || req.user.id);
    const messageText = String(req.body?.message || "").trim();
    const requestedTargetRole = req.body?.targetRole || req.body?.receiverRole || req.body?.peerRole;
    const requestedChannel = req.body?.channel;

    if (!messageText) {
      return res.status(400).json({ error: "validation", message: "Message content cannot be empty." });
    }

    const order = await resolveOrderById(orderId);
    if (!order) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const access = await verifyOrderContactAccess(order, currentUserId);
    if (!access.authorized) {
      const status = access.error === "forbidden" ? 403 : 400;
      return res.status(status).json({ error: access.error, message: access.message });
    }

    let senderRole = access.isFarmer ? "farmer" : access.isBuyer ? "bulk_buyer" : "logistics";
    let senderName = req.user.name || (access.isFarmer ? "Farmer" : access.isBuyer ? "Bulk Buyer" : "Logistics Driver");
    let receiverId = null;
    let receiverRole = null;
    let receiverName = null;
    let channel = "farmer_buyer";

    if (access.isFarmer) {
      if (requestedTargetRole === "logistics" || requestedChannel === "farmer_logistics") {
        if (!access.isLogisticsConfirmed) {
          return res.status(400).json({
            error: "logistics_not_confirmed",
            message: "Logistics communication is only available after logistics is confirmed or assigned.",
          });
        }
        receiverId = access.logisticsPartnerId || currentUserId;
        receiverRole = "logistics";
        receiverName = access.logisticsName;
        channel = "farmer_logistics";
      } else {
        receiverId = access.buyerId;
        receiverRole = "bulk_buyer";
        receiverName = access.buyerName;
        channel = "farmer_buyer";
      }
    } else if (access.isBuyer) {
      if (requestedTargetRole === "logistics" || requestedChannel === "buyer_logistics") {
        if (!access.isLogisticsConfirmed) {
          return res.status(400).json({
            error: "logistics_not_confirmed",
            message: "Logistics communication is only available after logistics is confirmed or assigned.",
          });
        }
        receiverId = access.logisticsPartnerId || currentUserId;
        receiverRole = "logistics";
        receiverName = access.logisticsName;
        channel = "buyer_logistics";
      } else {
        receiverId = access.farmerId;
        receiverRole = "farmer";
        receiverName = access.farmerName;
        channel = "farmer_buyer";
      }
    } else if (access.isLogistics) {
      if (!access.isLogisticsConfirmed) {
        return res.status(400).json({
          error: "logistics_not_confirmed",
          message: "Logistics communication is only available after logistics is confirmed or assigned.",
        });
      }
      if (requestedTargetRole === "farmer" || requestedChannel === "farmer_logistics") {
        receiverId = access.farmerId;
        receiverRole = "farmer";
        receiverName = access.farmerName;
        channel = "farmer_logistics";
      } else {
        receiverId = access.buyerId;
        receiverRole = "bulk_buyer";
        receiverName = access.buyerName;
        channel = "buyer_logistics";
      }
    }

    if (!receiverId) {
      return res.status(400).json({ error: "validation", message: "Could not resolve message receiver." });
    }

    let savedDoc = null;
    const oIdMongo = order._id && mongoose.Types.ObjectId.isValid(order._id) ? order._id : (mongoose.Types.ObjectId.isValid(orderId) ? new mongoose.Types.ObjectId(orderId) : new mongoose.Types.ObjectId());
    const prodMongo = order.produceId && mongoose.Types.ObjectId.isValid(order.produceId) ? order.produceId : null;
    const senderMongo = mongoose.Types.ObjectId.isValid(currentUserId) ? new mongoose.Types.ObjectId(currentUserId) : new mongoose.Types.ObjectId();
    const receiverMongo = mongoose.Types.ObjectId.isValid(receiverId) ? new mongoose.Types.ObjectId(receiverId) : new mongoose.Types.ObjectId();
    const shipmentMongo = access.shipment?._id && mongoose.Types.ObjectId.isValid(access.shipment._id) ? access.shipment._id : null;
    const bookingIdStr = access.shipment?.trackingNumber || order.logisticsBooking?.bookingId || "";

    if (mongoose.connection.readyState === 1) {
      try {
        savedDoc = await OrderMessage.create({
          orderId: oIdMongo,
          orderNumber: order.orderNumber,
          produceId: prodMongo,
          senderId: senderMongo,
          senderRole,
          senderName,
          receiverId: receiverMongo,
          receiverRole,
          receiverName,
          channel,
          bookingId: bookingIdStr,
          shipmentId: shipmentMongo,
          message: messageText,
        });
      } catch (dbErr) {
        console.warn("MongoDB OrderMessage create fallback:", dbErr.message);
      }
    }

    if (!savedDoc) {
      savedDoc = {
        id: crypto.randomUUID(),
        _id: crypto.randomUUID(),
        orderId: String(order._id || order.id || orderId),
        orderNumber: order.orderNumber,
        produceId: order.produceId ? String(order.produceId) : null,
        senderId: currentUserId,
        senderRole,
        senderName,
        receiverId: String(receiverId),
        receiverRole,
        receiverName,
        channel,
        bookingId: bookingIdStr,
        message: messageText,
        createdAt: new Date().toISOString(),
      };
      DEV_ORDER_MESSAGES.push(savedDoc);
    }

    // Dispatch real-time notification to receiver
    if (receiverId) {
      dispatchNotification({
        recipientUserId: receiverId,
        userRole: receiverRole,
        type: "chat",
        title: `💬 New message from ${senderName}`,
        message: messageText.length > 80 ? `${messageText.slice(0, 77)}...` : messageText,
        icon: "💬",
        relatedOrderId: order.orderNumber || String(order._id || order.id),
        relatedBookingId: bookingIdStr,
        targetFeature: "chat",
      }).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      message: typeof savedDoc.toJSON === "function" ? savedDoc.toJSON() : savedDoc,
    });
  } catch (err) {
    console.error("Send order message error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not send message." });
  }
});

/**
 * POST /api/orders/:orderId/signal
 * WebRTC signaling exchange (offer, answer, candidate, peer_joined, end)
 */
router.post("/:orderId/signal", authenticate, async (req, res) => {
  try {
    const { orderId } = req.params;
    const currentUserId = String(req.user._id || req.user.id);
    const order = await resolveOrderById(orderId);

    if (!order) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const access = await verifyOrderContactAccess(order, currentUserId);
    if (!access.authorized) {
      const status = access.error === "forbidden" ? 403 : 400;
      return res.status(status).json({ error: access.error, message: access.message });
    }

    const { type, payload, callType = "voice", targetRole, peerRole, channel } = req.body || {};
    const allowedTypes = ["offer", "answer", "candidate", "peer_joined", "end"];
    if (!allowedTypes.includes(type)) {
      return res.status(400).json({ error: "validation", message: `type must be one of: ${allowedTypes.join(", ")}` });
    }

    // Resolve channel
    let resolvedChannel = channel || "farmer_buyer";
    const requestedTarget = targetRole || peerRole;
    if (requestedTarget === "logistics" || channel === "farmer_logistics" || channel === "buyer_logistics") {
      resolvedChannel = access.isFarmer ? "farmer_logistics" : "buyer_logistics";
    } else if (access.isLogistics) {
      resolvedChannel = requestedTarget === "farmer" ? "farmer_logistics" : "buyer_logistics";
    }

    // Video calling restriction: ONLY for Farmer ↔ Bulk Buyer
    if (callType === "video") {
      if (resolvedChannel === "farmer_logistics" || resolvedChannel === "buyer_logistics" || access.isLogistics || requestedTarget === "logistics") {
        return res.status(400).json({
          error: "invalid_call_type",
          message: "Video calling is only supported between Farmer and Bulk Buyer. Logistics supports Voice Call only.",
        });
      }
    }

    // Logistics confirmation verification
    if (resolvedChannel === "farmer_logistics" || resolvedChannel === "buyer_logistics") {
      if (!access.isLogisticsConfirmed) {
        return res.status(400).json({
          error: "logistics_not_confirmed",
          message: "Logistics communication is only available after logistics is confirmed or assigned.",
        });
      }
    }

    const orderBaseKey = String(order._id || order.id || order.orderNumber || orderId);
    const roomKey = resolvedChannel === "farmer_buyer" ? orderBaseKey : `${orderBaseKey}:${resolvedChannel}`;

    const session = ORDER_SIGNAL_STORE.get(roomKey) || { messages: [], participants: new Set(), callType: callType || "voice" };
    session.participants.add(currentUserId);
    if (callType) session.callType = callType;

    if (type === "offer") {
      session.messages = session.messages.filter((m) => m.type !== "offer" && m.type !== "answer");

      // Dispatch call notification to target receiver
      let targetRecipientId = null;
      let targetRecipientRole = "buyer";
      if (resolvedChannel === "farmer_buyer") {
        targetRecipientId = access.isFarmer ? access.buyerId : access.farmerId;
        targetRecipientRole = access.isFarmer ? "buyer" : "farmer";
      } else if (resolvedChannel === "buyer_logistics") {
        targetRecipientId = access.isBuyer ? access.logisticsPartnerId : access.buyerId;
        targetRecipientRole = access.isBuyer ? "logistics" : "buyer";
      } else if (resolvedChannel === "farmer_logistics") {
        targetRecipientId = access.isFarmer ? access.logisticsPartnerId : access.farmerId;
        targetRecipientRole = access.isFarmer ? "logistics" : "farmer";
      }

      if (targetRecipientId) {
        const callerName = req.user.name || (access.isFarmer ? "Farmer" : access.isBuyer ? "Bulk Buyer" : "Logistics Driver");
        dispatchNotification({
          recipientUserId: targetRecipientId,
          userRole: targetRecipientRole,
          type: "call",
          title: `📞 Incoming ${callType === "video" ? "Video" : "Voice"} Call`,
          message: `${callerName} is calling regarding Order #${order.orderNumber || orderBaseKey}`,
          icon: callType === "video" ? "🎥" : "📞",
          relatedOrderId: order.orderNumber || orderBaseKey,
          relatedBookingId: access.shipment?.trackingNumber || "",
          targetFeature: "call",
        }).catch(() => {});
      }
    }

    session.messages.push({
      id: crypto.randomUUID(),
      from: currentUserId,
      type,
      callType: callType || session.callType,
      payload: payload || null,
      createdAt: new Date().toISOString(),
    });

    if (session.messages.length > 200) {
      session.messages.splice(0, session.messages.length - 200);
    }
    ORDER_SIGNAL_STORE.set(roomKey, session);

    return res.status(200).json({ success: true, queued: true });
  } catch (err) {
    console.error("Order WebRTC signal error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not process signal." });
  }
});

/**
 * GET /api/orders/:orderId/signal
 * Polls incoming WebRTC signals from the other party
 */
router.get("/:orderId/signal", authenticate, async (req, res) => {
  try {
    const { orderId } = req.params;
    const currentUserId = String(req.user._id || req.user.id);
    const order = await resolveOrderById(orderId);

    if (!order) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const access = await verifyOrderContactAccess(order, currentUserId);
    if (!access.authorized) {
      const status = access.error === "forbidden" ? 403 : 400;
      return res.status(status).json({ error: access.error, message: access.message });
    }

    const { targetRole, peerRole, channel } = req.query || {};
    let resolvedChannel = channel || "farmer_buyer";
    const requestedTarget = targetRole || peerRole;
    if (requestedTarget === "logistics" || channel === "farmer_logistics" || channel === "buyer_logistics") {
      resolvedChannel = access.isFarmer ? "farmer_logistics" : "buyer_logistics";
    } else if (access.isLogistics) {
      resolvedChannel = requestedTarget === "farmer" ? "farmer_logistics" : "buyer_logistics";
    }

    const orderBaseKey = String(order._id || order.id || order.orderNumber || orderId);
    const roomKey = resolvedChannel === "farmer_buyer" ? orderBaseKey : `${orderBaseKey}:${resolvedChannel}`;

    const session = ORDER_SIGNAL_STORE.get(roomKey);
    const messages = (session?.messages || []).filter((m) => String(m.from) !== currentUserId);

    return res.status(200).json({
      success: true,
      callType: session?.callType || "voice",
      participantCount: session?.participants ? session.participants.size : 0,
      messages,
    });
  } catch (err) {
    console.error("Order WebRTC poll signals error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch signals." });
  }
});

/**
 * POST /api/orders/:orderId/call/end
 * Ends the ongoing call and resets signaling room
 */
router.post("/:orderId/call/end", authenticate, async (req, res) => {
  try {
    const { orderId } = req.params;
    const currentUserId = String(req.user._id || req.user.id);
    const order = await resolveOrderById(orderId);

    if (!order) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const access = await verifyOrderContactAccess(order, currentUserId);
    if (!access.authorized) {
      const status = access.error === "forbidden" ? 403 : 400;
      return res.status(status).json({ error: access.error, message: access.message });
    }

    const { targetRole, peerRole, channel } = req.body || {};
    let resolvedChannel = channel || "farmer_buyer";
    const requestedTarget = targetRole || peerRole;
    if (requestedTarget === "logistics" || channel === "farmer_logistics" || channel === "buyer_logistics") {
      resolvedChannel = access.isFarmer ? "farmer_logistics" : "buyer_logistics";
    } else if (access.isLogistics) {
      resolvedChannel = requestedTarget === "farmer" ? "farmer_logistics" : "buyer_logistics";
    }

    const orderBaseKey = String(order._id || order.id || order.orderNumber || orderId);
    const roomKey = resolvedChannel === "farmer_buyer" ? orderBaseKey : `${orderBaseKey}:${resolvedChannel}`;

    const session = ORDER_SIGNAL_STORE.get(roomKey);
    if (session) {
      session.messages.push({
        id: crypto.randomUUID(),
        from: currentUserId,
        type: "end",
        createdAt: new Date().toISOString(),
      });
      setTimeout(() => {
        ORDER_SIGNAL_STORE.delete(roomKey);
      }, 5000);
    }

    return res.status(200).json({ success: true, message: "Call ended successfully." });
  } catch (err) {
    console.error("End order call error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not end call." });
  }
});

/**
 * POST /api/orders/:orderId/logistics
 * POST /api/orders/:orderId/logistics/book
 * Arrange / book logistics for a confirmed order.
 */
async function processOrderLogisticsBooking(req, res) {
  const orderId = req.params.orderId || req.body?.orderId;
  const currentUserId = String(req.user._id || req.user.id);
  const body = req.body && typeof req.body === "object" ? req.body : {};

  if (!orderId) {
    return res.status(400).json({ error: "validation", message: "orderId is required." });
  }

  try {
    const order = await resolveOrderById(orderId);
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
    ];
    const isPaymentPaid = String(order.payment?.status || order.paymentStatus || "").toLowerCase() === "paid";

    if (!confirmedStatuses.includes(currentStatus) && !isPaymentPaid) {
      return res.status(400).json({
        error: "order_not_ready_for_logistics",
        message: `Logistics can only be booked for confirmed orders. Current order status: ${order.status}.`,
      });
    }

    // Prevent duplicate booking
    if (
      String(order.deliveryStatus || "").toUpperCase() === "LOGISTICS_REQUESTED" ||
      order.logisticsBooking?.bookingId
    ) {
      return res.status(409).json({
        error: "duplicate_booking",
        message: "Logistics has already been requested for this order.",
        bookingId: order.logisticsBooking?.bookingId || order.orderNumber,
        status: "LOGISTICS_REQUESTED",
      });
    }

    if (mongoose.connection.readyState === 1 && order._id) {
      const existingShipment = await Shipment.findOne({
        $or: [{ orderId: order._id }, { orderNumber: order.orderNumber }],
        status: { $ne: "cancelled" },
      });
      if (existingShipment && (existingShipment.status === "LOGISTICS_REQUESTED" || existingShipment.deliveryStatus === "LOGISTICS_REQUESTED")) {
        return res.status(409).json({
          error: "duplicate_booking",
          message: "Logistics has already been requested for this order.",
          bookingId: existingShipment.trackingNumber || existingShipment.id,
          status: "LOGISTICS_REQUESTED",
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
    const weightTierCharge = quantity <= 100 ? 50 : quantity <= 500 ? 200 : 450;
    const defaultFare = Math.round(150 + distanceKm * 12 + weightTierCharge);
    const calculatedFare = Number(body.calculatedFare || body.fare || defaultFare);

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
    console.error("Order logistics booking error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Failed to book logistics." });
  }
}

router.post("/:orderId/logistics", authenticate, processOrderLogisticsBooking);
router.post("/:orderId/logistics/book", authenticate, processOrderLogisticsBooking);

export default router;


