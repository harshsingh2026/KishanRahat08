import { Router } from "express";
import mongoose from "mongoose";
import Listing from "../models/Listing.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { searchDevListings, DEV_LISTINGS, createDevProduce } from "../models/DevProduceStore.js";
import { findDevUserById } from "../models/DevUserStore.js";

const router = Router();

// All listing routes require authentication.
router.use(authenticate);

function parseFloatStrict(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

// GET /api/listings/search
// Geospatial produce discovery with radius + quality + quantity-slab filters.
router.get("/search", authorize("wholesaler", "buyer", "retailer", "farmer", "logistics", "admin"), async (req, res) => {
  const lng = parseFloatStrict(req.query.lng) ?? 85.8245;
  const lat = parseFloatStrict(req.query.lat) ?? 20.2961;
  const radiusKm = parseFloatStrict(req.query.radiusKm) ?? 100;
  const minQty = parseFloatStrict(req.query.minQty);
  const maxQty = parseFloatStrict(req.query.maxQty);
  const crop = typeof req.query.crop === "string" && req.query.crop.trim()
    ? req.query.crop.trim()
    : "";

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

  let dbListings = [];
  if (mongoose.connection.readyState === 1) {
    try {
      const radiusRadians = radiusKm / 6378.1;
      // Attempt geospatial query first
      const geoFilters = {
        ...filters,
        location: {
          $geoWithin: {
            $centerSphere: [[lng, lat], radiusRadians],
          },
        },
      };

    let sort = { createdAt: -1 };
    const sortBy = req.query.sort || "distance";
    if (sortBy === "price_asc") sort = { price: 1 };
    else if (sortBy === "price_desc") sort = { price: -1 };

    dbListings = await Listing.find(geoFilters)
      .populate("sellerId", "name mobile location wholesalerProfile role")
      .sort(sort)
      .limit(100);

    // If no listings within strict radius, search without radius boundary
    if (!dbListings || dbListings.length === 0) {
      dbListings = await Listing.find(filters)
        .populate("sellerId", "name mobile location wholesalerProfile role")
        .sort(sort)
        .limit(100);
    }
  } catch (err) {
    console.error("Listings search DB error:", err.message);
    try {
      if (mongoose.connection.readyState === 1) {
        dbListings = await Listing.find(filters)
          .populate("sellerId", "name mobile location wholesalerProfile role")
          .sort({ createdAt: -1 })
          .limit(100);
      }
    } catch (_) {
      dbListings = [];
    }
  }
}

  let rawListings = (dbListings || []).map((doc) => {
    const item = doc.toJSON ? doc.toJSON() : { ...doc };
    const seller = doc.sellerId || {};
    return {
      ...item,
      seller,
      sellerName: seller.name || seller.wholesalerProfile?.businessName || (seller.role === "wholesaler" ? "Verified Wholesaler" : "Verified Farmer"),
      sellerMobile: seller.mobile || "",
      sellerRole: seller.role || "farmer",
      sellerId: seller._id ? String(seller._id) : item.sellerId,
      locationName: item.locationLabel || seller.location || "Nearby",
    };
  });

  if (rawListings.length === 0) {
    const devItems = searchDevListings(filters);
    rawListings = devItems.map((item) => {
      const seller = findDevUserById(item.sellerId) || {};
      return {
        ...item,
        seller,
        sellerName: seller.name || seller.wholesalerProfile?.businessName || (seller.role === "wholesaler" ? "Verified Wholesaler" : "Verified Farmer"),
        sellerMobile: seller.mobile || "",
        sellerRole: seller.role || "farmer",
        sellerId: String(item.sellerId),
        locationName: item.locationLabel || seller.location || "Nearby",
      };
    });
  }

  // Format real listings for Wholesaler and Retailer dashboards
  const results = rawListings.map((item) => {
    let distanceKm = 15;
    const coords = item.location?.coordinates;
    if (Array.isArray(coords) && coords.length === 2 && (coords[0] !== 0 || coords[1] !== 0)) {
      const dlng = ((coords[0] - lng) * Math.PI) / 180;
      const dlat = ((coords[1] - lat) * Math.PI) / 180;
      const a =
        Math.sin(dlat / 2) ** 2 +
        Math.cos((lat * Math.PI) / 180) *
          Math.cos((coords[1] * Math.PI) / 180) *
          Math.sin(dlng / 2) ** 2;
      distanceKm = Math.round(2 * 6378.1 * Math.asin(Math.sqrt(a)) * 10) / 10;
    }

    return {
      ...item,
      id: String(item._id || item.id),
      _id: String(item._id || item.id),
      farmerName: item.sellerName,
      locationLabel: item.locationName,
      distanceKm,
    };
  });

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

  const sortBy = req.query.sort || "distance";
  if (sortBy === "price_asc") deduplicatedResults.sort((a, b) => a.price - b.price);
  else if (sortBy === "price_desc") deduplicatedResults.sort((a, b) => b.price - a.price);
  else deduplicatedResults.sort((a, b) => a.distanceKm - b.distanceKm);

  return res.json({ success: true, count: deduplicatedResults.length, listings: deduplicatedResults });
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
