import { Router } from "express";
import mongoose from "mongoose";
import Cluster from "../models/Cluster.js";
import Listing from "../models/Listing.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

router.use(authenticate, authorize("wholesaler"));

const VALID_UNITS = ["kg", "quintal", "tonne", "dozen", "piece", "litre"];
const VALID_GRADES = ["A", "B", "C", "premium"];

function parseFloatStrict(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

// POST /api/clusters
// Create a cluster purchase from multiple farmer listings.
// Body: { cropName, items: [{ listingId, quantity, unitPrice }], deliveryAddress?, deliveryCoordinates?, preferredDeliveryDate?, notes? }
router.post("/", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const errors = [];

  if (!body.cropName || typeof body.cropName !== "string" || !body.cropName.trim()) {
    errors.push("Crop name is required.");
  } else if (body.cropName.trim().length > 100) {
    errors.push("Crop name must be 100 characters or fewer.");
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    errors.push("At least one farmer listing must be selected.");
  } else {
    const seenListings = new Set();
    body.items.forEach((item, idx) => {
      if (!item.listingId || typeof item.listingId !== "string") {
        errors.push(`Item ${idx + 1}: listingId is required.`);
      } else if (seenListings.has(item.listingId)) {
        errors.push(`Item ${idx + 1}: duplicate listingId.`);
      } else {
        seenListings.add(item.listingId);
      }

      const qty = parseFloatStrict(item.quantity);
      if (qty === undefined || qty <= 0) {
        errors.push(`Item ${idx + 1}: quantity must be a positive number.`);
      }

      const price = parseFloatStrict(item.unitPrice);
      if (price === undefined || price < 0) {
        errors.push(`Item ${idx + 1}: unit price must be a non-negative number.`);
      }

      if (!item.unit || !VALID_UNITS.includes(item.unit)) {
        errors.push(`Item ${idx + 1}: unit must be one of: ${VALID_UNITS.join(", ")}.`);
      }
    });
  }

  if (body.preferredDeliveryDate) {
    const d = new Date(body.preferredDeliveryDate);
    if (isNaN(d.getTime())) {
      errors.push("Preferred delivery date is invalid.");
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  try {
    const listingIds = body.items.map((i) => i.listingId);
    const listings = await Listing.find({ _id: { $in: listingIds }, status: "available" });

    if (listings.length !== listingIds.length) {
      return res.status(400).json({
        error: "validation",
        message: "One or more selected listings are not available.",
      });
    }

    const items = body.items.map((item) => {
      const listing = listings.find((l) => l._id.toString() === item.listingId);
      const quantity = parseFloatStrict(item.quantity);
      const unitPrice = parseFloatStrict(item.unitPrice);
      const unit = item.unit || listing.unit;

      if (quantity > listing.quantity) {
        throw new Error(
          `Quantity for listing ${listing._id} (${quantity} ${unit}) exceeds available quantity (${listing.quantity} ${unit}).`
        );
      }

      return {
        listingId: listing._id,
        produceId: listing.produceId,
        farmerId: listing.sellerId,
        cropName: listing.cropName,
        variety: listing.variety || "",
        quantity,
        unit,
        unitPrice,
        lineTotal: quantity * unitPrice,
        qualityGrade: listing.qualityGrade || "B",
      };
    });

    const totalQuantity = items.reduce((sum, i) => sum + i.quantity, 0);
    const totalValue = items.reduce((sum, i) => sum + i.lineTotal, 0);
    const unit = items[0]?.unit || "kg";

    const cluster = await Cluster.create({
      wholesalerId: req.user._id,
      cropName: body.cropName.trim(),
      items,
      totalQuantity,
      unit,
      totalValue,
      currency: "INR",
      status: "draft",
      deliveryAddress: body.deliveryAddress?.trim() || "",
      deliveryCoordinates: body.deliveryCoordinates || { type: "Point", coordinates: [0, 0] },
      preferredDeliveryDate: body.preferredDeliveryDate ? new Date(body.preferredDeliveryDate) : null,
      notes: body.notes?.trim() || "",
      payment: { escrowPercent: 15 },
    });

    return res.status(201).json({ success: true, cluster });
  } catch (err) {
    console.error("Create cluster error:", err.message);
    if (err.message.includes("exceeds available")) {
      return res.status(400).json({ error: "validation", message: err.message });
    }
    return res.status(500).json({
      error: "server_error",
      message: "Could not create cluster purchase. Please try again later.",
    });
  }
});

// GET /api/clusters
// List cluster purchases created by the authenticated wholesaler.
router.get("/", async (req, res) => {
  const filter = { wholesalerId: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  if (mongoose.connection.readyState !== 1) {
    return res.json({ success: true, count: 0, clusters: [] });
  }
  try {
    const clusters = await Cluster.find(filter).sort({ createdAt: -1 });
    return res.json({ success: true, count: clusters.length, clusters });
  } catch (err) {
    console.error("List clusters error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch clusters. Please try again later.",
    });
  }
});

// GET /api/clusters/:id
// Fetch a single cluster by id.
router.get("/:id", async (req, res) => {
  try {
    const cluster = await Cluster.findOne({ _id: req.params.id, wholesalerId: req.user._id });
    if (!cluster) {
      return res.status(404).json({ error: "not_found", message: "Cluster not found." });
    }
    return res.json({ success: true, cluster });
  } catch (err) {
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch cluster. Please try again later.",
    });
  }
});

// PATCH /api/clusters/:id/status
// Advance cluster status.
router.patch("/:id/status", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (!body.status || !CLUSTER_STATUSES.includes(body.status)) {
    return res.status(400).json({
      error: "validation",
      message: `Invalid status. Allowed: ${CLUSTER_STATUSES.join(", ")}`,
    });
  }
  try {
    const cluster = await Cluster.findOne({ _id: req.params.id, wholesalerId: req.user._id });
    if (!cluster) {
      return res.status(404).json({ error: "not_found", message: "Cluster not found." });
    }
    cluster.status = body.status;
    cluster.statusLog.push({ status: body.status, note: body.note || "", at: new Date() });
    if (body.status === "confirmed") {
      cluster.payment.status = "escrow_held";
      cluster.payment.paidAt = new Date();
    }
    await cluster.save();
    return res.json({ success: true, cluster });
  } catch (err) {
    console.error("Update cluster status error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not update cluster. Please try again later.",
    });
  }
});

export default router;