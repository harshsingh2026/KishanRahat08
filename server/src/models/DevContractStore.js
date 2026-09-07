import mongoose from "mongoose";
import { findDevUserByMobile, findDevUserById, DEV_USERS } from "./DevUserStore.js";

export const DEV_CONTRACTS = new Map();

function demoWholesalerSeed() {
  const byMobile = findDevUserByMobile("9899000003");
  if (byMobile) return byMobile;
  for (const user of DEV_USERS.values()) {
    if (user.primaryRole === "wholesaler" || (user.roles && user.roles.includes("wholesaler"))) {
      return user;
    }
  }
  return {
    _id: new mongoose.Types.ObjectId("6a9e2e26052632db159c73b2"),
    name: "Suresh Aggarwal",
    mobile: "9899000003",
    location: "Azadpur APMC Central Mandi, North Delhi",
    wholesalerProfile: {
      businessName: "Aggarwal Mandi Traders",
    },
  };
}

function demoFarmerSeed() {
  const byMobile = findDevUserByMobile("9899000001");
  if (byMobile) return byMobile;
  for (const user of DEV_USERS.values()) {
    if (user.primaryRole === "farmer" || (user.roles && user.roles.includes("farmer"))) {
      return user;
    }
  }
  return {
    _id: new mongoose.Types.ObjectId("6a9e2e2b078049490e367723"),
    name: "Ramesh Patel",
    mobile: "9899000001",
    location: "Dindori Road, Nashik, Maharashtra",
  };
}

export function createDevContract(data) {
  const objectId = (data._id && mongoose.Types.ObjectId.isValid(data._id))
    ? new mongoose.Types.ObjectId(String(data._id))
    : (data.id && mongoose.Types.ObjectId.isValid(data.id))
      ? new mongoose.Types.ObjectId(String(data.id))
      : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const contractNumber = data.contractNumber || `FC-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const contract = {
    _id: objectId,
    id: idStr,
    contractNumber,
    buyerId: data.buyerId,
    sellerId: data.sellerId,
    listingId: data.listingId || null,
    rfqId: data.rfqId || null,
    cropName: data.cropName,
    variety: data.variety || "",
    qualityGrade: data.qualityGrade || "A",
    quantity: Number(data.quantity) || 0,
    unit: data.unit || "quintal",
    unitPrice: Number(data.unitPrice) || 0,
    contractValue: Number(data.contractValue) || 0,
    escrowPercent: Number(data.escrowPercent) || 15,
    escrowAdvance: Number(data.escrowAdvance) || 0,
    harvestDate: data.harvestDate || null,
    expectedDeliveryStart: data.expectedDeliveryStart || new Date(),
    expectedDeliveryEnd: data.expectedDeliveryEnd || new Date(),
    status: data.status || "draft",
    logisticsMode: data.logisticsMode || "",
    shipmentId: data.shipmentId || null,
    gatePass: data.gatePass || null,
    payment: data.payment || { advanceStatus: "unpaid" },
    statusLog: Array.isArray(data.statusLog) ? data.statusLog : [],
    notes: data.notes || "",
    isDemo: Boolean(data.isDemo),
    createdAt: data.createdAt || new Date(),
    updatedAt: data.updatedAt || new Date(),
    toJSON() {
      return { ...this, id: this.id || this._id.toString() };
    },
  };

  DEV_CONTRACTS.set(idStr, contract);
  DEV_CONTRACTS.set(contractNumber, contract);
  return contract;
}

export function findDevContractById(id) {
  if (!id) return null;
  return DEV_CONTRACTS.get(String(id)) || null;
}

export function findDevContractsByBuyer(buyerId, { includeDemo = true } = {}) {
  const bId = buyerId ? String(buyerId) : "";
  const result = [];
  const seen = new Set();
  for (const contract of DEV_CONTRACTS.values()) {
    if (seen.has(contract.id)) continue;
    const isBuyer = bId && String(contract.buyerId) === bId;
    const isDemoRecord = includeDemo && contract.isDemo;
    if (isBuyer || isDemoRecord) {
      seen.add(contract.id);
      result.push(contract);
    }
  }
  return result;
}

/**
 * Returns contracts where the given sellerId is the seller (farmer).
 * Strictly filters by sellerId to ensure privacy (other farmers cannot see these records).
 */
export function findDevContractsBySeller(sellerId) {
  const sId = sellerId ? String(sellerId) : "";
  if (!sId) return [];
  const result = [];
  const seen = new Set();

  for (const contract of DEV_CONTRACTS.values()) {
    if (seen.has(contract.id)) continue;
    const contractSellerId = contract.sellerId ? String(contract.sellerId._id || contract.sellerId) : "";
    if (contractSellerId === sId) {
      seen.add(contract.id);
      // Populate buyer details if needed
      const buyerObj = typeof contract.buyerId === "object" && contract.buyerId !== null && contract.buyerId.name
        ? contract.buyerId
        : findDevUserById(contract.buyerId) || demoWholesalerSeed();

      result.push({
        ...contract,
        buyerId: {
          _id: buyerObj._id || buyerObj.id,
          id: String(buyerObj._id || buyerObj.id),
          name: buyerObj.name || "Suresh Aggarwal",
          mobile: buyerObj.mobile || "9899000003",
          location: buyerObj.location || "Azadpur APMC Central Mandi, North Delhi",
          wholesalerProfile: buyerObj.wholesalerProfile || { businessName: "Aggarwal Mandi Traders" },
        },
      });
    }
  }
  return result;
}

/**
 * Seeds the 3 required Demo Records for SIH Judge Demonstration:
 * 1. Potato (50 Quintals, ₹2,500/Q, Total: ₹1,25,000, Advance 15%: ₹18,750, Status: Active, Harvest: 2026-09-15, Nashik, Maharashtra)
 * 2. Onion (30 Quintals, ₹2,200/Q, Total: ₹66,000, Advance 15%: ₹9,900, Status: Pending, Harvest: 2026-09-18, Nashik, Maharashtra)
 * 3. Tomato (20 Quintals, ₹2,800/Q, Total: ₹56,000, Advance 15%: ₹8,400, Status: Active, Harvest: 2026-09-12, Bengaluru, Karnataka)
 */
export function seedDevDemoContracts() {
  const wholesaler = demoWholesalerSeed();
  const farmer = demoFarmerSeed();

  // 1. Potato (50 Quintals, Fixed Price: ₹2,500/Quintal, Total: ₹1,25,000, Advance: ₹18,750, Status: Active, Harvest: 2026-09-15, Nashik)
  createDevContract({
    _id: "65c000000000000000000001",
    contractNumber: "FC-20260915-POTATO-50Q",
    buyerId: wholesaler._id,
    sellerId: farmer._id,
    cropName: "Potato",
    variety: "Kufri Jyoti",
    qualityGrade: "A",
    quantity: 50,
    unit: "quintal",
    unitPrice: 2500,
    contractValue: 125000,
    escrowPercent: 15,
    escrowAdvance: 18750,
    harvestDate: new Date("2026-09-15T00:00:00.000Z"),
    expectedDeliveryStart: new Date("2026-09-15T09:00:00.000Z"),
    expectedDeliveryEnd: new Date("2026-09-20T18:00:00.000Z"),
    status: "active",
    logisticsMode: "PLATFORM",
    shipmentId: "SH-DEMO-POTATO-50Q",
    notes: "Delivery/Pickup Location: Nashik, Maharashtra",
    payment: {
      advanceStatus: "escrow_held",
      paidAt: new Date("2026-09-06T11:00:00.000Z"),
    },
    statusLog: [
      { status: "draft", note: "Forward contract pre-booking draft created." },
      { status: "active", note: "Contract accepted by farmer. 15% Escrow Advance of ₹18,750 secured." },
    ],
    isDemo: true,
  });

  // 2. Onion (30 Quintals, Fixed Price: ₹2,200/Quintal, Total: ₹66,000, Advance: ₹9,900, Status: Pending, Harvest: 2026-09-18, Nashik)
  createDevContract({
    _id: "65c000000000000000000002",
    contractNumber: "FC-20260918-ONION-30Q",
    buyerId: wholesaler._id,
    sellerId: farmer._id,
    cropName: "Onion",
    variety: "Nashik Red",
    qualityGrade: "A",
    quantity: 30,
    unit: "quintal",
    unitPrice: 2200,
    contractValue: 66000,
    escrowPercent: 15,
    escrowAdvance: 9900,
    harvestDate: new Date("2026-09-18T00:00:00.000Z"),
    expectedDeliveryStart: new Date("2026-09-18T08:00:00.000Z"),
    expectedDeliveryEnd: new Date("2026-09-22T20:00:00.000Z"),
    status: "draft", // Pending
    logisticsMode: "SELF_PICKUP",
    gatePass: {
      gatePassId: "GP-20260918-OD4587",
      pickupLocation: "Nashik, Maharashtra (Vehicle: OD-02-AB-4587)",
      pickupDateTime: new Date("2026-09-18T10:00:00.000Z"),
      status: "issued",
      generatedAt: new Date("2026-09-07T08:00:00.000Z"),
    },
    notes: "Delivery/Pickup Location: Nashik, Maharashtra",
    payment: {
      advanceStatus: "escrow_held",
      paidAt: new Date("2026-09-06T14:30:00.000Z"),
    },
    statusLog: [
      { status: "draft", note: "Forward contract pre-booking received from wholesaler Suresh Aggarwal (Status: Pending)." },
    ],
    isDemo: true,
  });

  // 3. Tomato (20 Quintals, Fixed Price: ₹2,800/Quintal, Total: ₹56,000, Advance: ₹8,400, Status: Active, Harvest: 2026-09-12, Bengaluru)
  createDevContract({
    _id: "65c000000000000000000003",
    contractNumber: "FC-20260912-TOMATO-20Q",
    buyerId: wholesaler._id,
    sellerId: farmer._id,
    cropName: "Tomato",
    variety: "Hybrid Abhinav",
    qualityGrade: "A",
    quantity: 20,
    unit: "quintal",
    unitPrice: 2800,
    contractValue: 56000,
    escrowPercent: 15,
    escrowAdvance: 8400,
    harvestDate: new Date("2026-09-12T00:00:00.000Z"),
    expectedDeliveryStart: new Date("2026-09-12T06:00:00.000Z"),
    expectedDeliveryEnd: new Date("2026-09-16T18:00:00.000Z"),
    status: "active",
    logisticsMode: "PLATFORM",
    shipmentId: "SH-DEMO-TOMATO-20Q",
    notes: "Delivery/Pickup Location: Bengaluru, Karnataka",
    payment: {
      advanceStatus: "escrow_held",
      paidAt: new Date("2026-09-05T09:15:00.000Z"),
    },
    statusLog: [
      { status: "draft", note: "Forward contract draft created." },
      { status: "active", note: "Contract accepted by farmer. 15% Escrow Advance of ₹8,400 confirmed." },
    ],
    isDemo: true,
  });
}

export function updateDevContractStatus(id, newStatus, { note, payment } = {}) {
  const contract = findDevContractById(id);
  if (!contract) return null;
  contract.status = newStatus;
  if (payment) {
    contract.payment = { ...contract.payment, ...payment };
  }
  if (note) {
    contract.statusLog = contract.statusLog || [];
    contract.statusLog.push({ status: newStatus, note, timestamp: new Date() });
  }
  contract.updatedAt = new Date();
  return contract;
}

