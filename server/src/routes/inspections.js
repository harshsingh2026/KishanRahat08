import { Router } from "express";
import mongoose from "mongoose";
import crypto from "crypto";
import InspectionBooking from "../models/InspectionBooking.js";
import Produce from "../models/Produce.js";
import Listing from "../models/Listing.js";
import User from "../models/User.js";
import { authenticate } from "../middleware/auth.js";
import { notifySlotRequested } from "../services/notificationService.js";

const router = Router();

router.use(authenticate);

// Time slots mirror the existing slot vocabulary used across the app.
export const TIME_SLOTS = {
  "Morning (08:00 - 12:00)": { start: "08:00", end: "12:00" },
  "Afternoon (12:00 - 16:00)": { start: "12:00", end: "16:00" },
  "Evening (16:00 - 20:00)": { start: "16:00", end: "20:00" },
  "Night (20:00 - 24:00)": { start: "20:00", end: "23:59" },
};

// "Join Live Inspection" becomes available 15 minutes before the slot begins
// and stays available until the end of the slot window.
const JOIN_EARLY_MINUTES = 15;

// ─── In-memory signaling fallback (used only when MongoDB is unreachable) ────
// Signaling messages are intentionally ephemeral: they are only needed for the
// duration of a WebRTC handshake. Real booking persistence lives in MongoDB.
const SIGNAL_STORE = new Map(); // sessionId -> { messages: [], participants: Set }

function keyOf(v) {
  return v ? String(v._id || v.id || v) : String(v);
}

function parseTimeString(str) {
  if (!str) return null;
  const s = String(str).trim();
  const ampmMatch = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = parseInt(ampmMatch[2], 10);
    const ampm = ampmMatch[3].toUpperCase();
    if (ampm === "PM" && hours < 12) hours += 12;
    if (ampm === "AM" && hours === 12) hours = 0;
    return { hours, minutes };
  }
  const match24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    return { hours: parseInt(match24[1], 10), minutes: parseInt(match24[2], 10) };
  }
  return null;
}

function parseSlot(slotTime) {
  return TIME_SLOTS[slotTime] || null;
}

function slotBounds(booking) {
  const base = new Date(booking.bookingDate || Date.now());
  if (booking.startTime && TIME_SLOTS[booking.startTime]) {
    const spec = TIME_SLOTS[booking.startTime];
    const start = new Date(base.getTime());
    start.setHours(Number(spec.start.split(":")[0]), Number(spec.start.split(":")[1]), 0, 0);
    const end = new Date(base.getTime());
    end.setHours(Number(spec.end.split(":")[0]), Number(spec.end.split(":")[1]), 0, 0);
    return { start, end };
  }

  const rawStart = String(booking.startTime || "");
  if (rawStart.includes("-")) {
    const [p1, p2] = rawStart.split("-").map((x) => x.trim());
    const t1 = parseTimeString(p1);
    const t2 = parseTimeString(p2);
    if (t1) {
      const start = new Date(base.getTime());
      start.setHours(t1.hours, t1.minutes, 0, 0);
      const end = new Date(base.getTime());
      if (t2) {
        end.setHours(t2.hours, t2.minutes, 0, 0);
      } else {
        end.setTime(start.getTime() + 60 * 60000);
      }
      return { start, end };
    }
  }

  const tStart = parseTimeString(booking.startTime);
  if (tStart) {
    const start = new Date(base.getTime());
    start.setHours(tStart.hours, tStart.minutes, 0, 0);
    const tEnd = parseTimeString(booking.endTime);
    const end = new Date(base.getTime());
    if (tEnd) {
      end.setHours(tEnd.hours, tEnd.minutes, 0, 0);
    } else {
      end.setTime(start.getTime() + 60 * 60000);
    }
    return { start, end };
  }

  return { start: new Date(base.getTime()), end: new Date(base.getTime() + 3 * 3600 * 1000) };
}

// Compute the current phase for a booking.
//   phase: "upcoming" | "open" | "past"
//   canJoin: only true while inside the join window
function computePhase(booking, now = new Date()) {
  const { start, end } = slotBounds(booking);
  const joinFrom = new Date(start.getTime() - JOIN_EARLY_MINUTES * 60000);
  let phase;
  if (now < joinFrom) phase = "upcoming";
  else if (now <= end) phase = "open";
  else phase = "past";
  const canJoin =
    (booking.status === "confirmed" || booking.status === "scheduled" || booking.status === "in_progress") &&
    phase === "open";
  return { phase, canJoin, slotStart: start, slotEnd: end, joinFrom };
}

function sign(a) {
  return String(a || "").toLowerCase();
}

async function ensureBookingStatus(booking, now = new Date()) {
  // Auto-transition to "missed" when the slot window has fully passed and the
  // farmer & buyer never connected.
  if (
    booking.status === "confirmed" &&
    computePhase(booking, now).phase === "past" &&
    !booking.startedAt &&
    now.getTime() - computePhase(booking, now).slotEnd.getTime() > 10 * 60000
  ) {
    booking.status = "missed";
    try {
      if (typeof booking.save === "function") await booking.save();
    } catch (_) {}
  }
  return booking;
}

function attachEnriched(booking, viewer) {
  const obj = typeof booking.toJSON === "function" ? booking.toJSON() : { ...booking };
  obj.id = obj.id || String(booking._id || booking.id || "");
  const phase = computePhase(booking);
  obj.phase = phase.phase;
  obj.canJoin = phase.canJoin;
  obj.slotStart = phase.slotStart;
  obj.slotEnd = phase.slotEnd;
  obj.viewer = {
    isFarmer: sign(viewer.userId) === sign(booking.farmerId),
    isBuyer: sign(viewer.userId) === sign(booking.buyerId),
  };
  return obj;
}

async function getBookingOr404(id) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) return null;
  return InspectionBooking.findById(id).catch(() => null);
}

function isSlotTimeFormat(s) {
  return /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(s || ""));
}

// Helper to load listing/produce info for the buyer booking modal
router.get("/produce-info/:produceId", async (req, res) => {
  try {
    const pid = req.params.produceId;
    let produce = null;
    let listing = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(pid)) {
        try {
          produce = await Produce.findById(pid).populate("farmerId", "name mobile location role");
        } catch (_) {}
        try {
          listing = await Listing.findOne({ $or: [{ produceId: pid }, { _id: pid }] })
            .populate("sellerId", "name mobile location role");
        } catch (_) {}
      }

      if (!produce && !listing) {
        return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
      }
    } else {
      try {
        const { DEV_PRODUCE } = await import("../models/DevProduceStore.js");
        for (const item of DEV_PRODUCE.values()) {
          if (String(item.id || item._id) === String(pid)) {
            produce = item;
            break;
          }
        }
      } catch (_) {}
      if (!produce) {
        return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
      }
    }

    const farmerId = String((produce && (produce.farmerId?._id || produce.farmerId)) || (listing && (listing.sellerId?._id || listing.sellerId)) || "");
    const farmerName = produce?.farmerId?.name || listing?.sellerId?.name || "Verified Farmer";
    const cropName = produce?.cropName || listing?.cropName || "Produce";

    return res.json({
      success: true,
      info: {
        produceId: String(pid),
        listingId: listing ? String(listing._id || listing.id) : null,
        farmerId,
        farmerName,
        cropName,
        variety: produce?.variety || listing?.variety || "",
        quantity: produce?.quantity ?? listing?.quantity ?? null,
        unit: produce?.unit || listing?.unit || "kg",
        price: produce?.expectedPrice ?? listing?.price ?? null,
        qualityGrade: produce?.qualityGrade ?? listing?.qualityGrade ?? "B",
        location: produce?.location || listing?.locationLabel || "",
        harvestDate: produce?.harvestDate || listing?.harvestDate || null,
        image: Array.isArray(produce?.images) && produce.images[0]
          ? produce.images[0]
          : Array.isArray(listing?.media) && listing.media[0]
          ? listing.media[0]
          : "",
        availableSlots: Object.keys(TIME_SLOTS),
      },
    });
  } catch (err) {
    console.error("Inspection produce-info error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch produce info." });
  }
});

// ─── Book an inspection slot ────────────────────────────────────────────────
// POST /api/inspections/book
// Body: { produceId, buyerRole?, bookingDate, startTime, callType, notes? }
router.post("/book", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const errors = [];

  const produceId = String(body.produceId || "").trim();
  if (!produceId) errors.push("produceId is required.");

  const bookingDate = new Date(body.bookingDate);
  if (isNaN(bookingDate.getTime())) errors.push("A valid bookingDate is required.");

  const slotSpec = Object.keys(TIME_SLOTS).find((k) => k === body.startTime);
  if (!slotSpec) errors.push("startTime must be one of the supported time slots.");

  const callType = body.callType === "audio" ? "audio" : "video";

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const buyerId = req.user._id || req.user.id;
  const spec = TIME_SLOTS[slotSpec];
  const selectedDate = new Date(bookingDate.getTime());
  selectedDate.setHours(0, 0, 0, 0);

  if (mongoose.connection.readyState === 1) {
    try {
      const produce = await Produce.findById(produceId).catch(() => null);
      const listing = produce
        ? null
        : await Listing.findOne({ $or: [{ produceId }, { _id: produceId }] }).catch(() => null);

      if (!produce && !listing) {
        return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
      }

      const farmerId = produce
        ? produce.farmerId
        : (listing.sellerId?._id || listing.sellerId);

      if (sign(farmerId) === sign(buyerId)) {
        return res.status(400).json({
          error: "self_booking",
          message: "You cannot book an inspection on your own listing.",
        });
      }

      // Duplicate booking prevention: one active inspection per buyer+produce+slot.
      const activeStatuses = ["pending", "confirmed", "scheduled", "in_progress"];
      const existing = await InspectionBooking.findOne({
        produceId: String(produceId),
        buyerId,
        bookingDate: selectedDate,
        startTime: slotSpec,
        status: { $in: activeStatuses },
      }).catch(() => null);
      if (existing) {
        return res.status(409).json({
          error: "duplicate_booking",
          message: "You already have an active inspection booked for this produce on the same slot.",
          booking: existing,
        });
      }

      const farmer = await User.findById(farmerId).select("name").catch(() => null);
      const linkedListing = produce
        ? await Listing.findOne({ produceId: String(produceId) }).catch(() => null)
        : listing;

      const booking = await InspectionBooking.create({
        produceId: String(produceId),
        listingId: linkedListing ? linkedListing._id : null,
        farmerId,
        buyerId,
        buyerRole: body.buyerRole || "wholesaler",
        cropName: (produce && produce.cropName) || listing.cropName || "Produce",
        bookingDate: selectedDate,
        startTime: slotSpec,
        endTime: `${spec.start} - ${spec.end}`,
        serviceType: "Live Inspection",
        callType,
        status: "pending",
        sessionId: crypto.randomUUID(),
        notes: body.notes ? String(body.notes).slice(0, 500) : "",
      });

      notifySlotRequested({
        farmerId: String(farmerId),
        buyerName: req.user.name || "Buyer",
        produceId: String(produceId),
        cropName: (produce && produce.cropName) || listing?.cropName || "Produce",
        date: selectedDate,
        startTime: slotSpec,
        endTime: `${spec.start} - ${spec.end}`,
        notes: body.notes,
      }).catch(() => {});

      return res.status(201).json({ success: true, booking: attachEnriched(booking, { userId: buyerId }) });
    } catch (err) {
      console.error("Book inspection error:", err.message);
      return res.status(500).json({
        error: "server_error",
        message: err.message || "Could not book the inspection slot.",
      });
    }
  }

  // In-memory fallback (offline dev mode)
  const { DEV_PRODUCE } = await import("../models/DevProduceStore.js");
  let devProduce = null;
  for (const item of DEV_PRODUCE.values()) {
    if (String(item.id || item._id) === String(produceId)) {
      devProduce = item;
      break;
    }
  }
  if (!devProduce) {
    return res.status(404).json({ error: "not_found", message: "Produce listing not found." });
  }
  const farmerId = devProduce.farmerId;
  if (sign(farmerId) === sign(buyerId)) {
    return res.status(400).json({ error: "self_booking", message: "You cannot book an inspection on your own listing." });
  }
  const booking = {
    id: "dev_" + crypto.randomUUID(),
    _id: "dev_" + crypto.randomUUID(),
    produceId: String(produceId),
    listingId: null,
    farmerId,
    buyerId,
    buyerRole: body.buyerRole || "wholesaler",
    cropName: devProduce.cropName || "Produce",
    bookingDate: selectedDate,
    startTime: slotSpec,
    endTime: `${spec.start} - ${spec.end}`,
    serviceType: "Live Inspection",
    callType,
    status: "pending",
    sessionId: crypto.randomUUID(),
    createdAt: new Date(),
    updatedAt: new Date(),
    toJSON() {
      return { ...this };
    },
  };

  notifySlotRequested({
    farmerId: String(farmerId),
    buyerName: req.user.name || "Buyer",
    produceId: String(produceId),
    cropName: devProduce.cropName || "Produce",
    date: selectedDate,
    startTime: slotSpec,
    endTime: `${spec.start} - ${spec.end}`,
    notes: body.notes,
  }).catch(() => {});

  return res.status(201).json({ success: true, booking: attachEnriched(booking, { userId: buyerId }) });
});

// ─── My inspection bookings (farmer side & buyer side) ─────────────────────
// GET /api/inspections/mine?role=farmer|buyer
router.get("/mine", async (req, res) => {
  const userId = req.user._id || req.user.id;
  const role = String(req.query.role || req.query.side || req.user.role || "").toLowerCase();

  let bookings = [];

  if (mongoose.connection.readyState === 1) {
    try {
      const userObjId = mongoose.Types.ObjectId.isValid(String(userId))
        ? new mongoose.Types.ObjectId(String(userId))
        : null;

      let filter;
      if (role === "farmer") {
        filter = userObjId
          ? { $or: [{ farmerId: userObjId }, { farmerId: String(userId) }] }
          : { farmerId: String(userId) };
      } else if (role === "buyer" || role === "wholesaler" || role === "retailer") {
        filter = userObjId
          ? { $or: [{ buyerId: userObjId }, { buyerId: String(userId) }] }
          : { buyerId: String(userId) };
      } else {
        filter = userObjId
          ? {
              $or: [
                { farmerId: userObjId },
                { farmerId: String(userId) },
                { buyerId: userObjId },
                { buyerId: String(userId) },
              ],
            }
          : { $or: [{ farmerId: String(userId) }, { buyerId: String(userId) }] };
      }

      const docs = await InspectionBooking.find(filter)
        .populate("farmerId", "name mobile location")
        .populate("buyerId", "name mobile location wholesalerProfile")
        .sort({ bookingDate: -1, createdAt: -1 })
        .limit(200);

      for (const doc of docs) {
        await ensureBookingStatus(doc);
        let farmerName = doc.farmerId?.name || "";
        let farmerMobile = doc.farmerId?.mobile || "";
        let buyerName = doc.buyerId?.name || "";
        let buyerMobile = doc.buyerId?.mobile || "";
        let buyerBusiness = doc.buyerId?.wholesalerProfile?.businessName || "";

        if (!farmerName) {
          try {
            const { findDevUserById } = await import("../models/DevUserStore.js");
            const u = findDevUserById(doc.farmerId);
            if (u) {
              farmerName = u.name;
              farmerMobile = u.mobile || farmerMobile;
            }
          } catch (_) {}
        }
        if (!buyerName) {
          try {
            const { findDevUserById } = await import("../models/DevUserStore.js");
            const u = findDevUserById(doc.buyerId);
            if (u) {
              buyerName = u.name;
              buyerMobile = u.mobile || buyerMobile;
              buyerBusiness = u.wholesalerProfile?.businessName || buyerBusiness;
            }
          } catch (_) {}
        }

        bookings.push({
          ...attachEnriched(doc, { userId }),
          farmerName: farmerName || "Verified Farmer",
          farmerMobile,
          buyerName: buyerName || "Verified Buyer",
          buyerMobile,
          buyerBusiness,
        });
      }
    } catch (err) {
      console.error("List inspection bookings DB error:", err.message);
    }
  }

  return res.json({ success: true, count: bookings.length, bookings });
});

// ─── Single booking (authorized only) ──────────────────────────────────────
// GET /api/inspections/:id
router.get("/:id", async (req, res) => {
  const viewer = req.user._id || req.user.id;

  if (mongoose.connection.readyState === 1) {
    const booking = await getBookingOr404(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: "not_found", message: "Inspection booking not found." });
    }
    const isFarmer = sign(booking.farmerId) === sign(viewer);
    const isBuyer = sign(booking.buyerId) === sign(viewer);
    if (!isFarmer && !isBuyer) {
      return res.status(403).json({
        error: "forbidden",
        message: "You are not authorized to view this inspection.",
      });
    }
    await ensureBookingStatus(booking);
    const obj = attachEnriched(booking, { userId: viewer });
    if (mongoose.connection.readyState === 1) {
      const [farmer, buyer] = await Promise.all([
        User.findById(booking.farmerId).select("name mobile location").catch(() => null),
        User.findById(booking.buyerId).select("name mobile location wholesalerProfile").catch(() => null),
      ]);
      obj.farmerName = farmer?.name || "";
      obj.farmerMobile = farmer?.mobile || "";
      obj.buyerName = buyer?.name || "";
      obj.buyerMobile = buyer?.mobile || "";
      obj.buyerBusiness = buyer?.wholesalerProfile?.businessName || "";
    }
    return res.json({ success: true, booking: obj });
  }

  return res.status(404).json({ error: "not_found", message: "Inspection booking not found." });
});

// ─── Confirm / reject / cancel ─────────────────────────────────────────────
// PATCH /api/inspections/:id/status  { status: "confirm"|"reject"|"cancel" }
router.patch("/:id/status", async (req, res) => {
  const viewer = req.user;
  const viewerId = viewer._id || viewer.id;
  const action = String(req.body.status || "").toLowerCase();
  const note = req.body.note ? String(req.body.note).slice(0, 500) : "";

  const allowedActions = ["confirm", "reject", "cancel"];
  if (!allowedActions.includes(action)) {
    return res.status(400).json({
      error: "validation",
      message: `status must be one of: ${allowedActions.join(", ")}`,
    });
  }

  let booking;
  if (mongoose.connection.readyState === 1) {
    booking = await getBookingOr404(req.params.id);
    if (!booking) {
      return res.status(404).json({ error: "not_found", message: "Inspection booking not found." });
    }

    const isFarmer = sign(booking.farmerId) === sign(viewerId);
    const isBuyer = sign(booking.buyerId) === sign(viewerId);
    if (!isFarmer && !isBuyer) {
      return res.status(403).json({
        error: "forbidden",
        message: "You are not authorized to update this inspection.",
      });
    }

    // Only the farmer can confirm or reject.
    if ((action === "confirm" || action === "reject") && !isFarmer) {
      return res.status(403).json({
        error: "forbidden",
        message: "Only the farmer who owns the produce can confirm or reject this booking.",
      });
    }

    if (action === "confirm") {
      if (booking.status !== "pending") {
        return res.status(400).json({ error: "invalid_transition", message: `Cannot confirm a booking with status "${booking.status}".` });
      }
      booking.status = "confirmed";
      booking.confirmedAt = new Date();
    }

    if (action === "reject") {
      if (booking.status !== "pending") {
        return res.status(400).json({ error: "invalid_transition", message: `Cannot reject a booking with status "${booking.status}".` });
      }
      booking.status = "rejected";
      booking.rejectedReason = note;
    }

    if (action === "cancel") {
      if (["completed", "rejected", "missed"].includes(booking.status)) {
        return res.status(400).json({ error: "invalid_transition", message: `Cannot cancel a booking with status "${booking.status}".` });
      }
      booking.status = "cancelled";
      if (note) booking.rejectedReason = note;
    }

    await booking.save();
    return res.json({ success: true, booking: attachEnriched(booking, { userId: viewerId }) });
  }

  return res.status(404).json({ error: "not_found", message: "Inspection booking not found." });
});

// ─── Join Live Inspection ─────────────────────────────────────────────────
// POST /api/inspections/:id/join
// Validates ownership + join window, binds the user to the session room.
router.post("/:id/join", async (req, res) => {
  const viewerId = req.user._id || req.user.id;

  let booking;
  if (mongoose.connection.readyState === 1) {
    booking = await getBookingOr404(req.params.id);
  }
  if (!booking) {
    return res.status(404).json({ error: "not_found", message: "Inspection booking not found." });
  }

  const isFarmer = sign(booking.farmerId) === sign(viewerId);
  const isBuyer = sign(booking.buyerId) === sign(viewerId);
  if (!isFarmer && !isBuyer) {
    return res.status(403).json({
      error: "forbidden",
      message: "Only the farmer and the booked buyer may join this inspection.",
    });
  }

  if (booking.status === "cancelled" || booking.status === "rejected") {
    return res.status(400).json({ error: "invalid_state", message: `This inspection was ${booking.status === "cancelled" ? "cancelled" : "rejected"}.` });
  }

  if (booking.status === "completed") {
    return res.status(400).json({ error: "invalid_state", message: "This inspection has already been completed." });
  }

  // Wait for farmer confirmation before the buyer can join, unless the farmer
  // is the one joining (farmer can join to wait for the buyer).
  if (booking.status === "pending" && isBuyer) {
    return res.status(400).json({
      error: "pending_confirmation",
      message: "The farmer has not confirmed this inspection yet.",
    });
  }

  const phaseInfo = computePhase(booking);
  if (!phaseInfo.canJoin) {
    return res.status(400).json({
      error: scheduleErrorCode(phaseInfo.phase),
      message:
        phaseInfo.phase === "upcoming"
          ? `The inspection is scheduled. Joining opens at ${formatDateTime(phaseInfo.joinFrom)}.`
          : phaseInfo.phase === "past"
          ? "The inspection window has passed."
          : "This inspection cannot be joined right now.",
      phase: phaseInfo.phase,
    });
  }

  if (!booking.startedAt) booking.startedAt = new Date();
  booking.status = "in_progress";

  if (mongoose.connection.readyState === 1) {
    try {
      await booking.save();
    } catch (_) {}
  }

  // Register the participant in the (ephemeral) signaling room.
  const roomKey = getRoomKey(booking);
  const session = SIGNAL_STORE.get(roomKey) || { messages: [], participants: new Set() };
  session.participants.add(String(viewerId));
  SIGNAL_STORE.set(roomKey, session);

  return res.json({
    success: true,
    booking: attachEnriched(booking, { userId: viewerId }),
    signaling: {
      sessionId: roomKey,
      participantCount: session.participants.size,
      connectedPeerCount: session.participants.size,
    },
  });
});

function scheduleErrorCode(phase) {
  return phase === "upcoming" ? "scheduled" : phase === "past" ? "missed" : "invalid_state";
}

function formatDateTime(d) {
  try {
    return new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return String(d);
  }
}

// ─── Signaling ─────────────────────────────────────────────────────────────
// REST polling signaling keyed strictly by the unique booking ID room.
// Only the two authorized participants (farmer and buyer) can post/read messages.

function getRoomKey(booking) {
  return String(booking._id || booking.id);
}

// POST /api/inspections/:id/signal  { type: "offer"|"answer"|"candidate"|"peer_joined"|"end", payload }
router.post("/:id/signal", async (req, res) => {
  const targetId = req.params.id;
  let booking;
  if (mongoose.connection.readyState === 1) {
    booking = await getBookingOr404(targetId);
  }
  if (!booking) {
    return res.status(404).json({ error: "not_found", message: "Inspection booking not found." });
  }
  const viewerId = req.user._id || req.user.id;
  const isFarmer = sign(booking.farmerId) === sign(viewerId);
  const isBuyer = sign(booking.buyerId) === sign(viewerId);
  if (!isFarmer && !isBuyer) {
    return res.status(403).json({ error: "forbidden", message: "Unauthorized to signal this session." });
  }

  const type = req.body.type;
  const allowedTypes = ["offer", "answer", "candidate", "peer_joined", "end"];
  if (!allowedTypes.includes(type)) {
    return res.status(400).json({ error: "validation", message: `type must be one of: ${allowedTypes.join(", ")}` });
  }

  const roomKey = getRoomKey(booking);
  const session = SIGNAL_STORE.get(roomKey) || { messages: [], participants: new Set() };
  session.participants.add(String(viewerId));

  // If a new offer is being posted (e.g. initial call or renegotiation),
  // prune previous offer/answer messages so the handshake starts cleanly.
  if (type === "offer") {
    session.messages = session.messages.filter((m) => m.type !== "offer" && m.type !== "answer");
  }

  session.messages.push({
    id: crypto.randomUUID(),
    from: String(viewerId),
    type,
    payload: req.body.payload || null,
    createdAt: new Date().toISOString(),
  });

  if (session.messages.length > 200) {
    session.messages.splice(0, session.messages.length - 200);
  }
  SIGNAL_STORE.set(roomKey, session);

  return res.json({ success: true, queued: true });
});

// GET /api/inspections/:id/signal (poll inbox from the other participant)
router.get("/:id/signal", async (req, res) => {
  const targetId = req.params.id;
  let booking;
  if (mongoose.connection.readyState === 1) {
    booking = await getBookingOr404(targetId);
  }
  if (!booking) {
    return res.status(404).json({ error: "not_found", message: "Inspection booking not found." });
  }
  const viewerId = req.user._id || req.user.id;
  const isFarmer = sign(booking.farmerId) === sign(viewerId);
  const isBuyer = sign(booking.buyerId) === sign(viewerId);
  if (!isFarmer && !isBuyer) {
    return res.status(403).json({ error: "forbidden", message: "Unauthorized to read this session." });
  }

  const roomKey = getRoomKey(booking);
  const session = SIGNAL_STORE.get(roomKey);
  const messages = (session?.messages || []).filter((m) => sign(m.from) !== sign(viewerId));

  return res.json({ success: true, messages });
});

// POST /api/inspections/:id/end   — mark call completed
router.post("/:id/end", async (req, res) => {
  const viewerId = req.user._id || req.user.id;
  let booking;
  if (mongoose.connection.readyState === 1) {
    booking = await getBookingOr404(req.params.id);
  }
  if (!booking) {
    return res.status(404).json({ error: "not_found", message: "Inspection booking not found." });
  }
  const isFarmer = sign(booking.farmerId) === sign(viewerId);
  const isBuyer = sign(booking.buyerId) === sign(viewerId);
  if (!isFarmer && !isBuyer) {
    return res.status(403).json({ error: "forbidden", message: "Unauthorized to end this session." });
  }

  if (booking.status === "in_progress" || booking.status === "confirmed" || booking.status === "scheduled") {
    booking.status = "completed";
    booking.completedAt = new Date();
    if (mongoose.connection.readyState === 1) {
      try {
        await booking.save();
      } catch (_) {}
    }
  }

  const roomKey = getRoomKey(booking);
  SIGNAL_STORE.delete(roomKey);

  return res.json({ success: true, booking: attachEnriched(booking, { userId: viewerId }) });
});

export default router;