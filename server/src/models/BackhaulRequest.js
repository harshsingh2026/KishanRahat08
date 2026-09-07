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
      trim: true,
    },
    supplierPhone: {
      type: String,
      trim: true,
      default: "",
    },
    materialType: {
      type: String,
      required: [true, "Material / product type is required (e.g. Fertilizer, Seeds, FMCG)"],
      trim: true,
    },
    productType: {
      type: String,
      trim: true,
    },
    weightKg: {
      type: Number,
      required: [true, "Shipment weight / quantity in kg is required"],
      min: [1, "Weight must be greater than 0 kg"],
    },
    quantityKg: {
      type: Number,
    },
    pickupLocation: {
      type: String,
      required: [true, "Pickup location is required"],
      trim: true,
    },
    deliveryDestination: {
      type: String,
      required: [true, "Delivery destination village is required"],
      trim: true,
    },
    destinationVillage: {
      type: String,
      trim: true,
    },
    requiredDateTime: {
      type: Date,
      default: Date.now,
    },
    pickupDate: {
      type: Date,
      default: Date.now,
    },
    requiredVehicleType: {
      type: String,
      enum: ["any", "truck", "tempo", "miniTruck", "van", "other"],
      default: "any",
    },
    assignedTruckId: {
      type: String,
      default: null,
      index: true,
    },
    assignedTruckNumber: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: [
        "OPEN",
        "pending",
        "MATCHED",
        "matched",
        "ACCEPTED",
        "assigned",
        "IN_TRANSIT",
        "in_transit",
        "DELIVERED",
        "delivered",
        "CANCELLED",
        "cancelled",
      ],
      default: "OPEN",
      index: true,
    },
  },
  { timestamps: true }
);

// Pre-save hook to synchronize aliases
backhaulRequestSchema.pre("save", function (next) {
  if (this.materialType && !this.productType) this.productType = this.materialType;
  if (this.productType && !this.materialType) this.materialType = this.productType;

  if (this.weightKg && !this.quantityKg) this.quantityKg = this.weightKg;
  if (this.quantityKg && !this.weightKg) this.weightKg = this.quantityKg;

  if (this.deliveryDestination && !this.destinationVillage) this.destinationVillage = this.deliveryDestination;
  if (this.destinationVillage && !this.deliveryDestination) this.deliveryDestination = this.destinationVillage;

  if (this.requiredDateTime && !this.pickupDate) this.pickupDate = this.requiredDateTime;
  if (this.pickupDate && !this.requiredDateTime) this.requiredDateTime = this.pickupDate;

  next();
});

backhaulRequestSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  obj.materialType = obj.materialType || obj.productType;
  obj.productType = obj.productType || obj.materialType;
  obj.weightKg = obj.weightKg || obj.quantityKg;
  obj.quantityKg = obj.quantityKg || obj.weightKg;
  obj.deliveryDestination = obj.deliveryDestination || obj.destinationVillage;
  obj.destinationVillage = obj.destinationVillage || obj.deliveryDestination;
  obj.requiredDateTime = obj.requiredDateTime || obj.pickupDate;
  obj.pickupDate = obj.pickupDate || obj.requiredDateTime;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.BackhaulRequest || mongoose.model("BackhaulRequest", backhaulRequestSchema);

