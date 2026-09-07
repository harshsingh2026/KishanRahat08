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
      trim: true,
    },
    driverPhone: {
      type: String,
      trim: true,
      default: "",
    },
    vehicleNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    vehicleType: {
      type: String,
      enum: ["truck", "tempo", "miniTruck", "van", "other"],
      default: "truck",
    },
    origin: {
      type: String,
      required: [true, "Origin / return starting location is required"],
      trim: true,
    },
    destination: {
      type: String,
      required: [true, "Destination village is required"],
      trim: true,
    },
    returnFromLocation: {
      type: String,
      trim: true,
    },
    returnToVillage: {
      type: String,
      trim: true,
    },
    departureDateTime: {
      type: Date,
      default: Date.now,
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
      enum: [
        "OPEN",
        "available",
        "MATCHED",
        "partially_booked",
        "ACCEPTED",
        "fully_booked",
        "IN_TRANSIT",
        "DELIVERED",
        "CANCELLED",
        "completed",
      ],
      default: "OPEN",
      index: true,
    },
  },
  { timestamps: true }
);

// Pre-save hook to synchronize aliases
backhaulTruckSchema.pre("save", function (next) {
  if (this.origin && !this.returnFromLocation) this.returnFromLocation = this.origin;
  if (this.returnFromLocation && !this.origin) this.origin = this.returnFromLocation;

  if (this.destination && !this.returnToVillage) this.returnToVillage = this.destination;
  if (this.returnToVillage && !this.destination) this.destination = this.returnToVillage;

  if (this.departureDateTime && !this.availableDate) this.availableDate = this.departureDateTime;
  if (this.availableDate && !this.departureDateTime) this.departureDateTime = this.availableDate;

  next();
});

backhaulTruckSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  obj.origin = obj.origin || obj.returnFromLocation;
  obj.destination = obj.destination || obj.returnToVillage;
  obj.returnFromLocation = obj.returnFromLocation || obj.origin;
  obj.returnToVillage = obj.returnToVillage || obj.destination;
  obj.departureDateTime = obj.departureDateTime || obj.availableDate;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.BackhaulTruck || mongoose.model("BackhaulTruck", backhaulTruckSchema);

