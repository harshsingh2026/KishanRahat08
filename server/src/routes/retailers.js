import { Router } from "express";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import Listing from "../models/Listing.js";
import Produce from "../models/Produce.js";
import Shipment from "../models/Shipment.js";
import User from "../models/User.js";
import { createDevOrder, findDevOrdersByBuyer, createDevShipment } from "../models/DevOrderStore.js";
import { authenticate, authorize } from "../middleware/auth.js";

import { convertToKg, convertUnit } from "../utils/units.js";
import { notifyNewOrder, notifyLogisticsAssigned } from "../services/notificationService.js";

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
// Connects to real MongoDB Listing, decreases inventory atomically, creates Order & Shipment.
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
  let realSellerId = body.sellerId || body.farmerId || null;
  let resolvedPickupAddress = pickupAddress || "";
  let primaryProduceId = null;
  let primaryListingId = null;
  let primaryFarmerId = body.farmerId || body.sellerId || null;
  const validatedItems = [];

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    if (item.sellerId) {
      realSellerId = item.sellerId;
      primaryFarmerId = item.sellerId;
    }
    const qty = Number(item.quantity);
    const price = Number(item.unitPrice ?? item.price ?? 0);

    if (!item.cropName || typeof item.cropName !== "string") {
      errors.push(`Item ${idx + 1}: cropName is required.`);
      continue;
    }
    const itemUnit = item.unit || "kg";
    const qtyInKg = convertToKg(qty, itemUnit);

    if (!Number.isFinite(qty) || qtyInKg < minQty || (sourcingMode === "CONSUMER" ? qtyInKg >= maxQty : qtyInKg > maxQty)) {
      errors.push(
        `Item ${idx + 1} (${item.cropName || "?"}): quantity must be ${sourcingMode === "CONSUMER" ? "1 to <10" : "10–100"} kg for ${sourcingMode} mode. Got ${qty} ${itemUnit} (${qtyInKg} kg).`
      );
      continue;
    }
    if (!Number.isFinite(price) || price < 0) {
      errors.push(`Item ${idx + 1}: unitPrice must be a non-negative number.`);
      continue;
    }

    let listing = null;
    let produce = null;
    if (mongoose.connection.readyState === 1) {
      if (item.listingId && mongoose.Types.ObjectId.isValid(item.listingId)) {
        listing = await Listing.findById(item.listingId).catch(() => null);
      }
      if (!listing && item.produceId && mongoose.Types.ObjectId.isValid(item.produceId)) {
        produce = await Produce.findById(item.produceId).catch(() => null);
      }
      if (!listing && !produce && item.cropName) {
        listing = await Listing.findOne({
          cropName: new RegExp(`^${item.cropName.trim()}$`, "i"),
          status: "available",
        }).catch(() => null);
      }
      if (listing && listing.produceId) {
        produce = await Produce.findById(listing.produceId).catch(() => null);
      }
    }

    const availableUnit = listing?.unit || produce?.unit || "kg";
    const availableRawQty = listing ? listing.quantity : (produce ? produce.quantity : null);
    const availableKg = availableRawQty !== null ? convertToKg(availableRawQty, availableUnit) : null;

    if (availableKg !== null && qtyInKg > availableKg) {
      errors.push(
        `Insufficient quantity for ${listing?.cropName || produce?.cropName || item.cropName}. Available: ${availableRawQty} ${availableUnit} (${availableKg} kg), requested: ${qty} ${itemUnit}.`
      );
      continue;
    }

    if (listing) {
      realSellerId = listing.sellerId;
      primaryListingId = listing._id;
      if (!resolvedPickupAddress && listing.locationLabel) {
        resolvedPickupAddress = listing.locationLabel;
      }
    }
    if (produce) {
      primaryProduceId = produce._id;
      primaryFarmerId = produce.farmerId;
    }
    if (listing && !primaryFarmerId && listing.sellerId) {
      primaryFarmerId = listing.sellerId;
    }

    const lineTotal = qty * price;
    subtotal += lineTotal;

    validatedItems.push({
      listingId: listing?._id || (item.listingId && mongoose.Types.ObjectId.isValid(item.listingId) ? new mongoose.Types.ObjectId(item.listingId) : undefined),
      produceId: produce?._id || (listing?.produceId) || (item.produceId && mongoose.Types.ObjectId.isValid(item.produceId) ? new mongoose.Types.ObjectId(item.produceId) : undefined),
      cropName: String(item.cropName || listing?.cropName || produce?.cropName || "").trim(),
      quantity: qty,
      unit: itemUnit,
      unitPrice: price,
      price: price,
      lineTotal,
      _listingDoc: listing,
      _produceDoc: produce,
    });
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  // Deduplication check: same buyer, seller, first crop item, and exact quantity within last 5 seconds (prevent rapid double-clicks)
  const firstCrop = String(validatedItems[0]?.cropName || "").trim().toLowerCase();
  const firstQty = Number(validatedItems[0]?.quantity) || 0;
  const fiveSecsAgo = new Date(Date.now() - 5000);
  let duplicateOrder = null;

  if (mongoose.connection.readyState === 1) {
    try {
      duplicateOrder = await Order.findOne({
        buyerId: req.user._id,
        "items.0.cropName": validatedItems[0]?.cropName,
        "items.0.quantity": firstQty,
        deliveryStatus: "CREATED",
        createdAt: { $gte: fiveSecsAgo },
      }).sort({ createdAt: -1 });
    } catch (_) {}
  }
  if (!duplicateOrder) {
    const recentDev = findDevOrdersByBuyer(req.user._id).find(
      (o) =>
        (o.deliveryStatus === "CREATED" || !o.deliveryStatus) &&
        String(o.items?.[0]?.cropName || "").trim().toLowerCase() === firstCrop &&
        Number(o.items?.[0]?.quantity) === firstQty &&
        new Date(o.createdAt || Date.now()) >= fiveSecsAgo
    );
    if (recentDev) duplicateOrder = recentDev;
  }

  if (duplicateOrder) {
    let existingShipment = null;
    if (mongoose.connection.readyState === 1) {
      existingShipment = await Shipment.findOne({ orderId: duplicateOrder._id });
    }
    return res.status(200).json({
      success: true,
      message: "Order already placed recently. Returning existing order.",
      isDuplicate: true,
      order: duplicateOrder,
      shipment: existingShipment,
    });
  }

  // Atomic Inventory Decrement in MongoDB with Rollback Safeguard
  if (mongoose.connection.readyState === 1) {
    const decrementedListings = [];
    const decrementedProduces = [];

    for (const it of validatedItems) {
      if (it._listingDoc) {
        const decQtyInListingUnit = convertUnit(it.quantity, it.unit, it._listingDoc.unit || "kg");
        const updatedListing = await Listing.findOneAndUpdate(
          { _id: it._listingDoc._id, quantity: { $gte: decQtyInListingUnit } },
          { $inc: { quantity: -decQtyInListingUnit } },
          { new: true }
        );
        if (!updatedListing) {
          for (const d of decrementedListings) {
            await Listing.updateOne({ _id: d.id }, { $inc: { quantity: d.qty }, status: "available" });
          }
          for (const d of decrementedProduces) {
            await Produce.updateOne({ _id: d.id }, { $inc: { quantity: d.qty }, status: "available" });
          }
          return res.status(400).json({
            error: "insufficient_quantity",
            message: `Insufficient quantity available for ${it.cropName}.`,
          });
        }
        decrementedListings.push({ id: updatedListing._id, qty: decQtyInListingUnit });
        if (updatedListing.quantity <= 0.0001) {
          await Listing.updateOne({ _id: updatedListing._id }, { quantity: 0, status: "sold" });
        }

        if (updatedListing.produceId) {
          const produceDoc = await Produce.findById(updatedListing.produceId);
          if (produceDoc) {
            const decQtyInProdUnit = convertUnit(it.quantity, it.unit, produceDoc.unit || "kg");
            const updatedProd = await Produce.findOneAndUpdate(
              { _id: updatedListing.produceId, quantity: { $gte: decQtyInProdUnit } },
              { $inc: { quantity: -decQtyInProdUnit } },
              { new: true }
            );
            if (updatedProd) {
              decrementedProduces.push({ id: updatedProd._id, qty: decQtyInProdUnit });
              if (updatedProd.quantity <= 0.0001) {
                await Produce.updateOne({ _id: updatedProd._id }, { quantity: 0, status: "sold" });
              }
            }
          }
        }
      } else if (it._produceDoc) {
        const decQtyInProdUnit = convertUnit(it.quantity, it.unit, it._produceDoc.unit || "kg");
        const updatedProd = await Produce.findOneAndUpdate(
          { _id: it._produceDoc._id, quantity: { $gte: decQtyInProdUnit } },
          { $inc: { quantity: -decQtyInProdUnit } },
          { new: true }
        );
        if (!updatedProd) {
          for (const d of decrementedListings) {
            await Listing.updateOne({ _id: d.id }, { $inc: { quantity: d.qty }, status: "available" });
          }
          for (const d of decrementedProduces) {
            await Produce.updateOne({ _id: d.id }, { $inc: { quantity: d.qty }, status: "available" });
          }
          return res.status(400).json({
            error: "insufficient_quantity",
            message: `Insufficient quantity available for ${it.cropName}.`,
          });
        }
        decrementedProduces.push({ id: updatedProd._id, qty: decQtyInProdUnit });
        if (updatedProd.quantity <= 0.0001) {
          await Produce.updateOne({ _id: updatedProd._id }, { quantity: 0, status: "sold" });
        }

        // Always keep corresponding marketplace Listing in sync
        const linkedListing = await Listing.findOne({ produceId: updatedProd._id });
        if (linkedListing) {
          const newListingQty = convertUnit(updatedProd.quantity, updatedProd.unit || "kg", linkedListing.unit || "kg");
          await Listing.updateOne(
            { _id: linkedListing._id },
            { quantity: newListingQty, status: updatedProd.quantity <= 0.0001 ? "sold" : updatedProd.status }
          );
        }
      }
    }
  }

  const cleanItems = validatedItems.map(({ _listingDoc, _produceDoc, ...rest }) => rest);
  const primaryItem = cleanItems[0] || {};

  try {
    const orderPayload = {
      buyerId: req.user._id,
      sellerId: realSellerId || primaryFarmerId || req.user._id,
      farmerId: primaryFarmerId || realSellerId || undefined,
      retailerId: req.user._id,
      produceId: primaryProduceId || undefined,
      listingId: primaryListingId || undefined,
      crop: primaryItem.cropName || "Produce",
      cropName: primaryItem.cropName || "Produce",
      quantity: primaryItem.quantity || cleanItems.reduce((acc, i) => acc + (Number(i.quantity) || 0), 0),
      unit: primaryItem.unit || "kg",
      price: primaryItem.unitPrice || primaryItem.price || 0,
      items: cleanItems,
      subtotal,
      totalAmount: subtotal,
      status: "confirmed",
      deliveryStatus: "CREATED",
      pickupAddress: resolvedPickupAddress || "Farmer Farm Gate",
      deliveryAddress: deliveryAddress || req.user.location || "Retailer Delivery Point",
      notes: `[${sourcingMode}] ${notes || ""}`.trim(),
      payment: { status: "unpaid", amount: subtotal, method: "cash" },
      statusLog: [{ status: "confirmed", deliveryStatus: "CREATED", note: `Order placed via ${sourcingMode} sourcing mode.` }],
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
    } else {
      createDevOrder({
        ...orderPayload,
        _id: order._id,
        id: order._id.toString(),
        orderNumber: order.orderNumber,
        createdAt: order.createdAt,
      });
    }

    // Auto-create linked Shipment for logistics (ensuring exactly ONE canonical shipment per order)
    let shipment = null;
    const trackingNumber = `SH-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const shipmentPayload = {
      orderId: order._id,
      orderNumber: order.orderNumber,
      trackingNumber,
      sellerId: order.sellerId,
      buyerId: order.buyerId,
      farmerId: order.farmerId || undefined,
      retailerId: order.retailerId || req.user._id,
      produceId: order.produceId || undefined,
      crop: order.crop || order.cropName || "Produce",
      cropName: order.cropName || order.crop || "Produce",
      quantity: order.quantity || 0,
      unit: order.unit || "kg",
      pickupAddress: order.pickupAddress || "Farmer Farm Gate",
      pickupLocation: order.pickupAddress || "Farmer Farm Gate",
      deliveryAddress: order.deliveryAddress || "Retailer Delivery Point",
      deliveryLocation: order.deliveryAddress || "Retailer Delivery Point",
      pickupCoordinates: order.pickupCoordinates || [0, 0],
      deliveryCoordinates: order.deliveryCoordinates?.coordinates || [0, 0],
      pickupOtp: order.pickupOtp?.code || "",
      deliveryOtp: order.deliveryOtp?.code || "",
      status: "assigned",
      deliveryStatus: "ASSIGNED",
      trackingEvents: [
        {
          type: "created",
          status: "assigned",
          note: `Logistics delivery task auto-created for Order ${order.orderNumber}.`,
          actor: "system",
          at: new Date(),
        },
      ],
    };

    if (mongoose.connection.readyState === 1 && order._id) {
      try {
        shipment = await Shipment.findOneAndUpdate(
          { orderId: order._id },
          { $setOnInsert: shipmentPayload },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      } catch (shipErr) {
        console.warn("Shipment DB upsert error:", shipErr.message);
        shipment = await Shipment.findOne({ orderId: order._id });
      }
    }

    if (!shipment) {
      shipment = createDevShipment({
        ...shipmentPayload,
        orderId: order._id ? order._id.toString() : order.id,
        id: order._id ? order._id.toString() : order.id,
        trackingNumber: `SH-${order.orderNumber}`,
        createdAt: new Date(),
      });
    }

    const targetSellerId = order.farmerId || order.sellerId || realSellerId;
    if (targetSellerId) {
      notifyNewOrder({
        sellerId: targetSellerId,
        buyerName: req.user.name || "Retailer Buyer",
        orderId: order._id ? order._id.toString() : order.id,
        orderNumber: order.orderNumber,
        cropName: order.cropName || order.crop || items[0]?.cropName || "Produce",
        quantity: order.quantity || items[0]?.quantity,
        unit: order.unit || items[0]?.unit || "kg",
        totalAmount: order.totalAmount || order.total,
      }).catch(() => {});

      notifyLogisticsAssigned({
        farmerId: targetSellerId,
        orderId: order.orderNumber || (order._id ? order._id.toString() : order.id),
        trackingNumber: shipment?.trackingNumber || "",
        pickupAddress: resolvedPickupAddress,
      }).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      sourcingMode,
      order: typeof order.toJSON === "function" ? order.toJSON() : order,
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
        const dbOrders = await Order.find({
          $or: [{ buyerId: req.user._id }, { retailerId: req.user._id }],
        })
          .sort({ createdAt: -1 })
          .populate("sellerId", "name mobile location")
          .populate("farmerId", "name mobile location")
          .populate("produceId")
          .populate("listingId")
          .lean();

        orders = (dbOrders || []).map((o) => ({
          ...o,
          id: o.orderNumber || String(o._id),
          orderId: o.orderNumber || String(o._id),
          deliveryStatus: o.deliveryStatus || "CREATED",
        }));
      } catch (_) {}
    }
    if (orders.length === 0) {
      orders = findDevOrdersByBuyer(req.user._id || req.user.id).map((o) => ({
        ...o,
        id: o.orderNumber || String(o.id || o._id),
        orderId: o.orderNumber || String(o.id || o._id),
        deliveryStatus: o.deliveryStatus || "CREATED",
      }));
    }
    return res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    console.error("Retailer order list error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch orders." });
  }
});

export default router;
