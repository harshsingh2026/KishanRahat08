import { Router } from "express";
import mongoose from "mongoose";
import User from "../models/User.js";
import Produce from "../models/Produce.js";
import Listing from "../models/Listing.js";
import Contract from "../models/Contract.js";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createDevProduce,
  findDevProduceByFarmer,
  findDevProduceById,
  updateDevProduce,
  deleteDevProduce,
} from "../models/DevProduceStore.js";
import {
  findDevContractsBySeller,
  findDevContractById,
} from "../models/DevContractStore.js";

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

// ─── Produce ────────────────────────────────────────────────────────────────

const UNITS = ["kg", "quintal", "tonne", "dozen", "piece", "litre"];
const GRADES = ["A", "B", "C", "premium"];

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
    const slotBooking = {
      slotDate: body.slotDate ? new Date(body.slotDate) : new Date(),
      slotTime: body.slotTime || "Morning (08:00 - 12:00)",
      slotType: body.slotType || "Logistics Pickup",
      slotStatus: "booked",
    };

    const userCoords = req.user.coordinates?.coordinates;
    const coords =
      Array.isArray(userCoords) && userCoords.length === 2 && (userCoords[0] !== 0 || userCoords[1] !== 0)
        ? userCoords
        : [85.8245, 20.2961];

    const farmerId = req.user._id || req.user.id;
    let produce = null;

    if (mongoose.connection.readyState === 1) {
      try {
        produce = await Produce.create({
          farmerId,
          cropName: body.cropName.trim(),
          variety: body.variety ? body.variety.trim() : "",
          quantity: body.quantity,
          unit: body.unit,
          expectedPrice: body.expectedPrice,
          qualityGrade: body.qualityGrade || "B",
          harvestDate:
            body.harvestDate && body.harvestDate !== ""
              ? new Date(body.harvestDate)
              : null,
          location: body.location ? body.location.trim() : "",
          images,
          slotBooking,
        });

        // Auto-create/sync corresponding marketplace Listing
        try {
          await Listing.create({
            sellerId: farmerId,
            produceId: produce._id,
            type: "crop",
            cropName: produce.cropName,
            variety: produce.variety || "",
            quantity: produce.quantity,
            unit: produce.unit,
            price: produce.expectedPrice,
            qualityGrade: produce.qualityGrade || "B",
            location: { type: "Point", coordinates: coords },
            locationLabel: produce.location || req.user.location || "",
            images,
            status: produce.status || "available",
          });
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
      qualityGrade: body.qualityGrade || "B",
      harvestDate: body.harvestDate,
      location: body.location ? body.location.trim() : req.user.location || "",
      coordinates: coords,
      images,
      slotBooking,
      status: "available",
    });

    return res.status(201).json({ success: true, produce: produce || devItem });
  } catch (err) {
    console.error("Create produce error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not create produce listing. Please try again later.",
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
      listingUpdates.locationLabel = location.trim();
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

export default router;
