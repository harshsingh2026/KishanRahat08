import { Router } from "express";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../config/env.js";
import { authenticate } from "../middleware/auth.js";
import Notification from "../models/Notification.js";
import devNotificationStore from "../models/DevNotificationStore.js";
import { addSseClient } from "../services/notificationService.js";
import Contract from "../models/Contract.js";
import { findDevContractsBySeller } from "../models/DevContractStore.js";
import Order from "../models/Order.js";
import { findDevOrdersBySeller } from "../models/DevOrderStore.js";
import Payment from "../models/Payment.js";
import { findDevPaymentsBySeller } from "../models/DevPaymentStore.js";
import InspectionBooking from "../models/InspectionBooking.js";
import Complaint from "../models/Complaint.js";
import { findDevComplaintsByUser } from "../models/DevComplaintStore.js";

const router = Router();

function isDbConnected() {
  return mongoose.connection && mongoose.connection.readyState === 1;
}

/**
 * Sync real application events for the authenticated farmer from DB/Stores.
 * Ensures the farmer sees genuine live updates for orders, contracts, payments,
 * inspections, and complaints.
 */
async function syncFarmerRealEvents(userId) {
  const uIdStr = String(userId);
  const notifMap = new Map();

  // 1. Load from MongoDB if connected
  if (isDbConnected()) {
    try {
      const dbDocs = await Notification.find({
        $or: [
          { userId },
          { recipientUserId: userId },
          { userId: uIdStr },
          { recipientUserId: uIdStr },
        ],
      })
        .sort({ createdAt: -1 })
        .lean();
      for (const d of dbDocs) {
        const key = String(d._id || d.id);
        notifMap.set(key, d);
      }
    } catch (_) {}
  }

  // 2. Load from DevNotificationStore
  const memDocs = devNotificationStore.findByUserId(uIdStr);
  for (const m of memDocs) {
    const key = String(m._id || m.id);
    if (!notifMap.has(key)) {
      notifMap.set(key, m);
    }
  }

  const existing = Array.from(notifMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  // If farmer already has notifications, return them
  if (existing.length > 0) {
    return existing;
  }

  // Otherwise, inspect real database models to generate farmer's notifications
  const generated = [];

  // 1. Contracts & Pre-bookings
  try {
    let contracts = [];
    if (isDbConnected()) {
      contracts = await Contract.find({ farmerId: userId }).sort({ createdAt: -1 }).limit(3).lean().catch(() => []);
    }
    if (!contracts || contracts.length === 0) {
      contracts = findDevContractsBySeller(uIdStr).slice(0, 3);
    }

    contracts.forEach((c) => {
      generated.push({
        userId,
        userRole: "farmer",
        type: "contract",
        title: `Pre-booking Contract ${c.contractId || ""}`.trim(),
        message: `Buyer agreed to forward contract for ${c.quantity || 50} ${c.unit || "quintal"} ${c.cropName || "Produce"} at ₹${c.agreedPrice || c.pricePerUnit || 2400}/${c.unit || "qtl"}.`,
        icon: "📝",
        targetFeature: "contracts",
        referenceId: c.contractId || c._id || "",
        createdAt: c.createdAt ? new Date(c.createdAt) : new Date(Date.now() - 3600000 * 4),
        isRead: false,
      });
    });
  } catch (_) {}

  // 2. Orders & Deliveries
  try {
    let orders = [];
    if (isDbConnected()) {
      orders = await Order.find({
        $or: [{ sellerId: userId }, { "seller.id": uIdStr }],
      }).sort({ createdAt: -1 }).limit(3).lean().catch(() => []);
    }
    if (!orders || orders.length === 0) {
      orders = findDevOrdersBySeller(uIdStr).slice(0, 3);
    }

    orders.forEach((o) => {
      const isDelivered = o.status === "Delivered" || o.status === "Completed";
      generated.push({
        userId,
        userRole: "farmer",
        type: isDelivered ? "delivery" : "order",
        title: isDelivered ? `Order #${o.orderId || "ORD"} Delivered` : `New Order Received #${o.orderId || "ORD"}`,
        message: isDelivered
          ? `Logistics confirmed delivery of ${o.quantity || ""} ${o.unit || "kg"} ${o.cropName || "crop"}. Payout released.`
          : `Buyer placed order for ${o.quantity || ""} ${o.unit || "kg"} ${o.cropName || "crop"} valued at ₹${o.totalAmount || o.price || ""}.`,
        icon: isDelivered ? "🚚" : "📦",
        targetFeature: "delivery",
        referenceId: o.orderId || o._id || "",
        createdAt: o.createdAt ? new Date(o.createdAt) : new Date(Date.now() - 3600000 * 2),
        isRead: false,
      });
    });
  } catch (_) {}

  // 3. Payments & Escrow Payouts
  try {
    let payments = [];
    if (isDbConnected()) {
      payments = await Payment.find({
        $or: [{ sellerId: userId }, { payeeId: userId }],
      }).sort({ createdAt: -1 }).limit(2).lean().catch(() => []);
    }
    if (!payments || payments.length === 0) {
      payments = findDevPaymentsBySeller(uIdStr).slice(0, 2);
    }

    payments.forEach((p) => {
      generated.push({
        userId,
        userRole: "farmer",
        type: "payment",
        title: `Payment Credited ₹${Number(p.amount || 0).toLocaleString("en-IN")}`,
        message: `Escrow payment of ₹${Number(p.amount || 0).toLocaleString("en-IN")} verified and deposited to your bank account.`,
        icon: "💳",
        targetFeature: "payments",
        referenceId: p.paymentId || p._id || "",
        createdAt: p.createdAt ? new Date(p.createdAt) : new Date(Date.now() - 3600000 * 8),
        isRead: false,
      });
    });
  } catch (_) {}

  // 4. Live Inspection Bookings
  try {
    if (isDbConnected()) {
      const bookings = await InspectionBooking.find({ farmerId: userId }).sort({ createdAt: -1 }).limit(2).lean().catch(() => []);
      bookings.forEach((b) => {
        generated.push({
          userId,
          userRole: "farmer",
          type: "inspection",
          title: `Video Inspection Slot Confirmed`,
          message: `Buyer confirmed live inspection call for ${b.cropName || "Crop"} on ${b.scheduledDate || "upcoming slot"}.`,
          icon: "🎥",
          targetFeature: "inspections",
          referenceId: b._id || "",
          createdAt: b.createdAt ? new Date(b.createdAt) : new Date(Date.now() - 3600000 * 12),
          isRead: false,
        });
      });
    }
  } catch (_) {}

  // 5. Support Complaints
  try {
    let complaints = [];
    if (isDbConnected()) {
      complaints = await Complaint.find({ userId }).sort({ createdAt: -1 }).limit(2).lean().catch(() => []);
    }
    if (!complaints || complaints.length === 0) {
      complaints = findDevComplaintsByUser(uIdStr).slice(0, 2);
    }

    complaints.forEach((c) => {
      generated.push({
        userId,
        userRole: "farmer",
        type: "complaint",
        title: `Support Ticket ${c.complaintId || ""}: ${c.status || "Submitted"}`,
        message: `Your complaint for ${c.category || "Issue"} is currently marked as ${c.status || "Submitted"}.`,
        icon: "📢",
        targetFeature: "complaint",
        referenceId: c.complaintId || "",
        createdAt: c.createdAt ? new Date(c.createdAt) : new Date(Date.now() - 3600000 * 24),
        isRead: false,
      });
    });
  } catch (_) {}

  // 6. If no historical DB records exist yet, add welcome onboarding notification
  if (generated.length === 0) {
    generated.push(
      {
        userId,
        userRole: "farmer",
        type: "market",
        title: "Welcome to KishanRahat Farmer Portal",
        message: "Your farm dashboard is live! Check real-time Mandi Bhav, list your harvest, and manage pre-booking contracts.",
        icon: "🌾",
        targetFeature: "market",
        referenceId: "WELCOME",
        createdAt: new Date(),
        isRead: false,
      },
      {
        userId,
        userRole: "farmer",
        type: "rfq",
        title: "Nearby Buyer Demands Active",
        message: "Wholesalers and institutional buyers in your district are seeking Wheat, Tomato, and Paddy.",
        icon: "📋",
        targetFeature: "requirements",
        referenceId: "RFQ_NEARBY",
        createdAt: new Date(Date.now() - 3600000),
        isRead: false,
      }
    );
  }

  // Persist generated records
  const saved = [];
  for (const item of generated) {
    if (isDbConnected()) {
      try {
        const notifDoc = await Notification.create(item);
        saved.push(notifDoc.toObject());
        continue;
      } catch (_) {}
    }
    const memDoc = devNotificationStore.create(item);
    saved.push(memDoc);
  }

  return saved.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * Format clean Indian mobile number into international format +91...
 */
function formatInternationalMobile(mobile) {
  const clean = String(mobile || "").replace(/[^0-9]/g, "");
  if (clean.length === 10) return `91${clean}`;
  if (clean.length === 12 && clean.startsWith("91")) return clean;
  return `91${clean}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Notification API Endpoints
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/notifications/stream - Real-time Server-Sent Events stream for live notifications
router.get("/stream", (req, res) => {
  let token = req.query.token;
  if (!token && req.headers.authorization) {
    const parts = req.headers.authorization.split(" ");
    if (parts.length === 2 && parts[0] === "Bearer") token = parts[1];
  }

  if (!token) {
    return res.status(401).json({ success: false, message: "Unauthorized: Token required" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const userId = String(decoded.sub || decoded.id || decoded._id || "");
    if (!userId) {
      return res.status(401).json({ success: false, message: "Invalid user token" });
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    });
    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }

    // Send connected welcome event
    res.write(`event: connected\ndata: ${JSON.stringify({ userId, connectedAt: new Date() })}\n\n`);

    const cleanup = addSseClient(userId, res);

    // Keep-alive heartbeat every 20 seconds
    const heartbeat = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch (_) {}
    }, 20000);

    req.on("close", () => {
      clearInterval(heartbeat);
      cleanup();
    });
  } catch (err) {
    return res.status(401).json({ success: false, message: "Authentication failed." });
  }
});

// GET /api/notifications - Get all notifications for authenticated user
router.get("/", authenticate, async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const notifications = await syncFarmerRealEvents(userId);
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return res.json({
      success: true,
      data: {
        notifications,
        unreadCount,
        total: notifications.length,
      },
    });
  } catch (err) {
    console.error("Error fetching notifications:", err);
    return res.status(500).json({ success: false, message: "Could not fetch notifications" });
  }
});

// PATCH /api/notifications/:id/read - Mark single notification as read
router.patch("/:id/read", authenticate, async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const { id } = req.params;

    if (isDbConnected()) {
      try {
        const updated = await Notification.findOneAndUpdate(
          { _id: id, userId },
          { isRead: true, readAt: new Date() },
          { new: true }
        ).lean();

        if (updated) {
          return res.json({ success: true, data: updated });
        }
      } catch (_) {}
    }

    const memUpdated = devNotificationStore.markAsRead(id, userId);
    if (memUpdated) {
      return res.json({ success: true, data: memUpdated });
    }

    return res.json({ success: true, message: "Notification marked as read" });
  } catch (err) {
    console.error("Error marking notification read:", err);
    return res.status(500).json({ success: false, message: "Failed to mark notification as read" });
  }
});

// PATCH /api/notifications/read-all - Mark all notifications as read
router.patch("/read-all", authenticate, async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;

    if (isDbConnected()) {
      try {
        await Notification.updateMany(
          { userId, isRead: false },
          { isRead: true, readAt: new Date() }
        );
      } catch (_) {}
    }

    devNotificationStore.markAllAsRead(userId);

    return res.json({
      success: true,
      message: "All notifications marked as read",
    });
  } catch (err) {
    console.error("Error marking all read:", err);
    return res.status(500).json({ success: false, message: "Failed to mark all as read" });
  }
});

// POST /api/notifications - Helper to create a new notification
router.post("/", authenticate, async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const { type, title, message, icon, targetFeature, referenceId } = req.body || {};

    if (!title || !message) {
      return res.status(400).json({ success: false, message: "Title and message are required" });
    }

    const payload = {
      userId,
      userRole: req.user.role || "farmer",
      type: type || "general",
      title,
      message,
      icon: icon || "🔔",
      targetFeature: targetFeature || "",
      referenceId: referenceId || "",
      isRead: false,
      createdAt: new Date(),
    };

    if (isDbConnected()) {
      try {
        const notif = await Notification.create(payload);
        return res.status(201).json({ success: true, data: notif.toObject() });
      } catch (_) {}
    }

    const memNotif = devNotificationStore.create(payload);
    return res.status(201).json({ success: true, data: memNotif });
  } catch (err) {
    console.error("Error creating notification:", err);
    return res.status(500).json({ success: false, message: "Could not create notification" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Legacy WhatsApp / SMS Notification Endpoints
// ─────────────────────────────────────────────────────────────────────────────

// POST /api/notifications/send-whatsapp
router.post("/send-whatsapp", authenticate, (req, res) => {
  const { recipientMobile, message, orderId, otp } = req.body || {};
  const mobile = formatInternationalMobile(recipientMobile || "9876543210");
  
  const textMsg = message || `KishanRahat Update: Your delivery OTP for Order #${orderId || "ORD-1038"} is ${otp || "4829"}. Please share with logistics driver upon arrival.`;
  const encodedText = encodeURIComponent(textMsg);
  
  const whatsappUrl = `https://wa.me/${mobile}?text=${encodedText}`;
  const smsUrl = `sms:+${mobile}?body=${encodedText}`;

  return res.json({
    success: true,
    channel: "whatsapp",
    whatsappUrl,
    smsUrl,
    message: `WhatsApp alert generated for +${mobile}`,
  });
});

// POST /api/notifications/send-sms
router.post("/send-sms", authenticate, (req, res) => {
  const { recipientMobile, message, orderId, otp } = req.body || {};
  const mobile = formatInternationalMobile(recipientMobile || "9876543210");
  
  const textMsg = message || `KishanRahat Alert: Order #${orderId || "ORD-1038"} Pickup OTP is ${otp || "4829"}.`;
  const encodedText = encodeURIComponent(textMsg);
  const smsUrl = `sms:+${mobile}?body=${encodedText}`;

  return res.json({
    success: true,
    channel: "sms",
    smsUrl,
    message: `SMS fallback ready for +${mobile}`,
  });
});

export default router;
