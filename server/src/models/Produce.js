import mongoose from "mongoose";

const UNITS = ["kg", "quintal", "tonne", "dozen", "piece", "litre"];
const GRADES = ["A", "B", "C", "premium", "Grade A", "Grade B", "Grade C", "Premium", "grade A", "grade B", "grade C"];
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
    farmerDeclaredGrade: {
      type: String,
      enum: GRADES,
      default: "B",
    },
    aiQualityGrade: {
      type: String,
      default: "Not Inspected",
    },
    aiAssessment: {
      grade: { type: String, default: "" },
      status: { type: String, default: "Not Inspected" }, // 'Verified' | 'Mismatch' | 'Not Inspected'
      analysis: { type: String, default: "" },
      visibleDefects: { type: String, default: "" },
      freshnessAssessment: { type: String, default: "" },
      isProduce: { type: Boolean, default: true },
      inspectedAt: { type: Date },
    },
    harvestDate: {
      type: Date,
    },
    availability: {
      type: String,
      enum: ["Ready to Sell", "Coming Soon"],
      default: "Ready to Sell",
    },
    additionalNotes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    location: {
      type: String,
      trim: true,
      default: "",
      maxlength: 200,
    },
    locationName: {
      type: String,
      trim: true,
      default: "",
      maxlength: 200,
    },
    latitude: {
      type: Number,
      default: null,
    },
    longitude: {
      type: Number,
      default: null,
    },
    locationCoordinates: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      accuracy: { type: Number, default: null },
      source: { type: String, default: "manual" },
    },
    coordinates: {
      type: [Number], // [longitude, latitude]
      default: undefined,
    },
    locationSource: {
      type: String,
      enum: ["gps", "manual", "profile", "default"],
      default: "manual",
    },
    images: [{ type: String }],
    videoUrl: {
      type: String,
      default: "",
    },
    cropVideoUrl: {
      type: String,
      default: "",
    },
    slotBooking: {
      slotDate: { type: Date },
      slotTime: { type: String, default: "Morning (08:00 - 12:00)" },
      slotType: { type: String, default: "Logistics Pickup" },
      slotStatus: { type: String, default: "booked" },
    },
    availableSlots: [
      {
        slotId: { type: String },
        date: { type: Date, required: true },
        startTime: { type: String, required: true },
        endTime: { type: String, required: true },
        status: {
          type: String,
          enum: ["available", "requested", "booked", "confirmed", "cancelled"],
          default: "available",
        },
        requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        requestedByName: { type: String, default: "" },
        requestedByMobile: { type: String, default: "" },
        notes: { type: String, default: "" },
        bookingId: { type: mongoose.Schema.Types.ObjectId, ref: "InspectionBooking", default: null },
        createdAt: { type: Date, default: Date.now },
      },
    ],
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
