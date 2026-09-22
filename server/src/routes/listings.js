import { Router } from "express";
import mongoose from "mongoose";
import Listing from "../models/Listing.js";
import Produce from "../models/Produce.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { searchDevListings, DEV_PRODUCE, DEV_LISTINGS, createDevProduce } from "../models/DevProduceStore.js";
import { findDevUserById } from "../models/DevUserStore.js";
import { convertToKg, convertUnit, getBuyerMode, matchesBuyerMode } from "../utils/units.js";

const router = Router();

// All listing routes require authentication.
router.use(authenticate);

function parseFloatStrict(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

// GET /api/listings/search
// Geospatial produce discovery with radius + quality + quantity-slab + buyer mode filters.
router.get("/search", authorize("wholesaler", "buyer", "retailer", "farmer", "logistics", "admin"), async (req, res) => {
  const lng = parseFloatStrict(req.query.lng) ?? 85.8245;
  const lat = parseFloatStrict(req.query.lat) ?? 20.2961;
  const radiusKm = parseFloatStrict(req.query.radiusKm) ?? 100;
  const minQty = parseFloatStrict(req.query.minQty);
  const maxQty = parseFloatStrict(req.query.maxQty);
  const crop = typeof req.query.crop === "string" && req.query.crop.trim()
    ? req.query.crop.trim()
    : "";

  const requestedMode = req.query.mode || req.query.sourcingMode || req.query.buyerMode || "";

  const grades = []
    .concat(
      Array.isArray(req.query.grade) ? req.query.grade : req.query.grade ? [req.query.grade] : []
    )
    .filter((g) => typeof g === "string" && g.trim())
    .map((g) => g.trim());

  const filters = {
    status: "available",
    quantity: { $gt: 0 },
  };

  if (grades.length > 0) filters.qualityGrade = { $in: grades };
  if (minQty !== undefined || maxQty !== undefined) {
    filters.quantity = { ...filters.quantity };
    if (minQty !== undefined) filters.quantity.$gte = minQty;
    if (maxQty !== undefined) filters.quantity.$lte = maxQty;
  }
  if (crop) filters.cropName = { $regex: crop, $options: "i" };

  const itemMap = new Map();

  if (mongoose.connection.readyState === 1) {
    try {
      // 1. Fetch from Produce collection
      const mongoProduces = await Produce.find(filters)
        .populate("farmerId", "name mobile location role coordinates")
        .sort({ createdAt: -1 })
        .limit(100);

      for (const doc of mongoProduces) {
        const pId = String(doc._id || doc.id);
        const farmer = doc.farmerId && typeof doc.farmerId === "object" ? doc.farmerId : {};
        const fId = String(farmer._id || doc.farmerId || "");
        const price = Number(doc.expectedPrice ?? doc.price ?? 0);
        const rawQty = Number(doc.quantity) || 0;
        const rawUnit = doc.unit || "kg";
        const availableKg = convertToKg(rawQty, rawUnit);
        const buyerMode = getBuyerMode(rawQty, rawUnit);

        itemMap.set(pId, {
          id: pId,
          _id: pId,
          produceId: pId,
          farmerId: fId,
          sellerId: fId,
          userId: fId,
          cropName: doc.cropName || "Produce",
          crop: doc.cropName || "Produce",
          variety: doc.variety || "",
          quantity: rawQty,
          unit: rawUnit,
          availableKg,
          buyerMode,
          price,
          expectedPrice: price,
          qualityGrade: doc.qualityGrade || "B",
          quality: doc.qualityGrade || "B",
          location: doc.location || farmer.location || "Nearby",
          locationLabel: doc.location || farmer.location || "Nearby",
          locationName: doc.location || farmer.location || "Nearby",
          harvestDate: doc.harvestDate || null,
          status: doc.status || "available",
          availability: doc.status || "available",
          images: Array.isArray(doc.images) ? doc.images : [],
          media: Array.isArray(doc.images) ? doc.images : [],
          coverImage: Array.isArray(doc.images) && doc.images[0] ? doc.images[0] : "",
          videoUrl: doc.videoUrl || doc.cropVideoUrl || "",
          cropVideoUrl: doc.cropVideoUrl || doc.videoUrl || "",
          farmerName: farmer.name || "Verified Farmer",
          sellerName: farmer.name || "Verified Farmer",
          sellerMobile: farmer.mobile || "",
          sellerRole: farmer.role || "farmer",
          createdAt: doc.createdAt || new Date(),
          updatedAt: doc.updatedAt || new Date(),
          distanceKm: 15,
        });
      }

      // 2. Fetch from Listing collection
      const mongoListings = await Listing.find(filters)
        .populate("sellerId", "name mobile location wholesalerProfile role coordinates")
        .sort({ createdAt: -1 })
        .limit(100);

      for (const doc of mongoListings) {
        const lId = String(doc._id || doc.id);
        const pId = doc.produceId ? String(doc.produceId) : lId;
        const seller = doc.sellerId && typeof doc.sellerId === "object" ? doc.sellerId : {};
        const sId = String(seller._id || doc.sellerId || doc.farmerId || "");
        const price = Number(doc.price ?? doc.expectedPrice ?? 0);
        const rawQty = Number(doc.quantity) || 0;
        const rawUnit = doc.unit || "kg";
        const availableKg = convertToKg(rawQty, rawUnit);
        const buyerMode = getBuyerMode(rawQty, rawUnit);

        const existing = itemMap.get(pId);
        if (!existing) {
          itemMap.set(pId, {
            id: lId,
            _id: lId,
            listingId: lId,
            produceId: pId,
            farmerId: sId,
            sellerId: sId,
            userId: sId,
            cropName: doc.cropName || "Produce",
            crop: doc.cropName || "Produce",
            variety: doc.variety || "",
            quantity: rawQty,
            unit: rawUnit,
            availableKg,
            buyerMode,
            price,
            expectedPrice: price,
            qualityGrade: doc.qualityGrade || "B",
            quality: doc.qualityGrade || "B",
            location: doc.locationLabel || seller.location || "Nearby",
            locationLabel: doc.locationLabel || seller.location || "Nearby",
            locationName: doc.locationLabel || seller.location || "Nearby",
            harvestDate: doc.harvestDate || null,
            status: doc.status || "available",
            availability: doc.status || "available",
            images: Array.isArray(doc.media) ? doc.media : Array.isArray(doc.images) ? doc.images : [],
            media: Array.isArray(doc.media) ? doc.media : Array.isArray(doc.images) ? doc.images : [],
            coverImage: doc.coverImage || (Array.isArray(doc.media) && doc.media[0]) || "",
            videoUrl: doc.videoUrl || doc.cropVideoUrl || "",
            cropVideoUrl: doc.cropVideoUrl || doc.videoUrl || "",
            farmerName: seller.name || seller.wholesalerProfile?.businessName || (seller.role === "wholesaler" ? "Verified Wholesaler" : "Verified Farmer"),
            sellerName: seller.name || seller.wholesalerProfile?.businessName || (seller.role === "wholesaler" ? "Verified Wholesaler" : "Verified Farmer"),
            sellerMobile: seller.mobile || "",
            sellerRole: seller.role || "farmer",
            createdAt: doc.createdAt || new Date(),
            updatedAt: doc.updatedAt || new Date(),
            distanceKm: 15,
          });
        } else {
          existing.listingId = lId;
          if (doc.videoUrl || doc.cropVideoUrl) {
            existing.videoUrl = doc.videoUrl || doc.cropVideoUrl;
            existing.cropVideoUrl = doc.cropVideoUrl || doc.videoUrl;
          }
          const existingKg = convertToKg(existing.quantity, existing.unit);
          const currentKg = convertToKg(rawQty, rawUnit);
          const minKg = Math.min(existingKg, currentKg);
          existing.quantity = convertUnit(minKg, "kg", existing.unit);
          existing.availableKg = minKg;
          existing.buyerMode = getBuyerMode(existing.quantity, existing.unit);
          existing.status = (minKg <= 0.0001 || doc.status === "sold" || existing.status === "sold") ? "sold" : "available";
          existing.availability = existing.status;
        }
      }
    } catch (err) {
      console.error("Listings search DB error:", err.message);
    }
  }

  // 3. Fallback to DevProduceStore if empty
  if (itemMap.size === 0) {
    for (const item of DEV_PRODUCE.values()) {
      if (item.status && item.status !== "available") continue;
      if (item.quantity <= 0) continue;
      if (crop && !String(item.cropName || "").toLowerCase().includes(crop.toLowerCase())) continue;
      if (grades.length > 0 && !grades.includes(item.qualityGrade)) continue;

      const pId = String(item.id || item._id);
      const devUser = findDevUserById(item.farmerId) || {};
      const fId = String(devUser.id || item.farmerId || "");
      const price = Number(item.expectedPrice || item.price || 0);
      const rawQty = Number(item.quantity) || 0;
      const rawUnit = item.unit || "kg";
      const availableKg = convertToKg(rawQty, rawUnit);
      const buyerMode = getBuyerMode(rawQty, rawUnit);

      itemMap.set(pId, {
        id: pId,
        _id: pId,
        produceId: pId,
        farmerId: fId,
        sellerId: fId,
        userId: fId,
        cropName: item.cropName || "Produce",
        crop: item.cropName || "Produce",
        variety: item.variety || "",
        quantity: rawQty,
        unit: rawUnit,
        availableKg,
        buyerMode,
        price,
        expectedPrice: price,
        qualityGrade: item.qualityGrade || "B",
        quality: item.qualityGrade || "B",
        location: item.location || devUser.location || "Nearby",
        locationLabel: item.location || devUser.location || "Nearby",
        locationName: item.location || devUser.location || "Nearby",
        harvestDate: item.harvestDate || null,
        status: item.status || "available",
        availability: item.status || "available",
        images: Array.isArray(item.images) ? item.images : [],
        media: Array.isArray(item.images) ? item.images : [],
        coverImage: Array.isArray(item.images) && item.images[0] ? item.images[0] : "",
        videoUrl: item.videoUrl || item.cropVideoUrl || "",
        cropVideoUrl: item.cropVideoUrl || item.videoUrl || "",
        farmerName: devUser.name || "Verified Farmer",
        sellerName: devUser.name || "Verified Farmer",
        sellerMobile: devUser.mobile || "",
        sellerRole: devUser.role || "farmer",
        createdAt: item.createdAt || new Date(),
        updatedAt: item.updatedAt || new Date(),
        distanceKm: 15,
      });
    }
  }

  const results = Array.from(itemMap.values());

  // Deduplicate results by unique ID
  const seenListingIds = new Set();
  const deduplicatedResults = [];
  for (const item of results) {
    const key = String(item.id || item._id);
    if (!seenListingIds.has(key)) {
      seenListingIds.add(key);
      deduplicatedResults.push(item);
    }
  }

  // Filter according to Buyer Mode visibility rules:
  // Consumer: 1 <= qtyKg < 10
  // Kirana:   10 <= qtyKg <= 100
  // Bulk:     qtyKg > 100
  const finalFiltered = deduplicatedResults.filter((item) => {
    if (item.status && item.status !== "available") return false;
    if (Number(item.quantity) <= 0) return false;
    if (requestedMode && !matchesBuyerMode(item.quantity, item.unit, requestedMode)) {
      return false;
    }
    return true;
  });

  const sortBy = req.query.sort || "distance";
  if (sortBy === "price_asc") finalFiltered.sort((a, b) => a.price - b.price);
  else if (sortBy === "price_desc") finalFiltered.sort((a, b) => b.price - a.price);
  else finalFiltered.sort((a, b) => a.distanceKm - b.distanceKm);

  return res.json({ success: true, count: finalFiltered.length, listings: finalFiltered });
});

// POST /api/listings
// Allows Wholesalers (and Farmers) to list produce or inventory directly.
router.post("/", authorize("wholesaler", "farmer"), async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const errors = [];

  if (!body.cropName || typeof body.cropName !== "string" || !body.cropName.trim()) {
    errors.push("Crop name is required.");
  }
  const qty = Number(body.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    errors.push("Quantity must be a positive number.");
  }
  const price = Number(body.price ?? body.expectedPrice);
  if (!Number.isFinite(price) || price < 0) {
    errors.push("Price must be a non-negative number.");
  }
  const unit = body.unit || "kg";
  if (!["kg", "quintal", "tonne", "dozen", "piece", "litre"].includes(unit)) {
    errors.push("Unit is invalid.");
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  try {
    const userCoords = req.user.coordinates?.coordinates;
    const coords =
      Array.isArray(body.coordinates) && body.coordinates.length === 2
        ? body.coordinates
        : Array.isArray(userCoords) && userCoords.length === 2 && (userCoords[0] !== 0 || userCoords[1] !== 0)
        ? userCoords
        : [85.8245, 20.2961];

    const sellerId = req.user._id || req.user.id;
    let listing = null;

    if (mongoose.connection.readyState === 1) {
      try {
        listing = await Listing.create({
          sellerId,
          type: body.type || (req.user.role === "wholesaler" ? "produce" : "crop"),
          cropName: body.cropName.trim(),
          variety: body.variety ? body.variety.trim() : "",
          quantity: qty,
          unit,
          price,
          qualityGrade: body.qualityGrade || "A",
          location: { type: "Point", coordinates: coords },
          locationLabel: body.locationLabel || req.user.location || "",
          status: "available",
        });
      } catch (dbErr) {
        console.warn("MongoDB listing create error, using dev store:", dbErr.message);
      }
    }

    const devItem = createDevProduce({
      _id: listing?._id,
      farmerId: sellerId,
      cropName: body.cropName.trim(),
      variety: body.variety ? body.variety.trim() : "",
      quantity: qty,
      unit,
      expectedPrice: price,
      qualityGrade: body.qualityGrade || "A",
      location: body.locationLabel || req.user.location || "",
      coordinates: coords,
      status: "available",
    });

    return res.status(201).json({ success: true, listing: listing || devItem });
  } catch (err) {
    console.error("Create listing error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not create listing." });
  }
});

// GET /api/listings/mine
// Returns the authenticated seller's listings.
router.get("/mine", async (req, res) => {
  try {
    const sellerId = req.user._id || req.user.id;
    let listings = [];

    if (mongoose.connection.readyState === 1) {
      try {
        listings = await Listing.find({ sellerId }).sort({ createdAt: -1 });
      } catch (dbErr) {
        console.warn("MongoDB fetch my listings error, using dev store:", dbErr.message);
      }
    }

    if (!listings || listings.length === 0) {
      const devItems = [];
      for (const item of DEV_LISTINGS.values()) {
        if (String(item.sellerId) === String(sellerId)) {
          devItems.push(item);
        }
      }
      listings = devItems;
    }

    return res.json({ success: true, count: listings.length, listings });
  } catch (err) {
    console.error("Fetch my listings error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch your listings." });
  }
});

// DELETE /api/listings/:id
// Delete/withdraw a listing owned by the authenticated seller.
router.delete("/:id", async (req, res) => {
  try {
    const sellerId = req.user._id || req.user.id;
    let item = null;

    if (mongoose.connection.readyState === 1) {
      try {
        item = await Listing.findOneAndDelete({ _id: req.params.id, sellerId });
      } catch (dbErr) {
        console.warn("MongoDB delete listing error, using dev store:", dbErr.message);
      }
    }

    DEV_LISTINGS.delete(req.params.id);
    DEV_LISTINGS.delete(`produce_${req.params.id}`);

    return res.json({ success: true, message: "Listing deleted successfully.", listing: item });
  } catch (err) {
    console.error("Delete listing error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not delete listing." });
  }
});

export default router;
