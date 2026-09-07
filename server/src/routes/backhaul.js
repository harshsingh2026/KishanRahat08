import { Router } from "express";
import mongoose from "mongoose";
import BackhaulTruck from "../models/BackhaulTruck.js";
import BackhaulRequest from "../models/BackhaulRequest.js";
import BackhaulAssignment from "../models/BackhaulAssignment.js";
import { authenticate } from "../middleware/auth.js";
import {
  createDevTruck,
  listDevTrucks,
  listDevMyTrucks,
  findDevTruckById,
  createDevRequest,
  listDevRequests,
  listDevMyRequests,
  findDevRequestById,
  createDevAssignment,
  listDevAssignments,
  findDevAssignmentById,
} from "../models/DevBackhaulStore.js";

const router = Router();
router.use(authenticate);

// ─────────────────────────────────────────────────────────────────────────────
// REAL GEOGRAPHIC LOCATION & DISTANCE SYSTEM
// Real coordinates for Indian agricultural trade hubs, mandis, and districts
// ─────────────────────────────────────────────────────────────────────────────
const CITY_COORDINATES = {
  mumbai: [19.076, 72.8777],
  "navi mumbai": [19.033, 73.0297],
  thane: [19.2183, 72.9781],
  nashik: [19.9975, 73.7898],
  pimplegaon: [20.1695, 73.9858],
  sinnar: [19.8475, 74.0044],
  niphad: [20.0827, 74.1102],
  malegaon: [20.5539, 74.5298],
  pune: [18.5204, 73.8567],
  aurangabad: [19.8762, 75.3433],
  "chhatrapati sambhajinagar": [19.8762, 75.3433],
  nagpur: [21.1458, 79.0882],
  kolhapur: [16.705, 74.2433],
  solapur: [17.6599, 75.9064],
  jalgaon: [21.0077, 75.5626],
  ahmednagar: [19.0952, 74.7496],
  satara: [17.6805, 73.9997],
  delhi: [28.6139, 77.209],
  azadpur: [28.7067, 77.177],
  agra: [27.1767, 78.0081],
  sonipat: [28.9931, 77.0151],
  panipat: [29.3909, 76.9635],
  karnal: [29.6857, 76.9905],
  rohtak: [28.8955, 76.6066],
  indore: [22.7196, 75.8577],
  bhopal: [23.2599, 77.4126],
  ahmedabad: [23.0225, 72.5714],
  surat: [21.1702, 72.8311],
  vadodara: [22.3072, 73.1812],
  rajkot: [22.3039, 70.8022],
  jaipur: [26.9124, 75.7873],
  lucknow: [26.8467, 80.9462],
  kanpur: [26.4499, 80.3319],
  varanasi: [25.3176, 82.9739],
  hyderabad: [17.385, 78.4867],
  bengaluru: [12.9716, 77.5946],
  chennai: [13.0827, 80.2707],
  kolkata: [22.5726, 88.3639],
  bhubaneswar: [20.2961, 85.8245],
  cuttack: [20.4625, 85.883],
  puri: [19.8135, 85.8312],
  sambalpur: [21.4669, 83.9812],
  bargarh: [21.334, 83.621],
};

function normalizeLocation(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^\w\s]/g, "");
}

function resolveCoordinates(locationName) {
  const norm = normalizeLocation(locationName);
  if (!norm) return null;
  for (const [city, coords] of Object.entries(CITY_COORDINATES)) {
    if (norm.includes(city) || city.includes(norm)) {
      return coords;
    }
  }
  return null;
}

// Great-circle Haversine formula with Indian highway curvature factor (1.25)
function calculateDistanceKm(loc1, loc2, customCoords1 = null, customCoords2 = null) {
  const c1 = customCoords1 || resolveCoordinates(loc1);
  const c2 = customCoords2 || resolveCoordinates(loc2);

  if (c1 && c2) {
    const lat1 = c1[0];
    const lon1 = c1[1];
    const lat2 = c2[0];
    const lon2 = c2[1];

    const R = 6371; // Earth radius in km
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const straightKm = R * c;
    return Math.round(straightKm * 1.25 * 10) / 10;
  }

  // Fallback corridor estimation if coordinates aren't mapped
  const n1 = normalizeLocation(loc1);
  const n2 = normalizeLocation(loc2);
  if (n1 === n2) return 15;
  return 120;
}

// Check if two locations are compatible (same city or corridor proximity <= 60 km)
function areLocationsCompatible(loc1, loc2) {
  const n1 = normalizeLocation(loc1);
  const n2 = normalizeLocation(loc2);
  if (!n1 || !n2) return false;
  if (n1 === n2 || n1.includes(n2) || n2.includes(n1)) return true;

  const dist = calculateDistanceKm(loc1, loc2);
  return dist <= 60;
}

// Check vehicle type compatibility
function isVehicleTypeCompatible(requiredType, actualType) {
  const req = String(requiredType || "any").toLowerCase().trim();
  const act = String(actualType || "truck").toLowerCase().trim();

  if (req === "any" || !req) return true;
  if (req === act) return true;
  // A full heavy truck can fulfill tempo or miniTruck requests
  if ((req === "tempo" || req === "minitruck") && act === "truck") return true;
  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. LOGISTICS PROVIDER: REGISTER RETURN TRIP
// POST /api/backhaul/trucks
// ─────────────────────────────────────────────────────────────────────────────
router.post("/trucks", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const {
    origin,
    destination,
    returnFromLocation,
    returnToVillage,
    departureDateTime,
    availableDate,
    totalCapacityKg,
    vehicleType,
    vehicleNumber,
  } = body;

  const driverId = String(req.user._id || req.user.id);
  const driverName = req.user.name || "Truck Driver";
  const driverPhone = req.user.phone || "";

  const startOrigin = String(origin || returnFromLocation || "").trim();
  const targetDest = String(destination || returnToVillage || "").trim();

  const errors = [];
  if (!startOrigin) errors.push("Origin / return starting location is required.");
  if (!targetDest) errors.push("Destination village is required.");

  const capNum = Number(totalCapacityKg);
  if (!Number.isFinite(capNum) || capNum <= 0) {
    errors.push("Total capacity must be a positive number greater than 0 kg.");
  }

  const vNum = String(
    vehicleNumber || req.user.vehicleNumber || req.user.logisticsProfile?.vehicleNumber || "MH12-TRUCK"
  ).trim().toUpperCase();
  if (!vNum) errors.push("Vehicle number is required.");

  const vType = String(
    vehicleType || req.user.vehicleType || req.user.logisticsProfile?.vehicleType || "truck"
  ).trim().toLowerCase();

  const depDate = departureDateTime || availableDate ? new Date(departureDateTime || availableDate) : new Date();
  if (isNaN(depDate.getTime())) {
    errors.push("Invalid departure date/time.");
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const payload = {
    driverId,
    driverName,
    driverPhone,
    vehicleNumber: vNum,
    vehicleType: vType,
    origin: startOrigin,
    destination: targetDest,
    returnFromLocation: startOrigin,
    returnToVillage: targetDest,
    departureDateTime: depDate,
    availableDate: depDate,
    totalCapacityKg: capNum,
    remainingCapacityKg: capNum,
    status: "OPEN",
  };

  if (mongoose.connection.readyState === 1) {
    try {
      const truck = await BackhaulTruck.create(payload);
      return res.status(201).json({
        success: true,
        truck: truck.toJSON(),
        message: `Return trip registered for Truck ${truck.vehicleNumber} (${startOrigin} → ${targetDest})! Available capacity: ${capNum} kg.`,
      });
    } catch (err) {
      console.error("Create backhaul truck DB error:", err.message);
    }
  }

  const devTruck = createDevTruck(payload);
  return res.status(201).json({
    success: true,
    truck: devTruck.toJSON ? devTruck.toJSON() : devTruck,
    message: `Return trip registered for Truck ${devTruck.vehicleNumber} (${startOrigin} → ${targetDest})! Available capacity: ${capNum} kg.`,
  });
});

// GET /api/backhaul/trucks - List active return trips
router.get("/trucks", async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    try {
      const trucks = await BackhaulTruck.find({
        status: { $in: ["OPEN", "available", "MATCHED", "partially_booked"] },
        remainingCapacityKg: { $gt: 0 },
      }).sort({ createdAt: -1 });

      if (trucks.length > 0) {
        return res.json({
          success: true,
          count: trucks.length,
          trucks: trucks.map((t) => t.toJSON()),
        });
      }
    } catch (err) {
      console.error("Fetch backhaul trucks error:", err.message);
    }
  }

  const devTrucks = listDevTrucks();
  return res.json({
    success: true,
    count: devTrucks.length,
    trucks: devTrucks,
  });
});

// GET /api/backhaul/my-trips - Current driver's own trips
router.get("/my-trips", async (req, res) => {
  const driverId = String(req.user._id || req.user.id);
  if (mongoose.connection.readyState === 1) {
    try {
      const trips = await BackhaulTruck.find({ driverId }).sort({ createdAt: -1 });
      if (trips.length > 0) {
        return res.json({
          success: true,
          count: trips.length,
          trips: trips.map((t) => t.toJSON()),
        });
      }
    } catch (err) {
      console.error("Fetch my trips error:", err.message);
    }
  }

  const devTrips = listDevMyTrucks(driverId);
  return res.json({
    success: true,
    count: devTrips.length,
    trips: devTrips,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. SUPPLIER: CREATE BACKHAUL / LOAD REQUEST
// POST /api/backhaul/requests
// ─────────────────────────────────────────────────────────────────────────────
router.post("/requests", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const {
    materialType,
    productType,
    quantityKg,
    weightKg,
    pickupLocation,
    deliveryDestination,
    destinationVillage,
    requiredDateTime,
    pickupDate,
    requiredVehicleType,
  } = body;

  const supplierId = String(req.user._id || req.user.id);
  const supplierName = req.user.name || req.user.businessName || "Agri Supplier";
  const supplierPhone = req.user.phone || "";

  const matType = String(materialType || productType || "").trim();
  const pickLoc = String(pickupLocation || "").trim();
  const delDest = String(deliveryDestination || destinationVillage || "").trim();
  const weight = Number(weightKg || quantityKg);
  const vehTypeReq = String(requiredVehicleType || "any").trim().toLowerCase();

  const reqDate = requiredDateTime || pickupDate ? new Date(requiredDateTime || pickupDate) : new Date();

  const errors = [];
  if (!matType) errors.push("Material / supply product type is required (e.g. Fertilizer, Seeds, FMCG).");
  if (!pickLoc) errors.push("Pickup location is required.");
  if (!delDest) errors.push("Delivery destination village is required.");
  if (!Number.isFinite(weight) || weight <= 0) {
    errors.push("Shipment weight / quantity must be a positive number greater than 0 kg.");
  }
  if (isNaN(reqDate.getTime())) {
    errors.push("Invalid required date/time.");
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const payload = {
    supplierId,
    supplierName,
    supplierPhone,
    materialType: matType,
    productType: matType,
    weightKg: weight,
    quantityKg: weight,
    pickupLocation: pickLoc,
    deliveryDestination: delDest,
    destinationVillage: delDest,
    requiredDateTime: reqDate,
    pickupDate: reqDate,
    requiredVehicleType: vehTypeReq,
    status: "OPEN",
  };

  if (mongoose.connection.readyState === 1) {
    try {
      const request = await BackhaulRequest.create(payload);
      return res.status(201).json({
        success: true,
        request: request.toJSON(),
        message: `Backhaul shipment request created for ${weight} kg of ${matType} (${pickLoc} → ${delDest})!`,
      });
    } catch (err) {
      console.error("Create backhaul request DB error:", err.message);
    }
  }

  const devRequest = createDevRequest(payload);
  return res.status(201).json({
    success: true,
    request: devRequest.toJSON ? devRequest.toJSON() : devRequest,
    message: `Backhaul shipment request created for ${weight} kg of ${matType} (${pickLoc} → ${delDest})!`,
  });
});

// GET /api/backhaul/requests - List active load requests
router.get("/requests", async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    try {
      const requests = await BackhaulRequest.find({
        status: { $in: ["OPEN", "pending", "MATCHED", "matched"] },
      }).sort({ createdAt: -1 });

      if (requests.length > 0) {
        return res.json({
          success: true,
          count: requests.length,
          requests: requests.map((r) => r.toJSON()),
        });
      }
    } catch (err) {
      console.error("Fetch backhaul requests error:", err.message);
    }
  }

  const devRequests = listDevRequests();
  return res.json({
    success: true,
    count: devRequests.length,
    requests: devRequests,
  });
});

// GET /api/backhaul/my-requests - Current supplier's own requests
router.get("/my-requests", async (req, res) => {
  const supplierId = String(req.user._id || req.user.id);
  if (mongoose.connection.readyState === 1) {
    try {
      const requests = await BackhaulRequest.find({ supplierId }).sort({ createdAt: -1 });
      if (requests.length > 0) {
        return res.json({
          success: true,
          count: requests.length,
          requests: requests.map((r) => r.toJSON()),
        });
      }
    } catch (err) {
      console.error("Fetch my requests error:", err.message);
    }
  }

  const devRequests = listDevMyRequests(supplierId);
  return res.json({
    success: true,
    count: devRequests.length,
    requests: devRequests,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. BACKEND MATCHING ENGINE
// POST /api/backhaul/match
// Multi-parameter compatibility: route, proximity, capacity, vehicle type, date/time, active status
// ─────────────────────────────────────────────────────────────────────────────
router.post("/match", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const {
    tripId,
    truckId,
    requestId,
    pickupLocation,
    deliveryDestination,
    destinationVillage,
    weightKg,
    quantityKg,
    requiredVehicleType,
  } = body;

  try {
    let requestsToMatch = [];
    let trucksToMatch = [];

    // Case A: Specific load request specified -> find matching trucks
    if (requestId) {
      let specificReq = null;
      if (mongoose.connection.readyState === 1 && mongoose.isValidObjectId(requestId)) {
        try {
          specificReq = await BackhaulRequest.findById(requestId);
          if (specificReq) {
            trucksToMatch = await BackhaulTruck.find({
              status: { $in: ["OPEN", "available", "MATCHED", "partially_booked"] },
              remainingCapacityKg: { $gte: specificReq.weightKg },
            });
          }
        } catch (_) {}
      }
      if (!specificReq) {
        specificReq = findDevRequestById(requestId);
        if (specificReq) {
          const reqWeight = specificReq.weightKg || specificReq.quantityKg || 0;
          trucksToMatch = listDevTrucks().filter((t) => t.remainingCapacityKg >= reqWeight);
        }
      }
      if (!specificReq) return res.status(404).json({ error: "not_found", message: "Shipment request not found." });
      requestsToMatch = [specificReq];
    }
    // Case B: Specific truck/trip specified -> find matching load requests
    else if (tripId || truckId) {
      const targetId = tripId || truckId;
      let specificTruck = null;
      if (mongoose.connection.readyState === 1 && mongoose.isValidObjectId(targetId)) {
        try {
          specificTruck = await BackhaulTruck.findById(targetId);
          if (specificTruck) {
            requestsToMatch = await BackhaulRequest.find({
              status: { $in: ["OPEN", "pending", "MATCHED", "matched"] },
              weightKg: { $lte: specificTruck.remainingCapacityKg },
            });
          }
        } catch (_) {}
      }
      if (!specificTruck) {
        specificTruck = findDevTruckById(targetId);
        if (specificTruck) {
          const remCap = specificTruck.remainingCapacityKg || 0;
          requestsToMatch = listDevRequests().filter((r) => (r.weightKg || r.quantityKg || 0) <= remCap);
        }
      }
      if (!specificTruck) return res.status(404).json({ error: "not_found", message: "Return trip not found." });
      trucksToMatch = [specificTruck];
    }
    // Case C: Form inputs specified directly
    else if (pickupLocation && (deliveryDestination || destinationVillage) && (weightKg || quantityKg)) {
      const weight = Number(weightKg || quantityKg);
      const reqObj = {
        _id: "ad_hoc_req",
        id: "ad_hoc_req",
        materialType: body.materialType || body.productType || "Agricultural Supplies",
        weightKg: weight,
        quantityKg: weight,
        pickupLocation: String(pickupLocation).trim(),
        deliveryDestination: String(deliveryDestination || destinationVillage).trim(),
        destinationVillage: String(deliveryDestination || destinationVillage).trim(),
        requiredDateTime: body.requiredDateTime || body.pickupDate ? new Date(body.requiredDateTime || body.pickupDate) : new Date(),
        requiredVehicleType: requiredVehicleType || "any",
        supplierName: req.user.name || "Agri Supplier",
        supplierId: String(req.user._id || req.user.id),
      };
      requestsToMatch = [reqObj];
      if (mongoose.connection.readyState === 1) {
        try {
          trucksToMatch = await BackhaulTruck.find({
            status: { $in: ["OPEN", "available", "MATCHED", "partially_booked"] },
            remainingCapacityKg: { $gte: weight },
          });
        } catch (_) {}
      }
      if (trucksToMatch.length === 0) {
        trucksToMatch = listDevTrucks().filter((t) => t.remainingCapacityKg >= weight);
      }
    }
    // Case D: General matching for active records
    else {
      if (mongoose.connection.readyState === 1) {
        try {
          trucksToMatch = await BackhaulTruck.find({
            status: { $in: ["OPEN", "available", "MATCHED", "partially_booked"] },
            remainingCapacityKg: { $gt: 0 },
          });
          requestsToMatch = await BackhaulRequest.find({
            status: { $in: ["OPEN", "pending", "MATCHED", "matched"] },
          });
        } catch (_) {}
      }
      if (trucksToMatch.length === 0) {
        trucksToMatch = listDevTrucks();
      }
      if (requestsToMatch.length === 0) {
        requestsToMatch = listDevRequests();
      }
    }

    const matches = [];

    for (const truck of trucksToMatch) {
      const truckOrigin = truck.origin || truck.returnFromLocation;
      const truckDest = truck.destination || truck.returnToVillage;
      const truckRemCap = truck.remainingCapacityKg;
      const truckTotalCap = truck.totalCapacityKg;
      const truckDepDate = new Date(truck.departureDateTime || truck.availableDate || Date.now());

      for (const request of requestsToMatch) {
        const reqPickup = request.pickupLocation;
        const reqDeliv = request.deliveryDestination || request.destinationVillage;
        const reqWeight = request.weightKg || request.quantityKg;
        const reqDate = new Date(request.requiredDateTime || request.pickupDate || Date.now());

        // 1. Capacity Validation: load weight <= remaining vehicle capacity
        if (reqWeight > truckRemCap) continue;

        // 2. Vehicle Type Compatibility
        if (!isVehicleTypeCompatible(request.requiredVehicleType, truck.vehicleType)) {
          continue;
        }

        // 3. Route & Proximity Compatibility
        const pickupOk = areLocationsCompatible(truckOrigin, reqPickup);
        const deliverOk = areLocationsCompatible(truckDest, reqDeliv);
        if (!pickupOk || !deliverOk) continue;

        // 4. Date/Time Compatibility (not expired, truck departs within valid 72-hour window)
        const timeDiffHours = (truckDepDate.getTime() - reqDate.getTime()) / (1000 * 60 * 60);
        if (timeDiffHours < -24 || timeDiffHours > 96) continue;

        // 5. Calculate Real Distance
        const routeDistanceKm = calculateDistanceKm(truckOrigin, truckDest);
        const pickupProximityKm = calculateDistanceKm(truckOrigin, reqPickup);
        const deliveryProximityKm = calculateDistanceKm(truckDest, reqDeliv);

        // 6. Calculate Compatibility Match Score
        const capacityUtilization = Math.round((reqWeight / truckTotalCap) * 100);
        const score = Math.min(
          99,
          Math.max(75, 98 - Math.round((pickupProximityKm + deliveryProximityKm) / 5))
        );

        matches.push({
          matchId: `match_${truck.id || truck._id}_${request.id || request._id}`,
          truckId: String(truck.id || truck._id),
          vehicleNumber: truck.vehicleNumber,
          vehicleType: truck.vehicleType,
          driverId: truck.driverId,
          driverName: truck.driverName,
          truckOrigin,
          truckDestination: truckDest,
          route: `${truckOrigin} → ${truckDest}`,
          availableCapacityKg: truckRemCap,
          totalCapacityKg: truckTotalCap,
          departureDateTime: truckDepDate.toISOString(),

          requestId: String(request.id || request._id),
          supplierId: request.supplierId,
          supplierName: request.supplierName,
          materialType: request.materialType || request.productType,
          quantityKg: reqWeight,
          pickupLocation: reqPickup,
          deliveryDestination: reqDeliv,
          requiredDateTime: reqDate.toISOString(),

          distanceKm: routeDistanceKm,
          matchStatus: "MATCHED",
          matchScore: score,
          capacityUtilizationPercent: capacityUtilization,
        });
      }
    }

    // Sort best match scores first
    matches.sort((a, b) => b.matchScore - a.matchScore);

    return res.json({
      success: true,
      count: matches.length,
      matches,
      message:
        matches.length > 0
          ? `Backend Matching Engine found ${matches.length} compatible backhaul match(es).`
          : "No compatible backhaul matches found matching route, vehicle type & capacity.",
    });
  } catch (err) {
    console.error("Backhaul matching error:", err.message);
    return res.status(500).json({ error: "matching_error", message: "Failed to execute matching engine." });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. ACCEPT MATCH & ATOMIC OVERBOOKING PREVENTION
// POST /api/backhaul/assign
// ─────────────────────────────────────────────────────────────────────────────
router.post("/assign", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { requestId, truckId, tripId } = body;
  const targetTruckId = truckId || tripId;

  if (!requestId || !targetTruckId) {
    return res.status(400).json({ error: "validation", message: "requestId and truckId are required." });
  }

  try {
    if (mongoose.connection.readyState === 1 && mongoose.isValidObjectId(requestId) && mongoose.isValidObjectId(targetTruckId)) {
      // 1. Validate request
      const request = await BackhaulRequest.findById(requestId);
      if (request) {
        if (!["OPEN", "pending", "MATCHED", "matched"].includes(request.status)) {
          return res.status(400).json({
            error: "invalid_status",
            message: `Cannot accept load: Request status is '${request.status}' (must be OPEN or MATCHED).`,
          });
        }

        // 2. Check for duplicate active assignment
        const existingAssignment = await BackhaulAssignment.findOne({
          requestId: request._id,
          status: { $in: ["ACCEPTED", "IN_TRANSIT"] },
        });
        if (existingAssignment) {
          return res.status(400).json({
            error: "duplicate_assignment",
            message: "An active backhaul assignment already exists for this load request.",
          });
        }

        // 3. Strict atomic capacity reservation on vehicle (PREVENTS OVERBOOKING)
        const truck = await BackhaulTruck.findOneAndUpdate(
          {
            _id: targetTruckId,
            remainingCapacityKg: { $gte: request.weightKg },
            status: { $in: ["OPEN", "available", "MATCHED", "partially_booked"] },
          },
          {
            $inc: { remainingCapacityKg: -request.weightKg },
          },
          { new: true }
        );

        if (!truck) {
          return res.status(400).json({
            error: "overbooking_prevented",
            message: `Overbooking prevented: Shipment weight (${request.weightKg} kg) exceeds remaining vehicle capacity or truck is unavailable.`,
          });
        }

        // 4. Update truck status based on remaining capacity
        truck.status = truck.remainingCapacityKg === 0 ? "fully_booked" : "partially_booked";
        await truck.save();

        // 5. Update request status to ACCEPTED
        request.assignedTruckId = String(truck._id);
        request.assignedTruckNumber = truck.vehicleNumber;
        request.status = "ACCEPTED";
        await request.save();

        // 6. Create official BackhaulAssignment in MongoDB
        const truckOrigin = truck.origin || truck.returnFromLocation;
        const truckDest = truck.destination || truck.returnToVillage;
        const distanceKm = calculateDistanceKm(truckOrigin, truckDest);

        const assignment = await BackhaulAssignment.create({
          assignmentId: `BHA-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          tripId: truck._id,
          requestId: request._id,
          driverId: truck.driverId,
          driverName: truck.driverName,
          supplierId: request.supplierId,
          supplierName: request.supplierName,
          vehicleNumber: truck.vehicleNumber,
          vehicleType: truck.vehicleType,
          materialType: request.materialType || request.productType,
          assignedWeightKg: request.weightKg,
          pickupLocation: request.pickupLocation,
          deliveryDestination: request.deliveryDestination || request.destinationVillage,
          route: `${truckOrigin} → ${truckDest}`,
          distanceKm,
          status: "ACCEPTED",
          acceptedAt: new Date(),
        });

        return res.status(201).json({
          success: true,
          assignment: assignment.toJSON(),
          truck: truck.toJSON(),
          request: request.toJSON(),
          message: `Backhaul match successfully ACCEPTED! ${request.weightKg} kg load booked on Truck ${truck.vehicleNumber}. Remaining capacity: ${truck.remainingCapacityKg} kg.`,
        });
      }
    }

    // Dev / offline fallback assignment
    const devReq = findDevRequestById(requestId);
    if (!devReq) {
      return res.status(404).json({ error: "not_found", message: "Backhaul load request not found." });
    }
    if (!["OPEN", "pending", "MATCHED", "matched"].includes(devReq.status)) {
      return res.status(400).json({
        error: "invalid_status",
        message: `Cannot accept load: Request status is '${devReq.status}' (must be OPEN or MATCHED).`,
      });
    }

    const devTruck = findDevTruckById(targetTruckId);
    if (!devTruck) {
      return res.status(404).json({ error: "not_found", message: "Return trip truck not found." });
    }

    const loadWeight = devReq.weightKg || devReq.quantityKg || 0;
    if (devTruck.remainingCapacityKg < loadWeight) {
      return res.status(400).json({
        error: "overbooking_prevented",
        message: `Overbooking prevented: Shipment weight (${loadWeight} kg) exceeds remaining vehicle capacity (${devTruck.remainingCapacityKg} kg).`,
      });
    }

    // Atomic update on in-memory object
    devTruck.remainingCapacityKg -= loadWeight;
    devTruck.status = devTruck.remainingCapacityKg === 0 ? "fully_booked" : "partially_booked";
    devTruck.updatedAt = new Date();

    devReq.assignedTruckId = String(devTruck.id || devTruck._id);
    devReq.assignedTruckNumber = devTruck.vehicleNumber;
    devReq.status = "ACCEPTED";
    devReq.updatedAt = new Date();

    const truckOrigin = devTruck.origin || devTruck.returnFromLocation;
    const truckDest = devTruck.destination || devTruck.returnToVillage;
    const distanceKm = calculateDistanceKm(truckOrigin, truckDest);

    const assignment = createDevAssignment({
      tripId: String(devTruck.id || devTruck._id),
      requestId: String(devReq.id || devReq._id),
      driverId: devTruck.driverId,
      driverName: devTruck.driverName,
      supplierId: devReq.supplierId,
      supplierName: devReq.supplierName,
      vehicleNumber: devTruck.vehicleNumber,
      vehicleType: devTruck.vehicleType,
      materialType: devReq.materialType || devReq.productType,
      assignedWeightKg: loadWeight,
      pickupLocation: devReq.pickupLocation,
      deliveryDestination: devReq.deliveryDestination || devReq.destinationVillage,
      route: `${truckOrigin} → ${truckDest}`,
      distanceKm,
      status: "ACCEPTED",
    });

    return res.status(201).json({
      success: true,
      assignment: assignment.toJSON ? assignment.toJSON() : assignment,
      truck: devTruck.toJSON ? devTruck.toJSON() : devTruck,
      request: devReq.toJSON ? devReq.toJSON() : devReq,
      message: `Backhaul match successfully ACCEPTED! ${loadWeight} kg load booked on Truck ${devTruck.vehicleNumber}. Remaining capacity: ${devTruck.remainingCapacityKg} kg.`,
    });
  } catch (err) {
    console.error("Backhaul assignment error:", err.message);
    return res.status(500).json({ error: "database_error", message: "Failed to complete backhaul assignment." });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. ASSIGNMENTS & STATUS LIFECYCLE
// GET /api/backhaul/assignments - List assignments for current user
// ─────────────────────────────────────────────────────────────────────────────
router.get("/assignments", async (req, res) => {
  const userId = String(req.user?._id || req.user?.id || req.userId || "");
  const userRoles = Array.isArray(req.user?.roles) ? req.user.roles : [req.user?.role || req.user?.primaryRole || ""];
  const isPrivileged = userRoles.includes("logistics") || userRoles.includes("admin");
  if (mongoose.connection.readyState === 1) {
    try {
      const query = isPrivileged
        ? {}
        : { $or: [{ driverId: userId }, { supplierId: userId }] };
      const assignments = await BackhaulAssignment.find(query).sort({ createdAt: -1 });

      if (assignments.length > 0) {
        return res.json({
          success: true,
          count: assignments.length,
          assignments: assignments.map((a) => a.toJSON()),
        });
      }
    } catch (err) {
      console.error("Fetch assignments error:", err.message);
    }
  }

  const devAssignments = listDevAssignments(userId, isPrivileged ? "logistics" : "user");
  return res.json({
    success: true,
    count: devAssignments.length,
    assignments: devAssignments,
  });
});

// PATCH /api/backhaul/assignments/:assignmentId/status
// Status transitions: ACCEPTED → IN_TRANSIT → DELIVERED | CANCELLED
router.patch("/assignments/:assignmentId/status", async (req, res) => {
  const { assignmentId } = req.params;
  const { status, cancellationReason } = req.body || {};
  const userId = String(req.user._id || req.user.id);

  const validStatuses = ["IN_TRANSIT", "DELIVERED", "CANCELLED"];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({
      error: "invalid_status",
      message: `Status must be one of: ${validStatuses.join(", ")}`,
    });
  }

  try {
    if (mongoose.connection.readyState === 1) {
      const assignment = await BackhaulAssignment.findOne({
        $or: [{ assignmentId }, { _id: mongoose.isValidObjectId(assignmentId) ? assignmentId : null }],
      });

      if (assignment) {
        if (assignment.driverId !== userId && assignment.supplierId !== userId) {
          return res.status(403).json({ error: "forbidden", message: "You are not authorized to update this assignment." });
        }

        const prevStatus = assignment.status;
        if (status === "IN_TRANSIT") {
          if (prevStatus !== "ACCEPTED") {
            return res.status(400).json({
              error: "invalid_transition",
              message: `Cannot transition from '${prevStatus}' to 'IN_TRANSIT'. Current status must be ACCEPTED.`,
            });
          }
          assignment.status = "IN_TRANSIT";
          assignment.inTransitAt = new Date();
          await BackhaulRequest.findByIdAndUpdate(assignment.requestId, { status: "IN_TRANSIT" });
          await BackhaulTruck.findByIdAndUpdate(assignment.tripId, { status: "IN_TRANSIT" });
        } else if (status === "DELIVERED") {
          if (prevStatus !== "IN_TRANSIT" && prevStatus !== "ACCEPTED") {
            return res.status(400).json({
              error: "invalid_transition",
              message: `Cannot transition from '${prevStatus}' to 'DELIVERED'.`,
            });
          }
          assignment.status = "DELIVERED";
          assignment.deliveredAt = new Date();
          await BackhaulRequest.findByIdAndUpdate(assignment.requestId, { status: "DELIVERED" });
          const truck = await BackhaulTruck.findById(assignment.tripId);
          if (truck) {
            truck.status = "DELIVERED";
            await truck.save();
          }
        } else if (status === "CANCELLED") {
          if (prevStatus === "DELIVERED") {
            return res.status(400).json({
              error: "invalid_transition",
              message: "Delivered assignments cannot be cancelled.",
            });
          }
          assignment.status = "CANCELLED";
          assignment.cancelledAt = new Date();
          assignment.cancellationReason = String(cancellationReason || "Cancelled by user").trim();

          await BackhaulTruck.findByIdAndUpdate(
            assignment.tripId,
            {
              $inc: { remainingCapacityKg: assignment.assignedWeightKg },
              $set: { status: "OPEN" },
            },
            { new: true }
          );
          await BackhaulRequest.findByIdAndUpdate(assignment.requestId, {
            status: "OPEN",
            assignedTruckId: null,
            assignedTruckNumber: null,
          });
        }

        await assignment.save();
        return res.json({
          success: true,
          assignment: assignment.toJSON(),
          message: `Assignment status updated to ${status}!`,
        });
      }
    }

    // Dev / offline assignment status update
    const devAssign = findDevAssignmentById(assignmentId);
    if (!devAssign) {
      return res.status(404).json({ error: "not_found", message: "Backhaul assignment not found." });
    }

    const prevStatus = devAssign.status;
    if (status === "IN_TRANSIT") {
      if (prevStatus !== "ACCEPTED") {
        return res.status(400).json({
          error: "invalid_transition",
          message: `Cannot transition from '${prevStatus}' to 'IN_TRANSIT'. Current status must be ACCEPTED.`,
        });
      }
      devAssign.status = "IN_TRANSIT";
      devAssign.inTransitAt = new Date();
      const devReq = findDevRequestById(devAssign.requestId);
      if (devReq) devReq.status = "IN_TRANSIT";
      const devTrk = findDevTruckById(devAssign.tripId);
      if (devTrk) devTrk.status = "IN_TRANSIT";
    } else if (status === "DELIVERED") {
      if (prevStatus !== "IN_TRANSIT" && prevStatus !== "ACCEPTED") {
        return res.status(400).json({
          error: "invalid_transition",
          message: `Cannot transition from '${prevStatus}' to 'DELIVERED'.`,
        });
      }
      devAssign.status = "DELIVERED";
      devAssign.deliveredAt = new Date();
      const devReq = findDevRequestById(devAssign.requestId);
      if (devReq) devReq.status = "DELIVERED";
      const devTrk = findDevTruckById(devAssign.tripId);
      if (devTrk) devTrk.status = "DELIVERED";
    } else if (status === "CANCELLED") {
      if (prevStatus === "DELIVERED") {
        return res.status(400).json({
          error: "invalid_transition",
          message: "Delivered assignments cannot be cancelled.",
        });
      }
      devAssign.status = "CANCELLED";
      devAssign.cancelledAt = new Date();
      devAssign.cancellationReason = String(cancellationReason || "Cancelled by user").trim();

      const devTrk = findDevTruckById(devAssign.tripId);
      if (devTrk) {
        devTrk.remainingCapacityKg += devAssign.assignedWeightKg;
        devTrk.status = "OPEN";
      }
      const devReq = findDevRequestById(devAssign.requestId);
      if (devReq) {
        devReq.status = "OPEN";
        devReq.assignedTruckId = null;
        devReq.assignedTruckNumber = null;
      }
    }

    devAssign.updatedAt = new Date();
    return res.json({
      success: true,
      assignment: devAssign.toJSON ? devAssign.toJSON() : devAssign,
      message: `Assignment status updated to ${status}!`,
    });
  } catch (err) {
    console.error("Update assignment status error:", err.message);
    return res.status(500).json({ error: "database_error", message: "Failed to update assignment status." });
  }
});

export default router;

