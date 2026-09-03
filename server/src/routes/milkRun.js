import { Router } from "express";
import mongoose from "mongoose";
import MilkRunTrip from "../models/MilkRunTrip.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);

// Seed unassigned farmer pickup requests
const FALLBACK_PICKUPS = [
  {
    id: "p_101",
    _id: "p_101",
    farmerName: "Ramesh Pawar",
    pickupLocation: "Sonipat Farm Gate 2, Haryana",
    cropName: "Tomato",
    quantityKg: 150,
    pickupDate: new Date(Date.now() + 86400000).toISOString(),
    destinationHub: "Azadpur APMC Central Hub, Delhi",
    status: "pending",
  },
  {
    id: "p_102",
    _id: "p_102",
    farmerName: "Sunita Devi",
    pickupLocation: "Panipat Village Hub, Haryana",
    cropName: "Tomato",
    quantityKg: 200,
    pickupDate: new Date(Date.now() + 86400000).toISOString(),
    destinationHub: "Azadpur APMC Central Hub, Delhi",
    status: "pending",
  },
  {
    id: "p_103",
    _id: "p_103",
    farmerName: "Amit Patel",
    pickupLocation: "Karnal Agri Sector 4, Haryana",
    cropName: "Potato",
    quantityKg: 250,
    pickupDate: new Date(Date.now() + 86400000).toISOString(),
    destinationHub: "Azadpur APMC Central Hub, Delhi",
    status: "pending",
  },
  {
    id: "p_104",
    _id: "p_104",
    farmerName: "Pooja Verma",
    pickupLocation: "Rohtak Mandi Gate 1, Haryana",
    cropName: "Wheat",
    quantityKg: 800,
    pickupDate: new Date(Date.now() + 86400000).toISOString(),
    destinationHub: "Azadpur APMC Central Hub, Delhi",
    status: "pending",
  },
];

const FALLBACK_TRIPS = [];

// Distance matrix helper between locations & destination hub
function calculateLegDistance(loc1, loc2) {
  const l1 = String(loc1).toLowerCase();
  const l2 = String(loc2).toLowerCase();
  if (l1.includes("sonipat") && l2.includes("panipat")) return 42;
  if (l1.includes("panipat") && l2.includes("karnal")) return 36;
  if (l1.includes("karnal") && l2.includes("azadpur")) return 125;
  if (l1.includes("sonipat") && l2.includes("azadpur")) return 45;
  if (l1.includes("rohtak") && l2.includes("azadpur")) return 70;
  return 35;
}

// BACKEND ROUTE OPTIMIZATION ALGORITHM
function optimizeMultiStopRoute(selectedPickups, truckCap, destinationHub) {
  // Sort stops by distance to hub (outermost to innermost collection route)
  const sortedStops = [...selectedPickups].sort((a, b) => {
    const distA = calculateLegDistance(a.pickupLocation, destinationHub);
    const distB = calculateLegDistance(b.pickupLocation, destinationHub);
    return distB - distA; // furthest first for inward pooling
  });

  let totalDistanceKm = 0;
  let currentLoc = sortedStops[0]?.pickupLocation || destinationHub;

  const stops = sortedStops.map((p, idx) => {
    const legDist = calculateLegDistance(currentLoc, p.pickupLocation);
    totalDistanceKm += legDist;
    currentLoc = p.pickupLocation;

    return {
      stopIndex: idx + 1,
      pickupRequestId: String(p.id || p._id),
      farmerName: p.farmerName,
      pickupLocation: p.pickupLocation,
      cropName: p.cropName,
      quantityKg: p.quantityKg,
      estimatedArrival: new Date(Date.now() + 3600000 * (idx + 1)).toISOString(),
    };
  });

  // Add final leg to destination hub
  const finalLeg = calculateLegDistance(currentLoc, destinationHub);
  totalDistanceKm += finalLeg;

  const totalPooledQuantityKg = selectedPickups.reduce((sum, p) => sum + p.quantityKg, 0);
  const remainingCapacityKg = truckCap - totalPooledQuantityKg;
  const estimatedDurationMins = Math.round(totalDistanceKm * 1.8 + stops.length * 20);

  return {
    stops,
    totalPooledQuantityKg,
    remainingCapacityKg,
    totalDistanceKm,
    estimatedDurationMins,
    destinationHub,
  };
}

// GET /api/milk-run/pickups
router.get("/pickups", (req, res) => {
  return res.json({ success: true, count: FALLBACK_PICKUPS.length, pickups: FALLBACK_PICKUPS });
});

// POST /api/milk-run/optimize
// BACKEND ROUTE OPTIMIZATION ENGINE
router.post("/optimize", (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { pickupRequestIds, truckCapacityKg = 1000, destinationHub = "Azadpur APMC Central Hub, Delhi" } = body;

  if (!Array.isArray(pickupRequestIds) || pickupRequestIds.length === 0) {
    return res.status(400).json({ error: "validation", message: "Please select at least one farmer pickup request." });
  }

  const truckCap = Number(truckCapacityKg);
  if (!Number.isFinite(truckCap) || truckCap <= 0) {
    return res.status(400).json({ error: "validation", message: "Truck capacity must be a positive number greater than 0 kg." });
  }

  // Find selected pickups
  const selectedPickups = FALLBACK_PICKUPS.filter((p) => pickupRequestIds.includes(String(p.id || p._id)));

  if (selectedPickups.length === 0) {
    return res.status(404).json({ error: "not_found", message: "No matching pickup requests found." });
  }

  // 1. Check for duplicate assignment
  const alreadyAssigned = selectedPickups.find((p) => p.status === "ASSIGNED/POOLED" || p.status === "assigned");
  if (alreadyAssigned) {
    return res.status(400).json({
      error: "duplicate_assignment",
      message: `Pickup request for ${alreadyAssigned.farmerName} (${alreadyAssigned.cropName}) is already assigned to a Milk-Run trip.`,
    });
  }

  // 2. Check destination hub compatibility
  const hubMismatch = selectedPickups.find(
    (p) => String(p.destinationHub).toLowerCase() !== String(destinationHub).toLowerCase()
  );
  if (hubMismatch) {
    return res.status(400).json({
      error: "incompatible_destination",
      message: `Incompatible destination: Pickup for ${hubMismatch.farmerName} is bound for '${hubMismatch.destinationHub}', which does not match target hub '${destinationHub}'.`,
    });
  }

  // 3. Check truck capacity overload
  const totalWeight = selectedPickups.reduce((s, p) => s + p.quantityKg, 0);
  if (totalWeight > truckCap) {
    return res.status(400).json({
      error: "capacity_overloaded",
      message: `Capacity overloaded: Total requested volume (${totalWeight} kg) exceeds truck capacity (${truckCap} kg) by ${totalWeight - truckCap} kg.`,
    });
  }

  const optimizedRoute = optimizeMultiStopRoute(selectedPickups, truckCap, destinationHub);

  return res.json({
    success: true,
    optimizedRoute,
    message: `Optimized ${optimizedRoute.stops.length}-stop Milk-Run route generated successfully. Total distance: ${optimizedRoute.totalDistanceKm} km.`,
  });
});

// POST /api/milk-run/confirm
// Confirm and save Milk-Run Multi-Stop Trip to MongoDB
router.post("/confirm", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const {
    pickupRequestIds,
    truckCapacityKg = 1000,
    vehicleNumber = "MH12-TRK-900",
    destinationHub = "Azadpur APMC Central Hub, Delhi",
  } = body;

  const logisticsPartnerId = String(req.user._id || req.user.id);

  if (!Array.isArray(pickupRequestIds) || pickupRequestIds.length === 0) {
    return res.status(400).json({ error: "validation", message: "Please select at least one farmer pickup request." });
  }

  const truckCap = Number(truckCapacityKg);
  const selectedPickups = FALLBACK_PICKUPS.filter((p) => pickupRequestIds.includes(String(p.id || p._id)));

  if (selectedPickups.length === 0) {
    return res.status(404).json({ error: "not_found", message: "No matching pickup requests found." });
  }

  // Check duplicate assignment
  const alreadyAssigned = selectedPickups.find((p) => p.status === "ASSIGNED/POOLED" || p.status === "assigned");
  if (alreadyAssigned) {
    return res.status(400).json({
      error: "duplicate_assignment",
      message: `Pickup request for ${alreadyAssigned.farmerName} (${alreadyAssigned.cropName}) is already assigned to a Milk-Run trip.`,
    });
  }

  // Capacity overload check
  const totalWeight = selectedPickups.reduce((s, p) => s + p.quantityKg, 0);
  if (totalWeight > truckCap) {
    return res.status(400).json({
      error: "capacity_overloaded",
      message: `Capacity overloaded: Total requested volume (${totalWeight} kg) exceeds truck capacity (${truckCap} kg).`,
    });
  }

  const route = optimizeMultiStopRoute(selectedPickups, truckCap, destinationHub);
  const tripCode = `MR-${Date.now().toString(36).toUpperCase()}`;

  const payload = {
    tripCode,
    logisticsPartnerId,
    vehicleNumber: String(vehicleNumber).trim().toUpperCase(),
    truckCapacityKg: truckCap,
    destinationHub,
    stops: route.stops,
    totalPooledQuantityKg: route.totalPooledQuantityKg,
    remainingCapacityKg: route.remainingCapacityKg,
    totalDistanceKm: route.totalDistanceKm,
    estimatedDurationMins: route.estimatedDurationMins,
    status: "scheduled",
  };

  // Update status of selected pickups to ASSIGNED/POOLED
  selectedPickups.forEach((p) => {
    p.status = "ASSIGNED/POOLED";
  });

  if (mongoose.connection.readyState === 1) {
    try {
      const trip = await MilkRunTrip.create(payload);
      return res.status(201).json({
        success: true,
        trip,
        message: `Milk-Run Trip ${tripCode} confirmed and saved to database! ${route.stops.length} pickups pooled.`,
      });
    } catch (err) {
      console.error("Create MilkRunTrip DB error:", err.message);
    }
  }

  const fallbackId = `mr_${Date.now()}`;
  const fallbackTrip = {
    ...payload,
    id: fallbackId,
    _id: fallbackId,
    createdAt: new Date().toISOString(),
  };
  FALLBACK_TRIPS.unshift(fallbackTrip);

  return res.status(201).json({
    success: true,
    trip: fallbackTrip,
    message: `Milk-Run Trip ${tripCode} confirmed and saved! ${route.stops.length} pickups pooled.`,
  });
});

// GET /api/milk-run/trips
router.get("/trips", async (req, res) => {
  const userId = String(req.user._id || req.user.id);

  if (mongoose.connection.readyState === 1) {
    try {
      const dbTrips = await MilkRunTrip.find({ logisticsPartnerId: userId }).sort({ createdAt: -1 });
      return res.json({ success: true, count: dbTrips.length, trips: dbTrips });
    } catch (err) {
      console.error("Fetch MilkRunTrips DB error:", err.message);
    }
  }

  const myTrips = FALLBACK_TRIPS.filter((t) => String(t.logisticsPartnerId) === userId);
  return res.json({ success: true, count: myTrips.length, trips: myTrips });
});

export default router;
