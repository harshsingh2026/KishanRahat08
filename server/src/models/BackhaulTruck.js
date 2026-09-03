import mongoose from "mongoose";

const backhaulTruckSchema = new mongoose.Schema(
  {
    driverId: {
      type: String,
      required: true,
      index: true,
    },
    driverName: {
      type: String,
      required: true,
    },
    vehicleNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    vehicleType: {
      type: String,
      default: "truck",
    },
    returnFromLocation: {
      type: String,
      required: [true, "Return starting location is required"],
      trim: true,
    },
    returnToVillage: {
      type: String,
      required: [true, "Destination village is required"],
      trim: true,
    },
    availableDate: {
      type: Date,
      default: Date.now,
    },
    totalCapacityKg: {
      type: Number,
      required: [true, "Total capacity in kg is required"],
      min: [1, "Capacity must be greater than 0 kg"],
    },
    remainingCapacityKg: {
      type: Number,
      required: true,
      min: [0, "Remaining capacity cannot be negative"],
    },
    status: {
      type: String,
      enum: ["available", "partially_booked", "fully_booked", "completed"],
      default: "available",
      index: true,
    },
  },
  { timestamps: true }
);

backhaulTruckSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.BackhaulTruck || mongoose.model("BackhaulTruck", backhaulTruckSchema);
