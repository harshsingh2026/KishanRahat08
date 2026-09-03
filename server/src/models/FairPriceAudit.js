import mongoose from "mongoose";

const fairPriceAuditSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    cropName: {
      type: String,
      required: [true, "Crop name is required"],
      trim: true,
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [0.01, "Quantity must be greater than 0"],
    },
    paidPricePerKg: {
      type: Number,
      required: [true, "Paid price per kg is required"],
      min: [0, "Paid price cannot be negative"],
    },
    purchaseDate: {
      type: Date,
      default: Date.now,
    },
    mandiLocation: {
      type: String,
      trim: true,
      default: "APMC Mandi",
    },
    benchmarkRatePerKg: {
      type: Number,
      required: true,
    },
    benchmarkTotal: {
      type: Number,
      required: true,
    },
    paidTotal: {
      type: Number,
      required: true,
    },
    difference: {
      type: Number,
      required: true,
    },
    overchargePercent: {
      type: Number,
      required: true,
    },
    statusLabel: {
      type: String,
      enum: ["Fair Price", "Slightly Above", "Overcharged"],
      required: true,
    },
    explanation: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

fairPriceAuditSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.FairPriceAudit || mongoose.model("FairPriceAudit", fairPriceAuditSchema);
