import { Router } from "express";
import mongoose from "mongoose";
import Rfq, { slabRange } from "../models/Rfq.js";
import RfqOffer from "../models/RfqOffer.js";
import Contract from "../models/Contract.js";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createDevRfq,
  findDevRfqById,
  getDevRfqBuyerId,
  listDevRfqsByBuyer,
  listDevOffersByFarmer,
  listDevOffersByRfq,
  searchDevNearbyRfqs,
  findDevOfferById,
  findDevActiveOffer,
  createDevOffer,
  updateDevOfferStatus,
} from "../models/DevRfqStore.js";
import { dispatchNotification } from "../services/notificationService.js";

const router = Router();

// All RFQ routes require authentication.
router.use(authenticate);

function coordsValid(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((n) => typeof n === "number" && isFinite(n))
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// WHOLESALER ROUTES
// ─────────────────────────────────────────────────────────────────────────────

// POST /api/rfqs
// Broadcast a Reverse Demand RFQ.
router.post("/", authorize("wholesaler"), async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const errors = [];

  if (!body.cropName || typeof body.cropName !== "string" || !body.cropName.trim()) {
    errors.push("Crop name is required.");
  } else if (body.cropName.trim().length > 100) {
    errors.push("Crop name must be 100 characters or fewer.");
  }

  if (body.quantitySlab === undefined || body.quantitySlab === null) {
    errors.push("Quantity slab is required.");
  } else if (!["s_10_50", "s_50_100", "s_100_500", "s_500_plus"].includes(body.quantitySlab)) {
    errors.push("Quantity slab is invalid.");
  }

  if (typeof body.targetQuantity !== "number" || body.targetQuantity <= 0) {
    errors.push("Target quantity must be a positive number.");
  }

  if (!body.unit || !["kg", "quintal", "tonne"].includes(body.unit)) {
    errors.push("Unit must be one of: kg, quintal, tonne.");
  }

  if (typeof body.maxPricePerUnit !== "number" || body.maxPricePerUnit < 0) {
    errors.push("Maximum price must be a non-negative number.");
  }

  const qualityGrades =
    Array.isArray(body.qualityGrades) && body.qualityGrades.length > 0
      ? body.qualityGrades
      : ["A", "premium"];
  const validGrades = ["A", "B", "C", "premium"];
  if (!qualityGrades.every((g) => validGrades.includes(g))) {
    errors.push("Quality grades must be one of: A, B, C, premium.");
  }

  if (!Array.isArray(body.location) || !coordsValid(body.location)) {
    errors.push("Location must be [longitude, latitude].");
  }

  const radiusKm =
    typeof body.radiusKm === "number" &&
    Number.isFinite(body.radiusKm) &&
    body.radiusKm >= 1 &&
    body.radiusKm <= 500
      ? body.radiusKm
      : 50;

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const rfqData = {
    buyerId: req.user._id,
    cropName: body.cropName.trim(),
    variety: body.variety ? body.variety.trim() : "",
    qualityGrades,
    quantitySlab: body.quantitySlab,
    targetQuantity: body.targetQuantity,
    unit: body.unit,
    maxPricePerUnit: body.maxPricePerUnit,
    location: { type: "Point", coordinates: body.location },
    locationLabel: body.locationLabel ? body.locationLabel.trim() : "",
    radiusKm,
    description: body.description ? body.description.trim() : "",
    status: "open",
  };
  if (body.requiredDate) {
    const rd = new Date(body.requiredDate);
    if (!isNaN(rd.getTime())) rfqData.requiredDate = rd;
  }

  let createdRfq = null;
  const fiveSecsAgo = new Date(Date.now() - 5000);

  // Deduplication check: prevent rapid double-clicks on RFQ broadcast
  if (mongoose.connection.readyState === 1) {
    try {
      const existingRfq = await Rfq.findOne({
        buyerId: req.user._id,
        cropName: body.cropName.trim(),
        targetQuantity: body.targetQuantity,
        unit: body.unit,
        maxPricePerUnit: body.maxPricePerUnit,
        status: "open",
        createdAt: { $gte: fiveSecsAgo },
      }).sort({ createdAt: -1 });

      if (existingRfq) {
        createdRfq = existingRfq;
      } else {
        createdRfq = await Rfq.create(rfqData);
      }
    } catch (err) {
      console.error("Create RFQ error:", err.message);
      return res.status(500).json({
        error: "server_error",
        message: "Could not broadcast RFQ. Please try again later.",
      });
    }
  } else {
    const recentDev = listDevRfqsByBuyer(req.user._id).find(
      (r) =>
        r.status === "open" &&
        String(r.cropName || "").trim().toLowerCase() === body.cropName.trim().toLowerCase() &&
        Number(r.targetQuantity) === Number(body.targetQuantity) &&
        r.unit === body.unit &&
        Number(r.maxPricePerUnit) === Number(body.maxPricePerUnit) &&
        new Date(r.createdAt || Date.now()) >= fiveSecsAgo
    );
    if (recentDev) createdRfq = recentDev;
  }

  if (!createdRfq) {
    createdRfq = createDevRfq({ ...rfqData, buyerMobile: req.user.mobile });
  }

  const rId = String(createdRfq._id || createdRfq.id);
  const bId = String(createdRfq.buyerId || req.user._id);
  const responseRfq = {
    ...(createdRfq.toJSON ? createdRfq.toJSON() : createdRfq),
    id: rId,
    _id: rId,
    rfqId: rId,
    wholesalerId: bId,
    userId: bId,
    crop: createdRfq.cropName,
    cropName: createdRfq.cropName,
    quantity: createdRfq.targetQuantity,
    targetQuantity: createdRfq.targetQuantity,
    targetPrice: createdRfq.maxPricePerUnit,
    maxPricePerUnit: createdRfq.maxPricePerUnit,
    quality: createdRfq.qualityGrades,
    qualityGrades: createdRfq.qualityGrades,
    location: createdRfq.locationLabel || "",
    status: createdRfq.status || "open",
  };

  return res.status(201).json({ success: true, rfq: responseRfq });
});

// GET /api/rfqs
// List RFQs broadcast by the authenticated wholesaler (plus optional status).
router.get("/", authorize("wholesaler"), async (req, res) => {
  const filter = { buyerId: req.user._id };
  const status = req.query.status;
  if (status && ["open", "matched", "in_contract", "closed", "cancelled"].includes(status)) {
    filter.status = status;
  }
  let rfqs = [];
  if (mongoose.connection.readyState === 1) {
    try {
      rfqs = await Rfq.find(filter).sort({ createdAt: -1 });
    } catch (err) {
      console.error("List RFQ error:", err.message);
    }
  }
  if (!rfqs || rfqs.length === 0) {
    let devRfqs = listDevRfqsByBuyer(req.user._id);
    if (filter.status) devRfqs = devRfqs.filter((r) => r.status === filter.status);
    rfqs = devRfqs;
  }

  const formatted = (rfqs || []).map((r) => {
    const obj = r.toJSON ? r.toJSON() : { ...r };
    const rId = String(r._id || r.id);
    const bId = String(r.buyerId || req.user._id);
    return {
      ...obj,
      id: rId,
      _id: rId,
      rfqId: rId,
      wholesalerId: bId,
      userId: bId,
      crop: r.cropName,
      cropName: r.cropName,
      quantity: r.targetQuantity,
      targetQuantity: r.targetQuantity,
      targetPrice: r.maxPricePerUnit,
      maxPricePerUnit: r.maxPricePerUnit,
      quality: r.qualityGrades,
      qualityGrades: r.qualityGrades,
      location: r.locationLabel || "",
      status: r.status || "open",
    };
  });

  return res.json({ success: true, count: formatted.length, rfqs: formatted });
});

// GET /api/rfqs/slabs
// Expose quantity slab definitions (any authenticated user).
router.get("/slabs", (req, res) => {
  return res.json({
    success: true,
    slabs: ["s_10_50", "s_50_100", "s_100_500", "s_500_plus"].map((key) => {
      const [min, max] = slabRange(key);
      return { key, min, max };
    }),
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// FARMER ROUTES  (placed before :rfqId routes so /offers/mine isn't swallowed)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/rfqs/offers/mine
// Farmer lists all offers they have submitted.
router.get("/offers/mine", authorize("farmer"), async (req, res) => {
  let offers = [];
  if (mongoose.connection.readyState === 1) {
    try {
      offers = await RfqOffer.find({ farmerId: req.user._id })
        .sort({ createdAt: -1 })
        .populate("rfqId", "rfqNumber cropName targetQuantity unit maxPricePerUnit status")
        .populate("wholesalerId", "name mobile location");
    } catch (err) {
      console.error("List my offers error:", err.message);
    }
  }

  if (!offers || offers.length === 0) {
    offers = listDevOffersByFarmer(req.user._id);
  }

  const formatted = (offers || []).map((o) => {
    const obj = o.toJSON ? o.toJSON() : { ...o };
    const oId = String(o._id || o.id);
    const fId = String(o.farmerId?._id || o.farmerId || req.user._id);
    const wId = String(o.wholesalerId?._id || o.wholesalerId || "");
    const rId = String(o.rfqId?._id || o.rfqId || "");
    return {
      ...obj,
      id: oId,
      _id: oId,
      offerId: oId,
      rfqId: rId,
      farmerId: fId,
      wholesalerId: wId,
      userId: fId,
      crop: o.crop || obj.crop,
      price: o.offeredPricePerUnit ?? o.offeredPrice,
      offeredPrice: o.offeredPricePerUnit ?? o.offeredPrice,
      quantity: o.offeredQuantity,
      offeredQuantity: o.offeredQuantity,
      status: o.status || "pending",
    };
  });

  return res.json({ success: true, count: formatted.length, offers: formatted });
});

// GET /api/rfqs/nearby
// Farmer sees open RFQs within a geographic radius.
router.get("/nearby", authorize("farmer"), async (req, res) => {
  const user = req.user;
  let lng = req.query.lng !== undefined && req.query.lng !== "" ? Number(req.query.lng) : NaN;
  let lat = req.query.lat !== undefined && req.query.lat !== "" ? Number(req.query.lat) : NaN;

  if (!Number.isFinite(lng) || !Number.isFinite(lat) || (lng === 0 && lat === 0)) {
    const userCoords = user?.coordinates?.coordinates;
    if (Array.isArray(userCoords) && userCoords.length === 2 && (userCoords[0] !== 0 || userCoords[1] !== 0)) {
      lng = userCoords[0];
      lat = userCoords[1];
    } else {
      lng = 85.8245;
      lat = 20.2961;
    }
  }

  const radiusKm =
    typeof parseFloat(req.query.radiusKm) === "number" &&
    isFinite(Number(req.query.radiusKm)) &&
    Number(req.query.radiusKm) >= 1
      ? Number(req.query.radiusKm)
      : 100;
  const crop = typeof req.query.crop === "string" && req.query.crop.trim()
    ? req.query.crop.trim()
    : "";

  let rfqs = [];
  if (mongoose.connection.readyState === 1) {
    try {
      const radiusRadians = radiusKm / 6378.1;
      const filter = {
        status: "open",
        location: {
          $geoWithin: {
            $centerSphere: [[lng, lat], radiusRadians],
          },
        },
      };
      if (crop) filter.cropName = { $regex: crop, $options: "i" };

      rfqs = await Rfq.find(filter)
        .sort({ createdAt: -1 })
        .limit(50)
        .select("-__v");

      // Fallback without strict geo boundary if empty
      if (!rfqs || rfqs.length === 0) {
        const fallbackFilter = { status: "open" };
        if (crop) fallbackFilter.cropName = { $regex: crop, $options: "i" };
        rfqs = await Rfq.find(fallbackFilter).sort({ createdAt: -1 }).limit(50);
      }
    } catch (err) {
      console.error("Nearby RFQ error:", err.message);
    }
  }

  if (!rfqs || rfqs.length === 0) {
    rfqs = searchDevNearbyRfqs({ lng, lat, radiusKm, crop });
  }

  const results = (rfqs || []).map((rfq) => {
    const rlng = rfq.location?.coordinates?.[0] || 0;
    const rlat = rfq.location?.coordinates?.[1] || 0;
    const dlng = ((rlng - lng) * Math.PI) / 180;
    const dlat = ((rlat - lat) * Math.PI) / 180;
    const a =
      Math.sin(dlat / 2) ** 2 +
      Math.cos((lat * Math.PI) / 180) *
        Math.cos((rlat * Math.PI) / 180) *
        Math.sin(dlng / 2) ** 2;
    const dist = 2 * 6378.1 * Math.asin(Math.sqrt(a));
    const obj = rfq.toJSON ? rfq.toJSON() : { ...rfq };
    const rId = String(rfq._id || rfq.id);
    const bId = String(rfq.buyerId || "");
    return {
      ...obj,
      id: rId,
      _id: rId,
      rfqId: rId,
      wholesalerId: bId,
      userId: bId,
      crop: rfq.cropName,
      cropName: rfq.cropName,
      quantity: rfq.targetQuantity,
      targetQuantity: rfq.targetQuantity,
      targetPrice: rfq.maxPricePerUnit,
      maxPricePerUnit: rfq.maxPricePerUnit,
      quality: rfq.qualityGrades,
      qualityGrades: rfq.qualityGrades,
      location: rfq.locationLabel || "",
      locationLabel: rfq.locationLabel || "",
      status: rfq.status || "open",
      distanceKm: Math.round(dist * 10) / 10,
      remainingQuantity: Math.max(0, Number(rfq.targetQuantity) - Number(rfq.committedQuantity || 0)),
    };
  });

  results.sort((a, b) => a.distanceKm - b.distanceKm);
  return res.json({ success: true, count: results.length, rfqs: results });
});

// ─────────────────────────────────────────────────────────────────────────────
// WHOLESALER ROUTES (offers on own RFQs)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/rfqs/:rfqId/offers
// Wholesaler views offers on their own RFQ.
router.get("/:rfqId/offers", authorize("wholesaler"), async (req, res) => {
  const { rfqId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(rfqId)) {
    return res.status(400).json({ error: "validation", message: "Invalid RFQ ID." });
  }
  let offers = [];
  if (mongoose.connection.readyState === 1) {
    try {
      const rfq = await Rfq.findById(rfqId);
      if (!rfq) {
        return res.status(404).json({ error: "not_found", message: "RFQ not found." });
      }
      if (rfq.buyerId.toString() !== req.user._id.toString()) {
        return res.status(403).json({ error: "forbidden", message: "You can only view offers on your own RFQs." });
      }
      offers = await RfqOffer.find({ rfqId })
        .sort({ createdAt: -1 })
        .populate("farmerId", "name mobile location preferredLanguage");
    } catch (err) {
      console.error("List RFQ offers error:", err.message);
    }
  }

  if (!offers || offers.length === 0) {
    const rfq = findDevRfqById(rfqId);
    if (!rfq) return res.status(404).json({ error: "not_found", message: "RFQ not found." });
    if (getDevRfqBuyerId(rfq) !== String(req.user._id)) {
      return res.status(403).json({ error: "forbidden", message: "You can only view offers on your own RFQs." });
    }
    offers = listDevOffersByRfq(rfqId);
  }

  const formatted = (offers || []).map((o) => {
    const obj = o.toJSON ? o.toJSON() : { ...o };
    const oId = String(o._id || o.id);
    const fId = String(o.farmerId?._id || o.farmerId || "");
    const wId = String(o.wholesalerId?._id || o.wholesalerId || req.user._id);
    const rId = String(o.rfqId?._id || o.rfqId || rfqId);
    return {
      ...obj,
      id: oId,
      _id: oId,
      offerId: oId,
      rfqId: rId,
      farmerId: fId,
      wholesalerId: wId,
      userId: fId,
      crop: o.crop || obj.crop,
      price: o.offeredPricePerUnit ?? o.offeredPrice,
      offeredPrice: o.offeredPricePerUnit ?? o.offeredPrice,
      quantity: o.offeredQuantity,
      offeredQuantity: o.offeredQuantity,
      status: o.status || "pending",
      farmerName: o.farmerId?.name || "Farmer",
      farmerMobile: o.farmerId?.mobile || "",
      farmerLocation: o.farmerId?.location || "",
    };
  });

  return res.json({ success: true, count: formatted.length, offers: formatted });
});

// PATCH /api/rfqs/:rfqId/offers/:offerId
// Wholesaler accepts or rejects a farmer offer.
router.patch("/:rfqId/offers/:offerId", authorize("wholesaler"), async (req, res) => {
  const { rfqId, offerId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(rfqId) || !mongoose.Types.ObjectId.isValid(offerId)) {
    return res.status(400).json({ error: "validation", message: "Invalid IDs." });
  }
  const { status } = req.body || {};
  if (!["accepted", "rejected"].includes(status)) {
    return res.status(400).json({ error: "validation", message: "Status must be 'accepted' or 'rejected'." });
  }
  if (mongoose.connection.readyState === 1) {
    try {
      const rfq = await Rfq.findById(rfqId);
      if (!rfq) return res.status(404).json({ error: "not_found", message: "RFQ not found." });
      if (rfq.buyerId.toString() !== req.user._id.toString()) {
        return res.status(403).json({ error: "forbidden", message: "Access denied." });
      }
      const offer = await RfqOffer.findById(offerId);
      if (!offer || offer.rfqId.toString() !== rfqId) {
        return res.status(404).json({ error: "not_found", message: "Offer not found." });
      }

      // If already accepted and request is to accept, return existing contract without duplicating
      if (offer.status === "accepted" && status === "accepted") {
        let existingContract = await Contract.findOne({ rfqId: rfq._id, sellerId: offer.farmerId });
        return res.json({ success: true, offer, rfq, contract: existingContract, isDuplicate: true });
      }

      const previousStatus = offer.status;
      offer.status = status;
      await offer.save();

      let contract = null;
      if (status === "accepted" && previousStatus !== "accepted") {
        // Update RFQ committed quantity and match status atomically
        rfq.committedQuantity = (rfq.committedQuantity || 0) + Number(offer.offeredQuantity || 0);
        if (rfq.committedQuantity >= rfq.targetQuantity) {
          rfq.status = "matched";
        }
        await rfq.save();

        // Automatically create a Forward Contract between wholesaler and farmer
        try {
          const unitPrice = Number(offer.offeredPricePerUnit || offer.offeredPrice || 0);
          const qty = Number(offer.offeredQuantity || 0);
          const contractValue = qty * unitPrice;
          const escrowAdvance = Math.ceil((contractValue * 15) / 100);

          contract = await Contract.create({
            buyerId: rfq.buyerId,
            sellerId: offer.farmerId,
            rfqId: rfq._id,
            cropName: offer.crop || rfq.cropName,
            qualityGrade: offer.qualityGrade || "A",
            quantity: qty,
            unit: offer.unit || rfq.unit || "kg",
            unitPrice,
            contractValue,
            escrowPercent: 15,
            escrowAdvance,
            expectedDeliveryStart: offer.deliveryDate || new Date(),
            expectedDeliveryEnd: offer.deliveryDate
              ? new Date(new Date(offer.deliveryDate).getTime() + 7 * 86400000)
              : new Date(Date.now() + 7 * 86400000),
            notes: `Created from accepted RFQ offer (${rfq.rfqNumber || rfq._id}). ${offer.message || ""}`.trim(),
            status: "active",
          });
        } catch (cErr) {
          console.warn("Could not auto-create contract for accepted RFQ offer:", cErr.message);
        }
      }

      if (offer.farmerId) {
        const isAccepted = status === "accepted";
        dispatchNotification({
          recipientUserId: String(offer.farmerId),
          userRole: "farmer",
          type: isAccepted ? "contract" : "rfq",
          title: isAccepted ? "RFQ Offer Accepted" : "RFQ Offer Rejected",
          message: isAccepted
            ? `Wholesaler accepted your offer for ${offer.offeredQuantity} ${offer.unit || "kg"} ${rfq.cropName}. Forward contract created.`
            : `Your offer for RFQ ${rfq.cropName} was not accepted by the buyer.`,
          icon: isAccepted ? "📝" : "📋",
          targetFeature: isAccepted ? "contracts" : "requirements",
          referenceId: rfqId,
          relatedOrderId: contract ? String(contract.contractNumber || contract._id) : "",
          priority: isAccepted ? "high" : "normal",
        }).catch(() => {});
      }

      return res.json({ success: true, offer, rfq, contract });
    } catch (err) {
      console.error("Update offer error:", err.message);
      return res.status(500).json({ error: "server_error", message: "Could not update offer." });
    }
  }

  const rfq = findDevRfqById(rfqId);
  if (!rfq) return res.status(404).json({ error: "not_found", message: "RFQ not found." });
  if (getDevRfqBuyerId(rfq) !== String(req.user._id)) {
    return res.status(403).json({ error: "forbidden", message: "Access denied." });
  }
  const target = findDevOfferById(offerId);
  if (!target || String(target.rfqId) !== rfqId) {
    return res.status(404).json({ error: "not_found", message: "Offer not found." });
  }
  const updated = updateDevOfferStatus(offerId, status);
  if (!updated) return res.status(404).json({ error: "not_found", message: "Offer not found." });

  if (target.farmerId) {
    const isAccepted = status === "accepted";
    dispatchNotification({
      recipientUserId: String(target.farmerId),
      userRole: "farmer",
      type: isAccepted ? "contract" : "rfq",
      title: isAccepted ? "RFQ Offer Accepted" : "RFQ Offer Rejected",
      message: isAccepted
        ? `Wholesaler accepted your offer for ${target.offeredQuantity} ${target.unit || "kg"} ${rfq.cropName}.`
        : `Your offer for RFQ ${rfq.cropName} was not accepted by the buyer.`,
      icon: isAccepted ? "📝" : "📋",
      targetFeature: isAccepted ? "contracts" : "requirements",
      referenceId: rfqId,
      priority: isAccepted ? "high" : "normal",
    }).catch(() => {});
  }

  return res.json({ success: true, offer: updated.offer, rfq: updated.rfq, contract: null });
});

// POST /api/rfqs/:rfqId/offers
// Farmer submits an offer on an open RFQ.
router.post("/:rfqId/offers", authorize("farmer"), async (req, res) => {
  const { rfqId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(rfqId)) {
    return res.status(400).json({ error: "validation", message: "Invalid RFQ ID." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const errors = [];

  const rawPrice = body.offeredPrice !== undefined && body.offeredPrice !== null ? body.offeredPrice : body.offeredPricePerUnit;
  const price = Number(rawPrice);
  if (!Number.isFinite(price) || price <= 0) {
    errors.push("Offered price must be a positive number greater than 0.");
  }

  const qty = Number(body.offeredQuantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    errors.push("Offered quantity must be a positive number greater than 0.");
  }

  if (body.unit && !["kg", "quintal", "tonne"].includes(body.unit)) {
    errors.push("Unit must be one of: kg, quintal, tonne.");
  }
  if (body.qualityGrade && !["A", "B", "C", "premium"].includes(body.qualityGrade)) {
    errors.push("Quality grade must be one of: A, B, C, premium.");
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  let rfq = null;
  let devRfq = null;
  if (mongoose.connection.readyState === 1) {
    try {
      rfq = await Rfq.findById(rfqId);
    } catch (err) {
      console.error("Create RFQ offer error:", err.message);
      rfq = null;
    }
  }
  if (!rfq) devRfq = findDevRfqById(rfqId);
  if (!rfq && !devRfq) {
    return res.status(404).json({ error: "not_found", message: "RFQ not found." });
  }

  const sourceRfq = rfq || devRfq;
  if (sourceRfq.status !== "open") {
    return res.status(400).json({ error: "closed", message: "This RFQ is no longer open for offers." });
  }

  // Offered quantity must not exceed remaining quantity
  const remainingQty = Math.max(0, Number(sourceRfq.targetQuantity) - Number(sourceRfq.committedQuantity || 0));
  if (qty > remainingQty) {
    return res.status(400).json({
      error: "validation",
      message: `Offered quantity (${qty} ${body.unit || sourceRfq.unit}) cannot exceed the RFQ remaining quantity (${remainingQty} ${sourceRfq.unit}).`,
    });
  }

  if (!devRfq) {
    // Check if farmer already has a pending or accepted offer on this RFQ
    const existing = await RfqOffer.findOne({
      rfqId,
      farmerId: req.user._id,
      status: { $in: ["pending", "accepted"] },
    }).catch(() => null);
    if (existing) {
      return res.status(409).json({
        error: "duplicate",
        message: "You already have an active offer on this RFQ.",
      });
    }
  } else if (findDevActiveOffer(rfqId, req.user._id)) {
    return res.status(409).json({
      error: "duplicate",
      message: "You already have an active offer on this RFQ.",
    });
  }

  const messageText = body.message !== undefined ? body.message : (body.notes || "");
  const offerData = {
    rfqId: rfq ? rfq._id : devRfq.id,
    farmerId: req.user._id,
    wholesalerId: rfq ? rfq.buyerId : getDevRfqBuyerId(devRfq),
    crop: sourceRfq.cropName,
    offeredPrice: price,
    offeredPricePerUnit: price,
    offeredQuantity: qty,
    unit: body.unit || sourceRfq.unit,
    qualityGrade: body.qualityGrade || (Array.isArray(sourceRfq.qualityGrades) && sourceRfq.qualityGrades[0]) || "A",
    message: String(messageText).trim().substring(0, 1000),
    notes: String(messageText).trim().substring(0, 1000),
    status: "pending",
  };
  if (body.deliveryDate) {
    const dd = new Date(body.deliveryDate);
    if (!isNaN(dd.getTime())) offerData.deliveryDate = dd;
  }

  if (mongoose.connection.readyState === 1 && rfq) {
    try {
      const offer = await RfqOffer.create(offerData);
      return res.status(201).json({ success: true, offer });
    } catch (err) {
      console.error("Create RFQ offer error:", err.message);
      return res.status(500).json({ error: "server_error", message: "Could not submit offer." });
    }
  }

  const devOffer = createDevOffer({
    ...offerData,
    rfqId: String(offerData.rfqId),
    farmerId: String(req.user._id),
    wholesalerId: String(offerData.wholesalerId || ""),
  });
  return res.status(201).json({ success: true, offer: devOffer });
});

// DELETE /api/rfqs/:rfqId/offers/:offerId
// Farmer withdraws their pending offer.
router.delete("/:rfqId/offers/:offerId", authorize("farmer"), async (req, res) => {
  const { rfqId, offerId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(rfqId) || !mongoose.Types.ObjectId.isValid(offerId)) {
    return res.status(400).json({ error: "validation", message: "Invalid IDs." });
  }
  if (mongoose.connection.readyState === 1) {
    try {
      const offer = await RfqOffer.findById(offerId);
      if (!offer || offer.rfqId.toString() !== rfqId || offer.farmerId.toString() !== req.user._id.toString()) {
        return res.status(404).json({ error: "not_found", message: "Offer not found." });
      }
      if (offer.status !== "pending") {
        return res.status(400).json({ error: "cannot_withdraw", message: "Only pending offers can be withdrawn." });
      }
      offer.status = "withdrawn";
      await offer.save();
      return res.json({ success: true, offer });
    } catch (err) {
      console.error("Withdraw offer error:", err.message);
      return res.status(500).json({ error: "server_error", message: "Could not withdraw offer." });
    }
  }

  const offer = findDevOfferById(offerId);
  if (!offer || String(offer.rfqId) !== rfqId || String(offer.farmerId) !== String(req.user._id)) {
    return res.status(404).json({ error: "not_found", message: "Offer not found." });
  }
  if (offer.status !== "pending") {
    return res.status(400).json({ error: "cannot_withdraw", message: "Only pending offers can be withdrawn." });
  }
  updateDevOfferStatus(offerId, "withdrawn");
  return res.json({ success: true, offer });
});

export default router;
