import { Router } from "express";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

// All retailer routes require an authenticated retailer.
router.use(authenticate, authorize("retailer"));

// In-memory fallback order store (used when MongoDB is unavailable)
const FALLBACK_ORDERS = [];

// Return the authenticated retailer's dashboard info (safe fields only).
router.get("/", (req, res) => {
  res.json({
    success: true,
    role: "retailer",
    user: req.user.toSafeJSON(),
  });
});

// POST /api/retailer/orders
// Place an order from the Dual-Mode Sourcing dashboard.
// Body: {
//   sourcingMode: "CONSUMER" | "KIRANA",
//   items: [{ listingId, cropName, quantity, unit, unitPrice }],
//   pickupAddress?: string,
//   deliveryAddress?: string,
//   notes?: string,
// }
router.post("/orders", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { sourcingMode, items, pickupAddress, deliveryAddress, notes } = body;

  // Validate sourcing mode
  if (!["CONSUMER", "KIRANA"].includes(sourcingMode)) {
    return res.status(400).json({
      error: "validation",
      message: "sourcingMode must be 'CONSUMER' or 'KIRANA'.",
    });
  }

  const minQty = sourcingMode === "CONSUMER" ? 1 : 10;
  const maxQty = sourcingMode === "CONSUMER" ? 10 : 100;

  // Validate items
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      error: "validation",
      message: "Cart must contain at least one item.",
    });
  }

  const errors = [];
  let subtotal = 0;

  const validatedItems = items.map((item, idx) => {
    const qty = Number(item.quantity);
    const price = Number(item.unitPrice);

    if (!item.cropName || typeof item.cropName !== "string") {
      errors.push(`Item ${idx + 1}: cropName is required.`);
    }
    if (!Number.isFinite(qty) || qty < minQty || qty > maxQty) {
      errors.push(
        `Item ${idx + 1} (${item.cropName || "?"}): quantity must be ${minQty}–${maxQty} kg for ${sourcingMode} mode. Got ${qty}.`
      );
    }
    if (!Number.isFinite(price) || price < 0) {
      errors.push(`Item ${idx + 1}: unitPrice must be a non-negative number.`);
    }

    const lineTotal = qty * price;
    subtotal += lineTotal;

    return {
      listingId: item.listingId
        ? new mongoose.Types.ObjectId(item.listingId.replace(/[^a-fA-F0-9]/g, "0").slice(0, 24).padEnd(24, "0"))
        : new mongoose.Types.ObjectId(),
      cropName: String(item.cropName || "").trim(),
      quantity: qty,
      unit: item.unit || "kg",
      unitPrice: price,
      lineTotal,
    };
  });

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  // Build order payload — reuse the existing Order model
  const orderPayload = {
    buyerId: req.user._id || req.user.id,
    // Use a sentinel seller ID when no real listing seller is known
    sellerId: validatedItems[0]?.listingId || new mongoose.Types.ObjectId(),
    items: validatedItems,
    subtotal,
    totalAmount: subtotal,
    status: "pending",
    pickupAddress: pickupAddress || "",
    deliveryAddress: deliveryAddress || "",
    notes: `[${sourcingMode}] ${notes || ""}`.trim(),
    payment: { status: "unpaid", amount: subtotal, method: "cash" },
    statusLog: [{ status: "pending", note: `Order placed via ${sourcingMode} sourcing mode.` }],
  };

  // Try MongoDB first
  if (mongoose.connection.readyState === 1) {
    try {
      const order = await Order.create(orderPayload);
      return res.status(201).json({
        success: true,
        sourcingMode,
        order,
        message: "Order placed successfully.",
      });
    } catch (err) {
      console.error("Retailer order create error:", err.message);
      // Fall through to in-memory fallback
    }
  }

  // In-memory fallback
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const random = Math.random().toString(36).slice(2, 8).toUpperCase();
  const fallbackOrder = {
    ...orderPayload,
    id: `KR-${dateStr}-${random}`,
    orderNumber: `KR-${dateStr}-${random}`,
    createdAt: new Date().toISOString(),
    _fallback: true,
  };
  FALLBACK_ORDERS.push(fallbackOrder);

  return res.status(201).json({
    success: true,
    sourcingMode,
    order: fallbackOrder,
    message: "Order placed successfully (offline mode).",
  });
});

// GET /api/retailer/orders
// List the authenticated retailer's orders.
router.get("/orders", async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    try {
      const orders = await Order.find({ buyerId: req.user._id || req.user.id })
        .sort({ createdAt: -1 })
        .limit(50);
      return res.json({ success: true, count: orders.length, orders });
    } catch (err) {
      console.error("Retailer order list error:", err.message);
    }
  }

  // Fallback
  const myOrders = FALLBACK_ORDERS.filter(
    (o) => String(o.buyerId) === String(req.user._id || req.user.id)
  );
  return res.json({ success: true, count: myOrders.length, orders: myOrders });
});

export default router;
