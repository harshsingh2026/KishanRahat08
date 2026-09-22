import { Router } from "express";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import Contract from "../models/Contract.js";
import User from "../models/User.js";
import OrderFeedback from "../models/OrderFeedback.js";
import { authenticate } from "../middleware/auth.js";
import { findDevOrderById } from "../models/DevOrderStore.js";
import { findDevContractById } from "../models/DevContractStore.js";
import {
  createDevFeedback,
  findDevFeedbackByOrderAndUser,
  findDevFeedbacksByOrder,
  findDevFeedbacksByUser,
} from "../models/DevOrderFeedbackStore.js";
import { dispatchNotification } from "../services/notificationService.js";

const router = Router();
router.use(authenticate);

/**
 * Helper to fetch order or contract doc with populated references
 */
async function getOrderOrContract(orderId) {
  if (mongoose.connection.readyState === 1) {
    if (mongoose.Types.ObjectId.isValid(orderId)) {
      const doc = await Order.findById(orderId)
        .populate("buyerId", "name mobile location primaryRole role")
        .populate("sellerId", "name mobile location primaryRole role")
        .populate("farmerId", "name mobile location");
      if (doc) return { doc, isOrder: true };
    }
    const docByNum = await Order.findOne({ orderNumber: orderId })
      .populate("buyerId", "name mobile location primaryRole role")
      .populate("sellerId", "name mobile location primaryRole role")
      .populate("farmerId", "name mobile location");
    if (docByNum) return { doc: docByNum, isOrder: true };

    if (mongoose.Types.ObjectId.isValid(orderId)) {
      const contractDoc = await Contract.findById(orderId)
        .populate("buyerId", "name mobile location primaryRole role")
        .populate("sellerId", "name mobile location primaryRole role");
      if (contractDoc) return { doc: contractDoc, isOrder: false };
    }
    const contractByNum = await Contract.findOne({ contractNumber: orderId })
      .populate("buyerId", "name mobile location primaryRole role")
      .populate("sellerId", "name mobile location primaryRole role");
    if (contractByNum) return { doc: contractByNum, isOrder: false };
  }

  const devOrder = findDevOrderById(orderId);
  if (devOrder) return { doc: devOrder, isOrder: true };
  const devContract = findDevContractById(orderId);
  if (devContract) return { doc: devContract, isOrder: false };

  return { doc: null, isOrder: false };
}

/**
 * POST /api/orders/:orderId/feedback
 * Submit feedback for a COMPLETED order.
 * Supported relationships:
 * - Bulk Buyer -> Farmer
 * - Farmer -> Bulk Buyer
 * - Bulk Buyer / Farmer -> Logistics
 */
export async function submitOrderFeedback(req, res) {
  const { orderId } = req.params;
  const callerId = String(req.user._id || req.user.id);
  const callerRole = String(req.user.primaryRole || req.user.role || (Array.isArray(req.user.roles) ? req.user.roles[0] : "wholesaler")).toLowerCase();
  const callerName = req.user.name || req.user.businessName || "Verified User";

  const { targetType, rating, categoryRatings = {}, feedbackText = "" } = req.body || {};

  // 1. Validation of rating inputs
  if (!targetType || !["farmer", "buyer", "logistics"].includes(String(targetType).toLowerCase())) {
    return res.status(400).json({
      error: "invalid_target",
      message: "targetType must be one of: 'farmer', 'buyer', or 'logistics'.",
    });
  }

  const numRating = Number(rating);
  if (!Number.isFinite(numRating) || numRating < 1 || numRating > 5) {
    return res.status(400).json({
      error: "invalid_rating",
      message: "Rating must be a number between 1 and 5.",
    });
  }

  try {
    // 2. Locate order / contract
    const { doc } = await getOrderOrContract(orderId);
    if (!doc) {
      return res.status(404).json({
        error: "not_found",
        message: `Order #${orderId} not found.`,
      });
    }

    // 3. Completion check: feedback is ONLY allowed for completed orders
    const isCompleted =
      doc.completed === true ||
      doc.deliveryStatus === "COMPLETED" ||
      doc.status === "completed" ||
      doc.deliveryStatus === "SETTLED" ||
      (doc.status === "delivered" && doc.deliveryStatus === "DELIVERED");

    if (!isCompleted) {
      return res.status(400).json({
        error: "order_not_completed",
        message: `Feedback cannot be submitted before order completion. Current status: ${doc.deliveryStatus || doc.status}.`,
      });
    }

    // 4. Resolve participants
    const orderDocId = String(doc.orderNumber || doc.contractNumber || doc._id || doc.id);
    const orderMongoId = mongoose.Types.ObjectId.isValid(doc._id) ? doc._id : null;

    const buyerId = String(doc.buyerId?._id || doc.buyerId?.id || doc.buyerId || doc.bulkBuyerId || doc.wholesalerId || doc.retailerId || "");
    const sellerId = String(doc.sellerId?._id || doc.sellerId?.id || doc.sellerId || doc.farmerId?._id || doc.farmerId || "");
    const logisticsId = String(
      doc.logisticsBooking?.assignedDriver?.id ||
      doc.logisticsBooking?.assignedDriver?._id ||
      doc.logisticsBooking?.partnerId ||
      doc.logisticsPartnerId ||
      doc.driverId ||
      ""
    );

    const isBuyer = callerId === buyerId;
    const isSeller = callerId === sellerId;
    const isLogistics = callerId === logisticsId;

    if (!isBuyer && !isSeller && !isLogistics) {
      return res.status(403).json({
        error: "unauthorized",
        message: "You are not a participant in this order and cannot submit feedback.",
      });
    }

    const normTarget = String(targetType).toLowerCase();
    let toUserId = null;
    let toRole = normTarget;
    let toUserName = "";

    // Validate relationship rules
    if (normTarget === "farmer") {
      if (!isBuyer) {
        return res.status(403).json({
          error: "forbidden",
          message: "Only the buyer of this completed order can submit feedback for the farmer.",
        });
      }
      toUserId = sellerId ? (mongoose.Types.ObjectId.isValid(sellerId) ? sellerId : null) : null;
      toRole = "farmer";
      toUserName = doc.sellerId?.name || "Farmer";
    } else if (normTarget === "buyer") {
      if (!isSeller) {
        return res.status(403).json({
          error: "forbidden",
          message: "Only the farmer/seller of this completed order can submit feedback for the bulk buyer.",
        });
      }
      toUserId = buyerId ? (mongoose.Types.ObjectId.isValid(buyerId) ? buyerId : null) : null;
      toRole = "wholesaler";
      toUserName = doc.buyerId?.name || "Bulk Buyer";
    } else if (normTarget === "logistics") {
      if (!isBuyer && !isSeller) {
        return res.status(403).json({
          error: "forbidden",
          message: "Only the buyer or farmer of this completed order can rate the logistics provider.",
        });
      }
      toUserId = logisticsId && mongoose.Types.ObjectId.isValid(logisticsId) ? logisticsId : null;
      toRole = "logistics";
      toUserName = doc.logisticsBooking?.partnerName || doc.logisticsBooking?.assignedDriver?.name || "Logistics Partner";
    }

    // 5. Prevent duplicate ratings: check if caller already rated this target for this order
    if (mongoose.connection.readyState === 1) {
      const existing = await OrderFeedback.findOne({
        orderId: orderDocId,
        fromUserId: callerId,
        targetType: normTarget,
      });
      if (existing) {
        return res.status(400).json({
          error: "duplicate_feedback",
          message: `You have already submitted feedback for the ${normTarget} on order #${orderDocId}.`,
        });
      }
    } else {
      const existingDev = findDevFeedbackByOrderAndUser(orderDocId, callerId, normTarget);
      if (existingDev) {
        return res.status(400).json({
          error: "duplicate_feedback",
          message: `You have already submitted feedback for the ${normTarget} on order #${orderDocId}.`,
        });
      }
    }

    // 6. Create and persist feedback in MongoDB
    let savedFeedback = null;
    if (mongoose.connection.readyState === 1) {
      const feedbackDoc = new OrderFeedback({
        orderId: orderDocId,
        orderMongoId: orderMongoId || undefined,
        fromUserId: callerId,
        fromRole: callerRole,
        fromUserName: callerName,
        toUserId: toUserId || undefined,
        toRole,
        toUserName,
        targetType: normTarget,
        rating: numRating,
        categoryRatings,
        feedbackText: String(feedbackText).trim(),
      });
      await feedbackDoc.save();
      savedFeedback = feedbackDoc.toJSON ? feedbackDoc.toJSON() : feedbackDoc;
    } else {
      savedFeedback = createDevFeedback({
        orderId: orderDocId,
        orderMongoId: orderMongoId ? String(orderMongoId) : null,
        fromUserId: callerId,
        fromRole: callerRole,
        fromUserName: callerName,
        toUserId,
        toRole,
        toUserName,
        targetType: normTarget,
        rating: numRating,
        categoryRatings,
        feedbackText: String(feedbackText).trim(),
      });
    }

    // 7. Dispatch real-time notification to the rated participant
    if (toUserId) {
      dispatchNotification({
        recipientUserId: toUserId,
        type: "feedback",
        title: `New ${numRating}★ Rating Received`,
        message: `${callerName} left feedback for completed Order #${orderDocId}: "${String(feedbackText).slice(0, 80)}"`,
        targetFeature: "orders",
        metadata: {
          orderId: orderDocId,
          rating: numRating,
          fromRole: callerRole,
          fromUserName: callerName,
        },
      });
    }

    return res.status(201).json({
      success: true,
      message: `Feedback for ${normTarget} submitted successfully.`,
      feedback: savedFeedback,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({
        error: "duplicate_feedback",
        message: "Duplicate feedback prevented. You have already rated this participant.",
      });
    }
    console.error("Submit order feedback error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not submit feedback." });
  }
}

/**
 * GET /api/orders/:orderId/feedback
 * Fetch feedback submitted for a specific completed order.
 */
export async function getOrderFeedback(req, res) {
  const { orderId } = req.params;
  const callerId = String(req.user._id || req.user.id);

  try {
    const { doc } = await getOrderOrContract(orderId);
    if (!doc) {
      return res.status(404).json({ error: "not_found", message: "Order not found." });
    }

    const orderDocId = String(doc.orderNumber || doc.contractNumber || doc._id || doc.id);
    const buyerId = String(doc.buyerId?._id || doc.buyerId?.id || doc.buyerId || doc.bulkBuyerId || doc.wholesalerId || doc.retailerId || "");
    const sellerId = String(doc.sellerId?._id || doc.sellerId?.id || doc.sellerId || doc.farmerId?._id || doc.farmerId || "");
    const logisticsId = String(doc.logisticsBooking?.assignedDriver?.id || doc.logisticsBooking?.partnerId || doc.logisticsPartnerId || "");

    const isBuyer = callerId === buyerId;
    const isSeller = callerId === sellerId;
    const isLogistics = callerId === logisticsId;
    const isAdmin = req.user.role === "admin" || req.user.primaryRole === "admin";

    if (!isBuyer && !isSeller && !isLogistics && !isAdmin) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to view feedback for this order." });
    }

    let feedbacks = [];
    if (mongoose.connection.readyState === 1) {
      feedbacks = await OrderFeedback.find({ orderId: orderDocId }).sort({ createdAt: -1 }).lean();
    } else {
      feedbacks = findDevFeedbacksByOrder(orderDocId);
    }

    const submittedByCaller = feedbacks.filter((f) => String(f.fromUserId) === callerId);
    const submittedTargetTypes = new Set(submittedByCaller.map((f) => f.targetType));

    // Determine pending feedback options for the caller
    const eligibleTargets = [];
    if (isBuyer) {
      if (!submittedTargetTypes.has("farmer")) eligibleTargets.push("farmer");
      if (!submittedTargetTypes.has("logistics")) eligibleTargets.push("logistics");
    } else if (isSeller) {
      if (!submittedTargetTypes.has("buyer")) eligibleTargets.push("buyer");
      if (!submittedTargetTypes.has("logistics")) eligibleTargets.push("logistics");
    }

    return res.json({
      success: true,
      orderId: orderDocId,
      feedbacks,
      submittedByCaller,
      pendingEligibleTargets: eligibleTargets,
      count: feedbacks.length,
    });
  } catch (err) {
    console.error("Get order feedback error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch order feedback." });
  }
}

/**
 * GET /api/feedback/user/:userId
 * Public reputation & feedback summary for a user.
 */
router.get("/user/:userId", async (req, res) => {
  const { userId } = req.params;
  try {
    let reviews = [];
    if (mongoose.connection.readyState === 1) {
      reviews = await OrderFeedback.find({ toUserId: userId }).sort({ createdAt: -1 }).lean();
    } else {
      reviews = findDevFeedbacksByUser(userId).filter((f) => String(f.toUserId) === String(userId));
    }

    const count = reviews.length;
    const avgRating = count > 0 ? Math.round((reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / count) * 10) / 10 : 5.0;

    return res.json({
      success: true,
      userId,
      totalReviews: count,
      averageRating: avgRating,
      reviews,
    });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

/**
 * GET /api/feedback/my-feedback
 * Retrieve feedback submitted and received by authenticated user.
 */
router.get("/my-feedback", async (req, res) => {
  const userId = String(req.user._id || req.user.id);
  try {
    let given = [];
    let received = [];

    if (mongoose.connection.readyState === 1) {
      [given, received] = await Promise.all([
        OrderFeedback.find({ fromUserId: userId }).sort({ createdAt: -1 }).lean(),
        OrderFeedback.find({ toUserId: userId }).sort({ createdAt: -1 }).lean(),
      ]);
    } else {
      given = findDevFeedbacksByUser(userId).filter((f) => String(f.fromUserId) === userId);
      received = findDevFeedbacksByUser(userId).filter((f) => String(f.toUserId) === userId);
    }

    return res.json({
      success: true,
      givenCount: given.length,
      receivedCount: received.length,
      feedbackGiven: given,
      feedbackReceived: received,
    });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

router.post("/orders/:orderId", submitOrderFeedback);
router.get("/orders/:orderId", getOrderFeedback);

export default router;
