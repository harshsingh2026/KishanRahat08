import mongoose from "mongoose";

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "assigned",
  "at_pickup",
  "picked_up",
  "payment_pending",
  "payment_received_escrow",
  "ready_for_pickup",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "completed",
  "cancelled",
  "disputed",
];

export const DELIVERY_STATUSES = [
  "CREATED",
  "ASSIGNED",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_PICKUP",
  "PICKED_UP",
  "IN_TRANSIT",
  "ARRIVED_DELIVERY",
  "DELIVERED",
  "COMPLETED",
  "CANCELLED",
];

// Ledger of an order's lifecycle transitions (status + timestamp).
const statusLogSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ORDER_STATUSES,
      required: true,
    },
    note: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
  },
  { _id: false, timestamps: { createdAt: "at" } }
);

// Per-item line referencing a listing and the quantity settled on.
const orderItemSchema = new mongoose.Schema(
  {
    listingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
    },
    cropName: {
      type: String,
      trim: true,
      required: true,
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [0.01, "Quantity must be greater than 0"],
    },
    unit: {
      type: String,
      required: true,
    },
    // Agreed unit price in INR at the time the order was placed.
    unitPrice: {
      type: Number,
      required: true,
      min: [0, "Unit price cannot be negative"],
    },
    // quantity * unitPrice.
    lineTotal: {
      type: Number,
      required: true,
      min: [0, "Line total cannot be negative"],
    },
  },
  { _id: false }
);

// Money flow for the escrow-style workflow.
const paymentSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ["unpaid", "pending", "escrow_held", "released", "refunded", "failed", "disputed"],
      default: "unpaid",
    },
    amount: {
      type: Number,
      required: [true, "Payment amount is required"],
      min: [0, "Payment amount cannot be negative"],
    },
    method: {
      type: String,
      enum: ["cash", "upi", "netbanking", "card", "wallet"],
      default: "cash",
    },
    // Reference id from the (test-mode) payment gateway transaction.
    gatewayTransactionId: {
      type: String,
      trim: true,
      default: "",
    },
    paidAt: {
      type: Date,
    },
    releasedAt: {
      type: Date,
    },
    // Escrow release tracking.
    releaseEvents: {
      type: [
        {
          at: { type: Date },
          note: { type: String, trim: true, default: "" },
        },
      ],
      default: [],
    },
  },
  { _id: false }
);

// Pickup and delivery OTPs used to verify handover.
const otpSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      trim: true,
      default: "",
    },
    hashedCode: {
      type: String,
      select: false,
      default: "",
    },
    generatedAt: {
      type: Date,
    },
    expiresAt: {
      type: Date,
    },
    verifiedAt: {
      type: Date,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
    },
    status: {
      type: String,
      enum: ["pending", "verified", "failed", "expired"],
      default: "pending",
    },
  },
  { _id: false }
);

// Dispute handling tied to escrow release.
const disputeSchema = new mongoose.Schema(
  {
    raisedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    reason: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ["open", "under_review", "resolved", "closed"],
      default: "open",
    },
    resolution: {
      type: String,
      trim: true,
      default: "",
    },
    resolvedAt: {
      type: Date,
    },
  },
  { _id: false, timestamps: true }
);

const orderSchema = new mongoose.Schema(
  {
    // Auto-generated human-friendly order reference, e.g. "KR-20260901-XXXXXX".
    orderNumber: {
      type: String,
      unique: true,
      index: true,
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Buyer ID is required"],
      index: true,
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Seller ID is required"],
      index: true,
    },
    items: {
      type: [orderItemSchema],
      required: [true, "An order must contain at least one item"],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: "An order must contain at least one item",
      },
    },
    currency: {
      type: String,
      default: "INR",
      enum: ["INR"],
    },
    subtotal: {
      type: Number,
      required: [true, "Subtotal is required"],
      min: [0, "Subtotal cannot be negative"],
    },
    // Optional delivery fee offered/awarded to the logistics partner.
    deliveryFee: {
      type: Number,
      default: 0,
      min: [0, "Delivery fee cannot be negative"],
    },
    totalAmount: {
      type: Number,
      required: [true, "Total amount is required"],
      min: [0, "Total amount cannot be negative"],
    },
    payment: {
      type: paymentSchema,
      default: () => ({}),
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: "pending",
    },
    deliveryStatus: {
      type: String,
      enum: DELIVERY_STATUSES,
      default: "CREATED",
      index: true,
    },
    pickupOtp: {
      type: otpSchema,
      default: undefined,
    },
    deliveryOtp: {
      type: otpSchema,
      default: undefined,
    },
    pickupAddress: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    // Farm pickup coordinates in Leaflet [lat, lng] order.
    pickupCoordinates: {
      type: [Number],
      default: [0, 0],
    },
    deliveryAddress: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    // Geospatial coordinates for delivery location (wholesaler/retailer).
    deliveryCoordinates: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      coordinates: {
        type: [Number],
        default: [0, 0],
      },
    },
    preferredDeliveryDate: {
      type: Date,
    },
    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    statusLog: {
      type: [statusLogSchema],
      default: [],
    },
    dispute: {
      type: disputeSchema,
      default: undefined,
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

orderSchema.index({ buyerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, createdAt: -1 });
orderSchema.index({ deliveryCoordinates: "2dsphere" });

// Generate a unique, human-readable order number before inserting.
orderSchema.pre("save", async function (next) {
  if (!this.orderNumber) {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const random = Math.random().toString(36).slice(2, 8).toUpperCase();
    this.orderNumber = `KR-${dateStr}-${random}`;
  }
  next();
});

orderSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.Order || mongoose.model("Order", orderSchema);
