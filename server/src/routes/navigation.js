import { Router } from "express";
import mongoose from "mongoose";
import NavigationTrip from "../models/NavigationTrip.js";
import Shipment from "../models/Shipment.js";
import Order from "../models/Order.js";
import Contract from "../models/Contract.js";
import User from "../models/User.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { getAllDevShipments, findDevOrderById } from "../models/DevOrderStore.js";
import { findDevUserById } from "../models/DevUserStore.js";
import { toLatLng, geoPointToLatLng, resolveAddressCoordinates } from "../utils/coords.js";

const router = Router();
router.use(authenticate);

// In-memory fallback store for trips created while MongoDB is unavailable.
// No demo data is pre-seeded here — only trips started by real drivers.
const FALLBACK_TRIPS = new Map();

function getUser(user) {
  return user && typeof user.toSafeJSON === "function" ? user.toSafeJSON() : user;
}

function safeTrip(trip) {
  const t = typeof trip.toJSON === "function" ? trip.toJSON() : { ...trip };
  return t;
}

function generateNavigationId() {
  return `NAV-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

/**
 * Allow viewing a trip if the user is the driver, a logistics/admin user, or a
 * buyer/seller party of the linked order or contract.
 */
async function canViewTrip(user, trip) {
  const userId = String(user?._id || user?.id || "");
  const roles = user?.roles || [user?.role, user?.primaryRole].filter(Boolean);
  const isLogistics =
    roles.includes("logistics") ||
    roles.includes("admin") ||
    user?.role === "logistics" ||
    user?.role === "admin";
  if (isLogistics) return true;
  if (trip.driverId && String(trip.driverId) === userId) return true;

  const orderId = trip.orderId;
  if (!orderId || mongoose.connection.readyState !== 1) return false;
  try {
    const doc =
      (await Order.findOne({ _id: orderId }).lean()) ||
      (await Contract.findOne({ _id: orderId }).lean());
    if (doc) {
      const sellerId = String(doc.sellerId?._id || doc.sellerId);
      const buyerId = String(doc.buyerId?._id || doc.buyerId);
      if (sellerId === userId || buyerId === userId) return true;
    }
    const docNum =
      (await Order.findOne({ orderNumber: String(orderId).toUpperCase() }).lean()) ||
      (await Contract.findOne({ contractNumber: String(orderId).toUpperCase() }).lean());
    if (docNum) {
      const sellerId = String(docNum.sellerId?._id || docNum.sellerId);
      const buyerId = String(docNum.buyerId?._id || docNum.buyerId);
      if (sellerId === userId || buyerId === userId) return true;
    }
  } catch (_) {}
  return false;
}

// GET /api/navigation/tasks
// Fetch pending and active delivery tasks from real MongoDB shipments
router.get("/tasks", authorize("logistics"), async (req, res) => {
  const driverId = req.user._id;
  try {
    let shipments = [];
    if (mongoose.connection.readyState === 1) {
      shipments = await Shipment.find({
        $or: [
          { status: { $in: ["assigned", "scheduled", "at_pickup", "in_transit", "ASSIGNED", "LOGISTICS_CONFIRMED", "logistics_confirmed"] } },
          { deliveryStatus: { $in: ["ASSIGNED", "LOGISTICS_CONFIRMED", "PICKED_UP", "IN_TRANSIT"] } },
          { logisticsPartnerId: driverId, status: { $nin: ["cancelled", "LOGISTICS_DECLINED"] } },
          { isDemo: true },
        ],
      })
        .sort({ createdAt: -1 })
        .limit(50);
    }
    if (!shipments || shipments.length === 0) {
      shipments = getAllDevShipments();
    }

    const tasks = [];
    for (const sh of shipments) {
      let order = null;
      let contract = null;
      if (mongoose.connection.readyState === 1) {
        try {
          order = await Order.findById(sh.orderId).populate("sellerId buyerId").lean();
        } catch {}
        if (!order) {
          try {
            contract = await Contract.findById(sh.orderId).populate("sellerId buyerId").lean();
          } catch {}
        }
      }
      if (!order && sh.orderId) {
        order = findDevOrderById(sh.orderId);
      }

      let seller = order?.sellerId || contract?.sellerId || {};
      if (typeof seller === "string" || mongoose.Types.ObjectId.isValid(seller)) {
        seller = findDevUserById(seller) || { _id: seller };
      }
      if ((!seller?.name || !seller?.location) && sh.sellerId) {
        seller = findDevUserById(sh.sellerId) || seller;
      }
      if (mongoose.connection.readyState === 1) {
        if (!seller?.name && (sh.sellerId || order?.sellerId)) {
          try {
            seller = (await User.findById(sh.sellerId || order?.sellerId).lean()) || seller;
          } catch {}
        }
      }

      let buyer = order?.buyerId || contract?.buyerId || {};
      if (typeof buyer === "string" || mongoose.Types.ObjectId.isValid(buyer)) {
        buyer = findDevUserById(buyer) || { _id: buyer };
      }
      if ((!buyer?.name || !buyer?.location) && sh.buyerId) {
        buyer = findDevUserById(sh.buyerId) || buyer;
      }
      if (mongoose.connection.readyState === 1) {
        if (!buyer?.name && (sh.buyerId || order?.buyerId)) {
          try {
            buyer = (await User.findById(sh.buyerId || order?.buyerId).lean()) || buyer;
          } catch {}
        }
      }

      const cropName =
        order?.items?.[0]?.cropName ||
        contract?.crop ||
        "Agri Produce";
      const quantity =
        order?.items?.[0]?.quantity ||
        contract?.agreedQuantity ||
        contract?.committedQuantity ||
        100;
      const unit = order?.items?.[0]?.unit || contract?.unit || "kg";

      const pickupAddr =
        sh.pickupAddress ||
        order?.pickupAddress ||
        (typeof seller?.location === "string" ? seller.location : "") ||
        `${seller?.name || "Farmer"}'s Farm Gate`;

      const dropoffAddr =
        sh.deliveryAddress ||
        order?.deliveryAddress ||
        (typeof buyer?.location === "string" ? buyer.location : "") ||
        `${buyer?.name || "Buyer"}'s Facility`;

      // Extract real pickup coordinates: prioritize shipment, then order, then seller profile, then address
      let pickupCoords =
        toLatLng(sh.pickupCoordinates) ||
        toLatLng(order?.pickupCoordinates) ||
        toLatLng(seller?.coordinates) ||
        (seller?.latitude && seller?.longitude ? [Number(seller.latitude), Number(seller.longitude)] : null) ||
        resolveAddressCoordinates(pickupAddr) ||
        resolveAddressCoordinates(seller?.location) ||
        resolveAddressCoordinates(order?.pickupAddress);

      // Extract real dropoff coordinates: prioritize shipment, then order, then buyer profile, then address
      let dropoffCoords =
        toLatLng(sh.deliveryCoordinates) ||
        toLatLng(order?.deliveryCoordinates) ||
        toLatLng(buyer?.coordinates) ||
        (buyer?.latitude && buyer?.longitude ? [Number(buyer.latitude), Number(buyer.longitude)] : null) ||
        resolveAddressCoordinates(dropoffAddr) ||
        resolveAddressCoordinates(buyer?.location) ||
        resolveAddressCoordinates(order?.deliveryAddress);

      // Check if an existing navigation trip has live vehicle coordinates
      let vehicleCoords = null;
      let activeTrip = null;
      if (mongoose.connection.readyState === 1) {
        try {
          activeTrip = await NavigationTrip.findOne({
            $or: [{ shipmentId: String(sh._id) }, { orderId: String(sh.orderId) }],
            status: { $nin: ["completed", "cancelled"] },
          }).sort({ updatedAt: -1 });
          if (
            Array.isArray(activeTrip?.currentLocation?.coordinates) &&
            activeTrip.currentLocation.coordinates.length === 2 &&
            (activeTrip.currentLocation.coordinates[0] !== 0 || activeTrip.currentLocation.coordinates[1] !== 0)
          ) {
            const [c0, c1] = activeTrip.currentLocation.coordinates;
            // In India: longitude is ~68-98, latitude is ~8-37
            if (c0 > 50 && c1 < 45) {
              vehicleCoords = [c1, c0];
            } else {
              vehicleCoords = [c0, c1];
            }
          }
        } catch (_) {}
      }

      tasks.push({
        id: sh._id.toString(),
        shipmentId: sh._id.toString(),
        orderId: sh.orderId?.toString(),
        trackingNumber: sh.trackingNumber,
        label: `${cropName} Delivery — ${quantity} ${unit}`,
        pickupAddress: pickupAddr,
        dropoffAddress: dropoffAddr,
        pickupCoordinates: pickupCoords,
        dropoffCoordinates: dropoffCoords,
        vehicleCoordinates: vehicleCoords,
        status: sh.status,
        deliveryStatus: sh.deliveryStatus || order?.deliveryStatus || "CREATED",
        pickedUp: Boolean(sh.pickedUp),
        delivered: Boolean(sh.delivered),
        sellerName: seller?.name || "Seller",
        buyerName: buyer?.name || "Buyer",
        task: `Task #${sh.trackingNumber}`,
        activeNavigationId: activeTrip?.navigationId || null,
      });
    }

    if (tasks.length === 0) {
      // No real shipment tasks available — return an empty list rather than
      // fabricating demo trips with fake coordinates.
      return res.json({ success: true, count: 0, tasks: [] });
    }

    return res.json({ success: true, count: tasks.length, tasks });
  } catch (err) {
    console.error("Fetch navigation tasks error:", err.message);
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

// POST /api/navigation/start
// Start a navigation trip for the authenticated driver.
router.post("/start", authorize("logistics"), async (req, res) => {
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const {
    orderId,
    shipmentId,
    pickupAddress,
    pickupCoordinates,
    dropoffAddress,
    dropoffCoordinates,
    vehicleNumber,
  } = body;

  if (!pickupCoordinates || !Array.isArray(pickupCoordinates) || pickupCoordinates.length !== 2) {
    return res.status(400).json({ error: "validation", message: "pickupCoordinates [lat, lng] is required." });
  }
  if (!dropoffCoordinates || !Array.isArray(dropoffCoordinates) || dropoffCoordinates.length !== 2) {
    return res.status(400).json({ error: "validation", message: "dropoffCoordinates [lat, lng] is required." });
  }

  const user = getUser(req.user);
  const driverId = String(req.user._id || req.user.id);
  const navigationId = generateNavigationId();

  const payload = {
    navigationId,
    orderId: orderId ? String(orderId) : null,
    shipmentId: shipmentId ? String(shipmentId) : null,
    driverId,
    driverName: user.name || "",
    vehicleNumber: vehicleNumber || user.vehicleNumber || user.logisticsProfile?.vehicleNumber || "",
    status: "navigating_to_pickup",
    pickupAddress: pickupAddress || "",
    pickupCoordinates,
    dropoffAddress: dropoffAddress || "",
    dropoffCoordinates,
    currentLocation: { type: "Point", coordinates: pickupCoordinates },
    startedAt: new Date(),
  };

  if (mongoose.connection.readyState === 1) {
    try {
      const trip = await NavigationTrip.create(payload);

      // Associate shipment with this driver
      if (shipmentId) {
        if (mongoose.Types.ObjectId.isValid(shipmentId)) {
          await Shipment.findByIdAndUpdate(shipmentId, {
            logisticsPartnerId: req.user._id,
            status: "at_pickup",
          });
        } else {
          await Shipment.findOneAndUpdate(
            { trackingNumber: shipmentId },
            { logisticsPartnerId: req.user._id, status: "at_pickup" }
          );
        }
      } else if (orderId) {
        await Shipment.findOneAndUpdate(
          { orderId },
          { logisticsPartnerId: req.user._id, status: "at_pickup" }
        );
      }

      return res.status(201).json({ success: true, trip: safeTrip(trip) });
    } catch (err) {
      console.error("Start navigation DB error:", err.message);
    }
  }

  const fallback = {
    ...payload,
    id: `nav_${Date.now()}`,
    _id: `nav_${Date.now()}`,
    createdAt: new Date(),
    pickupOtp: null,
    dropoffOtp: null,
    gpsTrack: [],
  };
  FALLBACK_TRIPS.set(navigationId, fallback);
  return res.status(201).json({ success: true, trip: safeTrip(fallback) });
});

// GET /api/navigation/:navigationId
// Fetch a trip by id. Accessible to the owner driver, logistics/admin users,
// and the buyer/seller parties of the linked order/contract.
router.get("/:navigationId", async (req, res) => {
  const navigationId = req.params.navigationId;

  let trip = null;
  if (mongoose.connection.readyState === 1) {
    try {
      trip = await NavigationTrip.findOne({ navigationId });
    } catch (err) {
      console.error("Fetch navigation DB error:", err.message);
    }
  }
  if (!trip) trip = FALLBACK_TRIPS.get(navigationId) || null;

  if (!trip) {
    return res.status(404).json({ error: "not_found", message: "Navigation trip not found." });
  }
  const allowed = await canViewTrip(req.user, trip);
  if (!allowed) {
    return res.status(403).json({ error: "forbidden", message: "You are not authorized to view this trip." });
  }
  return res.json({ success: true, trip: safeTrip(trip) });
});

// POST /api/navigation/:navigationId/gps
// Update the driver's live GPS location.
router.post("/:navigationId/gps", async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
  const navigationId = req.params.navigationId;
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const { latitude, longitude, speed = 0, heading = 0 } = body;

  if (latitude === undefined || longitude === undefined) {
    return res.status(400).json({ error: "validation", message: "latitude and longitude are required." });
  }

  let trip = null;
  if (mongoose.connection.readyState === 1) {
    try {
      trip = await NavigationTrip.findOne({ navigationId });
    } catch (err) {
      console.error("GPS navigation DB error:", err.message);
    }
  }
  if (!trip) trip = FALLBACK_TRIPS.get(navigationId) || null;
  if (!trip) {
    return res.status(404).json({ error: "not_found", message: "Navigation trip not found." });
  }
  if (!trip.isDemo && trip.driverId && String(trip.driverId) !== driverId) {
    return res.status(403).json({ error: "forbidden", message: "You do not own this trip." });
  }

  const point = {
    coordinates: [Number(latitude), Number(longitude)],
    timestamp: new Date(),
    speed: Number(speed) || 0,
    heading: Number(heading) || 0,
  };

  trip.currentLocation = { type: "Point", coordinates: point.coordinates };
  if (Array.isArray(trip.gpsTrack)) trip.gpsTrack.push(point);

  try {
    if (mongoose.connection.readyState === 1) {
      await trip.save();

      // Also persist live location to linked MongoDB Shipment
      if (trip.shipmentId || trip.orderId) {
        const shipQuery = trip.shipmentId
          ? (mongoose.Types.ObjectId.isValid(trip.shipmentId) ? { _id: trip.shipmentId } : { trackingNumber: trip.shipmentId })
          : { orderId: trip.orderId };
        await Shipment.updateMany(shipQuery, {
          $set: {
            currentLocation: { type: "Point", coordinates: point.coordinates },
          },
        });
      }
    } else {
      FALLBACK_TRIPS.set(navigationId, trip);
    }
  } catch (err) {
    console.error("Save GPS error:", err.message);
  }

  return res.json({ success: true, message: "GPS updated.", gpsTrackCount: (trip.gpsTrack || []).length });
});

// POST /api/navigation/:navigationId/pickup/otp
// Generate a 6-digit pickup OTP.
router.post("/:navigationId/pickup/otp", authorize("logistics"), async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
  const navigationId = req.params.navigationId;

  let trip = null;
  if (mongoose.connection.readyState === 1) {
    try {
      trip = await NavigationTrip.findOne({ navigationId }).select("+pickupOtp.code +pickupOtp.hashedCode");
    } catch (err) {
      console.error("Pickup OTP DB error:", err.message);
    }
  }
  if (!trip) trip = FALLBACK_TRIPS.get(navigationId) || null;
  if (!trip) {
    return res.status(404).json({ error: "not_found", message: "Navigation trip not found." });
  }
  if (String(trip.driverId) !== driverId) {
    return res.status(403).json({ error: "forbidden", message: "You do not own this trip." });
  }
  if (trip.status !== "navigating_to_pickup" && trip.status !== "at_pickup") {
    return res.status(400).json({ error: "invalid_state", message: "Pickup OTP can only be generated before pickup verification." });
  }

  const code = trip.generatePickupOtp();
  trip.status = "at_pickup";

  try {
    if (mongoose.connection.readyState === 1) {
      await trip.save();
    } else {
      FALLBACK_TRIPS.set(navigationId, trip);
    }
  } catch (err) {
    console.error("Save pickup OTP error:", err.message);
  }

  return res.json({
    success: true,
    message: "Pickup OTP generated. Share this with the authorized pickup party.",
    otpCode: code,
    expiresAt: trip.pickupOtp.expiresAt,
    maxAttempts: trip.pickupOtp.maxAttempts,
  });
});

// POST /api/navigation/:navigationId/pickup/verify
// Verify pickup OTP, only then mark pickup verified.
router.post("/:navigationId/pickup/verify", authorize("logistics"), async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
  const navigationId = req.params.navigationId;
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const { otp } = body;

  if (!otp) {
    return res.status(400).json({ error: "validation", message: "OTP code is required." });
  }

  let trip = null;
  if (mongoose.connection.readyState === 1) {
    try {
      trip = await NavigationTrip.findOne({ navigationId }).select("+pickupOtp.code +pickupOtp.hashedCode");
    } catch (err) {
      console.error("Pickup verify DB error:", err.message);
    }
  }
  if (!trip) trip = FALLBACK_TRIPS.get(navigationId) || null;
  if (!trip) {
    return res.status(404).json({ error: "not_found", message: "Navigation trip not found." });
  }
  if (String(trip.driverId) !== driverId) {
    return res.status(403).json({ error: "forbidden", message: "You do not own this trip." });
  }

  const result = trip.verifyPickupOtp(otp);
  if (!result.success) {
    try {
      if (mongoose.connection.readyState === 1) {
        await trip.save();
      } else {
        FALLBACK_TRIPS.set(navigationId, trip);
      }
    } catch (err) {
      console.error("Save pickup fail error:", err.message);
    }
    return res.status(400).json({ error: "invalid_otp", message: result.message, attemptsRemaining: trip.pickupOtp ? trip.pickupOtp.maxAttempts - trip.pickupOtp.attempts : 0 });
  }

  trip.status = "pickup_verified";
  trip.pickupVerifiedAt = new Date();

  try {
    if (mongoose.connection.readyState === 1) {
      await trip.save();

      // Sync linked Shipment and Order/Contract
      const shipQuery = trip.shipmentId
        ? { _id: trip.shipmentId }
        : trip.orderId
        ? { orderId: trip.orderId }
        : null;

      if (shipQuery) {
        await Shipment.findOneAndUpdate(shipQuery, {
          pickedUp: true,
          status: "in_transit",
          deliveryStatus: "PICKED_UP",
          pickedUpAt: new Date(),
          pickupOtpVerified: true,
          $push: {
            trackingEvents: {
              type: "picked_up",
              status: "in_transit",
              deliveryStatus: "PICKED_UP",
              note: "Goods picked up by driver.",
              actor: "logistics",
            },
          },
        });
      }

      if (trip.orderId) {
        await Order.findByIdAndUpdate(trip.orderId, {
          status: "in_transit",
          deliveryStatus: "PICKED_UP",
          pickedUp: true,
          pickedUpAt: new Date(),
          $push: { statusLog: { status: "in_transit", deliveryStatus: "PICKED_UP", note: "Goods picked up by logistics driver." } },
        });
        await Contract.findByIdAndUpdate(trip.orderId, {
          status: "in_progress",
          deliveryStatus: "PICKED_UP",
          $push: { statusLog: { status: "in_progress", deliveryStatus: "PICKED_UP", note: "Goods picked up by logistics driver." } },
        });
      }
    } else {
      FALLBACK_TRIPS.set(navigationId, trip);
    }
  } catch (err) {
    console.error("Save pickup success error:", err.message);
  }

  return res.json({ success: true, message: result.message, trip: safeTrip(trip) });
});

// POST /api/navigation/:navigationId/dropoff/otp
// Generate a separate 6-digit drop-off OTP.
router.post("/:navigationId/dropoff/otp", authorize("logistics"), async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
  const navigationId = req.params.navigationId;

  let trip = null;
  if (mongoose.connection.readyState === 1) {
    try {
      trip = await NavigationTrip.findOne({ navigationId }).select("+dropoffOtp.code +dropoffOtp.hashedCode");
    } catch (err) {
      console.error("Dropoff OTP DB error:", err.message);
    }
  }
  if (!trip) trip = FALLBACK_TRIPS.get(navigationId) || null;
  if (!trip) {
    return res.status(404).json({ error: "not_found", message: "Navigation trip not found." });
  }
  if (String(trip.driverId) !== driverId) {
    return res.status(403).json({ error: "forbidden", message: "You do not own this trip." });
  }
  if (trip.status !== "pickup_verified" && trip.status !== "navigating_to_dropoff" && trip.status !== "at_dropoff") {
    return res.status(400).json({ error: "invalid_state", message: "Drop-off OTP can only be generated after pickup verification." });
  }

  const code = trip.generateDropoffOtp();
  trip.status = "at_dropoff";

  try {
    if (mongoose.connection.readyState === 1) {
      await trip.save();
    } else {
      FALLBACK_TRIPS.set(navigationId, trip);
    }
  } catch (err) {
    console.error("Save dropoff OTP error:", err.message);
  }

  return res.json({
    success: true,
    message: "Drop-off OTP generated. The authorized receiver will provide this OTP.",
    otpCode: code,
    expiresAt: trip.dropoffOtp.expiresAt,
    maxAttempts: trip.dropoffOtp.maxAttempts,
  });
});

// GET /api/navigation/:navigationId/dropoff/otp/status
// Fetch current dropoff OTP status (attempts, expiry, verified) without exposing code.
router.get("/:navigationId/dropoff/otp/status", async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
  const navigationId = req.params.navigationId;

  let trip = null;
  if (mongoose.connection.readyState === 1) {
    try {
      trip = await NavigationTrip.findOne({ navigationId });
    } catch (err) {
      console.error("Dropoff OTP status DB error:", err.message);
    }
  }
  if (!trip) trip = FALLBACK_TRIPS.get(navigationId) || null;
  if (!trip) {
    return res.status(404).json({ error: "not_found", message: "Navigation trip not found." });
  }
  if (String(trip.driverId) !== driverId) {
    return res.status(403).json({ error: "forbidden", message: "You do not own this trip." });
  }

  return res.json({
    success: true,
    otpStatus: trip.dropoffOtp
      ? {
          generated: Boolean(trip.dropoffOtp.code),
          verified: trip.dropoffOtp.verified,
          generatedAt: trip.dropoffOtp.generatedAt,
          expiresAt: trip.dropoffOtp.expiresAt,
          expired: Boolean(trip.dropoffOtp.expiresAt && new Date() > new Date(trip.dropoffOtp.expiresAt)),
          attempts: trip.dropoffOtp.attempts,
          maxAttempts: trip.dropoffOtp.maxAttempts,
          attemptsRemaining: trip.dropoffOtp.maxAttempts - trip.dropoffOtp.attempts,
        }
      : null,
  });
});

// POST /api/navigation/:navigationId/dropoff/verify
// Verify drop-off OTP, only then mark delivery as verified/delivered.
router.post("/:navigationId/dropoff/verify", authorize("logistics"), async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
  const navigationId = req.params.navigationId;
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const { otp } = body;

  if (!otp) {
    return res.status(400).json({ error: "validation", message: "OTP code is required." });
  }

  let trip = null;
  if (mongoose.connection.readyState === 1) {
    try {
      trip = await NavigationTrip.findOne({ navigationId }).select("+dropoffOtp.code +dropoffOtp.hashedCode");
    } catch (err) {
      console.error("Dropoff verify DB error:", err.message);
    }
  }
  if (!trip) trip = FALLBACK_TRIPS.get(navigationId) || null;
  if (!trip) {
    return res.status(404).json({ error: "not_found", message: "Navigation trip not found." });
  }
  if (String(trip.driverId) !== driverId) {
    return res.status(403).json({ error: "forbidden", message: "You do not own this trip." });
  }

  const result = trip.verifyDropoffOtp(otp);
  if (!result.success) {
    try {
      if (mongoose.connection.readyState === 1) {
        await trip.save();
      } else {
        FALLBACK_TRIPS.set(navigationId, trip);
      }
    } catch (err) {
      console.error("Save dropoff fail error:", err.message);
    }
    return res.status(400).json({ error: "invalid_otp", message: result.message, attemptsRemaining: trip.dropoffOtp ? trip.dropoffOtp.maxAttempts - trip.dropoffOtp.attempts : 0 });
  }

  trip.status = "dropoff_verified";
  trip.dropoffVerifiedAt = new Date();

  try {
    if (mongoose.connection.readyState === 1) {
      await trip.save();

      // Sync linked Shipment and Order/Contract
      const shipQuery = trip.shipmentId
        ? { _id: trip.shipmentId }
        : trip.orderId
        ? { orderId: trip.orderId }
        : null;

      if (shipQuery) {
        await Shipment.findOneAndUpdate(shipQuery, {
          delivered: true,
          status: "delivered",
          deliveryStatus: "DELIVERED",
          deliveredAt: new Date(),
          deliveryOtpVerified: true,
          $push: {
            trackingEvents: {
              type: "delivered",
              status: "delivered",
              deliveryStatus: "DELIVERED",
              note: "Goods delivered to recipient.",
              actor: "logistics",
            },
          },
        });
      }

      if (trip.orderId) {
        await Order.findByIdAndUpdate(trip.orderId, {
          status: "delivered",
          deliveryStatus: "DELIVERED",
          delivered: true,
          deliveredAt: new Date(),
          $push: { statusLog: { status: "delivered", deliveryStatus: "DELIVERED", note: "Delivered to buyer." } },
        });
        await Contract.findByIdAndUpdate(trip.orderId, {
          status: "delivered",
          deliveryStatus: "DELIVERED",
          $push: { statusLog: { status: "delivered", deliveryStatus: "DELIVERED", note: "Delivered to buyer." } },
        });
      }
    } else {
      FALLBACK_TRIPS.set(navigationId, trip);
    }
  } catch (err) {
    console.error("Save dropoff success error:", err.message);
  }

  return res.json({ success: true, message: result.message, trip: safeTrip(trip) });
});

// POST /api/navigation/:navigationId/complete
// Mark trip as DELIVERED.
router.post("/:navigationId/complete", authorize("logistics"), async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
  const navigationId = req.params.navigationId;

  let trip = null;
  if (mongoose.connection.readyState === 1) {
    try {
      trip = await NavigationTrip.findOne({ navigationId });
    } catch (err) {
      console.error("Complete navigation DB error:", err.message);
    }
  }
  if (!trip) trip = FALLBACK_TRIPS.get(navigationId) || null;
  if (!trip) {
    return res.status(404).json({ error: "not_found", message: "Navigation trip not found." });
  }
  if (String(trip.driverId) !== driverId) {
    return res.status(403).json({ error: "forbidden", message: "You do not own this trip." });
  }

  if (!trip.pickupOtp || !trip.pickupOtp.verified) {
    return res.status(400).json({ error: "invalid_state", message: "Pickup must be verified before trip can be completed." });
  }
  if (!trip.dropoffOtp || !trip.dropoffOtp.verified) {
    return res.status(400).json({ error: "invalid_state", message: "Drop-off must be verified before trip can be completed." });
  }

  trip.status = "completed";
  trip.completedAt = new Date();

  try {
    if (mongoose.connection.readyState === 1) {
      await trip.save();

      const shipQuery = trip.shipmentId
        ? { _id: trip.shipmentId }
        : trip.orderId
        ? { orderId: trip.orderId }
        : null;

      if (shipQuery) {
        await Shipment.findOneAndUpdate(shipQuery, {
          delivered: true,
          status: "delivered",
          deliveryStatus: "COMPLETED",
          deliveredAt: new Date(),
          deliveryOtpVerified: true,
          $push: {
            trackingEvents: {
              type: "status_transition",
              status: "completed",
              deliveryStatus: "COMPLETED",
              note: "Trip completed and order closed.",
              actor: "logistics",
            },
          },
        });
      }

      if (trip.orderId) {
        await Order.findByIdAndUpdate(trip.orderId, {
          status: "completed",
          deliveryStatus: "COMPLETED",
          completedAt: new Date(),
          $push: { statusLog: { status: "completed", deliveryStatus: "COMPLETED", note: "Trip completed and order closed." } },
        });
        await Contract.findByIdAndUpdate(trip.orderId, {
          status: "completed",
          deliveryStatus: "COMPLETED",
          $push: { statusLog: { status: "completed", deliveryStatus: "COMPLETED", note: "Trip completed and contract closed." } },
        });
      }
    } else {
      FALLBACK_TRIPS.set(navigationId, trip);
    }
  } catch (err) {
    console.error("Save complete error:", err.message);
  }

  return res.json({ success: true, message: "Trip DELIVERED and completed.", trip: safeTrip(trip) });
});

// POST /api/navigation/:navigationId/phase
// Advance navigation phase (navigating_to_pickup -> navigating_to_dropoff etc)
router.post("/:navigationId/phase", authorize("logistics"), async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
  const navigationId = req.params.navigationId;
  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const { status } = body;

  const allowed = ["navigating_to_pickup", "at_pickup", "navigating_to_dropoff", "at_dropoff"];
  if (!status || !allowed.includes(status)) {
    return res.status(400).json({ error: "validation", message: "status must be one of " + allowed.join(", ") });
  }

  let trip = null;
  if (mongoose.connection.readyState === 1) {
    try {
      trip = await NavigationTrip.findOne({ navigationId });
    } catch (err) {
      console.error("Phase navigation DB error:", err.message);
    }
  }
  if (!trip) trip = FALLBACK_TRIPS.get(navigationId) || null;
  if (!trip) {
    return res.status(404).json({ error: "not_found", message: "Navigation trip not found." });
  }
  if (String(trip.driverId) !== driverId) {
    return res.status(403).json({ error: "forbidden", message: "You do not own this trip." });
  }

  // Guard: cannot navigate to dropoff before pickup verified
  if (status === "navigating_to_dropoff" && (!trip.pickupOtp || !trip.pickupOtp.verified)) {
    return res.status(400).json({ error: "invalid_state", message: "Pickup must be verified before proceeding to drop-off." });
  }
  if (status === "at_dropoff" && (!trip.pickupOtp || !trip.pickupOtp.verified)) {
    return res.status(400).json({ error: "invalid_state", message: "Pickup must be verified before proceeding to drop-off." });
  }

  trip.status = status;

  try {
    if (mongoose.connection.readyState === 1) {
      await trip.save();
    } else {
      FALLBACK_TRIPS.set(navigationId, trip);
    }
  } catch (err) {
    console.error("Save phase error:", err.message);
  }

  return res.json({ success: true, status: trip.status });
});

// GET /api/navigation/
// List trips for the authenticated driver.
router.get("/", async (req, res) => {
  const driverId = String(req.user._id || req.user.id);

  let trips = [];
  if (mongoose.connection.readyState === 1) {
    try {
      trips = await NavigationTrip.find({ driverId }).sort({ createdAt: -1 });
    } catch (err) {
      console.error("List navigation DB error:", err.message);
    }
  }
  const fallbackTrips = Array.from(FALLBACK_TRIPS.values()).filter((t) => String(t.driverId) === driverId);
  const merged = [...trips.map((t) => safeTrip(t)), ...fallbackTrips.map((t) => safeTrip(t))];
  // De-duplicate by navigationId
  const seen = new Set();
  const unique = merged.filter((t) => {
    if (seen.has(t.navigationId)) return false;
    seen.add(t.navigationId);
    return true;
  });
  return res.json({ success: true, count: unique.length, trips: unique });
});

export default router;
