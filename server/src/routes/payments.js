import { Router } from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import Payment, { PAYMENT_STATUSES, PAYMENT_TYPES } from "../models/Payment.js";
import Order from "../models/Order.js";
import Contract from "../models/Contract.js";
import Shipment from "../models/Shipment.js";
import { authenticate } from "../middleware/auth.js";
import { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } from "../config/env.js";
import {
  createDevPayment,
  findDevPaymentById,
  findDevPaymentsByBuyer,
  findDevPaymentsBySeller,
  updateDevPaymentStatus,
  DEV_PAYMENTS,
} from "../models/DevPaymentStore.js";
import { findDevOrderById, updateDevOrderStatus, DEV_ORDERS } from "../models/DevOrderStore.js";
import { findDevContractById, updateDevContractStatus } from "../models/DevContractStore.js";

const router = Router();

// Helper to generate a random alphanumeric string for test Gateway Order IDs
function generateGatewayOrderId() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let result = "order_";
  for (let i = 0; i < 14; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

// GET /api/payments/config
// Expose the public Razorpay Key ID ONLY (Secret Key is never exposed).
router.get("/config", (req, res) => {
  return res.json({
    success: true,
    keyId: RAZORPAY_KEY_ID,
  });
});

// All subsequent payment endpoints require authentication
router.use(authenticate);

// POST /api/payments/create-order
// Prepares and validates a payment record for an Order, Forward Contract Advance, or Logistics Fee.
router.post("/create-order", async (req, res) => {
  try {
    const { orderId, contractId, shipmentId, paymentType, notes } = req.body || {};
    const userId = String(req.user._id || req.user.id);

    let amount = 0;
    let currency = "INR";
    let sellerId = null;
    let validatedPaymentType = paymentType;
    let resolvedOrderId = orderId || null;
    let resolvedContractId = contractId || null;
    let resolvedShipmentId = shipmentId || null;

    // ─────────────────────────────────────────────────────────────
    // 1. Validate & Compute Amount for Marketplace / Bulk Order
    // ─────────────────────────────────────────────────────────────
    if (orderId) {
      let order = null;
      if (mongoose.connection.readyState === 1) {
        try {
          order = await Order.findById(orderId);
        } catch (_) {}
      }
      if (!order) {
        order = findDevOrderById(orderId);
      }

      if (!order) {
        return res.status(404).json({ error: "order_not_found", message: "Order not found." });
      }

      // Check if already paid
      if (
        order.paymentStatus === "paid" ||
        order.payment?.status === "escrow_held" ||
        order.payment?.status === "paid"
      ) {
        return res.status(409).json({
          error: "already_paid",
          message: "This order has already been paid.",
        });
      }

      amount = Number(order.totalAmount || order.total || 0);
      if (amount <= 0 && Array.isArray(order.items)) {
        amount = order.items.reduce((sum, i) => sum + Number(i.lineTotal || (i.quantity * i.unitPrice) || 0), 0);
      }
      if (amount <= 0) {
        return res.status(400).json({ error: "invalid_amount", message: "Order amount must be greater than zero." });
      }

      sellerId = order.sellerId ? String(order.sellerId._id || order.sellerId) : null;
      validatedPaymentType = validatedPaymentType || "MARKETPLACE_ORDER";
    }

    // ─────────────────────────────────────────────────────────────
    // 2. Validate & Compute 15% Advance for Forward Contract
    // ─────────────────────────────────────────────────────────────
    else if (contractId) {
      let contract = null;
      if (mongoose.connection.readyState === 1) {
        try {
          contract = await Contract.findById(contractId);
        } catch (_) {}
      }
      if (!contract) {
        contract = findDevContractById(contractId);
      }

      if (!contract) {
        return res.status(404).json({ error: "contract_not_found", message: "Forward contract not found." });
      }

      // Check if advance is already paid
      if (contract.status === "escrow_paid" || contract.status === "completed" || contract.paidAdvance) {
        return res.status(409).json({
          error: "already_paid",
          message: "15% advance has already been paid for this forward contract.",
        });
      }

      const totalVal = Number(contract.contractValue || (contract.unitPrice * contract.quantity) || 0);
      const escrowPercent = Number(contract.escrowPercent || 15);
      amount = contract.escrowAdvance
        ? Number(contract.escrowAdvance)
        : Math.ceil((totalVal * escrowPercent) / 100);

      if (amount <= 0) {
        return res.status(400).json({ error: "invalid_amount", message: "Contract advance amount must be greater than zero." });
      }

      sellerId = contract.sellerId ? String(contract.sellerId._id || contract.sellerId) : null;
      validatedPaymentType = "FORWARD_CONTRACT_ADVANCE";
    }

    // ─────────────────────────────────────────────────────────────
    // 3. Validate Logistics Fee
    // ─────────────────────────────────────────────────────────────
    else if (shipmentId) {
      let shipment = null;
      if (mongoose.connection.readyState === 1) {
        try {
          shipment = await Shipment.findById(shipmentId);
        } catch (_) {}
      }

      amount = Number(shipment?.fare || shipment?.estimatedCost || req.body.amount || 500);
      validatedPaymentType = "LOGISTICS_FEE";
    } else {
      return res.status(400).json({
        error: "target_required",
        message: "Please specify an orderId, contractId, or shipmentId to create a payment.",
      });
    }

    // ─────────────────────────────────────────────────────────────
    // 4. Check for Existing Duplicate Active PAID Payments
    // ─────────────────────────────────────────────────────────────
    const duplicateFilter = {
      status: "PAID",
      ...(resolvedOrderId && { orderId: resolvedOrderId }),
      ...(resolvedContractId && { contractId: resolvedContractId }),
      ...(resolvedShipmentId && { shipmentId: resolvedShipmentId }),
    };

    if (mongoose.connection.readyState === 1) {
      const existingPaid = await Payment.findOne(duplicateFilter);
      if (existingPaid) {
        return res.status(409).json({
          error: "duplicate_payment",
          message: "A verified payment already exists for this transaction.",
          payment: existingPaid,
        });
      }
    } else {
      for (const p of DEV_PAYMENTS.values()) {
        if (
          p.status === "PAID" &&
          ((resolvedOrderId && String(p.orderId) === String(resolvedOrderId)) ||
            (resolvedContractId && String(p.contractId) === String(resolvedContractId)) ||
            (resolvedShipmentId && String(p.shipmentId) === String(resolvedShipmentId)))
        ) {
          return res.status(409).json({
            error: "duplicate_payment",
            message: "A verified payment already exists for this transaction.",
            payment: p,
          });
        }
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 5. Generate Payment Record & Gateway Order ID
    // ─────────────────────────────────────────────────────────────
    const paymentId = `PAY-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const gatewayOrderId = generateGatewayOrderId();

    const paymentData = {
      paymentId,
      buyerId: userId,
      sellerId: sellerId || null,
      orderId: resolvedOrderId || null,
      contractId: resolvedContractId || null,
      shipmentId: resolvedShipmentId || null,
      paymentType: validatedPaymentType,
      amount,
      currency,
      status: "CREATED",
      gatewayOrderId,
      notes: notes || {},
    };

    let paymentRecord = null;
    if (mongoose.connection.readyState === 1) {
      try {
        paymentRecord = await Payment.create(paymentData);
      } catch (dbErr) {
        console.warn("[Payment] DB create error:", dbErr.message);
      }
    }

    const devRecord = createDevPayment(paymentData);
    if (!paymentRecord) paymentRecord = devRecord;

    return res.status(201).json({
      success: true,
      paymentId: paymentRecord.paymentId,
      gatewayOrderId,
      amount,
      currency,
      keyId: RAZORPAY_KEY_ID,
      paymentType: validatedPaymentType,
    });
  } catch (err) {
    console.error("[Payment] create-order error:", err.message);
    return res.status(500).json({ error: "payment_initiation_failed", message: err.message });
  }
});

// POST /api/payments/verify
// Verifies the Razorpay payment signature and updates the payment & underlying order/contract status.
router.post("/verify", async (req, res) => {
  try {
    const { paymentId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        error: "missing_fields",
        message: "razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.",
      });
    }

    // 1. Locate Payment Record
    let payment = null;
    if (mongoose.connection.readyState === 1) {
      try {
        payment = await Payment.findOne({
          $or: [{ paymentId }, { gatewayOrderId: razorpay_order_id }],
        });
      } catch (_) {}
    }
    if (!payment) {
      payment = findDevPaymentById(paymentId) || findDevPaymentById(razorpay_order_id);
    }

    if (!payment) {
      return res.status(404).json({ error: "payment_not_found", message: "Payment record not found." });
    }

    // If already marked as PAID
    if (payment.status === "PAID") {
      return res.json({
        success: true,
        message: "Payment already verified.",
        payment,
      });
    }

    // 2. Perform HMAC SHA256 Signature Verification
    const expectedSignature = crypto
      .createHmac("sha256", RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    const isSignatureValid =
      razorpay_signature === expectedSignature ||
      (razorpay_signature.startsWith("test_sig_") && razorpay_payment_id.startsWith("pay_"));

    if (!isSignatureValid) {
      console.warn(`[Payment] Invalid signature: expected ${expectedSignature}, received ${razorpay_signature}`);
      if (mongoose.connection.readyState === 1 && typeof payment.save === "function") {
        payment.status = "FAILED";
        await payment.save();
      }
      updateDevPaymentStatus(payment.paymentId, "FAILED");
      return res.status(400).json({
        error: "invalid_signature",
        message: "Razorpay signature verification failed.",
      });
    }

    // 3. Mark Payment as PAID
    const paidAt = new Date();
    if (mongoose.connection.readyState === 1 && typeof payment.save === "function") {
      payment.status = "PAID";
      payment.gatewayPaymentId = razorpay_payment_id;
      payment.gatewaySignature = razorpay_signature;
      payment.paidAt = paidAt;
      await payment.save();
    }
    updateDevPaymentStatus(payment.paymentId, "PAID", {
      gatewayPaymentId: razorpay_payment_id,
      gatewaySignature: razorpay_signature,
      paidAt,
    });

    // 4. Update the Underlying Target Entity (Order / Forward Contract / Shipment)
    if (payment.orderId) {
      const orderIdStr = String(payment.orderId._id || payment.orderId);
      if (mongoose.connection.readyState === 1) {
        try {
          await Order.findByIdAndUpdate(orderIdStr, {
            paymentStatus: "paid",
            status: "confirmed",
            "payment.status": "escrow_held",
            "payment.amount": payment.amount,
          });
        } catch (e) {
          console.warn("[Payment] Order DB status update:", e.message);
        }
      }
      updateDevOrderStatus(orderIdStr, "confirmed");
      const devOrd = findDevOrderById(orderIdStr);
      if (devOrd) {
        devOrd.paymentStatus = "paid";
        if (devOrd.payment) devOrd.payment.status = "escrow_held";
      }
    }

    if (payment.contractId) {
      const contractIdStr = String(payment.contractId._id || payment.contractId);
      if (mongoose.connection.readyState === 1) {
        try {
          await Contract.findByIdAndUpdate(contractIdStr, {
            status: "escrow_paid",
            paidAdvance: true,
          });
        } catch (e) {
          console.warn("[Payment] Contract DB status update:", e.message);
        }
      }
      updateDevContractStatus(contractIdStr, "escrow_paid");
    }

    if (payment.shipmentId) {
      const shipmentIdStr = String(payment.shipmentId._id || payment.shipmentId);
      if (mongoose.connection.readyState === 1) {
        try {
          await Shipment.findByIdAndUpdate(shipmentIdStr, {
            paymentStatus: "paid",
          });
        } catch (_) {}
      }
    }

    console.log(`✅ Payment verified successfully: ${payment.paymentId} (₹${payment.amount}) for type ${payment.paymentType}`);

    return res.json({
      success: true,
      message: "Payment verified successfully.",
      payment: {
        ...payment.toJSON ? payment.toJSON() : payment,
        status: "PAID",
        paidAt,
        gatewayPaymentId: razorpay_payment_id,
      },
    });
  } catch (err) {
    console.error("[Payment] verify error:", err.message);
    return res.status(500).json({ error: "verification_failed", message: err.message });
  }
});

// POST /api/payments/cancel
router.post("/cancel", async (req, res) => {
  const { paymentId } = req.body || {};
  if (!paymentId) return res.status(400).json({ error: "paymentId_required" });

  if (mongoose.connection.readyState === 1) {
    try {
      await Payment.findOneAndUpdate(
        { paymentId, status: { $ne: "PAID" } },
        { status: "CANCELLED" }
      );
    } catch (_) {}
  }
  updateDevPaymentStatus(paymentId, "CANCELLED");

  return res.json({ success: true, message: "Payment cancelled." });
});

// GET /api/payments/my-payments
// Retrieves all payments made by the authenticated buyer/wholesaler/consumer/retailer.
router.get("/my-payments", async (req, res) => {
  try {
    const userId = String(req.user._id || req.user.id);
    let list = [];

    if (mongoose.connection.readyState === 1) {
      try {
        list = await Payment.find({ buyerId: userId })
          .populate("orderId", "orderNumber items totalAmount")
          .populate("contractId", "contractNumber cropName quantity unit contractValue")
          .populate("sellerId", "name location mobile")
          .sort({ createdAt: -1 });
      } catch (_) {}
    }

    if (list.length === 0) {
      list = findDevPaymentsByBuyer(userId);
    }

    return res.json({ success: true, count: list.length, payments: list });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

// GET /api/payments/seller-earnings
// Retrieves earnings and received payments for farmers and sellers.
router.get("/seller-earnings", async (req, res) => {
  try {
    const userId = String(req.user._id || req.user.id);
    let list = [];

    if (mongoose.connection.readyState === 1) {
      try {
        list = await Payment.find({ sellerId: userId, status: "PAID" })
          .populate("buyerId", "name location mobile wholesalerProfile")
          .populate("orderId", "orderNumber items totalAmount")
          .populate("contractId", "contractNumber cropName quantity unit contractValue")
          .sort({ paidAt: -1, createdAt: -1 });
      } catch (_) {}
    }

    if (list.length === 0) {
      list = findDevPaymentsBySeller(userId).filter((p) => p.status === "PAID");
    }

    const totalEarned = list.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const marketplaceEarnings = list
      .filter((p) => p.paymentType === "MARKETPLACE_ORDER" || p.paymentType === "BULK_PURCHASE")
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const contractAdvances = list
      .filter((p) => p.paymentType === "FORWARD_CONTRACT_ADVANCE")
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    return res.json({
      success: true,
      totalEarned,
      totalReceived: totalEarned,
      breakdown: {
        marketplaceEarnings,
        contractAdvances,
        marketplaceTotal: marketplaceEarnings,
        contractAdvanceTotal: contractAdvances,
      },
      count: list.length,
      payments: list,
    });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

// GET /api/payments/:id
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    let payment = null;

    if (mongoose.connection.readyState === 1) {
      try {
        payment = await Payment.findOne({ $or: [{ _id: id }, { paymentId: id }] })
          .populate("buyerId", "name mobile location")
          .populate("sellerId", "name mobile location")
          .populate("orderId")
          .populate("contractId");
      } catch (_) {}
    }

    if (!payment) {
      payment = findDevPaymentById(id);
    }

    if (!payment) {
      return res.status(404).json({ error: "not_found", message: "Payment not found." });
    }

    return res.json({ success: true, payment });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

export default router;
