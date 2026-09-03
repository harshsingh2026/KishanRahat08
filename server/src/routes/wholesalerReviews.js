import { Router } from "express";
import mongoose from "mongoose";
import WholesalerReview from "../models/WholesalerReview.js";
import Order from "../models/Order.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);

// Shared in-memory store for fallback offline resilience
const FALLBACK_REVIEWS = [
  {
    id: "rev_demo_101",
    _id: "rev_demo_101",
    orderId: "ORD-7711",
    wholesalerId: "dev_user_1788281929711_230",
    buyerId: "dev_user_buyer1",
    buyerName: "Anita General Store",
    overallRating: 5,
    fairPricingRating: 5,
    orderAccuracyRating: 5,
    fulfillmentRating: 4,
    reviewText: "Excellent quality tomatoes at exact mandi benchmark rates. Timely dispatch!",
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: "rev_demo_102",
    _id: "rev_demo_102",
    orderId: "ORD-7678",
    wholesalerId: "dev_user_1788281929711_230",
    buyerId: "dev_user_buyer2",
    buyerName: "Kishan Retail Mart",
    overallRating: 4,
    fairPricingRating: 4,
    orderAccuracyRating: 5,
    fulfillmentRating: 5,
    reviewText: "Grain quality was Grade A as listed. Good packaging.",
    createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
  },
];

// Helper: Calculate aggregate reputation statistics from a list of review records
function calculateReputation(reviews) {
  if (!reviews || reviews.length === 0) {
    return {
      totalReviews: 0,
      averageOverall: 0,
      averageFairPricing: 0,
      averageOrderAccuracy: 0,
      averageFulfillment: 0,
    };
  }

  const count = reviews.length;
  const sumOverall = reviews.reduce((s, r) => s + (Number(r.overallRating) || 0), 0);
  const sumFair = reviews.reduce((s, r) => s + (Number(r.fairPricingRating) || 0), 0);
  const sumAcc = reviews.reduce((s, r) => s + (Number(r.orderAccuracyRating) || 0), 0);
  const sumFulfill = reviews.reduce((s, r) => s + (Number(r.fulfillmentRating) || 0), 0);

  return {
    totalReviews: count,
    averageOverall: Math.round((sumOverall / count) * 10) / 10,
    averageFairPricing: Math.round((sumFair / count) * 10) / 10,
    averageOrderAccuracy: Math.round((sumAcc / count) * 10) / 10,
    averageFulfillment: Math.round((sumFulfill / count) * 10) / 10,
  };
}

// GET /api/wholesalers/:id/reputation
// Public reputation score & reviews for a wholesaler
router.get("/:id/reputation", async (req, res) => {
  const wholesalerId = req.params.id;

  if (mongoose.connection.readyState === 1) {
    try {
      const dbReviews = await WholesalerReview.find({ wholesalerId }).sort({ createdAt: -1 });
      const reputation = calculateReputation(dbReviews);
      return res.json({ success: true, wholesalerId, reputation, reviews: dbReviews });
    } catch (err) {
      console.error("Fetch wholesaler reputation DB error:", err.message);
    }
  }

  // Fallback store
  const matched = FALLBACK_REVIEWS.filter((r) => String(r.wholesalerId) === String(wholesalerId));
  const reputation = calculateReputation(matched);
  return res.json({ success: true, wholesalerId, reputation, reviews: matched });
});

// POST /api/wholesalers/:id/reviews
// Submit a rating/review for a completed order with a wholesaler
router.post("/:id/reviews", async (req, res) => {
  const wholesalerId = req.params.id;
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { orderId, overallRating, fairPricingRating, orderAccuracyRating, fulfillmentRating, reviewText } = body;

  const buyerId = String(req.user._id || req.user.id);
  const buyerName = req.user.name || req.user.businessName || "Verified Buyer";

  const errors = [];
  if (!orderId || typeof orderId !== "string") {
    errors.push("orderId is required.");
  }
  const validateStar = (val, name) => {
    const num = Number(val);
    if (!Number.isInteger(num) || num < 1 || num > 5) {
      errors.push(`${name} must be an integer rating between 1 and 5 stars.`);
    }
    return num;
  };

  const ovr = validateStar(overallRating, "overallRating");
  const fair = validateStar(fairPricingRating, "fairPricingRating");
  const acc = validateStar(orderAccuracyRating, "orderAccuracyRating");
  const ful = validateStar(fulfillmentRating, "fulfillmentRating");

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  // Duplicate Check: Check if this orderId has already been rated
  const duplicateFallback = FALLBACK_REVIEWS.some((r) => String(r.orderId) === String(orderId));
  if (duplicateFallback) {
    return res.status(409).json({
      error: "duplicate",
      message: "You have already submitted a reputation rating for this order.",
    });
  }

  // If MongoDB is connected, verify real Order eligibility and duplicate
  if (mongoose.connection.readyState === 1) {
    try {
      const existingDbReview = await WholesalerReview.findOne({ orderId });
      if (existingDbReview) {
        return res.status(409).json({
          error: "duplicate",
          message: "You have already submitted a reputation rating for this order.",
        });
      }

      // Check order ownership if order exists in DB
      const order = await Order.findById(orderId).catch(() => null);
      if (order && String(order.buyerId) !== buyerId) {
        return res.status(403).json({
          error: "forbidden",
          message: "You can only rate wholesalers for orders you have purchased.",
        });
      }
    } catch (err) {
      console.error("Order check DB notice:", err.message);
    }
  }

  const reviewPayload = {
    orderId,
    wholesalerId,
    buyerId,
    buyerName,
    overallRating: ovr,
    fairPricingRating: fair,
    orderAccuracyRating: acc,
    fulfillmentRating: ful,
    reviewText: (reviewText || "").trim(),
  };

  if (mongoose.connection.readyState === 1) {
    try {
      const newReview = await WholesalerReview.create(reviewPayload);
      const allReviews = await WholesalerReview.find({ wholesalerId });
      const reputation = calculateReputation(allReviews);

      return res.status(201).json({
        success: true,
        review: newReview,
        reputation,
        message: "Wholesaler reputation rating submitted successfully!",
      });
    } catch (err) {
      console.error("Create review DB error:", err.message);
    }
  }

  // Fallback store
  const fallbackId = `rev_${Date.now()}`;
  const fallbackReview = {
    ...reviewPayload,
    id: fallbackId,
    _id: fallbackId,
    createdAt: new Date().toISOString(),
  };
  FALLBACK_REVIEWS.unshift(fallbackReview);

  const matchedReviews = FALLBACK_REVIEWS.filter((r) => String(r.wholesalerId) === String(wholesalerId));
  const reputation = calculateReputation(matchedReviews);

  return res.status(201).json({
    success: true,
    review: fallbackReview,
    reputation,
    message: "Wholesaler reputation rating submitted successfully!",
  });
});

export default router;
