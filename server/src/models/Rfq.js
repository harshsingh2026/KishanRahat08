import mongoose from "mongoose";

// Quantity slab buckets used for bulk-purchase RFQs (in quintals).
export const QUANTITY_SLABS = [
  { key: "s_10_50", label: "10–50 q", min: 10, max: 50 },
  { key: "s_50_100", label: "50–100 q", min: 50, max: 100 },
  { key: "s_100_500", label: "100–500 q", min: 100, max: 500 },
  { key: "s_500_plus", label: "500+ q", min: 500, max: null },
];

// Look up a slab by key; returns the [min, max] range (max null = unbounded).
export function slabRange(key) {
  const slab = QUANTITY_SLABS.find((s) => s.key === key);
  return slab ? [slab.min, slab.max] : [null, null];
}

export const RFQ_QUALITY_GRADES = ["A", "B", "C", "premium"];

export const RFQ_STATUSES = [
  "open",
  "matched",
  "in_contract",
  "closed",
  "cancelled",
];

// A "Reverse Demand" request-for-quote: a wholesaler broadcasts a bulk need
// to farmers within a geographic radius. Farmers can see it and respond.
const rfqSchema = new mongoose.Schema(
  {
    // Auto-generated human-friendly reference, e.g. "RFQ-20260901-XXXXXX".
    rfqNumber: {
      type: String,
      unique: true,
      index: true,
    },
    // The wholesaler broadcasting this RFQ.
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Buyer ID is required"],
      index: true,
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
    // Desired quality grades the wholesaler will accept.
    qualityGrades: {
      type: [String],
      enum: RFQ_QUALITY_GRADES,
      default: ["A", "premium"],
      validate: {
        validator: (grades) => Array.isArray(grades) && grades.length > 0,
        message: "At least one acceptable quality grade is required",
      },
    },
    // Quantity slab key from QUANTITY_SLABS (bulk purchase).
    quantitySlab: {
      type: String,
      required: [true, "Quantity slab is required"],
      enum: QUANTITY_SLABS.map((s) => s.key),
    },
    // Target quantity in the slab's unit (quintal).
    targetQuantity: {
      type: Number,
      required: [true, "Target quantity is required"],
      min: [0.01, "Target quantity must be greater than 0"],
    },
    unit: {
      type: String,
      required: [true, "Unit is required"],
      enum: ["kg", "quintal", "tonne"],
    },
    // Maximum offering price (per unit, INR) the wholesaler will pay.
    maxPricePerUnit: {
      type: Number,
      required: [true, "Maximum price is required"],
      min: [0, "Maximum price cannot be negative"],
    },
    // Geospatial center + radius so farmers nearby can discover the RFQ.
    location: {
      type: {
        type: String,
        enum: ["Point"],
        required: true,
        default: "Point",
      },
      coordinates: {
        type: [Number],
        required: [true, "Geographic coordinates are required"],
        validate: {
          validator: (value) =>
            Array.isArray(value) &&
            value.length === 2 &&
            value.every((n) => typeof n === "number" && isFinite(n)),
          message: "Coordinates must be [longitude, latitude]",
        },
      },
    },
    locationLabel: {
      type: String,
      trim: true,
      default: "",
      maxlength: 200,
    },
    // Broadcast radius in kilometers.
    radiusKm: {
      type: Number,
      required: [true, "Broadcast radius is required"],
      min: [1, "Radius must be at least 1 km"],
      max: [500, "Radius cannot exceed 500 km"],
      default: 50,
    },
    // Allows the wholesaler to cap how much of this slab is still open.
    committedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    requiredDate: {
      type: Date,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: RFQ_STATUSES,
      default: "open",
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

rfqSchema.index({ buyerId: 1, createdAt: -1 });
rfqSchema.index({ location: "2dsphere" });
rfqSchema.index({ cropName: 1, status: 1 });

// Generate a unique, human-readable RFQ number before inserting.
rfqSchema.pre("save", async function (next) {
  if (!this.rfqNumber) {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const random = Math.random().toString(36).slice(2, 6).toUpperCase();
    this.rfqNumber = `RFQ-${dateStr}-${random}`;
  }
  next();
});

rfqSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.Rfq || mongoose.model("Rfq", rfqSchema);
