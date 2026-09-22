import { Router } from "express";
import mongoose from "mongoose";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import multer from "multer";
import User from "../models/User.js";
import Produce from "../models/Produce.js";
import Listing from "../models/Listing.js";
import Contract from "../models/Contract.js";
import InspectionBooking from "../models/InspectionBooking.js";
import { authenticate, authorize } from "../middleware/auth.js";
import FarmExpense, { EXPENSE_CATEGORIES } from "../models/FarmExpense.js";
import {
  createDevProduce,
  findDevProduceByFarmer,
  findDevProduceById,
  updateDevProduce,
  deleteDevProduce,
} from "../models/DevProduceStore.js";
import {
  createDevExpense,
  findDevExpensesByFarmer,
  findDevExpenseById,
  updateDevExpense,
  deleteDevExpense,
  updateDevCropTarget,
  getDevCropTarget,
} from "../models/DevFarmExpenseStore.js";
import {
  findDevContractsBySeller,
  findDevContractById,
} from "../models/DevContractStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, "../../uploads/videos");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname).toLowerCase() || ".mp4";
    const safeExt = [".mp4", ".webm", ".ogg", ".mov", ".m4v"].includes(ext) ? ext : ".mp4";
    cb(null, `crop_vid_${uniqueSuffix}${safeExt}`);
  },
});

const videoUpload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024 }, // 30 MB max
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      "video/mp4",
      "video/webm",
      "video/ogg",
      "video/quicktime",
      "video/x-m4v",
    ];
    if (allowedMimes.includes((file.mimetype || "").toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error("Invalid file type. Only MP4, WebM, and Ogg video files are allowed."));
    }
  },
});

const router = Router();

// All /api/farmer routes require an authenticated farmer.
router.use(authenticate, authorize("farmer"));

// Map of profile fields a farmer may update. Only these keys are accepted;
// anything else (role, passwordHash, businessName, vehicleNumber, ...) is
// rejected so security fields can never be changed through this endpoint.
const EDITABLE_FIELDS = {
  name: "name",
  mobile: "mobile",
  location: "location",
  preferredLanguage: "preferredLanguage",
};

const EDITABLE_KEYS = Object.keys(EDITABLE_FIELDS);

// Basic Indian mobile validation: 10 digits, optional leading country code.
function isValidMobile(value) {
  const cleaned = String(value).replace(/[^0-9]/g, "");
  return cleaned.length === 10 || (cleaned.length === 12 && cleaned.startsWith("91"));
}

function normalizeMobile(value) {
  const cleaned = String(value).replace(/[^0-9]/g, "");
  return cleaned.length === 12 && cleaned.startsWith("91") ? cleaned.slice(2) : cleaned;
}

// GET /api/farmer
// Returns the authenticated farmer's dashboard info (safe fields only).
router.get("/", (req, res) => {
  res.json({
    success: true,
    role: "farmer",
    user: req.user.toSafeJSON(),
  });
});

// GET /api/farmer/profile
// Returns the authenticated farmer's profile with safe fields only.
// `toSafeJSON()` guarantees passwordHash is never exposed.
router.get("/profile", (req, res) => {
  res.json({
    success: true,
    role: "farmer",
    user: req.user.toSafeJSON(),
  });
});

// PATCH /api/farmer/profile
// Updates editable profile fields for the authenticated farmer. Returns the
// updated safe user object. Never exposes or alters passwordHash/role.
router.patch("/profile", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};

  // Reject any field that is not explicitly editable. This blocks attempts
  // to change role, passwordHash, or any other security-sensitive field.
  const requestedKeys = Object.keys(body);
  for (const key of requestedKeys) {
    if (!EDITABLE_KEYS.includes(key)) {
      return res.status(400).json({
        error: "invalid_field",
        message: `Field is not editable: ${key}`,
      });
    }
  }

  if (requestedKeys.length === 0) {
    return res.status(400).json({
      error: "validation",
      message: "Nothing to update.",
    });
  }

  // Validate provided fields.
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({
        error: "validation",
        message: "Name must be between 2 and 100 characters.",
      });
    }
    req.user.name = name;
  }

  if (body.location !== undefined) {
    req.user.location = String(body.location).trim().slice(0, 200);
  }

  if (body.preferredLanguage !== undefined) {
    const lang = String(body.preferredLanguage).trim().toLowerCase();
    if (["en", "hi", "or", "mr"].includes(lang)) {
      req.user.preferredLanguage = lang;
    }
  }

  if (body.mobile !== undefined) {
    const raw = String(body.mobile).trim();
    if (!isValidMobile(raw)) {
      return res.status(400).json({
        error: "validation",
        message: "Please enter a valid 10-digit mobile number.",
      });
    }
    const newMobile = normalizeMobile(raw);

    // Ensure the new mobile is not already used by another user.
    if (newMobile !== req.user.mobile) {
      const exists = await User.findOne({
        mobile: newMobile,
        _id: { $ne: req.user._id },
      }).catch(() => null);
      if (exists) {
        return res.status(409).json({
          error: "mobile_in_use",
          message: "An account with this mobile number already exists.",
        });
      }
    }
    req.user.mobile = newMobile;
  }

  try {
    // Mongoose document – persist to DB. DevUser in-memory objects have no
    // .save() method; the mutations are already applied by reference.
    if (typeof req.user.save === "function") {
      await req.user.save();
    }
    return res.json({
      success: true,
      role: "farmer",
      user: req.user.toSafeJSON(),
    });
  } catch (err) {
    // Surface mongoose duplicate-key errors reliably (e.g. a race where two
    // updates to the same mobile happen at once).
    if (err && err.code === 11000) {
      return res.status(409).json({
        error: "mobile_in_use",
        message: "An account with this mobile number already exists.",
      });
    }
    console.error("Profile update error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not update your profile. Please try again later.",
    });
  }
});

// ─── Video Upload ────────────────────────────────────────────────────────────

// POST /api/farmer/upload-video
// Handles short crop video file uploads (max 30MB, MP4/WebM/Ogg/MOV)
router.post("/upload-video", (req, res) => {
  videoUpload.single("video")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          error: "file_too_large",
          message: "Video file size exceeds the 30MB limit.",
        });
      }
      return res.status(400).json({
        error: "upload_error",
        message: err.message || "Failed to upload video.",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        error: "no_file",
        message: "No video file was uploaded.",
      });
    }

    const videoUrl = `/uploads/videos/${req.file.filename}`;
    return res.status(200).json({
      success: true,
      videoUrl,
      cropVideoUrl: videoUrl,
      filename: req.file.filename,
      size: req.file.size,
      mimetype: req.file.mimetype,
    });
  });
});

// ─── Produce ────────────────────────────────────────────────────────────────

const UNITS = ["kg", "quintal", "tonne", "dozen", "piece", "litre"];
const GRADES = ["A", "B", "C", "premium", "Grade A", "Grade B", "Grade C", "Premium", "grade A", "grade B", "grade C"];

// POST /api/farmer/produce
// Creates a new produce listing. The farmerId is always taken from the JWT,
// never from the request body.
router.post("/produce", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};

  const errors = [];

  if (!body.cropName || typeof body.cropName !== "string" || !body.cropName.trim()) {
    errors.push("Crop name is required.");
  } else if (body.cropName.trim().length > 100) {
    errors.push("Crop name must be 100 characters or fewer.");
  }

  if (body.variety !== undefined) {
    if (typeof body.variety !== "string") {
      errors.push("Variety must be a string.");
    } else if (body.variety.trim().length > 100) {
      errors.push("Variety must be 100 characters or fewer.");
    }
  }

  if (body.quantity === undefined || body.quantity === null) {
    errors.push("Quantity is required.");
  } else if (typeof body.quantity !== "number" || body.quantity <= 0) {
    errors.push("Quantity must be a positive number.");
  }

  if (!body.unit || typeof body.unit !== "string") {
    errors.push("Unit is required.");
  } else if (!UNITS.includes(body.unit)) {
    errors.push(`Unit must be one of: ${UNITS.join(", ")}`);
  }

  if (body.expectedPrice === undefined || body.expectedPrice === null) {
    errors.push("Expected price is required.");
  } else if (typeof body.expectedPrice !== "number" || body.expectedPrice < 0) {
    errors.push("Expected price must be a non-negative number.");
  }

  if (body.qualityGrade !== undefined) {
    if (typeof body.qualityGrade !== "string") {
      errors.push("Quality grade must be a string.");
    } else if (!GRADES.includes(body.qualityGrade)) {
      errors.push(`Quality grade must be one of: ${GRADES.join(", ")}`);
    }
  }

  if (body.harvestDate !== undefined && body.harvestDate !== null && body.harvestDate !== "") {
    const date = new Date(body.harvestDate);
    if (isNaN(date.getTime())) {
      errors.push("Harvest date must be a valid date.");
    }
  }

  if (body.availability !== undefined) {
    if (typeof body.availability !== "string") {
      errors.push("Availability must be a string.");
    } else if (!["Ready to Sell", "Coming Soon"].includes(body.availability)) {
      errors.push("Availability must be either 'Ready to Sell' or 'Coming Soon'.");
    }
  }

  if (body.additionalNotes !== undefined && body.additionalNotes !== null) {
    if (typeof body.additionalNotes !== "string") {
      errors.push("Additional notes must be a string.");
    } else if (body.additionalNotes.trim().length > 500) {
      errors.push("Additional notes must be 500 characters or fewer.");
    }
  }

  if (body.location !== undefined) {
    if (typeof body.location !== "string") {
      errors.push("Location must be a string.");
    } else if (body.location.trim().length > 200) {
      errors.push("Location must be 200 characters or fewer.");
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  try {
    const images = Array.isArray(body.images) ? body.images.filter((img) => typeof img === "string") : [];

    let parsedSlotDate = new Date();
    if (body.slotDate) {
      const sd = new Date(body.slotDate);
      if (!isNaN(sd.getTime())) {
        parsedSlotDate = sd;
      }
    }

    const slotBooking = {
      slotDate: parsedSlotDate,
      slotTime: body.slotTime || "Morning (08:00 - 12:00)",
      slotType: body.slotType || "Logistics Pickup",
      slotStatus: "booked",
    };

    let parsedHarvestDate = null;
    if (body.harvestDate && body.harvestDate !== "") {
      const hd = new Date(body.harvestDate);
      if (!isNaN(hd.getTime())) {
        parsedHarvestDate = hd;
      }
    }

    const availability = body.availability === "Coming Soon" ? "Coming Soon" : "Ready to Sell";
    const additionalNotes = String(body.additionalNotes || body.notes || "").trim().slice(0, 500);

    let coords = [85.8245, 20.2961];
    let latitude = null;
    let longitude = null;
    let locationAccuracy = null;
    let locationSource = "manual";

    // Validate and capture explicit GPS / coordinates if provided
    if (body.latitude !== undefined && body.latitude !== null && body.longitude !== undefined && body.longitude !== null) {
      const lat = Number(body.latitude);
      const lng = Number(body.longitude);
      if (isNaN(lat) || lat < -90 || lat > 90 || isNaN(lng) || lng < -180 || lng > 180) {
        return res.status(400).json({ error: "validation", message: "Invalid coordinates. Latitude must be -90 to 90, Longitude -180 to 180." });
      }
      latitude = lat;
      longitude = lng;
      coords = [lng, lat];
      locationSource = body.locationSource || "gps";
      if (body.locationAccuracy !== undefined) {
        locationAccuracy = Number(body.locationAccuracy) || null;
      }
    } else if (Array.isArray(body.coordinates) && body.coordinates.length === 2) {
      const lng = Number(body.coordinates[0]);
      const lat = Number(body.coordinates[1]);
      if (isNaN(lat) || lat < -90 || lat > 90 || isNaN(lng) || lng < -180 || lng > 180) {
        return res.status(400).json({ error: "validation", message: "Invalid coordinates array. Must be [longitude, latitude] within valid ranges." });
      }
      latitude = lat;
      longitude = lng;
      coords = [lng, lat];
      locationSource = body.locationSource || "gps";
    } else {
      const userCoords = req.user.coordinates?.coordinates || req.user.coordinates;
      if (Array.isArray(userCoords) && userCoords.length === 2) {
        const lng = Number(userCoords[0]);
        const lat = Number(userCoords[1]);
        if (Number.isFinite(lng) && Number.isFinite(lat) && lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90) {
          coords = [lng, lat];
        }
      }
    }

    const farmerId = req.user._id || req.user.id;
    const cropNameClean = body.cropName.trim();
    const fiveSecsAgo = new Date(Date.now() - 5000);

    // Deduplication check: prevent rapid double-clicks for identical produce listings
    if (mongoose.connection.readyState === 1) {
      try {
        const existingRecent = await Produce.findOne({
          farmerId,
          cropName: new RegExp(`^${cropNameClean}$`, "i"),
          quantity: body.quantity,
          unit: body.unit,
          expectedPrice: body.expectedPrice,
          createdAt: { $gte: fiveSecsAgo },
        }).sort({ createdAt: -1 });

        if (existingRecent) {
          const existingListing = await Listing.findOne({ produceId: existingRecent._id });
          return res.status(200).json({
            success: true,
            produce: existingRecent,
            listing: existingListing || undefined,
            isDuplicate: true,
            message: "Produce listing already submitted recently.",
          });
        }
      } catch (_) {}
    } else {
      const recentDev = findDevProduceByFarmer(farmerId).find(
        (p) =>
          String(p.cropName || "").trim().toLowerCase() === cropNameClean.toLowerCase() &&
          Number(p.quantity) === Number(body.quantity) &&
          p.unit === body.unit &&
          Number(p.expectedPrice) === Number(body.expectedPrice) &&
          new Date(p.createdAt || Date.now()) >= fiveSecsAgo
      );
      if (recentDev) {
        return res.status(200).json({
          success: true,
          produce: recentDev,
          isDuplicate: true,
          message: "Produce listing already submitted recently.",
        });
      }
    }

    let produce = null;
    let listing = null;

    let farmerDeclaredGrade = String(body.farmerDeclaredGrade || body.qualityGrade || "Grade A").trim();
    const qualityGrade = farmerDeclaredGrade;
    let aiQualityGrade = String(body.aiQualityGrade || body.aiAssessment?.grade || "Not Inspected").trim();
    if (!aiQualityGrade || aiQualityGrade === "") aiQualityGrade = "Not Inspected";

    let aiAssessment = body.aiAssessment || null;
    if (aiAssessment && typeof aiAssessment === "object") {
      const rawG = aiAssessment.grade ? String(aiAssessment.grade).trim() : "";
      const cleanG = rawG.toUpperCase().replace(/^GRADE\s*/, "");
      if (cleanG) {
        aiQualityGrade = cleanG === "REJECTED" ? "REJECTED" : cleanG === "PREMIUM" ? "Premium" : `Grade ${cleanG}`;
        aiAssessment.grade = aiQualityGrade;
        const cleanFarmer = farmerDeclaredGrade.toUpperCase().replace(/^GRADE\s*/, "");
        aiAssessment.status = (cleanFarmer === cleanG) ? "Verified" : "Mismatch";
      } else {
        aiAssessment.status = "Not Inspected";
      }
    }

    if (mongoose.connection.readyState === 1) {
      try {
        produce = await Produce.create({
          farmerId,
          cropName: cropNameClean,
          variety: body.variety ? body.variety.trim() : "",
          quantity: body.quantity,
          unit: body.unit,
          expectedPrice: body.expectedPrice,
          qualityGrade,
          farmerDeclaredGrade,
          aiQualityGrade,
          aiAssessment,
          harvestDate: parsedHarvestDate,
          availability,
          additionalNotes,
          location: body.location ? body.location.trim() : "",
          locationName: body.location ? body.location.trim() : "",
          latitude,
          longitude,
          locationCoordinates: {
            latitude,
            longitude,
            accuracy: locationAccuracy,
            source: locationSource,
          },
          coordinates: coords,
          locationSource,
          images,
          videoUrl: body.videoUrl || body.cropVideoUrl || "",
          cropVideoUrl: body.cropVideoUrl || body.videoUrl || "",
          slotBooking,
        });

        // Auto-create/sync corresponding marketplace Listing in MongoDB
        try {
          const listingData = {
            sellerId: farmerId,
            produceId: produce._id,
            type: "crop",
            cropName: produce.cropName,
            variety: produce.variety || "",
            quantity: produce.quantity,
            unit: produce.unit,
            price: produce.expectedPrice,
            qualityGrade: produce.qualityGrade || "B",
            farmerDeclaredGrade: produce.farmerDeclaredGrade || produce.qualityGrade || "B",
            aiQualityGrade: produce.aiQualityGrade || "Not Inspected",
            aiAssessment: produce.aiAssessment || null,
            harvestDate: parsedHarvestDate,
            description: additionalNotes,
            location: { type: "Point", coordinates: coords },
            locationLabel: produce.location || req.user.location || "",
            latitude,
            longitude,
            locationSource,
            media: images,
            videoUrl: produce.videoUrl || body.videoUrl || body.cropVideoUrl || "",
            cropVideoUrl: produce.cropVideoUrl || body.cropVideoUrl || body.videoUrl || "",
            coverImage: images[0] || "",
            status: produce.status || "available",
          };

          listing = await Listing.findOneAndUpdate(
            { produceId: produce._id },
            { $set: listingData },
            { upsert: true, new: true, setDefaultsOnInsert: true }
          );
        } catch (listingErr) {
          console.warn("Could not sync marketplace listing for produce in MongoDB:", listingErr.message);
        }
      } catch (dbErr) {
        console.warn("MongoDB produce create error, falling back to DevProduceStore:", dbErr.message);
      }
    }

    // Always sync to DevProduceStore
    const devItem = createDevProduce({
      _id: produce?._id,
      farmerId,
      cropName: body.cropName.trim(),
      variety: body.variety ? body.variety.trim() : "",
      quantity: body.quantity,
      unit: body.unit,
      expectedPrice: body.expectedPrice,
      qualityGrade,
      farmerDeclaredGrade,
      aiQualityGrade,
      aiAssessment,
      harvestDate: parsedHarvestDate,
      availability,
      additionalNotes,
      location: body.location ? body.location.trim() : req.user.location || "",
      locationName: body.location ? body.location.trim() : req.user.location || "",
      latitude,
      longitude,
      locationAccuracy,
      locationSource,
      coordinates: coords,
      images,
      videoUrl: body.videoUrl || body.cropVideoUrl || "",
      cropVideoUrl: body.cropVideoUrl || body.videoUrl || "",
      slotBooking,
      status: "available",
    });

    return res.status(201).json({ success: true, produce: produce || devItem, listing: listing || undefined });
  } catch (err) {
    console.error("Create produce error:", err.message);
    if (err.name === "ValidationError") {
      const messages = Object.values(err.errors || {}).map((e) => e.message).join(" ");
      return res.status(400).json({ error: "validation", message: messages || err.message });
    }
    return res.status(500).json({
      error: "server_error",
      message: err.message || "Could not create produce listing. Please try again later.",
    });
  }
});

// GET /api/farmer/produce
// Returns all produce listings for the logged-in farmer.
router.get("/produce", async (req, res) => {
  try {
    const farmerId = req.user._id || req.user.id;
    let produce = [];

    if (mongoose.connection.readyState === 1) {
      try {
        produce = await Produce.find({ farmerId }).sort({ createdAt: -1 });
      } catch (dbErr) {
        console.warn("MongoDB produce fetch error, using dev store:", dbErr.message);
      }
    }

    if (!produce || produce.length === 0) {
      produce = findDevProduceByFarmer(farmerId);
    }

    return res.json({ success: true, count: produce.length, produce });
  } catch (err) {
    console.error("List produce error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch produce listings. Please try again later.",
    });
  }
});

// DELETE /api/farmer/produce/:id
// Deletes a produce listing owned by the logged-in farmer.
router.delete("/produce/:id", async (req, res) => {
  try {
    const farmerId = req.user._id || req.user.id;
    let item = null;

    if (mongoose.connection.readyState === 1) {
      try {
        item = await Produce.findOneAndDelete({
          _id: req.params.id,
          farmerId,
        });
        if (item) {
          try {
            await Listing.findOneAndDelete({ produceId: item._id });
          } catch (_) {}
        }
      } catch (dbErr) {
        console.warn("MongoDB produce delete error, using dev store:", dbErr.message);
      }
    }

    const devDeleted = deleteDevProduce(req.params.id, farmerId);
    item = item || devDeleted;

    if (!item) {
      return res.status(404).json({ error: "not_found", message: "Produce listing not found or not owned by you." });
    }

    return res.json({ success: true, message: "Produce listing deleted successfully.", produce: item });
  } catch (err) {
    console.error("Delete produce error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not delete produce listing." });
  }
});

// PATCH /api/farmer/produce/:id
// Updates a produce listing owned by the logged-in farmer.
router.patch("/produce/:id", async (req, res) => {
  try {
    const farmerId = req.user._id || req.user.id;
    const { expectedPrice, quantity, status, variety, location } = req.body || {};
    const updates = {};
    const listingUpdates = {};

    if (expectedPrice !== undefined && typeof expectedPrice === "number" && expectedPrice >= 0) {
      updates.expectedPrice = expectedPrice;
      listingUpdates.price = expectedPrice;
    }
    if (quantity !== undefined && typeof quantity === "number" && quantity >= 0) {
      updates.quantity = quantity;
      listingUpdates.quantity = quantity;
      if (quantity === 0 && !status) {
        updates.status = "sold";
        listingUpdates.status = "sold";
      }
    }
    if (status && ["available", "reserved", "sold", "expired"].includes(status)) {
      updates.status = status;
      listingUpdates.status = status;
    }
    if (variety !== undefined && typeof variety === "string") {
      updates.variety = variety.trim();
      listingUpdates.variety = variety.trim();
    }
    if (location !== undefined && typeof location === "string") {
      updates.location = location.trim();
      updates.locationName = location.trim();
      listingUpdates.locationLabel = location.trim();
    }
    if (req.body.latitude !== undefined && req.body.longitude !== undefined) {
      const lat = Number(req.body.latitude);
      const lng = Number(req.body.longitude);
      if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        updates.latitude = lat;
        updates.longitude = lng;
        updates.coordinates = [lng, lat];
        updates.locationSource = req.body.locationSource || "gps";
        listingUpdates.latitude = lat;
        listingUpdates.longitude = lng;
        listingUpdates.location = { type: "Point", coordinates: [lng, lat] };
        listingUpdates.locationSource = updates.locationSource;
      }
    }
    if (req.body.videoUrl !== undefined) {
      updates.videoUrl = req.body.videoUrl;
      updates.cropVideoUrl = req.body.videoUrl;
      listingUpdates.videoUrl = req.body.videoUrl;
      listingUpdates.cropVideoUrl = req.body.videoUrl;
    }
    if (req.body.cropVideoUrl !== undefined) {
      updates.videoUrl = req.body.cropVideoUrl;
      updates.cropVideoUrl = req.body.cropVideoUrl;
      listingUpdates.videoUrl = req.body.cropVideoUrl;
      listingUpdates.cropVideoUrl = req.body.cropVideoUrl;
    }

    if (req.body.farmerDeclaredGrade !== undefined) {
      const g = String(req.body.farmerDeclaredGrade).trim();
      updates.farmerDeclaredGrade = g;
      updates.qualityGrade = g;
      listingUpdates.farmerDeclaredGrade = g;
      listingUpdates.qualityGrade = g;
    }
    if (req.body.qualityGrade !== undefined && req.body.farmerDeclaredGrade === undefined) {
      const g = String(req.body.qualityGrade).trim();
      updates.farmerDeclaredGrade = g;
      updates.qualityGrade = g;
      listingUpdates.farmerDeclaredGrade = g;
      listingUpdates.qualityGrade = g;
    }
    if (req.body.aiQualityGrade !== undefined) {
      updates.aiQualityGrade = req.body.aiQualityGrade;
      listingUpdates.aiQualityGrade = req.body.aiQualityGrade;
    }
    if (req.body.aiAssessment !== undefined) {
      updates.aiAssessment = req.body.aiAssessment;
      listingUpdates.aiAssessment = req.body.aiAssessment;
    }

    let item = null;
    if (mongoose.connection.readyState === 1) {
      try {
        item = await Produce.findOneAndUpdate(
          { _id: req.params.id, farmerId },
          { $set: updates },
          { new: true, runValidators: true }
        );
        if (item && Object.keys(listingUpdates).length > 0) {
          try {
            await Listing.findOneAndUpdate(
              { produceId: item._id },
              { $set: listingUpdates }
            );
          } catch (_) {}
        }
      } catch (dbErr) {
        console.warn("MongoDB produce update error, using dev store:", dbErr.message);
      }
    }

    const devUpdated = updateDevProduce(req.params.id, farmerId, updates);
    item = item || devUpdated;

    if (!item) {
      return res.status(404).json({ error: "not_found", message: "Produce listing not found or not owned by you." });
    }

    return res.json({ success: true, message: "Produce listing updated.", produce: item });
  } catch (err) {
    console.error("Update produce error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not update produce listing." });
  }
});

// POST /api/farmer/produce/:id/ai-assessment
// Attaches an AI quality assessment to an existing produce listing without overwriting farmerDeclaredGrade
router.post("/produce/:id/ai-assessment", async (req, res) => {
  try {
    const farmerId = req.user._id || req.user.id;
    const { grade, analysis, visibleDefects, freshnessAssessment, confidence } = req.body || {};

    let aiGrade = String(grade || "").trim();
    const cleanAi = aiGrade.toUpperCase().replace(/^GRADE\s*/, "");
    if (!["A", "B", "C", "PREMIUM", "REJECTED"].includes(cleanAi)) {
      return res.status(400).json({ error: "invalid_grade", message: "Invalid AI quality grade." });
    }
    aiGrade = cleanAi === "REJECTED" ? "REJECTED" : cleanAi === "PREMIUM" ? "Premium" : `Grade ${cleanAi}`;

    // Find produce first to compare with farmerDeclaredGrade
    let produce = null;
    if (mongoose.connection.readyState === 1) {
      produce = await Produce.findOne({ _id: req.params.id, farmerId });
    } else {
      produce = findDevProduceById(req.params.id);
    }

    if (!produce) {
      return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
    }

    const cleanFarmerGrade = String(produce.farmerDeclaredGrade || produce.qualityGrade || "B").trim().toUpperCase().replace(/^GRADE\s*/, "");
    const status = (cleanFarmerGrade === cleanAi) ? "Verified" : "Mismatch";

    const aiAssessmentObj = {
      grade: aiGrade,
      status,
      analysis: String(analysis || "").trim(),
      visibleDefects: String(visibleDefects || "None significant observed").trim(),
      freshnessAssessment: String(freshnessAssessment || "Standard").trim(),
      confidence: confidence || undefined,
      isProduce: true,
      inspectedAt: new Date(),
    };

    const updates = {
      aiQualityGrade: aiGrade,
      aiAssessment: aiAssessmentObj,
    };

    if (mongoose.connection.readyState === 1) {
      try {
        produce = await Produce.findOneAndUpdate(
          { _id: req.params.id, farmerId },
          { $set: updates },
          { new: true }
        );
        try {
          await Listing.findOneAndUpdate(
            { produceId: produce._id },
            { $set: updates }
          );
        } catch (_) {}
      } catch (err) {
        console.warn("MongoDB ai-assessment update error:", err.message);
      }
    }

    const devUpdated = updateDevProduce(req.params.id, farmerId, updates);
    produce = produce || devUpdated;

    return res.json({
      success: true,
      message: `AI Quality Assessment recorded: ${aiGrade} (${status})`,
      produce,
      aiAssessment: aiAssessmentObj,
    });
  } catch (err) {
    console.error("AI assessment save error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not record AI assessment." });
  }
});

// ─── Forward Contracts (farmer side) ────────────────────────────────────────

// GET /api/farmer/contracts
// Returns all forward contracts where the authenticated farmer is the seller.
router.get("/contracts", async (req, res) => {
  const sellerId = req.user._id;
  if (mongoose.connection.readyState !== 1) {
    let devContracts = findDevContractsBySeller(sellerId);
    if (req.query.status) {
      devContracts = devContracts.filter((c) => c.status === req.query.status);
    }
    return res.json({ success: true, count: devContracts.length, contracts: devContracts });
  }

  try {
    const filter = { sellerId };
    if (req.query.status) filter.status = req.query.status;
    const contracts = await Contract.find(filter)
      .sort({ createdAt: -1 })
      .populate("buyerId", "name mobile location wholesalerProfile");
    return res.json({ success: true, count: contracts.length, contracts });
  } catch (err) {
    console.error("List farmer contracts error:", err.message);
    let devContracts = findDevContractsBySeller(sellerId);
    if (req.query.status) {
      devContracts = devContracts.filter((c) => c.status === req.query.status);
    }
    return res.json({ success: true, count: devContracts.length, contracts: devContracts });
  }
});

// GET /api/farmer/contracts/:id
// Fetch a single contract where the farmer is the seller.
router.get("/contracts/:id", async (req, res) => {
  const sellerId = req.user._id;
  if (mongoose.connection.readyState !== 1) {
    const contract = findDevContractById(req.params.id);
    if (!contract || String(contract.sellerId) !== String(sellerId)) {
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }
    return res.json({ success: true, contract });
  }

  try {
    const contract = await Contract.findOne({
      _id: req.params.id,
      sellerId,
    }).populate("buyerId", "name mobile location wholesalerProfile");
    if (!contract) {
      const devContract = findDevContractById(req.params.id);
      if (devContract && String(devContract.sellerId) === String(sellerId)) {
        return res.json({ success: true, contract: devContract });
      }
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }
    return res.json({ success: true, contract });
  } catch (err) {
    const devContract = findDevContractById(req.params.id);
    if (devContract && String(devContract.sellerId) === String(sellerId)) {
      return res.json({ success: true, contract: devContract });
    }
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch contract. Please try again later.",
    });
  }
});

// PATCH /api/farmer/contracts/:id/status
// Farmer updates contract status. Allowed transitions:
//   draft/escrow_paid -> active  (farmer accepts the pre-booking)
//   active -> in_progress        (farmer starts preparing the order)
//   in_progress -> delivered     (farmer marks produce as delivered)
//   draft/active/in_progress -> cancelled (farmer cancels)
const FARMER_ALLOWED_TRANSITIONS = {
  active: ["draft", "escrow_paid"],
  in_progress: ["active"],
  delivered: ["in_progress"],
  cancelled: ["draft", "active", "in_progress"],
};

router.patch("/contracts/:id/status", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const newStatus = body.status;
  const validStatuses = ["active", "in_progress", "delivered", "cancelled"];
  if (!newStatus || !validStatuses.includes(newStatus)) {
    return res.status(400).json({
      error: "validation",
      message: `Status must be one of: ${validStatuses.join(", ")}`,
    });
  }

  if (mongoose.connection.readyState !== 1) {
    const contract = findDevContractById(req.params.id);
    if (!contract || String(contract.sellerId) !== String(req.user._id)) {
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }
    const allowedFrom = FARMER_ALLOWED_TRANSITIONS[newStatus];
    if (!allowedFrom || !allowedFrom.includes(contract.status)) {
      return res.status(400).json({
        error: "invalid_transition",
        message: `Cannot change status from "${contract.status}" to "${newStatus}".`,
      });
    }
    contract.status = newStatus;
    contract.statusLog.push({ status: newStatus, note: body.note || "" });
    if (newStatus === "cancelled") {
      contract.cancelledBy = "seller";
      contract.cancellationReason = body.note || "";
    }
    return res.json({ success: true, contract });
  }

  try {
    const contract = await Contract.findOne({
      _id: req.params.id,
      sellerId: req.user._id,
    });
    if (!contract) {
      return res.status(404).json({ error: "not_found", message: "Contract not found." });
    }

    const allowedFrom = FARMER_ALLOWED_TRANSITIONS[newStatus];
    if (!allowedFrom || !allowedFrom.includes(contract.status)) {
      return res.status(400).json({
        error: "invalid_transition",
        message: `Cannot change status from "${contract.status}" to "${newStatus}".`,
      });
    }

    contract.status = newStatus;
    contract.statusLog.push({ status: newStatus, note: body.note || "" });

    if (newStatus === "cancelled") {
      contract.cancelledBy = "seller";
      contract.cancellationReason = body.note || "";
    }

    await contract.save();
    await contract.populate("buyerId", "name mobile location wholesalerProfile");
    return res.json({ success: true, contract });
  } catch (err) {
    console.error("Update farmer contract status error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not update contract. Please try again later.",
    });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// STEP 5: FARM COSTS & BREAK-EVEN TRACKER ENDPOINTS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * GET /api/farmer/expenses
 * List all farm expenses for the authenticated farmer with cost breakdown & break-even calculation.
 */
router.get("/expenses", authenticate, authorize("farmer"), async (req, res) => {
  try {
    const farmerIdStr = (req.user._id || req.user.id).toString();
    const { crop } = req.query;

    let expenses = [];
    if (mongoose.connection.readyState === 1) {
      const filter = { farmerId: req.user._id };
      if (crop && crop.toLowerCase() !== "all") {
        filter.crop = new RegExp(`^${crop.trim()}$`, "i");
      }
      expenses = await FarmExpense.find(filter).sort({ date: -1, createdAt: -1 });
    } else {
      expenses = findDevExpensesByFarmer(farmerIdStr, { crop });
    }

    // Collect distinct crops for the farmer
    let allFarmerExpenses = [];
    if (mongoose.connection.readyState === 1) {
      allFarmerExpenses = await FarmExpense.find({ farmerId: req.user._id });
    } else {
      allFarmerExpenses = findDevExpensesByFarmer(farmerIdStr);
    }
    const distinctCrops = Array.from(new Set(allFarmerExpenses.map((e) => e.crop).filter(Boolean)));

    // Calculate totals & category breakdowns
    let totalCost = 0;
    const byCategory = {};
    for (const cat of EXPENSE_CATEGORIES) {
      byCategory[cat] = 0;
    }

    let expectedProductionKg = 0;
    if (crop && crop.toLowerCase() !== "all") {
      // Look up crop-specific expected production
      const matching = expenses.filter((e) => e.expectedProductionKg > 0);
      if (matching.length > 0) {
        expectedProductionKg = matching[0].expectedProductionKg;
      } else {
        expectedProductionKg = getDevCropTarget(farmerIdStr, crop) || 0;
      }
    } else {
      // Sum expected production across distinct crops
      const cropTargetMap = new Map();
      for (const e of allFarmerExpenses) {
        if (e.crop && e.expectedProductionKg > 0 && !cropTargetMap.has(e.crop.toLowerCase())) {
          cropTargetMap.set(e.crop.toLowerCase(), e.expectedProductionKg);
        }
      }
      expectedProductionKg = Array.from(cropTargetMap.values()).reduce((a, b) => a + b, 0);
    }

    for (const exp of expenses) {
      const amt = Number(exp.amount) || 0;
      totalCost += amt;
      const cat = exp.category || "Other";
      byCategory[cat] = (byCategory[cat] || 0) + amt;
    }

    const costPerKg = expectedProductionKg > 0 ? Number((totalCost / expectedProductionKg).toFixed(2)) : 0;
    const breakEvenPricePerKg = costPerKg;

    return res.json({
      success: true,
      expenses,
      summary: {
        totalCost: Number(totalCost.toFixed(2)),
        byCategory,
        expectedProductionKg,
        costPerKg,
        breakEvenPricePerKg,
        crop: crop || "All Crops",
        distinctCrops,
      },
    });
  } catch (err) {
    console.error("Fetch farm expenses error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch farm expenses. Please try again.",
    });
  }
});

/**
 * POST /api/farmer/expenses
 * Record a new farm expense.
 */
router.post("/expenses", authenticate, authorize("farmer"), async (req, res) => {
  try {
    const { crop, date, category, amount, description, expectedProductionKg } = req.body;

    if (!crop || !String(crop).trim()) {
      return res.status(400).json({
        error: "validation_error",
        message: "Crop name is required.",
      });
    }

    if (!category || !EXPENSE_CATEGORIES.includes(category)) {
      return res.status(400).json({
        error: "validation_error",
        message: `Category must be one of: ${EXPENSE_CATEGORIES.join(", ")}`,
      });
    }

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({
        error: "validation_error",
        message: "Expense amount must be a positive number greater than 0.",
      });
    }

    const numProduction = Number(expectedProductionKg) >= 0 ? Number(expectedProductionKg) : 0;
    const cleanCrop = String(crop).trim();
    const cleanDesc = String(description || "").trim();
    const expDate = date ? new Date(date) : new Date();

    let expense;
    if (mongoose.connection.readyState === 1) {
      expense = await FarmExpense.create({
        farmerId: req.user._id,
        crop: cleanCrop,
        date: expDate,
        category,
        amount: numAmount,
        description: cleanDesc,
        expectedProductionKg: numProduction,
      });
      // Also mirror to dev store
      createDevExpense(expense.toObject ? expense.toObject() : expense);
    } else {
      expense = createDevExpense({
        farmerId: req.user.id || req.user._id,
        crop: cleanCrop,
        date: expDate,
        category,
        amount: numAmount,
        description: cleanDesc,
        expectedProductionKg: numProduction,
      });
    }

    if (numProduction > 0) {
      updateDevCropTarget(req.user.id || req.user._id, cleanCrop, numProduction);
      if (mongoose.connection.readyState === 1) {
        await FarmExpense.updateMany(
          { farmerId: req.user._id, crop: new RegExp(`^${cleanCrop}$`, "i") },
          { $set: { expectedProductionKg: numProduction } }
        );
      }
    }

    return res.status(201).json({
      success: true,
      expense,
    });
  } catch (err) {
    console.error("Create farm expense error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not save farm expense. Please try again.",
    });
  }
});

/**
 * PUT /api/farmer/expenses/:id
 * Edit an existing farm expense (strict farmer ownership check).
 */
router.put("/expenses/:id", authenticate, authorize("farmer"), async (req, res) => {
  try {
    const { crop, date, category, amount, description, expectedProductionKg } = req.body;
    const farmerIdStr = (req.user._id || req.user.id).toString();

    if (category && !EXPENSE_CATEGORIES.includes(category)) {
      return res.status(400).json({
        error: "validation_error",
        message: `Category must be one of: ${EXPENSE_CATEGORIES.join(", ")}`,
      });
    }

    if (amount !== undefined) {
      const numAmount = Number(amount);
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return res.status(400).json({
          error: "validation_error",
          message: "Expense amount must be a positive number greater than 0.",
        });
      }
    }

    let updatedExpense;
    if (mongoose.connection.readyState === 1) {
      const expense = await FarmExpense.findById(req.params.id);
      if (!expense) {
        return res.status(404).json({ error: "not_found", message: "Expense record not found." });
      }
      if (expense.farmerId.toString() !== farmerIdStr) {
        return res.status(403).json({ error: "forbidden", message: "Unauthorized: You do not own this expense record." });
      }

      if (crop) expense.crop = String(crop).trim();
      if (category) expense.category = category;
      if (amount !== undefined) expense.amount = Number(amount);
      if (description !== undefined) expense.description = String(description).trim();
      if (date) expense.date = new Date(date);
      if (expectedProductionKg !== undefined && Number(expectedProductionKg) >= 0) {
        expense.expectedProductionKg = Number(expectedProductionKg);
      }

      await expense.save();
      updatedExpense = expense;
      updateDevExpense(req.params.id, farmerIdStr, expense.toObject());
    } else {
      const result = updateDevExpense(req.params.id, farmerIdStr, req.body);
      if (!result) {
        return res.status(404).json({ error: "not_found", message: "Expense record not found." });
      }
      if (result.unauthorized) {
        return res.status(403).json({ error: "forbidden", message: "Unauthorized: You do not own this expense record." });
      }
      updatedExpense = result;
    }

    if (expectedProductionKg !== undefined && Number(expectedProductionKg) >= 0 && updatedExpense.crop) {
      updateDevCropTarget(farmerIdStr, updatedExpense.crop, Number(expectedProductionKg));
      if (mongoose.connection.readyState === 1) {
        await FarmExpense.updateMany(
          { farmerId: req.user._id, crop: new RegExp(`^${updatedExpense.crop}$`, "i") },
          { $set: { expectedProductionKg: Number(expectedProductionKg) } }
        );
      }
    }

    return res.json({
      success: true,
      expense: updatedExpense,
    });
  } catch (err) {
    console.error("Update farm expense error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not update farm expense. Please try again.",
    });
  }
});

/**
 * DELETE /api/farmer/expenses/:id
 * Delete an existing farm expense (strict farmer ownership check).
 */
router.delete("/expenses/:id", authenticate, authorize("farmer"), async (req, res) => {
  try {
    const farmerIdStr = (req.user._id || req.user.id).toString();

    if (mongoose.connection.readyState === 1) {
      const expense = await FarmExpense.findById(req.params.id);
      if (!expense) {
        return res.status(404).json({ error: "not_found", message: "Expense record not found." });
      }
      if (expense.farmerId.toString() !== farmerIdStr) {
        return res.status(403).json({ error: "forbidden", message: "Unauthorized: You do not own this expense record." });
      }

      await FarmExpense.deleteOne({ _id: req.params.id });
      deleteDevExpense(req.params.id, farmerIdStr);
    } else {
      const result = deleteDevExpense(req.params.id, farmerIdStr);
      if (result === null) {
        return res.status(404).json({ error: "not_found", message: "Expense record not found." });
      }
      if (result.unauthorized) {
        return res.status(403).json({ error: "forbidden", message: "Unauthorized: You do not own this expense record." });
      }
    }

    return res.json({
      success: true,
      message: "Expense record deleted successfully.",
    });
  } catch (err) {
    console.error("Delete farm expense error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not delete farm expense. Please try again.",
    });
  }
});

/**
 * POST /api/farmer/expenses/crop-target
 * Update expected production target in kg for a crop.
 */
router.post("/expenses/crop-target", authenticate, authorize("farmer"), async (req, res) => {
  try {
    const { crop, expectedProductionKg } = req.body;
    const farmerIdStr = (req.user._id || req.user.id).toString();

    if (!crop || !String(crop).trim()) {
      return res.status(400).json({ error: "validation_error", message: "Crop is required." });
    }

    const kg = Number(expectedProductionKg);
    if (!Number.isFinite(kg) || kg < 0) {
      return res.status(400).json({ error: "validation_error", message: "Expected production must be a non-negative number." });
    }

    const cleanCrop = String(crop).trim();
    updateDevCropTarget(farmerIdStr, cleanCrop, kg);

    if (mongoose.connection.readyState === 1) {
      await FarmExpense.updateMany(
        { farmerId: req.user._id, crop: new RegExp(`^${cleanCrop}$`, "i") },
        { $set: { expectedProductionKg: kg } }
      );
    }

    return res.json({
      success: true,
      crop: cleanCrop,
      expectedProductionKg: kg,
    });
  } catch (err) {
    console.error("Update crop target error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not update expected production target.",
    });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// STEP 6: PRODUCE COMMUNICATION SLOTS (FARMER DEFINES AVAILABLE SLOTS)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * POST /api/farmer/produce/:id/slots
 * Farmer defines one or more available communication slots for their produce listing.
 */
router.post("/produce/:id/slots", authenticate, authorize("farmer"), async (req, res) => {
  try {
    const produceId = req.params.id;
    const farmerIdStr = (req.user._id || req.user.id).toString();

    let produce;
    if (mongoose.connection.readyState === 1) {
      produce = await Produce.findById(produceId);
    } else {
      produce = findDevProduceById(produceId);
    }

    if (!produce) {
      return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
    }

    const ownerIdStr = (produce.farmerId?._id || produce.farmerId).toString();
    if (ownerIdStr !== farmerIdStr) {
      return res.status(403).json({ error: "forbidden", message: "Unauthorized: You do not own this produce listing." });
    }

    const { date, startTime, endTime, slots } = req.body;
    const slotsToAdd = Array.isArray(slots) ? slots : [{ date, startTime, endTime }];

    const newSlots = [];
    for (const s of slotsToAdd) {
      if (!s.date || !s.startTime || !s.endTime) {
        return res.status(400).json({
          error: "validation_error",
          message: "Each slot must have a valid date, startTime, and endTime.",
        });
      }
      const slotDate = new Date(s.date);
      if (isNaN(slotDate.getTime())) {
        return res.status(400).json({
          error: "validation_error",
          message: "Invalid date format for communication slot.",
        });
      }

      const slotId = `slot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      newSlots.push({
        slotId,
        date: slotDate,
        startTime: String(s.startTime).trim(),
        endTime: String(s.endTime).trim(),
        status: s.status || "available",
        requestedBy: null,
        requestedByName: "",
        requestedByMobile: "",
        notes: s.notes || "",
        bookingId: null,
        createdAt: new Date(),
      });
    }

    if (mongoose.connection.readyState === 1) {
      produce.availableSlots = [...(produce.availableSlots || []), ...newSlots];
      await produce.save();
      await Listing.updateOne(
        { produceId: produce._id },
        { $set: { availableSlots: produce.availableSlots } }
      ).catch(() => {});
      updateDevProduce(produce._id.toString(), { availableSlots: produce.availableSlots });
    } else {
      produce.availableSlots = [...(produce.availableSlots || []), ...newSlots];
      updateDevProduce(produceId, { availableSlots: produce.availableSlots });
    }

    return res.status(201).json({
      success: true,
      message: "Communication slot(s) added successfully.",
      availableSlots: produce.availableSlots,
      addedSlots: newSlots,
    });
  } catch (err) {
    console.error("Create produce slots error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not create communication slots.",
    });
  }
});

/**
 * GET /api/farmer/produce/:id/slots
 * Retrieve communication slots for a specific produce listing.
 */
router.get("/produce/:id/slots", authenticate, authorize("farmer"), async (req, res) => {
  try {
    const produceId = req.params.id;
    const farmerIdStr = (req.user._id || req.user.id).toString();

    let produce;
    if (mongoose.connection.readyState === 1) {
      produce = await Produce.findById(produceId);
    } else {
      produce = findDevProduceById(produceId);
    }

    if (!produce) {
      return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
    }

    const ownerIdStr = (produce.farmerId?._id || produce.farmerId).toString();
    if (ownerIdStr !== farmerIdStr) {
      return res.status(403).json({ error: "forbidden", message: "Unauthorized: You do not own this produce listing." });
    }

    return res.json({
      success: true,
      availableSlots: produce.availableSlots || [],
    });
  } catch (err) {
    console.error("Get produce slots error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch communication slots.",
    });
  }
});

/**
 * PATCH /api/farmer/produce/:id/slots/:slotId
 * Farmer confirms or updates status of a slot.
 */
router.patch("/produce/:id/slots/:slotId", authenticate, authorize("farmer"), async (req, res) => {
  try {
    const { id: produceId, slotId } = req.params;
    const { status } = req.body;
    const farmerIdStr = (req.user._id || req.user.id).toString();

    let produce;
    if (mongoose.connection.readyState === 1) {
      produce = await Produce.findById(produceId);
    } else {
      produce = findDevProduceById(produceId);
    }

    if (!produce) {
      return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
    }

    const ownerIdStr = (produce.farmerId?._id || produce.farmerId).toString();
    if (ownerIdStr !== farmerIdStr) {
      return res.status(403).json({ error: "forbidden", message: "Unauthorized: You do not own this produce listing." });
    }

    const slot = (produce.availableSlots || []).find((s) => s.slotId === slotId || s._id?.toString() === slotId);
    if (!slot) {
      return res.status(404).json({ error: "not_found", message: "Slot not found on this produce listing." });
    }

    if (status) slot.status = status;

    if (mongoose.connection.readyState === 1) {
      await produce.save();
      if (slot.bookingId) {
        await InspectionBooking.findByIdAndUpdate(slot.bookingId, {
          status: status === "confirmed" ? "confirmed" : status === "cancelled" ? "cancelled" : "pending",
        }).catch(() => {});
      }
      updateDevProduce(produce._id.toString(), { availableSlots: produce.availableSlots });
    } else {
      updateDevProduce(produceId, { availableSlots: produce.availableSlots });
    }

    return res.json({
      success: true,
      message: `Slot updated to ${slot.status}.`,
      slot,
      availableSlots: produce.availableSlots,
    });
  } catch (err) {
    console.error("Update slot status error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not update slot status.",
    });
  }
});

/**
 * DELETE /api/farmer/produce/:id/slots/:slotId
 * Farmer deletes a slot from their produce listing.
 */
router.delete("/produce/:id/slots/:slotId", authenticate, authorize("farmer"), async (req, res) => {
  try {
    const { id: produceId, slotId } = req.params;
    const farmerIdStr = (req.user._id || req.user.id).toString();

    let produce;
    if (mongoose.connection.readyState === 1) {
      produce = await Produce.findById(produceId);
    } else {
      produce = findDevProduceById(produceId);
    }

    if (!produce) {
      return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
    }

    const ownerIdStr = (produce.farmerId?._id || produce.farmerId).toString();
    if (ownerIdStr !== farmerIdStr) {
      return res.status(403).json({ error: "forbidden", message: "Unauthorized: You do not own this produce listing." });
    }

    produce.availableSlots = (produce.availableSlots || []).filter(
      (s) => s.slotId !== slotId && s._id?.toString() !== slotId
    );

    if (mongoose.connection.readyState === 1) {
      await produce.save();
      updateDevProduce(produce._id.toString(), { availableSlots: produce.availableSlots });
    } else {
      updateDevProduce(produceId, { availableSlots: produce.availableSlots });
    }

    return res.json({
      success: true,
      message: "Slot deleted successfully.",
      availableSlots: produce.availableSlots,
    });
  } catch (err) {
    console.error("Delete slot error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not delete slot.",
    });
  }
});

export default router;


