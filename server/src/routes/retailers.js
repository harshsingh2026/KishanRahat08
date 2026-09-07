import { Router } from "express";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import Listing from "../models/Listing.js";
import Shipment from "../models/Shipment.js";
import { createDevOrder, findDevOrdersByBuyer } from "../models/DevOrderStore.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

// All retailer routes require an authenticated retailer.
router.use(authenticate, authorize("retailer"));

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
// Connects to real MongoDB Listing, decreases inventory, creates Order & Shipment.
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
  let realSellerId = null;
  let resolvedPickupAddress = pickupAddress || "";
  const validatedItems = [];

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const qty = Number(item.quantity);
    const price = Number(item.unitPrice);

    if (!item.cropName || typeof item.cropName !== "string") {
      errors.push(`Item ${idx + 1}: cropName is required.`);
      continue;
    }
    if (!Number.isFinite(qty) || qty < minQty || qty > maxQty) {
      errors.push(
        `Item ${idx + 1} (${item.cropName || "?"}): quantity must be ${minQty}–${maxQty} kg for ${sourcingMode} mode. Got ${qty}.`
      );
      continue;
    }
    if (!Number.isFinite(price) || price < 0) {
      errors.push(`Item ${idx + 1}: unitPrice must be a non-negative number.`);
      continue;
    }

    let listing = null;
    if (mongoose.connection.readyState === 1) {
      if (item.listingId && mongoose.Types.ObjectId.isValid(item.listingId)) {
        listing = await Listing.findById(item.listingId).catch(() => null);
      }
      if (!listing && item.cropName) {
        listing = await Listing.findOne({
          cropName: new RegExp(`^${item.cropName.trim()}$`, "i"),
          status: "available",
        }).catch(() => null);
      }
    }

    if (listing) {
      if (listing.quantity < qty) {
        errors.push(
          `Insufficient quantity for ${listing.cropName}. Available: ${listing.quantity} ${listing.unit}, requested: ${qty}.`
        );
        continue;
      }
      realSellerId = listing.sellerId;
      if (!resolvedPickupAddress && listing.locationLabel) {
        resolvedPickupAddress = listing.locationLabel;
      }

      // Decrement inventory in Listing
      listing.quantity = Math.max(0, listing.quantity - qty);
      if (listing.quantity === 0) {
        listing.status = "sold";
      }
      await listing.save();

      // Decrement inventory in Produce if linked
      if (listing.produceId) {
        try {
          const prod = await Produce.findById(listing.produceId);
          if (prod) {
            prod.quantity = Math.max(0, prod.quantity - qty);
            if (prod.quantity === 0) prod.status = "sold";
            await prod.save();
          }
        } catch (_) {}
      }
    }

    const lineTotal = qty * price;
    subtotal += lineTotal;

    validatedItems.push({
      listingId: listing?._id || (mongoose.Types.ObjectId.isValid(item.listingId) ? new mongoose.Types.ObjectId(item.listingId) : new mongoose.Types.ObjectId()),
      cropName: String(item.cropName || "").trim(),
      quantity: qty,
      unit: item.unit || "kg",
      unitPrice: price,
      lineTotal,
    });
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  try {
    const orderPayload = {
      buyerId: req.user._id,
      sellerId: realSellerId || req.user._id,
      items: validatedItems,
      subtotal,
      totalAmount: subtotal,
      status: "confirmed",
      pickupAddress: resolvedPickupAddress || "Farmer Farm Gate",
      deliveryAddress: deliveryAddress || req.user.location || "Retailer Delivery Point",
      notes: `[${sourcingMode}] ${notes || ""}`.trim(),
      payment: { status: "unpaid", amount: subtotal, method: "cash" },
      statusLog: [{ status: "confirmed", note: `Order placed via ${sourcingMode} sourcing mode.` }],
    };

    let order = null;
    if (mongoose.connection.readyState === 1) {
      try {
        order = await Order.create(orderPayload);
      } catch (dbErr) {
        console.warn("MongoDB Order.create fallback:", dbErr.message);
      }
    }

    if (!order) {
      order = createDevOrder(orderPayload);
    }

    // Auto-create linked Shipment for logistics (guarding against duplicates)
    try {
      if (mongoose.connection.readyState === 1) {
        const existingShipment = await Shipment.findOne({ orderId: order._id });
        if (!existingShipment) {
          await Shipment.create({
            orderId: order._id,
            sellerId: order.sellerId,
            buyerId: order.buyerId,
            pickupAddress: order.pickupAddress,
            deliveryAddress: order.deliveryAddress,
            pickupCoordinates: order.pickupCoordinates || [0, 0],
            deliveryCoordinates: order.deliveryCoordinates?.coordinates || [0, 0],
            status: "assigned",
            trackingEvents: [
              {
                type: "created",
                status: "assigned",
                note: `Logistics delivery task auto-created for Order ${order.orderNumber}.`,
                actor: "system",
              },
            ],
          });
        }
      }
    } catch (shipErr) {
      console.warn("Could not auto-create shipment for order:", shipErr.message);
    }

    return res.status(201).json({
      success: true,
      sourcingMode,
      order,
      message: "Order placed successfully.",
    });
  } catch (err) {
    console.error("Retailer order create error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not create order. Please try again." });
  }
});

// GET /api/retailer/orders
// List the authenticated retailer's real orders.
router.get("/orders", async (req, res) => {
  try {
    let orders = [];
    if (mongoose.connection.readyState === 1) {
      try {
        orders = await Order.find({ buyerId: req.user._id })
          .sort({ createdAt: -1 })
          .populate("sellerId", "name mobile location")
          .lean();
      } catch (_) {}
    }
    if (orders.length === 0) {
      orders = findDevOrdersByBuyer(req.user._id || req.user.id);
    }
    return res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    console.error("Retailer order list error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch orders." });
  }
});

export default router;
