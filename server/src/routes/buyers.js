import { Router } from "express";
import mongoose from "mongoose";
import { authenticate, authorize } from "../middleware/auth.js";
import User from "../models/User.js";
import Produce from "../models/Produce.js";
import Listing from "../models/Listing.js";
import InspectionBooking from "../models/InspectionBooking.js";
import { findDevUserById } from "../models/DevUserStore.js";
import { DEV_PRODUCE, searchDevListings, findDevProduceById, updateDevProduce } from "../models/DevProduceStore.js";
import { verifyWholesaler } from "../services/verificationService.js";
import { convertToKg, convertUnit, getBuyerMode, matchesBuyerMode } from "../utils/units.js";
import { notifySlotRequested } from "../services/notificationService.js";

const router = Router();

// All wholesale buyer routes require an authenticated wholesaler.
router.use(authenticate, authorize("wholesaler"));

// Return the authenticated wholesaler's dashboard info (safe fields only).
router.get("/", (req, res) => {
  res.json({
    success: true,
    role: "wholesaler",
    user: req.user.toSafeJSON(),
  });
});

// GET /api/buyers/verification-status
// Returns the wholesaler's current verification status and timestamp
router.get("/verification-status", (req, res) => {
  const wp = req.user.wholesalerProfile || {};
  res.json({
    success: true,
    verificationStatus: wp.verificationStatus || "PENDING",
    verifiedAt: wp.verifiedAt || null,
    verificationResult: wp.verificationResult || null,
  });
});

// GET /api/buyers/farmer-produce
// Returns real-time active produce broadcast by farmers directly from MongoDB.
router.get("/farmer-produce", async (req, res) => {
  try {
    const cropFilter = typeof req.query.crop === "string" && req.query.crop.trim()
      ? req.query.crop.trim()
      : "";
    const gradeFilter = req.query.grade
      ? [].concat(req.query.grade).filter(Boolean)
      : [];
    const requestedMode = req.query.mode || "ALL";

    let mongoProduces = [];
    let mongoListings = [];

    if (mongoose.connection.readyState === 1) {
      try {
        const produceQuery = {
          status: "available",
          quantity: { $gt: 0 },
        };
        if (cropFilter) {
          produceQuery.cropName = { $regex: cropFilter, $options: "i" };
        }
        if (gradeFilter.length > 0) {
          produceQuery.qualityGrade = { $in: gradeFilter };
        }

        mongoProduces = await Produce.find(produceQuery)
          .populate("farmerId", "name mobile location wholesalerProfile role")
          .sort({ createdAt: -1 })
          .lean();
      } catch (err) {
        console.warn("[buyers/farmer-produce] MongoDB Produce query error:", err.message);
      }

      try {
        const listingQuery = {
          status: "available",
          quantity: { $gt: 0 },
        };
        if (cropFilter) {
          listingQuery.cropName = { $regex: cropFilter, $options: "i" };
        }
        if (gradeFilter.length > 0) {
          listingQuery.qualityGrade = { $in: gradeFilter };
        }

        mongoListings = await Listing.find(listingQuery)
          .populate("sellerId", "name mobile location wholesalerProfile role")
          .sort({ createdAt: -1 })
          .lean();
      } catch (err) {
        console.warn("[buyers/farmer-produce] MongoDB Listing query error:", err.message);
      }
    }

    const itemMap = new Map();

    // 1. Process Produce documents
    for (const doc of mongoProduces) {
      const pId = String(doc._id || doc.id);
      // A failed populate (farmer account living in the offline dev store while
      // MongoDB holds the produce) leaves farmerId as a bare ref / null. Resolve
      // the farmer identity from the dev store in that case so the listing never
      // reaches the wholesaler with an empty farmerId.
      const farmer = doc.farmerId && typeof doc.farmerId === "object" && doc.farmerId._id ? doc.farmerId : {};
      const fId = farmer._id ? String(farmer._id) : String(doc.farmerId || "");
      const devUser = !farmer._id && fId ? findDevUserById(fId) || {} : {};
      const expectedPrice = Number(doc.expectedPrice ?? doc.price ?? 0);
      const rawQty = Number(doc.quantity) || 0;
      const rawUnit = doc.unit || "quintal";
      const availableKg = convertToKg(rawQty, rawUnit);
      const buyerMode = getBuyerMode(rawQty, rawUnit);
      const availability = doc.availability || doc.status || "available";

      itemMap.set(pId, {
        id: pId,
        _id: pId,
        produceId: pId,
        farmerId: fId,
        sellerId: fId,
        cropName: doc.cropName || "Produce",
        variety: doc.variety || "",
        quantity: rawQty,
        unit: rawUnit,
        availableKg,
        buyerMode,
        price: expectedPrice,
        expectedPrice,
        qualityGrade: doc.qualityGrade || "B",
        farmerDeclaredGrade: doc.farmerDeclaredGrade || doc.qualityGrade || "B",
        aiQualityGrade: doc.aiQualityGrade || (doc.aiAssessment?.grade) || "Not Inspected",
        aiAssessment: doc.aiAssessment || null,
        location: doc.location || farmer.location || devUser.location || "",
        latitude: doc.latitude || (Array.isArray(doc.coordinates) ? doc.coordinates[1] : null),
        longitude: doc.longitude || (Array.isArray(doc.coordinates) ? doc.coordinates[0] : null),
        locationSource: doc.locationSource || "manual",
        harvestDate: doc.harvestDate || null,
        status: doc.status || "available",
        availability,
        additionalNotes: doc.additionalNotes || doc.notes || "",
        availableSlots: Array.isArray(doc.availableSlots) ? doc.availableSlots : [],
        images: Array.isArray(doc.images) ? doc.images : [],
        videoUrl: doc.videoUrl || doc.cropVideoUrl || "",
        cropVideoUrl: doc.cropVideoUrl || doc.videoUrl || "",
        farmerName: farmer.name || devUser.name || "Verified Farmer",
        farmerMobile: farmer.mobile || devUser.mobile || "",
        farmerRole: farmer.role || devUser.role || "farmer",
        createdAt: doc.createdAt || new Date(),
        updatedAt: doc.updatedAt || new Date(),
      });
    }

    // 2. Process Listing documents (sync/merge with produceId)
    for (const doc of mongoListings) {
      const lId = String(doc._id || doc.id);
      const pId = doc.produceId ? String(doc.produceId) : lId;
      const seller = doc.sellerId && typeof doc.sellerId === "object" && doc.sellerId._id ? doc.sellerId : {};
      const sId = seller._id ? String(seller._id) : String(doc.sellerId || doc.farmerId || "");
      const devUser = !seller._id && sId ? findDevUserById(sId) || {} : {};
      const price = Number(doc.price ?? doc.expectedPrice ?? 0);
      const rawQty = Number(doc.quantity) || 0;
      const rawUnit = doc.unit || "kg";
      const availableKg = convertToKg(rawQty, rawUnit);
      const buyerMode = getBuyerMode(rawQty, rawUnit);

      if (!itemMap.has(pId)) {
        itemMap.set(pId, {
          id: pId,
          _id: pId,
          produceId: pId,
          listingId: lId,
          farmerId: sId,
          sellerId: sId,
          cropName: doc.cropName || "Produce",
          variety: doc.variety || "",
          quantity: rawQty,
          unit: rawUnit,
          availableKg,
          buyerMode,
          price,
          expectedPrice: price,
          qualityGrade: doc.qualityGrade || "B",
          farmerDeclaredGrade: doc.farmerDeclaredGrade || doc.qualityGrade || "B",
          aiQualityGrade: doc.aiQualityGrade || (doc.aiAssessment?.grade) || "Not Inspected",
          aiAssessment: doc.aiAssessment || null,
          location: doc.locationLabel || seller.location || devUser.location || "",
          harvestDate: doc.harvestDate || null,
          status: doc.status || "available",
          availability: doc.availability || doc.status || "available",
          additionalNotes: doc.additionalNotes || doc.notes || doc.description || "",
          availableSlots: Array.isArray(doc.availableSlots) ? doc.availableSlots : [],
          images: Array.isArray(doc.media) ? doc.media : Array.isArray(doc.images) ? doc.images : [],
          videoUrl: doc.videoUrl || doc.cropVideoUrl || "",
          cropVideoUrl: doc.cropVideoUrl || doc.videoUrl || "",
          farmerName: seller.name || devUser.name || "Verified Farmer",
          farmerMobile: seller.mobile || devUser.mobile || "",
          farmerRole: seller.role || devUser.role || "farmer",
          createdAt: doc.createdAt || new Date(),
          updatedAt: doc.updatedAt || new Date(),
        });
      } else {
        const existing = itemMap.get(pId);
        existing.listingId = lId;
        const existingKg = convertToKg(existing.quantity, existing.unit);
        const currentKg = convertToKg(rawQty, rawUnit);
        const minKg = Math.min(existingKg, currentKg);
        existing.quantity = convertUnit(minKg, "kg", existing.unit);
        existing.availableKg = minKg;
        existing.buyerMode = getBuyerMode(existing.quantity, existing.unit);
        existing.status = (minKg <= 0.0001 || doc.status === "sold" || existing.status === "sold") ? "sold" : "available";
        if (existing.status === "sold") existing.availability = "sold";
        if (!existing.additionalNotes) {
          existing.additionalNotes = doc.additionalNotes || doc.notes || doc.description || "";
        }
        if (!existing.videoUrl) {
          existing.videoUrl = doc.videoUrl || doc.cropVideoUrl || "";
          existing.cropVideoUrl = doc.cropVideoUrl || doc.videoUrl || "";
        }
        if (!existing.aiQualityGrade || existing.aiQualityGrade === "Not Inspected") {
          existing.aiQualityGrade = doc.aiQualityGrade || (doc.aiAssessment?.grade) || "Not Inspected";
          existing.aiAssessment = doc.aiAssessment || existing.aiAssessment || null;
        }
      }
    }

    // 3. Fallback to DevProduceStore if empty (e.g. offline dev mode)
    if (itemMap.size === 0) {
      for (const item of DEV_PRODUCE.values()) {
        if (item.status && item.status !== "available") continue;
        if (item.quantity <= 0) continue;
        if (cropFilter && !String(item.cropName || "").toLowerCase().includes(cropFilter.toLowerCase())) continue;
        if (gradeFilter.length > 0 && !gradeFilter.includes(item.qualityGrade)) continue;

        const pId = String(item.id || item._id);
        const devUser = findDevUserById(item.farmerId) || {};
        const fId = String(devUser.id || item.farmerId || "");
        const price = Number(item.expectedPrice || item.price || 0);
        const rawQty = Number(item.quantity) || 0;
        const rawUnit = item.unit || "quintal";
        const availableKg = convertToKg(rawQty, rawUnit);
        const buyerMode = getBuyerMode(rawQty, rawUnit);

        itemMap.set(pId, {
          id: pId,
          _id: pId,
          produceId: pId,
          farmerId: fId,
          sellerId: fId,
          cropName: item.cropName || "Produce",
          variety: item.variety || "",
          quantity: rawQty,
          unit: rawUnit,
          availableKg,
          buyerMode,
          price,
          expectedPrice: price,
          qualityGrade: item.qualityGrade || "B",
          farmerDeclaredGrade: item.farmerDeclaredGrade || item.qualityGrade || "B",
          aiQualityGrade: item.aiQualityGrade || (item.aiAssessment?.grade) || "Not Inspected",
          aiAssessment: item.aiAssessment || null,
          location: item.location || devUser.location || "",
          harvestDate: item.harvestDate || null,
          status: item.status || "available",
          availability: item.availability || item.status || "available",
          additionalNotes: item.additionalNotes || item.notes || "",
          images: Array.isArray(item.images) ? item.images : [],
          videoUrl: item.videoUrl || item.cropVideoUrl || "",
          cropVideoUrl: item.cropVideoUrl || item.videoUrl || "",
          farmerName: devUser.name || "Verified Farmer",
          farmerMobile: devUser.mobile || "",
          farmerRole: devUser.role || "farmer",
          createdAt: item.createdAt || new Date(),
          updatedAt: item.updatedAt || new Date(),
        });
      }
    }

    // Filter to requested buyer mode (defaults to Bulk Buyer: qtyKg > 100)
    const allResults = Array.from(itemMap.values());
    const results = allResults.filter((item) => {
      if (item.status && item.status !== "available") return false;
      if (Number(item.quantity) <= 0) return false;
      return matchesBuyerMode(item.quantity, item.unit, requestedMode);
    });

    // Sort: newest first by default
    const sort = req.query.sort || "newest";
    if (sort === "price_asc") {
      results.sort((a, b) => a.price - b.price);
    } else if (sort === "price_desc") {
      results.sort((a, b) => b.price - a.price);
    } else if (sort === "quantity_desc") {
      results.sort((a, b) => b.quantity - a.quantity);
    } else {
      results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    return res.json({
      success: true,
      count: results.length,
      mode: requestedMode,
      produce: results,
      listings: results,
    });
  } catch (err) {
    console.error("Farmer produce fetch error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch farmer produce listings.",
    });
  }
});

// POST /api/buyers/verify
// Runs the statutory & external verification workflow for the wholesaler
router.post("/verify", async (req, res) => {
  try {
    let user = req.user;
    if (mongoose.connection.readyState === 1 && user._id) {
      const fullUser = await User.findById(user._id).select("+wholesalerProfile.pan");
      if (fullUser) user = fullUser;
    }

    if (!user.wholesalerProfile) {
      return res.status(400).json({ error: "no_wholesaler_profile", message: "Wholesaler profile not found." });
    }

    const verification = await verifyWholesaler(user);

    user.wholesalerProfile.verificationStatus = verification.status;
    user.wholesalerProfile.verifiedAt = verification.verifiedAt;
    user.wholesalerProfile.verificationResult = verification.verificationResult;

    if (mongoose.connection.readyState === 1 && typeof user.save === "function") {
      await user.save();
    } else {
      const devUser = findDevUserById(user.id || user._id);
      if (devUser && devUser.wholesalerProfile) {
        devUser.wholesalerProfile.verificationStatus = verification.status;
        devUser.wholesalerProfile.verifiedAt = verification.verifiedAt;
        devUser.wholesalerProfile.verificationResult = verification.verificationResult;
      }
    }

    return res.json({
      success: true,
      verificationStatus: verification.status,
      verifiedAt: verification.verifiedAt,
      verificationResult: verification.verificationResult,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    return res.status(500).json({
      error: "server_error",
      message: "Verification could not be completed. Please try again later.",
    });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// STEP 6: WHOLESALER INTEREST & COMMUNICATION SLOT REQUEST
// ═══════════════════════════════════════════════════════════════════════════

/**
 * GET /api/buyers/farmer-produce/:id/slots
 * Wholesaler queries available communication slots for a produce listing.
 */
router.get("/farmer-produce/:id/slots", async (req, res) => {
  try {
    const produceId = req.params.id;

    let produce;
    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(produceId)) {
        produce = await Produce.findById(produceId).populate("farmerId", "name mobile location");
      }
      if (!produce) {
        const listing = await Listing.findOne({ $or: [{ _id: produceId }, { produceId }] });
        if (listing && listing.produceId) {
          produce = await Produce.findById(listing.produceId).populate("farmerId", "name mobile location");
        }
      }
    } else {
      produce = findDevProduceById(produceId);
    }

    if (!produce) {
      return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
    }

    return res.json({
      success: true,
      produceId: produce.id || produce._id?.toString(),
      cropName: produce.cropName,
      farmerId: (produce.farmerId?._id || produce.farmerId)?.toString(),
      farmerName: produce.farmerId?.name || "Verified Farmer",
      availableSlots: produce.availableSlots || [],
    });
  } catch (err) {
    console.error("Fetch produce slots error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not fetch communication slots for this listing.",
    });
  }
});

/**
 * POST /api/buyers/farmer-produce/:id/request-slot
 * Wholesaler indicates interest and requests an available communication slot with the farmer.
 * Includes strict double booking prevention.
 */
router.post("/farmer-produce/:id/request-slot", async (req, res) => {
  try {
    const produceId = req.params.id;
    const buyerId = req.user._id || req.user.id;
    const buyerIdStr = buyerId.toString();

    let produce;
    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(produceId)) {
        produce = await Produce.findById(produceId);
      }
      if (!produce) {
        const listing = await Listing.findOne({ $or: [{ _id: produceId }, { produceId }] });
        if (listing && listing.produceId) {
          produce = await Produce.findById(listing.produceId);
        }
      }
    } else {
      produce = findDevProduceById(produceId);
    }

    if (!produce) {
      return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
    }

    const farmerId = produce.farmerId?._id || produce.farmerId;
    const farmerIdStr = farmerId?.toString();

    // Prevent self-booking (Farmer cannot book own slot as wholesaler)
    if (farmerIdStr === buyerIdStr) {
      return res.status(400).json({
        error: "self_booking",
        message: "You cannot request a communication slot on your own produce listing.",
      });
    }

    const { slotId, date, startTime, endTime, notes } = req.body;

    const slots = produce.availableSlots || [];
    let slotIndex = -1;

    if (slotId) {
      slotIndex = slots.findIndex((s) => s.slotId === slotId || s._id?.toString() === slotId);
    } else if (date && startTime) {
      const targetDate = new Date(date).toISOString().split("T")[0];
      slotIndex = slots.findIndex(
        (s) => new Date(s.date).toISOString().split("T")[0] === targetDate && s.startTime === startTime
      );
    }

    let targetSlot;
    if (slotIndex !== -1) {
      targetSlot = slots[slotIndex];

      // ── DOUBLE BOOKING PREVENTION ──────────────────────────────────────────
      if (
        targetSlot.status === "requested" ||
        targetSlot.status === "booked" ||
        targetSlot.status === "confirmed"
      ) {
        return res.status(409).json({
          error: "double_booking",
          message: "This communication slot is already requested or booked by a buyer. Please choose another available slot.",
          slot: targetSlot,
        });
      }
    } else {
      // If farmer has not defined explicit slots, allow requesting a custom slot window
      if (!date || !startTime) {
        return res.status(400).json({
          error: "validation_error",
          message: "Please select an available slot or provide a date and time window.",
        });
      }

      const newSlotId = `slot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      targetSlot = {
        slotId: newSlotId,
        date: new Date(date),
        startTime: String(startTime).trim(),
        endTime: String(endTime || startTime).trim(),
        status: "available",
        requestedBy: null,
        requestedByName: "",
        requestedByMobile: "",
        notes: "",
        bookingId: null,
        createdAt: new Date(),
      };
      slots.push(targetSlot);
      slotIndex = slots.length - 1;
    }

    // Check duplicate booking in InspectionBooking collection
    const bookingDateObj = new Date(targetSlot.date);
    bookingDateObj.setHours(0, 0, 0, 0);

    if (mongoose.connection.readyState === 1) {
      const existingBooking = await InspectionBooking.findOne({
        produceId: produce._id,
        bookingDate: bookingDateObj,
        startTime: targetSlot.startTime,
        status: { $in: ["pending", "confirmed", "scheduled", "in_progress"] },
      });

      if (existingBooking) {
        return res.status(409).json({
          error: "double_booking",
          message: "This slot already has an active booking. Please select another time.",
          booking: existingBooking,
        });
      }
    }

    // Update slot status
    targetSlot.status = "requested";
    targetSlot.requestedBy = buyerId;
    targetSlot.requestedByName = req.user.name || "Wholesaler Buyer";
    targetSlot.requestedByMobile = req.user.mobile || "";
    targetSlot.notes = notes || "";

    // Create persistent InspectionBooking record to unify booking flow
    let bookingRecord = null;
    if (mongoose.connection.readyState === 1) {
      bookingRecord = await InspectionBooking.create({
        produceId: produce._id,
        listingId: null,
        farmerId: produce.farmerId,
        buyerId,
        buyerRole: req.user.role || "wholesaler",
        cropName: produce.cropName,
        bookingDate: bookingDateObj,
        startTime: targetSlot.startTime,
        endTime: targetSlot.endTime || "",
        serviceType: "Farmer Communication / Interest",
        status: "pending",
        notes: notes || `Wholesaler ${req.user.name} expressed interest in ${produce.cropName}.`,
      });
      targetSlot.bookingId = bookingRecord._id;
      produce.availableSlots = slots;
      await produce.save();
      updateDevProduce(produce._id.toString(), { availableSlots: slots });
    } else {
      produce.availableSlots = slots;
      updateDevProduce(produceId, { availableSlots: slots });
      bookingRecord = {
        id: `book_${Date.now()}`,
        produceId: produce.id || produceId,
        farmerId,
        buyerId,
        cropName: produce.cropName,
        bookingDate: bookingDateObj,
        startTime: targetSlot.startTime,
        status: "pending",
      };
    }

    // Dispatch real notification to the farmer
    notifySlotRequested({
      farmerId: farmerIdStr || farmerId,
      buyerName: req.user.name || "Wholesaler Buyer",
      produceId: produce.id || produce._id?.toString() || produceId,
      cropName: produce.cropName,
      date: targetSlot.date,
      startTime: targetSlot.startTime,
      endTime: targetSlot.endTime,
      notes,
    }).catch((e) => console.warn("[buyers/request-slot] Notification dispatch failed:", e.message));

    return res.status(201).json({
      success: true,
      message: "Communication slot requested successfully! The farmer has been notified.",
      slot: targetSlot,
      booking: bookingRecord,
      produceId: produce.id || produce._id?.toString(),
    });
  } catch (err) {
    console.error("Request slot error:", err.message);
    return res.status(500).json({
      error: "server_error",
      message: "Could not request communication slot. Please try again.",
    });
  }
});

export default router;

