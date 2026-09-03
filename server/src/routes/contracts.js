import { Router } from "express";
import Contract, {
  calculateEscrowAdvance,
  DEFAULT_ESCROW_PERCENT,
} from "../models/Contract.js";
import Shipment from "../models/Shipment.js";
import User from "../models/User.js";
import mongoose from "mongoose";
import { authenticate, authorize } from "../middleware/auth.js";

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
  if (mongoose.Types.ObjectId.isValid(body.sellerId)) {
    const farmer = await User.findById(body.sellerId);
    if (!farmer) {
      return res.status(404).json({ error: "validation", message: "Seller (farmer) not found." });
    }
  } else {
    const farmer = await User.findOne({ mobile: body.sellerId });
    if (!farmer) {
      return res.status(404).json({ error: "validation", message: "Seller (farmer) not found with this mobile number." });
    }
    finalSellerId = farmer._id;
  }

  try {
    const harvestDate = body.harvestDate ? new Date(body.harvestDate) : null;

    const contract = await Contract.create({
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
  const filter = { buyerId: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  try {
    const contracts = await Contract.find(filter).sort({ createdAt: -1 });
    return res.json({ success: true, count: contracts.length, contracts });
  } catch (err) {
    console.error("List contracts error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch contracts. Please try again later.",
    });
  }
});

// GET /api/contracts/:id
// Fetch a single contract by id.
router.get("/:id", async (req, res) => {
  try {
    const contract = await Contract.findOne({ _id: req.params.id, buyerId: req.user._id });
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }
    return res.json({ success: true, contract });
  } catch (err) {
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
  try {
    const contract = await Contract.findOne({ _id: req.params.id, buyerId: req.user._id });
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

  let contract;
  try {
    contract = await Contract.findOne({ _id: req.params.id, buyerId: req.user._id });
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
        // Shipment.orderId references Order, but we repurpose for contracts here
        // by using a dummy or derived reference. We use contract._id cast in a note.
        orderId: contract._id, // reusing orderId field to track the source contract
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
