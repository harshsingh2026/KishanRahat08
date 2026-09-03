import mongoose from "mongoose";

const backhaulRequestSchema = new mongoose.Schema(
  {
    supplierId: {
      type: String,
      required: true,
      index: true,
    },
    supplierName: {
      type: String,
      required: true,
    },
    productType: {
      type: String,
      required: [true, "Product type is required (e.g. Fertilizer, Seeds, FMCG)"],
      trim: true,
    },
    weightKg: {
      type: Number,
      required: [true, "Shipment weight in kg is required"],
      min: [1, "Weight must be greater than 0 kg"],
    },
    pickupLocation: {
      type: String,
      required: [true, "Pickup location is required"],
      trim: true,
    },
    destinationVillage: {
      type: String,
      required: [true, "Destination village is required"],
      trim: true,
    },
    pickupDate: {
      type: Date,
      default: Date.now,
    },
    assignedTruckId: {
      type: String,
      default: null,
    },
    assignedTruckNumber: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ["pending", "matched", "assigned", "in_transit", "delivered"],
      default: "pending",
      index: true,
    },
  },
  { timestamps: true }
);

backhaulRequestSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.BackhaulRequest || mongoose.model("BackhaulRequest", backhaulRequestSchema);
