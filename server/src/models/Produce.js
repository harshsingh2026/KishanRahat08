import mongoose from "mongoose";

const UNITS = ["kg", "quintal", "tonne", "dozen", "piece", "litre"];
const GRADES = ["A", "B", "C", "premium"];
const STATUSES = ["available", "reserved", "sold", "expired"];

const produceSchema = new mongoose.Schema(
  {
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Farmer ID is required"],
      index: true,
    },
    cropName: {
      type: String,
      required: [true, "Crop name is required"],
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    variety: {
      type: String,
      trim: true,
      default: "",
      maxlength: 100,
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [0.01, "Quantity must be greater than 0"],
    },
    unit: {
      type: String,
      required: [true, "Unit is required"],
      enum: UNITS,
    },
    expectedPrice: {
      type: Number,
      required: [true, "Expected price is required"],
      min: [0, "Expected price cannot be negative"],
    },
    qualityGrade: {
      type: String,
      enum: GRADES,
      default: "B",
    },
    harvestDate: {
      type: Date,
    },
    location: {
      type: String,
      trim: true,
      default: "",
      maxlength: 200,
    },
    images: [{ type: String }],
    slotBooking: {
      slotDate: { type: Date },
      slotTime: { type: String, default: "Morning (08:00 - 12:00)" },
      slotType: { type: String, default: "Logistics Pickup" },
      slotStatus: { type: String, default: "booked" },
    },
    status: {
      type: String,
      enum: STATUSES,
      default: "available",
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

produceSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.Produce || mongoose.model("Produce", produceSchema);
