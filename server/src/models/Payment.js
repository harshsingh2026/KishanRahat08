import mongoose from "mongoose";

export const PAYMENT_TYPES = [
  "MARKETPLACE_ORDER",
  "FORWARD_CONTRACT_ADVANCE",
  "BULK_PURCHASE",
  "LOGISTICS_FEE",
  "ADVANCE_PAYMENT",
  "REMAINING_PAYMENT",
  "SETTLEMENT",
  "REFUND",
];

export const PAYMENT_STATUSES = [
  "CREATED",
  "PENDING",
  "PAID",
  "ADVANCE_PAID",
  "PAYMENT_SETTLEMENT_PENDING",
  "SETTLED",
  "FAILED",
  "CANCELLED",
  "REFUND_PENDING",
  "REFUNDED",
];

const paymentSchema = new mongoose.Schema(
  {
    paymentId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
      index: true,
    },
    contractId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Contract",
      default: null,
      index: true,
    },
    shipmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shipment",
      default: null,
      index: true,
    },
    paymentType: {
      type: String,
      enum: PAYMENT_TYPES,
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: [true, "Amount is required"],
      min: [0, "Amount cannot be negative"],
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
    currency: {
      type: String,
      default: "INR",
      uppercase: true,
    },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: "CREATED",
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: "CREATED",
      index: true,
    },
    gatewayOrderId: {
      type: String,
      default: "",
      index: true,
    },
    gatewayPaymentId: {
      type: String,
      default: "",
    },
    gatewaySignature: {
      type: String,
      default: "",
    },
    transactionReference: {
      type: String,
      default: "",
    },
    notes: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    paidAt: {
      type: Date,
      default: null,
    },
    settledAt: {
      type: Date,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.pre("save", function (next) {
  if (this.status && !this.paymentStatus) {
    this.paymentStatus = this.status;
  } else if (this.paymentStatus && !this.status) {
    this.status = this.paymentStatus;
  }
  next();
});

paymentSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id?.toString() || obj.paymentId;
  obj.paymentStatus = obj.paymentStatus || obj.status || "CREATED";
  obj.status = obj.status || obj.paymentStatus || "CREATED";
  obj.verifiedAt = obj.verifiedAt || obj.paidAt || null;
  return obj;
};

export default mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
