import mongoose from "mongoose";

const stopSchema = new mongoose.Schema(
  {
    stopIndex: { type: Number, required: true },
    pickupRequestId: { type: String, required: true },
    farmerName: { type: String, required: true },
    pickupLocation: { type: String, required: true },
    cropName: { type: String, required: true },
    quantityKg: { type: Number, required: true },
    estimatedArrival: { type: Date },
  },
  { _id: false }
);

const milkRunTripSchema = new mongoose.Schema(
  {
    tripCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    logisticsPartnerId: {
      type: String,
      required: true,
      index: true,
    },
    vehicleNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    truckCapacityKg: {
      type: Number,
      required: true,
    },
    destinationHub: {
      type: String,
      required: true,
      trim: true,
    },
    stops: [stopSchema],
    totalPooledQuantityKg: {
      type: Number,
      required: true,
    },
    remainingCapacityKg: {
      type: Number,
      required: true,
    },
    totalDistanceKm: {
      type: Number,
      required: true,
    },
    estimatedDurationMins: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ["scheduled", "in_progress", "completed", "cancelled"],
      default: "scheduled",
      index: true,
    },
  },
  { timestamps: true }
);

milkRunTripSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.MilkRunTrip || mongoose.model("MilkRunTrip", milkRunTripSchema);
