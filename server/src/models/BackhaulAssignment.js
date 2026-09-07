import mongoose from "mongoose";

const backhaulAssignmentSchema = new mongoose.Schema(
  {
    assignmentId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BackhaulTruck",
      required: true,
      index: true,
    },
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BackhaulRequest",
      required: true,
      index: true,
    },
    driverId: {
      type: String,
      required: true,
      index: true,
    },
    driverName: {
      type: String,
      required: true,
    },
    supplierId: {
      type: String,
      required: true,
      index: true,
    },
    supplierName: {
      type: String,
      required: true,
    },
    vehicleNumber: {
      type: String,
      required: true,
      uppercase: true,
    },
    vehicleType: {
      type: String,
      default: "truck",
    },
    materialType: {
      type: String,
      required: true,
    },
    assignedWeightKg: {
      type: Number,
      required: true,
      min: [1, "Assigned weight must be greater than 0 kg"],
    },
    pickupLocation: {
      type: String,
      required: true,
    },
    deliveryDestination: {
      type: String,
      required: true,
    },
    route: {
      type: String,
      default: "",
    },
    distanceKm: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ["ACCEPTED", "IN_TRANSIT", "DELIVERED", "CANCELLED"],
      default: "ACCEPTED",
      index: true,
    },
    acceptedAt: {
      type: Date,
      default: Date.now,
    },
    inTransitAt: {
      type: Date,
    },
    deliveredAt: {
      type: Date,
    },
    cancelledAt: {
      type: Date,
    },
    cancellationReason: {
      type: String,
      default: "",
    },
    notes: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

backhaulAssignmentSchema.index({ driverId: 1, status: 1 });
backhaulAssignmentSchema.index({ supplierId: 1, status: 1 });
backhaulAssignmentSchema.index({ tripId: 1, requestId: 1, status: 1 });

backhaulAssignmentSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.BackhaulAssignment || mongoose.model("BackhaulAssignment", backhaulAssignmentSchema);
