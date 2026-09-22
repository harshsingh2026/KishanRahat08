import { Router } from "express";
import Contract, {
  calculateEscrowAdvance,
  DEFAULT_ESCROW_PERCENT,
} from "../models/Contract.js";
import Shipment from "../models/Shipment.js";
import Listing from "../models/Listing.js";
import Produce from "../models/Produce.js";
import User from "../models/User.js";
import mongoose from "mongoose";
import { findDevUserById, findDevUserByMobile } from "../models/DevUserStore.js";
import {
  DEV_CONTRACTS,
  findDevContractsByBuyer,
  findDevContractById,
  createDevContract,
} from "../models/DevContractStore.js";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  notifyPreBookingCreated,
  notifyPreBookingStatus,
  notifyPickupScheduled,
} from "../services/notificationService.js";

const router = Router();

router.use(authenticate, authorize("wholesaler"));

// GET /api/contracts/preview
// Compute the escrow advance for a prospective contract value before committing.
//   ?value=100000  ->  { value, escrowPercent, escrowAdvance }
router.get("/preview", (req, res) => {
  const value = Number(req.query.value);
  if (!Number.isFinite(value) || value <= 0) {
    return res
      .status(400)
      .json({ error: "validation", message: "A positive contract value is required." });
  }
  const escrowPercent = Number.isFinite(Number(req.query.escrowPercent))
    ? Number(req.query.escrowPercent)
    : DEFAULT_ESCROW_PERCENT;
  const escrowAdvance = calculateEscrowAdvance(value, escrowPercent);
  return res.json({
    success: true,
    value,
    escrowPercent,
    escrowAdvance,
  });
});

// POST /api/contracts
// Create a Forward Contract pre-booking. The `escrowPercent` (default 15%) is
// applied to `quantity * unitPrice` to derive the escrow advance.
router.post("/", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const errors = [];

  if (!body.sellerId) {
    errors.push("Seller (farmer) is required.");
  }
  if (!body.cropName || typeof body.cropName !== "string" || !body.cropName.trim()) {
    errors.push("Crop name is required.");
  } else if (body.cropName.trim().length > 100) {
    errors.push("Crop name must be 100 characters or fewer.");
  }

  if (typeof body.quantity !== "number" || body.quantity <= 0) {
    errors.push("Quantity must be a positive number.");
  }
  if (!body.unit || !["kg", "quintal", "tonne"].includes(body.unit)) {
    errors.push("Unit must be one of: kg, quintal, tonne.");
  }
  if (typeof body.unitPrice !== "number" || body.unitPrice < 0) {
    errors.push("Unit price must be a non-negative number.");
  }

  const start = body.expectedDeliveryStart ? new Date(body.expectedDeliveryStart) : null;
  const end = body.expectedDeliveryEnd ? new Date(body.expectedDeliveryEnd) : null;
  if (!start || isNaN(start.getTime())) {
    errors.push("Expected delivery start date is required.");
  }
  if (!end || isNaN(end.getTime())) {
    errors.push("Expected delivery end date is required.");
  }
  if (start && end && start > end) {
    errors.push("Delivery start date must be before the end date.");
  }

  let escrowPercent = DEFAULT_ESCROW_PERCENT;
  if (body.escrowPercent !== undefined) {
    const p = Number(body.escrowPercent);
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      errors.push("Escrow percent must be between 0 and 100.");
    } else {
      escrowPercent = p;
    }
  }

  const grade = body.qualityGrade || "A";
  if (!["A", "B", "C", "premium"].includes(grade)) {
    errors.push("Quality grade must be one of: A, B, C, premium.");
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const quantity = body.quantity;
  const unitPrice = body.unitPrice;
  const contractValue = quantity * unitPrice;
  const escrowAdvance = calculateEscrowAdvance(contractValue, escrowPercent);

  let finalSellerId = body.sellerId;
  let farmer = null;
  if (mongoose.connection.readyState === 1) {
    if (mongoose.Types.ObjectId.isValid(body.sellerId)) {
      farmer = await User.findById(body.sellerId).catch(() => null);
    } else {
      farmer = await User.findOne({ mobile: body.sellerId }).catch(() => null);
    }
  }
  if (!farmer) {
    farmer = findDevUserById(body.sellerId) || findDevUserByMobile(body.sellerId);
  }
  if (farmer) {
    finalSellerId = farmer._id || farmer.id || body.sellerId;
  }

  try {
    const harvestDate = body.harvestDate ? new Date(body.harvestDate) : null;
    let contract = null;
    const fiveSecsAgo = new Date(Date.now() - 5000);

    // Deduplication check: prevent rapid double-clicks on contract creation
    if (mongoose.connection.readyState === 1) {
      try {
        const existingRecent = await Contract.findOne({
          buyerId: req.user._id,
          sellerId: finalSellerId,
          cropName: body.cropName.trim(),
          quantity,
          unitPrice,
          createdAt: { $gte: fiveSecsAgo },
        }).sort({ createdAt: -1 });

        if (existingRecent) {
          return res.status(200).json({
            success: true,
            contract: existingRecent,
            isDuplicate: true,
            message: "Contract already created recently.",
          });
        }

        contract = await Contract.create({
          buyerId: req.user._id,
          sellerId: finalSellerId,
          listingId: body.listingId || null,
          rfqId: body.rfqId || null,
          cropName: body.cropName.trim(),
          variety: body.variety ? body.variety.trim() : "",
          qualityGrade: grade,
          quantity,
          unit: body.unit,
          unitPrice,
          contractValue,
          escrowPercent,
          escrowAdvance,
          harvestDate: harvestDate && !isNaN(harvestDate.getTime()) ? harvestDate : undefined,
          expectedDeliveryStart: start,
          expectedDeliveryEnd: end,
          notes: body.notes ? body.notes.trim() : "",
          status: "draft",
        });
      } catch (dbErr) {
        console.warn("MongoDB Contract.create fallback:", dbErr.message);
      }
    }

    if (!contract) {
      contract = createDevContract({
        buyerId: req.user._id || req.user.id,
        sellerId: finalSellerId,
        listingId: body.listingId || null,
        rfqId: body.rfqId || null,
        cropName: body.cropName.trim(),
        variety: body.variety ? body.variety.trim() : "",
        qualityGrade: grade,
        quantity,
        unit: body.unit,
        unitPrice,
        contractValue,
        escrowPercent,
        escrowAdvance,
        harvestDate: harvestDate && !isNaN(harvestDate.getTime()) ? harvestDate : undefined,
        expectedDeliveryStart: start,
        expectedDeliveryEnd: end,
        notes: body.notes ? body.notes.trim() : "",
        status: "draft",
      });
    }

    // If linked to a listing, reserve/deduct the quantity
    if (body.listingId && mongoose.Types.ObjectId.isValid(body.listingId)) {
      try {
        const listing = await Listing.findById(body.listingId);
        if (listing) {
          listing.quantity = Math.max(0, listing.quantity - quantity);
          if (listing.quantity === 0) listing.status = "reserved";
          await listing.save();
          if (listing.produceId) {
            const prod = await Produce.findById(listing.produceId);
            if (prod) {
              prod.quantity = Math.max(0, prod.quantity - quantity);
              if (prod.quantity === 0) prod.status = "reserved";
              await prod.save();
            }
          }
        }
      } catch (listErr) {
        console.warn("Could not reserve listing inventory for contract:", listErr.message);
      }
    }

    // Dispatch notification to the farmer for pre-booking creation
    notifyPreBookingCreated({
      farmerId: finalSellerId,
      buyerName: req.user.name || "Wholesaler Buyer",
      contractId: contract.contractNumber || contract.contractId || (contract._id ? contract._id.toString() : contract.id),
      cropName: body.cropName,
      quantity,
      unit: body.unit,
      pricePerUnit: unitPrice,
      contractValue,
    }).catch((e) => console.warn("[contracts] Notification dispatch failed:", e.message));

    return res.status(201).json({ success: true, contract });
  } catch (err) {
    console.error("Create contract error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not create contract. Please try again later.",
    });
  }
});

// GET /api/contracts
// List forward contracts created by the authenticated wholesaler.
router.get("/", async (req, res) => {
  const userId = req.user._id;
  if (mongoose.connection.readyState !== 1) {
    const devContracts = findDevContractsByBuyer(userId, { includeDemo: true });
    return res.json({ success: true, count: devContracts.length, contracts: devContracts });
  }
  try {
    const filter = {
      $or: [
        { buyerId: userId },
        { isDemo: true },
      ],
    };
    if (req.query.status) filter.status = req.query.status;
    const contracts = await Contract.find(filter).sort({ createdAt: -1 });
    return res.json({ success: true, count: contracts.length, contracts });
  } catch (err) {
    console.error("List contracts error:", err.message);
    const devContracts = findDevContractsByBuyer(userId, { includeDemo: true });
    return res.json({ success: true, count: devContracts.length, contracts: devContracts });
  }
});

// GET /api/contracts/:id
// Fetch a single contract by id.
router.get("/:id", async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    const contract = findDevContractById(req.params.id);
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }
    return res.json({ success: true, contract });
  }
  try {
    let contract = await Contract.findOne({
      _id: req.params.id,
      $or: [{ buyerId: req.user._id }, { isDemo: true }],
    });
    if (!contract) {
      contract = findDevContractById(req.params.id);
    }
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }
    return res.json({ success: true, contract });
  } catch (err) {
    const contract = findDevContractById(req.params.id);
    if (contract) return res.json({ success: true, contract });
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch contract. Please try again later.",
    });
  }
});

// PATCH /api/contracts/:id/status
// Advance a contract status (draft -> active -> escrow_paid -> ...).
// Body: { status, note? }
router.patch("/:id/status", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const allowed = [
    "draft",
    "active",
    "escrow_paid",
    "in_progress",
    "awaiting_delivery",
    "delivered",
    "completed",
    "cancelled",
    "disputed",
  ];
  if (!allowed.includes(body.status)) {
    return res.status(400).json({
      error: "validation",
      message: "Invalid status.",
    });
  }

  if (mongoose.connection.readyState !== 1) {
    const devContract = findDevContractById(req.params.id);
    if (!devContract) {
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }
    devContract.status = body.status;
    devContract.statusLog.push({ status: body.status, note: body.note || "" });
    if (body.status === "escrow_paid") {
      devContract.payment.advanceStatus = "escrow_held";
      devContract.payment.paidAt = new Date();
    }
    notifyPreBookingStatus({
      farmerId: devContract.sellerId,
      contractId: devContract.contractNumber || devContract.contractId || devContract.id,
      status: body.status,
      note: body.note,
    }).catch(() => {});
    return res.json({ success: true, contract: devContract });
  }

  try {
    const contract = await Contract.findOne({
      _id: req.params.id,
      $or: [{ buyerId: req.user._id }, { isDemo: true }],
    });
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }
    contract.status = body.status;
    contract.statusLog.push({ status: body.status, note: body.note || "" });
    if (body.status === "escrow_paid") {
      contract.payment.advanceStatus = "escrow_held";
      contract.payment.paidAt = new Date();
      if (body.gatewayTransactionId) contract.payment.gatewayTransactionId = body.gatewayTransactionId;
    }
    await contract.save();
    notifyPreBookingStatus({
      farmerId: contract.sellerId,
      contractId: contract.contractNumber || contract.contractId || contract._id,
      status: body.status,
      note: body.note,
    }).catch(() => {});
    return res.json({ success: true, contract });
  } catch (err) {
    console.error("Update contract status error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not update contract. Please try again later.",
    });
  }
});


// POST /api/contracts/:id/logistics
// Select logistics mode for an awaiting_delivery or in_progress contract.
// Body: { logisticsMode: "PLATFORM"|"SELF_PICKUP", pickupLocation?, pickupDateTime? }
router.post("/:id/logistics", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { logisticsMode, pickupLocation, pickupDateTime } = body;

  if (!["PLATFORM", "SELF_PICKUP"].includes(logisticsMode)) {
    return res.status(400).json({
      error: "validation",
      message: "logisticsMode must be 'PLATFORM' or 'SELF_PICKUP'.",
    });
  }

  if (mongoose.connection.readyState !== 1) {
    const contract = findDevContractById(req.params.id);
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }
    if (contract.logisticsMode && contract.logisticsMode !== "") {
      return res.status(409).json({
        error: "conflict",
        message: `Logistics mode already set to '${contract.logisticsMode}'. Cannot change after selection.`,
        contract,
      });
    }
    if (logisticsMode === "PLATFORM") {
      contract.logisticsMode = "PLATFORM";
      contract.shipmentId = `SH-DEV-${Date.now().toString(36).toUpperCase()}`;
      contract.statusLog.push({
        status: contract.status,
        note: `Logistics mode set to PLATFORM. Shipment ${contract.shipmentId} created.`,
      });
      return res.json({
        success: true,
        logisticsMode: "PLATFORM",
        message: "Platform logistics assigned. Delivery task created.",
        shipment: { id: contract.shipmentId, trackingNumber: contract.shipmentId, status: "assigned" },
        contract,
      });
    } else {
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const random = Math.random().toString(36).slice(2, 8).toUpperCase();
      const gatePassId = `GP-${dateStr}-${random}`;
      contract.logisticsMode = "SELF_PICKUP";
      contract.gatePass = {
        gatePassId,
        pickupLocation: pickupLocation || contract.notes || "Farmer's farm (as per contract)",
        pickupDateTime: pickupDateTime ? new Date(pickupDateTime) : undefined,
        status: "issued",
        generatedAt: new Date(),
      };
      contract.statusLog.push({
        status: contract.status,
        note: `Logistics mode set to SELF_PICKUP. Gate-pass ${gatePassId} issued.`,
      });
      notifyPickupScheduled({
        farmerId: contract.sellerId,
        orderId: contract.contractNumber || contract.id,
        scheduledTime: pickupDateTime ? new Date(pickupDateTime).toLocaleString("en-IN") : "tomorrow at 10 AM",
        gatePassId,
      }).catch(() => {});
      return res.json({
        success: true,
        logisticsMode: "SELF_PICKUP",
        message: "Gate-pass generated successfully.",
        gatePass: contract.gatePass,
        contract,
      });
    }
  }

  let contract;
  try {
    contract = await Contract.findOne({
      _id: req.params.id,
      $or: [{ buyerId: req.user._id }, { isDemo: true }],
    });
  } catch {
    return res.status(400).json({ error: "validation", message: "Invalid contract ID." });
  }

  if (!contract) {
    return res.status(404).json({ error: "not_found", message: "Contract not found." });
  }

  // Prevent duplicate submission
  if (contract.logisticsMode && contract.logisticsMode !== "") {
    return res.status(409).json({
      error: "conflict",
      message: `Logistics mode already set to '${contract.logisticsMode}'. Cannot change after selection.`,
      contract,
    });
  }

  // Contract must be in a valid state for logistics selection
  const validStatuses = ["active", "escrow_paid", "in_progress", "awaiting_delivery"];
  if (!validStatuses.includes(contract.status)) {
    return res.status(400).json({
      error: "validation",
      message: `Cannot select logistics for a contract with status '${contract.status}'. Contract must be active or in progress.`,
    });
  }

  try {
    if (logisticsMode === "PLATFORM") {
      // Create a Shipment record linked to this contract
      const shipment = new Shipment({
        orderId: contract._id,
        pickupAddress: contract.notes || "",
        deliveryAddress: pickupLocation || "",
        status: "assigned",
        trackingEvents: [
          {
            type: "created",
            status: "assigned",
            note: `Platform logistics task auto-created for contract ${contract.contractNumber}.`,
            actor: "system",
          },
        ],
        isDemo: Boolean(contract.isDemo),
      });
      await shipment.save();

      contract.logisticsMode = "PLATFORM";
      contract.shipmentId = shipment._id;
      contract.statusLog.push({
        status: contract.status,
        note: `Logistics mode set to PLATFORM. Shipment ${shipment.trackingNumber} created.`,
      });
      await contract.save();

      return res.json({
        success: true,
        logisticsMode: "PLATFORM",
        message: "Platform logistics assigned. Delivery task created.",
        shipment: {
          id: shipment.id,
          trackingNumber: shipment.trackingNumber,
          status: shipment.status,
        },
        contract,
      });
    }

    // SELF_PICKUP: Generate a unique gate-pass
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const random = Math.random().toString(36).slice(2, 8).toUpperCase();
    const gatePassId = `GP-${dateStr}-${random}`;

    const resolvedPickupLocation =
      pickupLocation || contract.notes || "Farmer's farm (as per contract)";
    const resolvedPickupDateTime = pickupDateTime ? new Date(pickupDateTime) : null;

    contract.logisticsMode = "SELF_PICKUP";
    contract.gatePass = {
      gatePassId,
      pickupLocation: resolvedPickupLocation,
      pickupDateTime: resolvedPickupDateTime || undefined,
      status: "issued",
      generatedAt: new Date(),
    };
    contract.statusLog.push({
      status: contract.status,
      note: `Logistics mode set to SELF_PICKUP. Gate-pass ${gatePassId} issued.`,
    });
    await contract.save();
    notifyPickupScheduled({
      farmerId: contract.sellerId,
      orderId: contract.contractNumber || contract._id,
      scheduledTime: resolvedPickupDateTime ? resolvedPickupDateTime.toLocaleString("en-IN") : "tomorrow at 10 AM",
      gatePassId,
    }).catch(() => {});

    return res.json({
      success: true,
      logisticsMode: "SELF_PICKUP",
      message: "Gate-pass generated successfully.",
      gatePass: contract.gatePass,
      contract,
    });
  } catch (err) {
    console.error("Logistics selection error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not process logistics selection. Please try again.",
    });
  }
});

export default router;
