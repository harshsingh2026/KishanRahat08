import { Router } from "express";
import Listing from "../models/Listing.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

// All listing-discovery routes require an authenticated buyer/wholesaler/retailer.
router.use(authenticate, authorize("wholesaler", "buyer", "retailer", "farmer"));

function parseFloatStrict(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

const DEMO_LISTINGS = [
  {
    _id: "lst_101",
    cropName: "Tomato",
    variety: "Hybrid Red",
    quantity: 1500,
    unit: "kg",
    price: 18,
    qualityGrade: "A",
    farmerName: "Ramakant Pradhan",
    locationName: "Cuttack, Odisha (14 km away)",
    distanceKm: 14,
    coordinates: [85.88, 20.46],
    status: "available",
  },
  {
    _id: "lst_102",
    cropName: "Wheat",
    variety: "Sharbati Gold",
    quantity: 5000,
    unit: "kg",
    price: 26,
    qualityGrade: "premium",
    farmerName: "Bhabani Das",
    locationName: "Khurda, Odisha (28 km away)",
    distanceKm: 28,
    coordinates: [85.62, 20.18],
    status: "available",
  },
  {
    _id: "lst_103",
    cropName: "Onion",
    variety: "Nasik Red",
    quantity: 3000,
    unit: "kg",
    price: 32,
    qualityGrade: "B",
    farmerName: "Gopal Charan",
    locationName: "Puri, Odisha (42 km away)",
    distanceKm: 42,
    coordinates: [85.83, 19.81],
    status: "available",
  },
  {
    _id: "lst_104",
    cropName: "Potato",
    variety: "Jyoti Large",
    quantity: 8000,
    unit: "kg",
    price: 15,
    qualityGrade: "A",
    farmerName: "Satyabrata Jena",
    locationName: "Jajpur, Odisha (75 km away)",
    distanceKm: 75,
    coordinates: [86.33, 20.85],
    status: "available",
  },
  {
    _id: "lst_105",
    cropName: "Mango",
    variety: "Alphonso / Amrapali",
    quantity: 800,
    unit: "kg",
    price: 85,
    qualityGrade: "premium",
    farmerName: "Dharmendra Sahoo",
    locationName: "Dhenkanal, Odisha (62 km away)",
    distanceKm: 62,
    coordinates: [85.60, 20.66],
    status: "available",
  },
];

// GET /api/listings/search
// Geospatial produce discovery with radius + quality + quantity-slab filters.
router.get("/search", async (req, res) => {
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

  let dbListings = [];
  try {
    const radiusRadians = radiusKm / 6378.1;
    const filters = {
      status: "available",
      location: {
        $geoWithin: {
          $centerSphere: [[lng, lat], radiusRadians],
        },
      },
    };

    if (grades.length > 0) filters.qualityGrade = { $in: grades };
    if (minQty !== undefined || maxQty !== undefined) {
      filters.quantity = {};
      if (minQty !== undefined) filters.quantity.$gte = minQty;
      if (maxQty !== undefined) filters.quantity.$lte = maxQty;
    }
    if (crop) filters.cropName = { $regex: crop, $options: "i" };

    let sort = { createdAt: -1 };
    const sortBy = req.query.sort || "distance";
    if (sortBy === "price_asc") sort = { price: 1 };
    else if (sortBy === "price_desc") sort = { price: -1 };

    dbListings = await Listing.find(filters).sort(sort).limit(100).catch(() => []);
  } catch (err) {
    dbListings = [];
  }

  // Filter fallback demo listings if DB returned empty
  let results = dbListings;
  if (!results || results.length === 0) {
    results = DEMO_LISTINGS.filter((item) => {
      if (item.distanceKm > radiusKm) return false;
      if (crop && !item.cropName.toLowerCase().includes(crop.toLowerCase())) return false;
      if (grades.length > 0 && !grades.includes(item.qualityGrade)) return false;
      if (minQty !== undefined && item.quantity < minQty) return false;
      if (maxQty !== undefined && item.quantity > maxQty) return false;
      return true;
    });

    const sortBy = req.query.sort || "distance";
    if (sortBy === "price_asc") results.sort((a, b) => a.price - b.price);
    else if (sortBy === "price_desc") results.sort((a, b) => b.price - a.price);
    else results.sort((a, b) => a.distanceKm - b.distanceKm);
  }

  return res.json({ success: true, count: results.length, listings: results });
});

export default router;
