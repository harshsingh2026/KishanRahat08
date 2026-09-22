import mongoose from "mongoose";

export const ORDER_STATUSES = [
  "ORDER_REQUESTED",
  "order_requested",
  "ORDER_CONFIRMED",
  "order_confirmed",
  "ORDER_DECLINED",
  "order_declined",
  "PAYMENT_PENDING",
  "payment_pending",
  "PAYMENT_CONFIRMED",
  "payment_confirmed",
  "LOGISTICS_REQUESTED",
  "logistics_requested",
  "LOGISTICS_CONFIRMED",
  "logistics_confirmed",
  "LOGISTICS_DECLINED",
  "logistics_declined",
  "ASSIGNED",
  "assigned",
  "PICKUP_SCHEDULED",
  "pickup_scheduled",
  "PICKUP_VERIFIED",
  "pickup_verified",
  "scheduled",
  "pending",
  "confirmed",
  "at_pickup",
  "picked_up",
  "payment_received_escrow",
  "ready_for_pickup",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "PAYMENT_SETTLEMENT_PENDING",
  "payment_settlement_pending",
  "SETTLED",
  "settled",
  "completed",
  "cancelled",
  "disputed",
];

export const DELIVERY_STATUSES = [
  "LOGISTICS_REQUESTED",
  "LOGISTICS_CONFIRMED",
  "LOGISTICS_DECLINED",
  "PENDING",
  "CREATED",
  "CONFIRMED",
  "ASSIGNED",
  "PICKUP_SCHEDULED",
  "PICKUP_VERIFIED",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_PICKUP",
  "PICKED_UP",
  "IN_TRANSIT",
  "ARRIVED_DELIVERY",
  "DELIVERED",
  "PAYMENT_SETTLEMENT_PENDING",
  "SETTLED",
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
    },
    produceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Produce",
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
    price: {
      type: Number,
      min: [0, "Price cannot be negative"],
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

// Money flow for the advance/remaining payment and settlement workflow.
const paymentSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ["unpaid", "pending", "paid", "completed", "PAID", "escrow_held", "released", "refunded", "failed", "disputed", "payment_settlement_pending", "PAYMENT_SETTLEMENT_PENDING", "settled", "SETTLED"],
      default: "unpaid",
    },
    amount: {
      type: Number,
      required: [true, "Payment amount is required"],
      min: [0, "Payment amount cannot be negative"],
    },
    advanceAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    remainingAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    method: {
      type: String,
      enum: ["cash", "upi", "netbanking", "card", "wallet", "razorpay"],
      default: "cash",
    },
    // Reference id from the payment gateway transaction.
    gatewayTransactionId: {
      type: String,
      trim: true,
      default: "",
    },
    transactionReference: {
      type: String,
      trim: true,
      default: "",
    },
    settlementTransactionRef: {
      type: String,
      trim: true,
      default: "",
    },
    paidAt: {
      type: Date,
    },
    settledAt: {
      type: Date,
    },
    releasedAt: {
      type: Date,
    },
    // Settlement release tracking.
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
    verified: {
      type: Boolean,
      default: false,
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
    bulkBuyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
      sparse: true,
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Seller ID is required"],
      index: true,
    },
    // Explicit role and resource links (stored only when applicable)
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
      sparse: true,
    },
    wholesalerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
      sparse: true,
    },
    retailerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
      sparse: true,
    },
    produceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Produce",
      index: true,
      sparse: true,
    },
    listingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Listing",
      index: true,
      sparse: true,
    },
    crop: {
      type: String,
      trim: true,
    },
    cropName: {
      type: String,
      trim: true,
    },
    quantity: {
      type: Number,
      min: 0,
    },
    unit: {
      type: String,
      default: "kg",
    },
    price: {
      type: Number,
      min: 0,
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
    requestedDate: {
      type: Date,
    },
    requestedTimeSlot: {
      type: String,
      trim: true,
      default: "",
    },
    distanceKm: {
      type: Number,
      default: 0,
      min: 0,
    },
    calculatedFare: {
      type: Number,
      default: 0,
      min: 0,
    },
    shipmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shipment",
      default: null,
    },
    logisticsBooking: {
      bookingId: { type: String, trim: true, default: "" },
      shipmentId: { type: String, trim: true, default: "" },
      status: { type: String, trim: true, default: "" },
      driverName: { type: String, trim: true, default: "" },
      vehicleNumber: { type: String, trim: true, default: "" },
      declineReason: { type: String, trim: true, default: "" },
      pickupLocation: { type: String, trim: true, default: "" },
      deliveryLocation: { type: String, trim: true, default: "" },
      requestedDate: { type: Date },
      requestedTimeSlot: { type: String, trim: true, default: "" },
      scheduledPickupAt: { type: Date },
      pickupTimeSlot: { type: String, trim: true, default: "" },
      distanceKm: { type: Number, default: 0 },
      calculatedFare: { type: Number, default: 0 },
      bookedAt: { type: Date },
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
    pickedUp: {
      type: Boolean,
      default: false,
    },
    pickedUpAt: {
      type: Date,
    },
    pickupVerified: {
      type: Boolean,
      default: false,
    },
    pickupVerifiedAt: {
      type: Date,
    },
    delivered: {
      type: Boolean,
      default: false,
    },
    deliveredAt: {
      type: Date,
    },
    deliveryVerified: {
      type: Boolean,
      default: false,
    },
    deliveryVerifiedAt: {
      type: Date,
    },
    settled: {
      type: Boolean,
      default: false,
    },
    settledAt: {
      type: Date,
    },
    completed: {
      type: Boolean,
      default: false,
    },
    completedAt: {
      type: Date,
    },
    advanceAmount: {
      type: Number,
      default: 0,
    },
    remainingAmount: {
      type: Number,
      default: 0,
    },
    settlement: {
      status: {
        type: String,
        enum: ["pending", "PAYMENT_SETTLEMENT_PENDING", "settled", "SETTLED"],
        default: "pending",
      },
      orderTotal: {
        type: Number,
        default: 0,
      },
      advancePaid: {
        type: Number,
        default: 0,
      },
      remainingAmount: {
        type: Number,
        default: 0,
      },
      paymentStatus: {
        type: String,
        default: "pending",
      },
      transactionReference: {
        type: String,
        default: "",
      },
      farmerEarnings: {
        type: Number,
        default: 0,
      },
      buyerPayment: {
        type: Number,
        default: 0,
      },
      logisticsFee: {
        type: Number,
        default: 0,
      },
      logisticsPaymentStatus: {
        type: String,
        default: "pending",
      },
      settledAt: {
        type: Date,
      },
      settledBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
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
orderSchema.index({ bulkBuyerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, createdAt: -1 });
orderSchema.index({ farmerId: 1, createdAt: -1 });
orderSchema.index({ wholesalerId: 1, createdAt: -1 });
orderSchema.index({ retailerId: 1, createdAt: -1 });
orderSchema.index({ produceId: 1, createdAt: -1 });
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
  obj.id = obj._id ? obj._id.toString() : obj.id;
  obj.orderId = obj.orderNumber || obj.id;
  if (!obj.bulkBuyerId && obj.buyerId) {
    obj.bulkBuyerId = obj.buyerId;
  }
  if (obj.items && obj.items.length > 0) {
    const firstItem = obj.items[0];
    if (!obj.crop) obj.crop = firstItem.cropName;
    if (!obj.cropName) obj.cropName = firstItem.cropName;
    if (obj.quantity === undefined || obj.quantity === null) obj.quantity = firstItem.quantity;
    if (!obj.unit) obj.unit = firstItem.unit;
    if (obj.price === undefined || obj.price === null) obj.price = firstItem.unitPrice || firstItem.price;
    if (!obj.produceId && firstItem.produceId) obj.produceId = firstItem.produceId;
    if (!obj.listingId && firstItem.listingId) obj.listingId = firstItem.listingId;
  }
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.Order || mongoose.model("Order", orderSchema);
