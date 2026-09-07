import mongoose from "mongoose";
import { findDevUserById, findDevUserByMobile, DEV_USERS } from "./DevUserStore.js";

export const DEV_BACKHAUL_TRUCKS = new Map();
export const DEV_BACKHAUL_REQUESTS = new Map();
export const DEV_BACKHAUL_ASSIGNMENTS = new Map();

function serializeTruck(truck) {
  return {
    _id: truck._id,
    id: truck.id || String(truck._id),
    driverId: truck.driverId,
    driverName: truck.driverName,
    driverPhone: truck.driverPhone,
    vehicleNumber: truck.vehicleNumber,
    vehicleType: truck.vehicleType,
    origin: truck.origin,
    destination: truck.destination,
    returnFromLocation: truck.returnFromLocation,
    returnToVillage: truck.returnToVillage,
    departureDateTime: truck.departureDateTime,
    availableDate: truck.availableDate,
    totalCapacityKg: truck.totalCapacityKg,
    remainingCapacityKg: truck.remainingCapacityKg,
    status: truck.status,
    createdAt: truck.createdAt,
    updatedAt: truck.updatedAt,
    toJSON() {
      return { ...this };
    },
  };
}

function serializeRequest(req) {
  return {
    _id: req._id,
    id: req.id || String(req._id),
    supplierId: req.supplierId,
    supplierName: req.supplierName,
    supplierPhone: req.supplierPhone,
    materialType: req.materialType,
    productType: req.productType,
    weightKg: req.weightKg,
    quantityKg: req.quantityKg,
    pickupLocation: req.pickupLocation,
    deliveryDestination: req.deliveryDestination,
    destinationVillage: req.destinationVillage,
    requiredDateTime: req.requiredDateTime,
    pickupDate: req.pickupDate,
    requiredVehicleType: req.requiredVehicleType,
    status: req.status,
    assignedTruckId: req.assignedTruckId,
    assignedTruckNumber: req.assignedTruckNumber,
    createdAt: req.createdAt,
    updatedAt: req.updatedAt,
    toJSON() {
      return { ...this };
    },
  };
}

function serializeAssignment(assign) {
  return {
    _id: assign._id,
    id: assign.id || String(assign._id),
    assignmentId: assign.assignmentId,
    tripId: assign.tripId,
    requestId: assign.requestId,
    driverId: assign.driverId,
    driverName: assign.driverName,
    supplierId: assign.supplierId,
    supplierName: assign.supplierName,
    vehicleNumber: assign.vehicleNumber,
    vehicleType: assign.vehicleType,
    materialType: assign.materialType,
    assignedWeightKg: assign.assignedWeightKg,
    pickupLocation: assign.pickupLocation,
    deliveryDestination: assign.deliveryDestination,
    route: assign.route,
    distanceKm: assign.distanceKm,
    status: assign.status,
    acceptedAt: assign.acceptedAt,
    inTransitAt: assign.inTransitAt,
    deliveredAt: assign.deliveredAt,
    cancelledAt: assign.cancelledAt,
    cancellationReason: assign.cancellationReason,
    createdAt: assign.createdAt,
    updatedAt: assign.updatedAt,
    toJSON() {
      return { ...this };
    },
  };
}

export function createDevTruck(data) {
  const objectId = data._id && mongoose.Types.ObjectId.isValid(data._id)
    ? new mongoose.Types.ObjectId(String(data._id))
    : data.id && mongoose.Types.ObjectId.isValid(data.id)
      ? new mongoose.Types.ObjectId(String(data.id))
      : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const totalCap = Number(data.totalCapacityKg) || 1000;
  const remCap = data.remainingCapacityKg !== undefined ? Number(data.remainingCapacityKg) : totalCap;

  const truck = {
    _id: objectId,
    id: idStr,
    driverId: String(data.driverId || ""),
    driverName: data.driverName || "Logistics Driver",
    driverPhone: data.driverPhone || "",
    vehicleNumber: String(data.vehicleNumber || "MH-12-TRUCK").toUpperCase(),
    vehicleType: String(data.vehicleType || "truck").toLowerCase(),
    origin: data.origin || data.returnFromLocation || "Mumbai",
    destination: data.destination || data.returnToVillage || "Nashik",
    returnFromLocation: data.origin || data.returnFromLocation || "Mumbai",
    returnToVillage: data.destination || data.returnToVillage || "Nashik",
    departureDateTime: data.departureDateTime ? new Date(data.departureDateTime) : new Date(Date.now() + 24 * 3600 * 1000),
    availableDate: data.availableDate ? new Date(data.availableDate) : new Date(Date.now() + 24 * 3600 * 1000),
    totalCapacityKg: totalCap,
    remainingCapacityKg: remCap,
    status: data.status || (remCap <= 0 ? "fully_booked" : remCap < totalCap ? "partially_booked" : "OPEN"),
    createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
    updatedAt: data.updatedAt ? new Date(data.updatedAt) : new Date(),
    toJSON() {
      return serializeTruck(this);
    },
  };

  DEV_BACKHAUL_TRUCKS.set(idStr, truck);
  return truck;
}

export function findDevTruckById(id) {
  if (!id) return null;
  return DEV_BACKHAUL_TRUCKS.get(String(id)) || null;
}

export function listDevTrucks() {
  const list = [];
  for (const t of DEV_BACKHAUL_TRUCKS.values()) {
    if (["OPEN", "available", "MATCHED", "partially_booked"].includes(t.status) && t.remainingCapacityKg > 0) {
      list.push(serializeTruck(t));
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

export function listDevMyTrucks(driverId) {
  const dId = String(driverId);
  const list = [];
  for (const t of DEV_BACKHAUL_TRUCKS.values()) {
    if (String(t.driverId) === dId || !driverId) {
      list.push(serializeTruck(t));
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

export function createDevRequest(data) {
  const objectId = data._id && mongoose.Types.ObjectId.isValid(data._id)
    ? new mongoose.Types.ObjectId(String(data._id))
    : data.id && mongoose.Types.ObjectId.isValid(data.id)
      ? new mongoose.Types.ObjectId(String(data.id))
      : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const weight = Number(data.weightKg || data.quantityKg) || 500;

  const req = {
    _id: objectId,
    id: idStr,
    supplierId: String(data.supplierId || ""),
    supplierName: data.supplierName || "Agri Supplier",
    supplierPhone: data.supplierPhone || "",
    materialType: data.materialType || data.productType || "Agricultural Supplies",
    productType: data.materialType || data.productType || "Agricultural Supplies",
    weightKg: weight,
    quantityKg: weight,
    pickupLocation: data.pickupLocation || "Mumbai",
    deliveryDestination: data.deliveryDestination || data.destinationVillage || "Nashik",
    destinationVillage: data.deliveryDestination || data.destinationVillage || "Nashik",
    requiredDateTime: data.requiredDateTime ? new Date(data.requiredDateTime) : new Date(),
    pickupDate: data.pickupDate ? new Date(data.pickupDate) : new Date(),
    requiredVehicleType: String(data.requiredVehicleType || "any").toLowerCase(),
    status: data.status || "OPEN",
    assignedTruckId: data.assignedTruckId || null,
    assignedTruckNumber: data.assignedTruckNumber || null,
    createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
    updatedAt: data.updatedAt ? new Date(data.updatedAt) : new Date(),
    toJSON() {
      return serializeRequest(this);
    },
  };

  DEV_BACKHAUL_REQUESTS.set(idStr, req);
  return req;
}

export function findDevRequestById(id) {
  if (!id) return null;
  return DEV_BACKHAUL_REQUESTS.get(String(id)) || null;
}

export function listDevRequests() {
  const list = [];
  for (const r of DEV_BACKHAUL_REQUESTS.values()) {
    if (["OPEN", "pending", "MATCHED", "matched"].includes(r.status)) {
      list.push(serializeRequest(r));
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

export function listDevMyRequests(supplierId) {
  const sId = String(supplierId);
  const list = [];
  for (const r of DEV_BACKHAUL_REQUESTS.values()) {
    if (String(r.supplierId) === sId || !supplierId) {
      list.push(serializeRequest(r));
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

export function createDevAssignment(data) {
  const objectId = data._id && mongoose.Types.ObjectId.isValid(data._id)
    ? new mongoose.Types.ObjectId(String(data._id))
    : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const assignmentId = data.assignmentId || `BHA-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const assignment = {
    _id: objectId,
    id: idStr,
    assignmentId,
    tripId: String(data.tripId || ""),
    requestId: String(data.requestId || ""),
    driverId: String(data.driverId || ""),
    driverName: data.driverName || "Logistics Driver",
    supplierId: String(data.supplierId || ""),
    supplierName: data.supplierName || "Agri Supplier",
    vehicleNumber: data.vehicleNumber || "",
    vehicleType: data.vehicleType || "truck",
    materialType: data.materialType || "Supplies",
    assignedWeightKg: Number(data.assignedWeightKg || 0),
    pickupLocation: data.pickupLocation || "",
    deliveryDestination: data.deliveryDestination || "",
    route: data.route || "",
    distanceKm: Number(data.distanceKm || 0),
    status: data.status || "ACCEPTED",
    acceptedAt: data.acceptedAt ? new Date(data.acceptedAt) : new Date(),
    inTransitAt: data.inTransitAt ? new Date(data.inTransitAt) : null,
    deliveredAt: data.deliveredAt ? new Date(data.deliveredAt) : null,
    cancelledAt: data.cancelledAt ? new Date(data.cancelledAt) : null,
    cancellationReason: data.cancellationReason || "",
    createdAt: new Date(),
    updatedAt: new Date(),
    toJSON() {
      return serializeAssignment(this);
    },
  };

  DEV_BACKHAUL_ASSIGNMENTS.set(idStr, assignment);
  DEV_BACKHAUL_ASSIGNMENTS.set(assignmentId, assignment);
  return assignment;
}

export function findDevAssignmentById(idOrAssignmentId) {
  if (!idOrAssignmentId) return null;
  return DEV_BACKHAUL_ASSIGNMENTS.get(String(idOrAssignmentId)) || null;
}

export function listDevAssignments(userId, role) {
  const uId = userId ? String(userId) : "";
  const isLogisticsOrAdmin = role === "logistics" || role === "admin";
  const list = [];
  const seen = new Set();
  for (const a of DEV_BACKHAUL_ASSIGNMENTS.values()) {
    if (!seen.has(a.assignmentId)) {
      seen.add(a.assignmentId);
      if (!uId || isLogisticsOrAdmin || a.driverId === uId || a.supplierId === uId) {
        list.push(serializeAssignment(a));
      }
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

export function seedDevBackhaul() {
  if (DEV_BACKHAUL_TRUCKS.size > 0 && DEV_BACKHAUL_REQUESTS.size > 0) return;

  const logisticsUser = DEV_USERS.get("9899000005") || { _id: "650000000000000000000005", name: "Vikram Singh" };
  const wholesaler = DEV_USERS.get("9899000003") || { _id: "650000000000000000000003", name: "Suresh Aggarwal" };
  const retailer = DEV_USERS.get("9899000004") || { _id: "650000000000000000000004", name: "Anita Verma" };

  // 1. Return Trip 1: Truck (Mumbai → Nashik, 4,000 kg capacity)
  createDevTruck({
    _id: "65c000000000000000000001",
    driverId: String(logisticsUser._id),
    driverName: logisticsUser.name,
    driverPhone: "9899000005",
    vehicleNumber: "MH-12-AB-9988",
    vehicleType: "truck",
    origin: "Mumbai",
    destination: "Nashik",
    returnFromLocation: "Mumbai",
    returnToVillage: "Nashik",
    departureDateTime: new Date(Date.now() + 18 * 3600 * 1000),
    totalCapacityKg: 4000,
    remainingCapacityKg: 4000,
    status: "OPEN",
  });

  // 2. Return Trip 2: Mini-Truck (Delhi → Agra, 2,500 kg capacity)
  createDevTruck({
    _id: "65c000000000000000000002",
    driverId: String(logisticsUser._id),
    driverName: logisticsUser.name,
    driverPhone: "9899000005",
    vehicleNumber: "DL-1LAB-4492",
    vehicleType: "miniTruck",
    origin: "Delhi",
    destination: "Agra",
    returnFromLocation: "Delhi",
    returnToVillage: "Agra",
    departureDateTime: new Date(Date.now() + 24 * 3600 * 1000),
    totalCapacityKg: 2500,
    remainingCapacityKg: 2500,
    status: "OPEN",
  });

  // 3. Return Trip 3: Truck (Pune → Kolhapur, 6,000 kg capacity)
  createDevTruck({
    _id: "65c000000000000000000003",
    driverId: "650000000000000000000006",
    driverName: "Rajesh Logistics",
    driverPhone: "9876543210",
    vehicleNumber: "MH-15-TK-5511",
    vehicleType: "truck",
    origin: "Pune",
    destination: "Kolhapur",
    returnFromLocation: "Pune",
    returnToVillage: "Kolhapur",
    departureDateTime: new Date(Date.now() + 36 * 3600 * 1000),
    totalCapacityKg: 6000,
    remainingCapacityKg: 6000,
    status: "OPEN",
  });

  // 4. Load Request 1: Organic Fertilizer & Soil Conditioner (Mumbai → Nashik, 1,500 kg)
  createDevRequest({
    _id: "65d000000000000000000001",
    supplierId: String(wholesaler._id),
    supplierName: wholesaler.name || "Aggarwal Agri Traders",
    supplierPhone: "9899000003",
    materialType: "Organic Fertilizer & Bio-Nutrients",
    weightKg: 1500,
    pickupLocation: "Mumbai",
    deliveryDestination: "Nashik",
    requiredDateTime: new Date(Date.now() + 12 * 3600 * 1000),
    requiredVehicleType: "truck",
    status: "OPEN",
  });

  // 5. Load Request 2: Certified Hybrid Seeds & Farm Packs (Delhi → Agra, 800 kg)
  createDevRequest({
    _id: "65d000000000000000000002",
    supplierId: String(retailer._id),
    supplierName: retailer.name || "FreshChoice Agro Supplies",
    supplierPhone: "9899000004",
    materialType: "Certified Hybrid Seeds & Farm Packs",
    weightKg: 800,
    pickupLocation: "Delhi",
    deliveryDestination: "Agra",
    requiredDateTime: new Date(Date.now() + 16 * 3600 * 1000),
    requiredVehicleType: "any",
    status: "OPEN",
  });

  // 6. Load Request 3: Drip Irrigation Pipes & Valves (Pune → Kolhapur, 2,000 kg)
  createDevRequest({
    _id: "65d000000000000000000003",
    supplierId: String(wholesaler._id),
    supplierName: wholesaler.name || "Aggarwal Agri Traders",
    supplierPhone: "9899000003",
    materialType: "Drip Irrigation Pipes & Valves",
    weightKg: 2000,
    pickupLocation: "Pune",
    deliveryDestination: "Kolhapur",
    requiredDateTime: new Date(Date.now() + 24 * 3600 * 1000),
    requiredVehicleType: "truck",
    status: "OPEN",
  });
}

seedDevBackhaul();
