import { Router } from "express";
import mongoose from "mongoose";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import multer from "multer";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../config/env.js";
import Complaint from "../models/Complaint.js";
import User from "../models/User.js";
import { saveDevComplaint, findDevComplaintById, findDevComplaintsByUser } from "../models/DevComplaintStore.js";
import { notifyComplaintUpdated } from "../services/notificationService.js";

const router = Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const complaintsUploadDir = path.resolve(__dirname, "../../uploads/complaints");
if (!fs.existsSync(complaintsUploadDir)) {
  fs.mkdirSync(complaintsUploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, complaintsUploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || "") || ".jpg";
    const uniqueName = `cmp_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB max
});

export const VALID_CATEGORIES = [
  "Order Problem",
  "Payment Problem",
  "Pickup Problem",
  "Delivery Problem",
  "Product/Quality Problem",
  "Account/Login Problem",
  "Technical Problem",
  "Other",
];

// Helper to optionally extract authenticated user without forcing 401
function extractUserFromReq(req) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      const decoded = jwt.verify(token, JWT_SECRET);
      return decoded;
    }
  } catch (_) {}
  return null;
}

// Generate human-friendly unique Complaint ID: CMP-YYYYMMDD-XXXX
function generateComplaintId() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `CMP-${dateStr}-${randomSuffix}`;
}

// ─── POST /api/complaints ──────────────────────────────────────────────────
// Create/Submit a new complaint
router.post("/", upload.single("attachment"), async (req, res) => {
  try {
    const body = req.body || {};
    const category = String(body.category || "").trim();
    const description = String(body.description || "").trim();
    const orderId = String(body.orderId || "").trim();

    const errors = [];
    if (!category) {
      errors.push("Complaint category is required.");
    } else if (!VALID_CATEGORIES.includes(category)) {
      errors.push(`Invalid category. Must be one of: ${VALID_CATEGORIES.join(", ")}`);
    }

    if (!description) {
      errors.push("Complaint description is required.");
    } else if (description.length < 5) {
      errors.push("Description must be at least 5 characters long.");
    } else if (description.length > 2000) {
      errors.push("Description cannot exceed 2000 characters.");
    }

    if (errors.length > 0) {
      return res.status(400).json({
        error: "validation_error",
        message: errors.join(" "),
        errors,
      });
    }

    const decodedUser = extractUserFromReq(req);
    let userId = decodedUser ? (decodedUser.sub || decodedUser._id || decodedUser.id) : null;
    let userName = decodedUser?.name || "";
    let userMobile = decodedUser?.mobile || "";
    let userRole = decodedUser?.role || "user";

    // If userId exists in DB, fetch freshest info
    if (userId && mongoose.connection.readyState === 1) {
      try {
        const u = await User.findById(userId).select("name mobile role");
        if (u) {
          userName = u.name || userName;
          userMobile = u.mobile || userMobile;
          userRole = u.role || userRole;
        }
      } catch (_) {}
    }

    let attachmentUrl = "";
    let attachmentName = "";
    if (req.file) {
      attachmentUrl = `/uploads/complaints/${req.file.filename}`;
      attachmentName = req.file.originalname || req.file.filename;
    } else if (body.attachmentUrl) {
      attachmentUrl = String(body.attachmentUrl);
      attachmentName = String(body.attachmentName || "attachment");
    }

    let complaintId = generateComplaintId();

    if (mongoose.connection.readyState === 1) {
      // Ensure unique complaintId in rare collision
      let exists = await Complaint.findOne({ complaintId });
      while (exists) {
        complaintId = generateComplaintId();
        exists = await Complaint.findOne({ complaintId });
      }

      const complaint = await Complaint.create({
        complaintId,
        userId: userId && mongoose.Types.ObjectId.isValid(String(userId)) ? userId : null,
        userName,
        userMobile,
        userRole,
        category,
        description,
        orderId,
        attachmentUrl,
        attachmentName,
        status: "Submitted",
      });

      if (userId) {
        notifyComplaintUpdated({
          userId,
          complaintId: complaint.complaintId,
          category: complaint.category,
          status: complaint.status,
          supportResponse: "Complaint submitted successfully. Ticket ID generated.",
        }).catch(() => {});
      }

      return res.status(201).json({
        success: true,
        message: "Complaint submitted successfully.",
        complaint: {
          id: String(complaint._id),
          complaintId: complaint.complaintId,
          status: complaint.status,
          category: complaint.category,
          description: complaint.description,
          orderId: complaint.orderId,
          attachmentUrl: complaint.attachmentUrl,
          attachmentName: complaint.attachmentName,
          userName: complaint.userName,
          createdAt: complaint.createdAt,
        },
      });
    }

    // Dev fallback store
    const devRecord = saveDevComplaint({
      complaintId,
      userId: userId ? String(userId) : null,
      userName,
      userMobile,
      userRole,
      category,
      description,
      orderId,
      attachmentUrl,
      attachmentName,
      status: "Submitted",
      createdAt: new Date(),
    });

    if (userId) {
      notifyComplaintUpdated({
        userId,
        complaintId: devRecord.complaintId,
        category: devRecord.category,
        status: devRecord.status,
        supportResponse: "Complaint submitted successfully. Ticket ID generated.",
      }).catch(() => {});
    }

    return res.status(201).json({
      success: true,
      message: "Complaint submitted successfully.",
      complaint: devRecord,
    });
  } catch (err) {
    console.error("Submit complaint error:", err);
    return res.status(500).json({
      error: "server_error",
      message: err.message || "Failed to submit complaint. Please try again.",
    });
  }
});

export const VALID_STATUSES = [
  "Submitted",
  "Under Review",
  "In Progress",
  "Resolved",
  "Reopened",
  "Closed",
];

// ─── GET /api/complaints/mine ──────────────────────────────────────────────
// List authenticated user's submitted complaints
router.get("/mine", async (req, res) => {
  const user = extractUserFromReq(req);
  if (!user) {
    return res.status(401).json({
      error: "unauthorized",
      message: "Please log in to view your complaints.",
    });
  }

  const userId = user.sub || user._id || user.id;

  if (mongoose.connection.readyState === 1) {
    try {
      const filter = mongoose.Types.ObjectId.isValid(String(userId))
        ? { $or: [{ userId: new mongoose.Types.ObjectId(String(userId)) }, { userId: String(userId) }] }
        : { userId: String(userId) };

      const complaints = await Complaint.find(filter)
        .sort({ createdAt: -1 })
        .limit(100);

      return res.json({
        success: true,
        count: complaints.length,
        complaints: complaints.map((c) => ({
          id: String(c._id),
          complaintId: c.complaintId,
          category: c.category,
          description: c.description,
          orderId: c.orderId || "",
          attachmentUrl: c.attachmentUrl || "",
          attachmentName: c.attachmentName || "",
          status: c.status || "Submitted",
          supportResponse: c.supportResponse || c.resolutionNotes || "",
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        })),
      });
    } catch (err) {
      console.error("Fetch my complaints error:", err);
      return res.status(500).json({ error: "server_error", message: "Failed to fetch complaints." });
    }
  }

  // Dev fallback store
  const devList = findDevComplaintsByUser(userId);
  return res.json({
    success: true,
    count: devList.length,
    complaints: devList,
  });
});

// ─── GET /api/complaints/categories ────────────────────────────────────────
router.get("/categories", (req, res) => {
  return res.json({ success: true, categories: VALID_CATEGORIES, statuses: VALID_STATUSES });
});

// ─── GET /api/complaints/:id ───────────────────────────────────────────────
router.get("/:id", async (req, res) => {
  const targetId = req.params.id;
  const user = extractUserFromReq(req);
  const userId = user ? String(user.sub || user._id || user.id) : null;
  const userRole = user ? String(user.role || "") : "";

  if (mongoose.connection.readyState === 1) {
    let complaint = null;
    if (mongoose.Types.ObjectId.isValid(targetId)) {
      complaint = await Complaint.findById(targetId).catch(() => null);
    }
    if (!complaint) {
      complaint = await Complaint.findOne({ complaintId: targetId }).catch(() => null);
    }

    if (!complaint) {
      return res.status(404).json({ error: "not_found", message: "Complaint not found." });
    }

    // Strict data isolation: if complaint has a userId, only that user (or admin) can view it
    if (complaint.userId && userId && String(complaint.userId) !== userId && userRole !== "admin") {
      return res.status(403).json({
        error: "forbidden",
        message: "You are not authorized to view this complaint.",
      });
    }

    return res.json({
      success: true,
      complaint: {
        id: String(complaint._id),
        complaintId: complaint.complaintId,
        category: complaint.category,
        description: complaint.description,
        orderId: complaint.orderId || "",
        attachmentUrl: complaint.attachmentUrl || "",
        attachmentName: complaint.attachmentName || "",
        status: complaint.status || "Submitted",
        supportResponse: complaint.supportResponse || complaint.resolutionNotes || "",
        userName: complaint.userName,
        createdAt: complaint.createdAt,
        updatedAt: complaint.updatedAt,
      },
    });
  }

  const devCmp = findDevComplaintById(targetId);
  if (!devCmp) {
    return res.status(404).json({ error: "not_found", message: "Complaint not found." });
  }

  if (devCmp.userId && userId && String(devCmp.userId) !== userId && userRole !== "admin") {
    return res.status(403).json({
      error: "forbidden",
      message: "You are not authorized to view this complaint.",
    });
  }

  return res.json({ success: true, complaint: devCmp });
});

// ─── PATCH /api/complaints/:id/status ──────────────────────────────────────
// Update complaint status or support response (reopen / resolve / review)
router.patch("/:id/status", async (req, res) => {
  const targetId = req.params.id;
  const body = req.body || {};
  const status = String(body.status || "").trim();
  const supportResponse = String(body.supportResponse || body.resolutionNotes || "").trim();

  if (status && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({
      error: "validation_error",
      message: `Invalid status. Must be one of: ${VALID_STATUSES.join(", ")}`,
    });
  }

  if (mongoose.connection.readyState === 1) {
    let complaint = null;
    if (mongoose.Types.ObjectId.isValid(targetId)) {
      complaint = await Complaint.findById(targetId).catch(() => null);
    }
    if (!complaint) {
      complaint = await Complaint.findOne({ complaintId: targetId }).catch(() => null);
    }

    if (!complaint) {
      return res.status(404).json({ error: "not_found", message: "Complaint not found." });
    }

    if (status) complaint.status = status;
    if (supportResponse) {
      complaint.supportResponse = supportResponse;
      complaint.resolutionNotes = supportResponse;
    }

    await complaint.save();

    if (complaint.userId) {
      notifyComplaintUpdated({
        userId: complaint.userId,
        complaintId: complaint.complaintId,
        category: complaint.category,
        status: complaint.status,
        supportResponse: complaint.supportResponse,
      }).catch(() => {});
    }

    return res.json({
      success: true,
      message: `Complaint updated to ${complaint.status}.`,
      complaint: {
        id: String(complaint._id),
        complaintId: complaint.complaintId,
        status: complaint.status,
        supportResponse: complaint.supportResponse,
        updatedAt: complaint.updatedAt,
      },
    });
  }

  const devCmp = findDevComplaintById(targetId);
  if (!devCmp) {
    return res.status(404).json({ error: "not_found", message: "Complaint not found." });
  }

  if (status) devCmp.status = status;
  if (supportResponse) {
    devCmp.supportResponse = supportResponse;
    devCmp.resolutionNotes = supportResponse;
  }
  devCmp.updatedAt = new Date();

  if (devCmp.userId) {
    notifyComplaintUpdated({
      userId: devCmp.userId,
      complaintId: devCmp.complaintId,
      category: devCmp.category,
      status: devCmp.status,
      supportResponse: devCmp.supportResponse,
    }).catch(() => {});
  }

  return res.json({
    success: true,
    message: `Complaint updated to ${devCmp.status}.`,
    complaint: devCmp,
  });
});

export default router;
