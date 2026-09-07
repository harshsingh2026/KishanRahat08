import mongoose from "mongoose";

export const CLUSTER_STATUSES = [
  "draft",
  "submitted",
  "confirmed",
  "payment_pending",
  "payment_received_escrow",
  "ready_for_pickup",
  "in_transit",
  "delivered",
  "completed",
  "cancelled",
  "disputed",
];

const clusterItemSchema = new mongoose.Schema(
  {
    listingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
    },
    produceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Produce",
      default: null,
    },
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    cropName: {
      type: String,
      required: [true, "Crop name is required"],
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    variety: {
      type: String,
      trim: true,
      default: "",
      maxlength: 100,
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [0.01, "Quantity must be greater than 0"],
    },
    unit: {
      type: String,
      required: true,
      enum: ["kg", "quintal", "tonne", "dozen", "piece", "litre"],
    },
    unitPrice: {
      type: Number,
      required: true,
      min: [0, "Unit price cannot be negative"],
    },
    lineTotal: {
      type: Number,
      required: true,
      min: [0, "Line total cannot be negative"],
    },
    qualityGrade: {
      type: String,
      enum: ["A", "B", "C", "premium"],
      default: "B",
    },
  },
  { _id: false }
);

const clusterSchema = new mongoose.Schema(
  {
    clusterNumber: {
      type: String,
      unique: true,
      index: true,
    },
    wholesalerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Wholesaler ID is required"],
      index: true,
    },
    cropName: {
      type: String,
      required: [true, "Crop name is required"],
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    items: {
      type: [clusterItemSchema],
      required: [true, "A cluster must contain at least one item"],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: "A cluster must contain at least one item",
      },
    },
    totalQuantity: {
      type: Number,
      required: [true, "Total quantity is required"],
      min: [0, "Total quantity cannot be negative"],
    },
    unit: {
      type: String,
      required: true,
      enum: ["kg", "quintal", "tonne", "dozen", "piece", "litre"],
    },
    totalValue: {
      type: Number,
      required: [true, "Total value is required"],
      min: [0, "Total value cannot be negative"],
    },
    currency: {
      type: String,
      default: "INR",
      enum: ["INR"],
    },
    status: {
      type: String,
      enum: CLUSTER_STATUSES,
      default: "draft",
    },
    deliveryAddress: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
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
      type: [
        {
          status: { type: String, enum: CLUSTER_STATUSES, required: true },
          note: { type: String, trim: true, default: "", maxlength: 500 },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    payment: {
      status: {
        type: String,
        enum: ["unpaid", "pending", "escrow_held", "released", "refunded", "failed", "disputed"],
        default: "unpaid",
      },
      amount: {
        type: Number,
        default: 0,
        min: [0, "Payment amount cannot be negative"],
      },
      escrowPercent: {
        type: Number,
        default: 15,
        min: 0,
        max: 100,
      },
      gatewayTransactionId: {
        type: String,
        trim: true,
        default: "",
      },
      paidAt: { type: Date },
      releasedAt: { type: Date },
    },
  },
  { timestamps: true }
);

clusterSchema.index({ wholesalerId: 1, createdAt: -1 });
clusterSchema.index({ "items.farmerId": 1, createdAt: -1 });
clusterSchema.index({ deliveryCoordinates: "2dsphere" });

clusterSchema.pre("save", async function (next) {
  if (!this.clusterNumber) {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const random = Math.random().toString(36).slice(2, 8).toUpperCase();
    this.clusterNumber = `CL-${dateStr}-${random}`;
  }
  if (this.isNew || this.isModified("status")) {
    this.statusLog.push({ status: this.status, note: "", at: new Date() });
  }
  next();
});

clusterSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.Cluster || mongoose.model("Cluster", clusterSchema);