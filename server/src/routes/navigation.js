import { Router } from "express";
import mongoose from "mongoose";
import NavigationTrip from "../models/NavigationTrip.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);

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
// Fetch a trip by id (only owner driver).
router.get("/:navigationId", async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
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
  if (String(trip.driverId || trip.driverId) !== driverId) {
    return res.status(403).json({ error: "forbidden", message: "You do not own this trip." });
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
  if (String(trip.driverId) !== driverId) {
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
