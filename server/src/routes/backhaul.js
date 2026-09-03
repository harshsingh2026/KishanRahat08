import { Router } from "express";
import mongoose from "mongoose";
import BackhaulTruck from "../models/BackhaulTruck.js";
import BackhaulRequest from "../models/BackhaulRequest.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);

// Shared in-memory fallback stores for dev offline resilience
const FALLBACK_TRUCKS = [
  {
    id: "trk_demo_101",
    _id: "trk_demo_101",
    driverId: "dev_user_driver1",
    driverName: "Ramesh Pawar",
    vehicleNumber: "MH12AB9988",
    vehicleType: "truck",
    returnFromLocation: "Mumbai",
    returnToVillage: "Nashik",
    availableDate: new Date(Date.now() + 86400000).toISOString(),
    totalCapacityKg: 1000,
    remainingCapacityKg: 1000,
    status: "available",
    createdAt: new Date().toISOString(),
  },
  {
    id: "trk_demo_102",
    _id: "trk_demo_102",
    driverId: "dev_user_driver2",
    driverName: "Suresh Shinde",
    vehicleNumber: "MH14CD5544",
    vehicleType: "tempo",
    returnFromLocation: "Pune",
    returnToVillage: "Aurangabad",
    availableDate: new Date(Date.now() + 86400000 * 2).toISOString(),
    totalCapacityKg: 500,
    remainingCapacityKg: 500,
    status: "available",
    createdAt: new Date().toISOString(),
  },
];

const FALLBACK_REQUESTS = [];

// Helper: Estimate distance between locations
function estimateDistance(from, to) {
  const f = String(from).toLowerCase();
  const t = String(to).toLowerCase();
  if (f.includes("mumbai") && t.includes("nashik")) return 165;
  if (f.includes("pune") && t.includes("aurangabad")) return 235;
  if (f.includes("delhi") && t.includes("agra")) return 210;
  return 120;
}

// POST /api/backhaul/trucks
// Register an empty returning truck available for backhaul
router.post("/trucks", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { returnFromLocation, returnToVillage, availableDate, totalCapacityKg, vehicleType, vehicleNumber } = body;

  const driverId = String(req.user._id || req.user.id);
  const driverName = req.user.name || "Truck Driver";

  const errors = [];
  if (!returnFromLocation || !returnFromLocation.trim()) errors.push("Return starting location is required.");
  if (!returnToVillage || !returnToVillage.trim()) errors.push("Destination village is required.");
  const capNum = Number(totalCapacityKg);
  if (!Number.isFinite(capNum) || capNum <= 0) errors.push("Total capacity must be a positive number greater than 0 kg.");

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const payload = {
    driverId,
    driverName,
    vehicleNumber: (vehicleNumber || req.user.vehicleNumber || "MH12-TRUCK").trim().toUpperCase(),
    vehicleType: (vehicleType || req.user.vehicleType || "truck").trim(),
    returnFromLocation: returnFromLocation.trim(),
    returnToVillage: returnToVillage.trim(),
    availableDate: availableDate ? new Date(availableDate) : new Date(),
    totalCapacityKg: capNum,
    remainingCapacityKg: capNum,
    status: "available",
  };

  if (mongoose.connection.readyState === 1) {
    try {
      const truck = await BackhaulTruck.create(payload);
      return res.status(201).json({ success: true, truck, message: "Truck return journey marked as AVAILABLE FOR BACKHAUL!" });
    } catch (err) {
      console.error("Create backhaul truck DB error:", err.message);
    }
  }

  const fallbackId = `trk_${Date.now()}`;
  const fallbackTruck = {
    ...payload,
    id: fallbackId,
    _id: fallbackId,
    createdAt: new Date().toISOString(),
  };
  FALLBACK_TRUCKS.unshift(fallbackTruck);

  return res.status(201).json({
    success: true,
    truck: fallbackTruck,
    message: "Truck return journey marked as AVAILABLE FOR BACKHAUL!",
  });
});

// GET /api/backhaul/trucks
router.get("/trucks", async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    try {
      const dbTrucks = await BackhaulTruck.find().sort({ createdAt: -1 });
      if (dbTrucks.length > 0) return res.json({ success: true, count: dbTrucks.length, trucks: dbTrucks });
    } catch (err) {
      console.error("Fetch backhaul trucks DB error:", err.message);
    }
  }

  return res.json({ success: true, count: FALLBACK_TRUCKS.length, trucks: FALLBACK_TRUCKS });
});

// POST /api/backhaul/requests
// Create a village-bound backhaul shipment request (Fertilizer, Seeds, FMCG)
router.post("/requests", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { productType, weightKg, pickupLocation, destinationVillage, pickupDate } = body;

  const supplierId = String(req.user._id || req.user.id);
  const supplierName = req.user.name || req.user.businessName || "Agri Supplier";

  const errors = [];
  if (!productType || !productType.trim()) errors.push("Product type is required (e.g. Fertilizer, Seeds, FMCG).");
  if (!pickupLocation || !pickupLocation.trim()) errors.push("Pickup location is required.");
  if (!destinationVillage || !destinationVillage.trim()) errors.push("Destination village is required.");
  const weightNum = Number(weightKg);
  if (!Number.isFinite(weightNum) || weightNum <= 0) errors.push("Shipment weight must be a positive number greater than 0 kg.");

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const payload = {
    supplierId,
    supplierName,
    productType: productType.trim(),
    weightKg: weightNum,
    pickupLocation: pickupLocation.trim(),
    destinationVillage: destinationVillage.trim(),
    pickupDate: pickupDate ? new Date(pickupDate) : new Date(),
    status: "pending",
  };

  if (mongoose.connection.readyState === 1) {
    try {
      const request = await BackhaulRequest.create(payload);
      return res.status(201).json({ success: true, request, message: "Backhaul shipment request created successfully!" });
    } catch (err) {
      console.error("Create backhaul request DB error:", err.message);
    }
  }

  const fallbackId = `req_${Date.now()}`;
  const fallbackReq = {
    ...payload,
    id: fallbackId,
    _id: fallbackId,
    createdAt: new Date().toISOString(),
  };
  FALLBACK_REQUESTS.unshift(fallbackReq);

  return res.status(201).json({
    success: true,
    request: fallbackReq,
    message: "Backhaul shipment request created successfully!",
  });
});

// GET /api/backhaul/requests
router.get("/requests", async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    try {
      const dbRequests = await BackhaulRequest.find().sort({ createdAt: -1 });
      if (dbRequests.length > 0) return res.json({ success: true, count: dbRequests.length, requests: dbRequests });
    } catch (err) {
      console.error("Fetch backhaul requests DB error:", err.message);
    }
  }

  return res.json({ success: true, count: FALLBACK_REQUESTS.length, requests: FALLBACK_REQUESTS });
});

// POST /api/backhaul/match
// BACKEND MATCHING ENGINE: Find compatible trucks for a shipment request
router.post("/match", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { pickupLocation, destinationVillage, weightKg } = body;

  const pLocation = String(pickupLocation || "").trim().toLowerCase();
  const dVillage = String(destinationVillage || "").trim().toLowerCase();
  const weight = Number(weightKg || 0);

  if (!pLocation || !dVillage || weight <= 0) {
    return res.status(400).json({ error: "validation", message: "pickupLocation, destinationVillage, and positive weightKg are required." });
  }

  let availableTrucks = [];
  if (mongoose.connection.readyState === 1) {
    try {
      availableTrucks = await BackhaulTruck.find({
        status: { $in: ["available", "partially_booked"] },
        remainingCapacityKg: { $gte: weight },
      });
    } catch (err) {
      console.error("Match DB query error:", err.message);
    }
  }

  if (availableTrucks.length === 0) {
    availableTrucks = FALLBACK_TRUCKS.filter(
      (t) => (t.status === "available" || t.status === "partially_booked") && t.remainingCapacityKg >= weight
    );
  }

  // BACKEND MATCHING LOGIC: Filter & Score Route Compatibility
  const matches = availableTrucks
    .map((truck) => {
      const tFrom = String(truck.returnFromLocation).toLowerCase();
      const tTo = String(truck.returnToVillage).toLowerCase();

      // Route compatibility score: check pickup & destination match
      const fromMatch = tFrom.includes(pLocation) || pLocation.includes(tFrom);
      const toMatch = tTo.includes(dVillage) || dVillage.includes(tTo);

      if (!fromMatch || !toMatch) return null;

      const estimatedDistanceKm = estimateDistance(truck.returnFromLocation, truck.returnToVillage);

      return {
        truck,
        truckId: truck.id || truck._id,
        vehicleNumber: truck.vehicleNumber,
        driverName: truck.driverName,
        route: `${truck.returnFromLocation} ? ${truck.returnToVillage}`,
        availableCapacityKg: truck.remainingCapacityKg,
        shipmentWeightKg: weight,
        estimatedDistanceKm,
        matchStatus: "MATCHED",
        matchScore: 95,
      };
    })
    .filter(Boolean);

  return res.json({
    success: true,
    count: matches.length,
    matches,
    message: matches.length > 0 ? `Found ${matches.length} compatible backhaul truck(s).` : "No compatible backhaul trucks found matching route & capacity.",
  });
});

// POST /api/backhaul/assign
// Assign shipment to truck & update remaining capacity (PREVENT OVERBOOKING)
router.post("/assign", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { requestId, truckId } = body;

  if (!requestId || !truckId) {
    return res.status(400).json({ error: "validation", message: "requestId and truckId are required." });
  }

  // 1. Try DB Assign
  if (mongoose.connection.readyState === 1) {
    try {
      const truck = await BackhaulTruck.findById(truckId);
      const request = await BackhaulRequest.findById(requestId);

      if (!truck) return res.status(404).json({ error: "not_found", message: "Truck not found." });
      if (!request) return res.status(404).json({ error: "not_found", message: "Shipment request not found." });

      // STRICT OVERBOOKING PREVENTION
      if (truck.remainingCapacityKg < request.weightKg) {
        return res.status(400).json({
          error: "overbooking_prevented",
          message: `Overbooking prevented: Shipment weight (${request.weightKg} kg) exceeds remaining truck capacity (${truck.remainingCapacityKg} kg).`,
        });
      }

      // Deduct capacity & update status
      truck.remainingCapacityKg -= request.weightKg;
      if (truck.remainingCapacityKg === 0) {
        truck.status = "fully_booked";
      } else {
        truck.status = "partially_booked";
      }
      await truck.save();

      request.assignedTruckId = truck._id.toString();
      request.assignedTruckNumber = truck.vehicleNumber;
      request.status = "assigned";
      await request.save();

      return res.json({
        success: true,
        truck,
        request,
        message: `Shipment assigned to Truck ${truck.vehicleNumber}! Remaining capacity updated to ${truck.remainingCapacityKg} kg.`,
      });
    } catch (err) {
      console.error("Assign DB error:", err.message);
    }
  }

  // 2. Fallback Store Assign
  const truck = FALLBACK_TRUCKS.find((t) => String(t.id || t._id) === String(truckId));
  const request = FALLBACK_REQUESTS.find((r) => String(r.id || r._id) === String(requestId));

  if (!truck) return res.status(404).json({ error: "not_found", message: "Truck not found." });
  if (!request) return res.status(404).json({ error: "not_found", message: "Shipment request not found." });

  // STRICT OVERBOOKING PREVENTION
  if (truck.remainingCapacityKg < request.weightKg) {
    return res.status(400).json({
      error: "overbooking_prevented",
      message: `Overbooking prevented: Shipment weight (${request.weightKg} kg) exceeds remaining truck capacity (${truck.remainingCapacityKg} kg).`,
    });
  }

  truck.remainingCapacityKg -= request.weightKg;
  if (truck.remainingCapacityKg === 0) {
    truck.status = "fully_booked";
  } else {
    truck.status = "partially_booked";
  }

  request.assignedTruckId = String(truck.id || truck._id);
  request.assignedTruckNumber = truck.vehicleNumber;
  request.status = "assigned";

  return res.json({
    success: true,
    truck,
    request,
    message: `Shipment assigned to Truck ${truck.vehicleNumber}! Remaining capacity updated to ${truck.remainingCapacityKg} kg.`,
  });
});

export default router;
