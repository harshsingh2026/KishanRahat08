import mongoose from "mongoose";

const groupMemberSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 0.1 },
    unitPrice: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const groupOrderSchema = new mongoose.Schema(
  {
    mode: {
      type: String,
      enum: ["CONSUMER", "KIRANA"],
      required: true,
      index: true,
    },
    cropName: {
      type: String,
      required: [true, "Crop name is required"],
      trim: true,
    },
    variety: {
      type: String,
      trim: true,
      default: "",
    },
    targetQuantity: {
      type: Number,
      required: [true, "Target quantity is required"],
      min: [1, "Target quantity must be at least 1"],
    },
    currentQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    unit: {
      type: String,
      default: "kg",
    },
    normalPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    groupPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    pickupLocation: {
      type: String,
      trim: true,
      default: "Central Community Hub",
    },
    deliveryDate: {
      type: Date,
      required: true,
    },
    creatorId: {
      type: String,
      required: true,
    },
    creatorName: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ["active", "locked", "completed", "cancelled"],
      default: "active",
      index: true,
    },
    members: [groupMemberSchema],
    orderId: {
      type: String,
      default: null,
    },
    shipmentId: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

groupOrderSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.GroupOrder || mongoose.model("GroupOrder", groupOrderSchema);
