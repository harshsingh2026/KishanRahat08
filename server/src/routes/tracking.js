/**
 * Real-time tracking route.
 * GET /api/tracking/:orderId — fetches live tracking data from real MongoDB:
 *   Shipment, NavigationTrip (GPS, ETA), and driver User.
 *
 * This replaces the previous hardcoded TRACKING_DATA mock entirely.
 */

import { Router } from "express";
import mongoose from "mongoose";
import Contract from "../models/Contract.js";
import Shipment from "../models/Shipment.js";
import NavigationTrip from "../models/NavigationTrip.js";
import User from "../models/User.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();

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

function deriveEta(navTrip, shipment) {
  if (navTrip) {
    if (navTrip.status === "completed" || navTrip.status === "dropoff_verified") return "Delivered";
    if (navTrip.status === "cancelled") return "Cancelled";
    const estimatedMins = navTrip.estimatedDurationMins || 0;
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
    const gpsTrack = navTrip.gpsTrack || [];
    const lastGps = gpsTrack.length > 0 ? gpsTrack[gpsTrack.length - 1] : null;
    const speedKmh = lastGps?.speed > 0 ? lastGps.speed : 0;
    if (speedKmh > 0 && navTrip.totalDistanceKm > 0) {
      const pct = deriveProgressPercent(navTrip.status, null) / 100;
      const remainingKm = navTrip.totalDistanceKm * (1 - pct);
      const etaMins = Math.ceil((remainingKm / speedKmh) * 60);
      if (etaMins > 60) {
        const h = Math.floor(etaMins / 60);
        const m = etaMins % 60;
        return `~${h}h ${m > 0 ? m + "min" : ""}`;
      }
      return `~${etaMins} min`;
    }
  }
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

function deriveLiveLocation(navTrip, shipment) {
  if (navTrip?.currentLocation?.coordinates) {
    const [lat, lng] = navTrip.currentLocation.coordinates;
    if (lat !== 0 || lng !== 0) {
      return `${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`;
    }
  }
  if (navTrip?.status === "navigating_to_pickup" || navTrip?.status === "at_pickup") {
    return shipment?.pickupAddress || navTrip?.pickupAddress || "En route to pickup";
  }
  if (navTrip?.dropoffAddress) return `En route to ${navTrip.dropoffAddress}`;
  return shipment?.pickupAddress || "Location updating…";
}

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
 * GET /api/tracking/:orderId
 * orderId can be a Contract contractNumber (FC-...) or MongoDB _id.
 * Returns real-time tracking data from Shipment + NavigationTrip + User.
 */
router.get("/:orderId", authenticate, async (req, res) => {
  const { orderId } = req.params;

  // If DB not available, return service unavailable instead of mock data
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      error: "db_unavailable",
      message: "Tracking service temporarily unavailable. Database not connected.",
    });
  }

  try {
    // Find contract by contractNumber or _id (accessible by buyer or seller)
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
      return res.status(404).json({ error: "not_found", message: "Tracking not found for this order." });
    }

    // Find linked Shipment
    const shipment = await Shipment.findOne({
      $or: [{ orderId: contract._id }, { orderId: String(contract._id) }],
    }).lean();

    // Find linked NavigationTrip (most recent)
    let navTrip = await NavigationTrip.findOne({ orderId: String(contract._id) }).sort({ createdAt: -1 }).lean();
    if (!navTrip) {
      navTrip = await NavigationTrip.findOne({ orderId: contract.contractNumber }).sort({ createdAt: -1 }).lean();
    }

    // Resolve driver info
    let driverName = "";
    let driverPhone = "";
    let vehicleNumber = "";
    const logisticsUserId = shipment?.logisticsPartnerId || (navTrip?.driverId || null);
    if (logisticsUserId) {
      try {
        const logUser = await User.findById(logisticsUserId).lean();
        if (logUser) {
          driverName = logUser.name || "";
          driverPhone = logUser.mobile || "";
          vehicleNumber = logUser.logisticsProfile?.vehicleNumber || logUser.vehicleNumber || "";
        }
      } catch (_) {}
    }
    if (!driverName && navTrip?.driverName) driverName = navTrip.driverName;
    if (!vehicleNumber && navTrip?.vehicleNumber) vehicleNumber = navTrip.vehicleNumber;

    const cropName = contract.cropName || "";
    const quantity = contract.quantity ? `${contract.quantity} ${contract.unit || ""}`.trim() : "";
    const displayStatus = deriveDisplayStatus(contract, shipment, navTrip);
    const progressPercent = deriveProgressPercent(navTrip?.status, shipment?.status);
    const eta = deriveEta(navTrip, shipment);
    const currentLocation = deriveLiveLocation(navTrip, shipment);

    // Build history
    const pickedUp = Boolean(shipment?.pickedUp || navTrip?.pickupOtp?.verified || ["picked_up", "in_transit", "out_for_delivery", "delivered"].includes(shipment?.status));
    const inTransit = Boolean(navTrip?.status === "navigating_to_dropoff" || ["in_transit", "out_for_delivery", "delivered"].includes(shipment?.status));
    const delivered = Boolean(shipment?.delivered || navTrip?.status === "completed" || navTrip?.dropoffOtp?.verified || contract.status === "delivered" || contract.status === "completed");

    const history = [
      { step: "Order Confirmed", time: contract.createdAt ? new Date(contract.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "", done: true },
      { step: "Logistics Vehicle Assigned", time: logisticsUserId ? "Assigned" : "Pending", done: Boolean(logisticsUserId) },
      { step: "Picked up from Farm", time: shipment?.pickedUpAt ? new Date(shipment.pickedUpAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : (pickedUp ? "Verified" : "Pending"), done: pickedUp },
      { step: "In Transit to Buyer", time: inTransit ? "Ongoing" : "Pending", done: inTransit },
      { step: "Delivered (OTP Gate)", time: shipment?.deliveredAt ? new Date(shipment.deliveredAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : (delivered ? "Delivered" : "Pending"), done: delivered },
    ];

    const tracking = {
      orderId: contract.contractNumber || String(contract._id),
      contractId: String(contract._id),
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
      shipmentId: shipment ? String(shipment._id) : null,
      pickupAddress: shipment?.pickupAddress || navTrip?.pickupAddress || contract.notes || "",
      deliveryAddress: shipment?.deliveryAddress || navTrip?.dropoffAddress || "",
      history,
      // OTP status only (not actual OTP codes — those are only returned on generate)
      pickupOtpVerified: Boolean(navTrip?.pickupOtp?.verified || contract.pickupOtp?.verifiedAt),
      deliveryOtpVerified: Boolean(navTrip?.dropoffOtp?.verified || contract.deliveryOtp?.verifiedAt),
    };

    return res.json({ success: true, tracking });
  } catch (err) {
    console.error("Tracking fetch error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch tracking data." });
  }
});

/**
 * GET /api/tracking/current
 * Returns the authenticated user's most recent active driver GPS location.
 * Returns 503 if no active trip found instead of mock coordinates.
 */
router.get("/current", authenticate, async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "db_unavailable", message: "Tracking service unavailable." });
  }

  try {
    const userId = String(req.user._id || req.user.id);
    const trip = await NavigationTrip.findOne({ driverId: userId, status: { $in: ["navigating_to_pickup", "at_pickup", "pickup_verified", "navigating_to_dropoff", "at_dropoff"] } }).sort({ createdAt: -1 }).lean();

    if (!trip || !trip.currentLocation?.coordinates) {
      return res.status(404).json({ error: "not_found", message: "No active GPS trip found." });
    }
    const [lat, lng] = trip.currentLocation.coordinates;
    return res.json({ success: true, location: { latitude: lat, longitude: lng } });
  } catch (err) {
    console.error("Current GPS error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch location." });
  }
});

export default router;
