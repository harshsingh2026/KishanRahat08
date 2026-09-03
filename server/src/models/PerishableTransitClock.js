import mongoose from "mongoose";

const perishableTransitClockSchema = new mongoose.Schema(
  {
    shipmentId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    orderId: {
      type: String,
      required: true,
      index: true,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
    },
    perishabilityCategory: {
      type: String,
      enum: ["HIGHLY_PERISHABLE", "PERISHABLE", "LESS_PERISHABLE"],
      required: true,
    },
    maxTransitHours: {
      type: Number,
      required: true,
      min: 0.1,
    },
    pickedUpAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    isDelivered: {
      type: Boolean,
      default: false,
      index: true,
    },
    totalTransitMinutes: {
      type: Number,
      default: null,
    },
    spoilageRiskStatus: {
      type: String,
      enum: ["SAFE", "WARNING", "CRITICAL", "EXCEEDED"],
      default: "SAFE",
    },
    statusNote: {
      type: String,
      default: "",
    },
    driverName: {
      type: String,
      default: "Logistics Driver",
    },
    vehicleNumber: {
      type: String,
      default: "MH12-LOG-100",
    },
    route: {
      type: String,
      default: "Farm -> APMC Mandi",
    },
  },
  { timestamps: true }
);

perishableTransitClockSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.PerishableTransitClock ||
  mongoose.model("PerishableTransitClock", perishableTransitClockSchema);
