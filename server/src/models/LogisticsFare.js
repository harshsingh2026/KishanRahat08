import mongoose from "mongoose";

const logisticsFareSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      default: "ORD-GENERAL",
      index: true,
    },
    shipmentId: {
      type: String,
      default: null,
      index: true,
    },
    distanceKm: {
      type: Number,
      required: true,
      min: 0.1,
    },
    shipmentWeightKg: {
      type: Number,
      required: true,
      min: 0.1,
    },
    baseFare: {
      type: Number,
      required: true,
      default: 150,
    },
    fuelRatePerKm: {
      type: Number,
      required: true,
      default: 12,
    },
    distanceCharge: {
      type: Number,
      required: true,
    },
    weightTierCharge: {
      type: Number,
      required: true,
    },
    weightTierLabel: {
      type: String,
      required: true,
    },
    standardFare: {
      type: Number,
      required: true,
    },
    minAllowedFare: {
      type: Number,
      required: true,
    },
    maxAllowedFare: {
      type: Number,
      required: true,
    },
    finalApprovedFare: {
      type: Number,
      required: true,
    },
    createdBy: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

logisticsFareSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.LogisticsFare || mongoose.model("LogisticsFare", logisticsFareSchema);
