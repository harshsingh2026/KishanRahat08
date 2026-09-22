import mongoose from "mongoose";

export const LISTING_UNITS = ["kg", "quintal", "tonne", "dozen", "piece", "litre"];
export const LISTING_GRADES = ["A", "B", "C", "premium", "Grade A", "Grade B", "Grade C", "Premium", "grade A", "grade B", "grade C"];
export const LISTING_STATUSES = ["available", "reserved", "sold", "expired", "withdrawn"];
export const LISTING_TYPES = ["crop", "produce", "input", "service"];

// 2dsphere coordinates stored as [longitude, latitude].
function coordsValidator(value) {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [lng, lat] = value;
  return (
    typeof lng === "number" &&
    typeof lat === "number" &&
    isFinite(lng) &&
    isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

const listingSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Seller ID is required"],
      index: true,
    },
    // A listing may be attached to produce that was already created via a
    // different flow; this field is optional.
    produceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Produce",
      default: null,
    },
    type: {
      type: String,
      enum: LISTING_TYPES,
      default: "crop",
    },
    // Geospatial location of the produce (where it can be picked up).
    location: {
      type: {
        type: String,
        enum: ["Point"],
        required: true,
        default: "Point",
      },
      coordinates: {
        type: [Number],
        required: [true, "Geographic coordinates are required"],
        validate: {
          validator: coordsValidator,
          message: "Coordinates must be [longitude, latitude] within valid ranges",
        },
      },
    },
    locationLabel: {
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
    locationSource: {
      type: String,
      default: "manual",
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
      enum: LISTING_UNITS,
    },
    // Asking price per unit in INR.
    price: {
      type: Number,
      required: [true, "Price is required"],
      min: [0, "Price cannot be negative"],
    },
    qualityGrade: {
      type: String,
      enum: LISTING_GRADES,
      default: "B",
    },
    farmerDeclaredGrade: {
      type: String,
      enum: LISTING_GRADES,
      default: "B",
    },
    aiQualityGrade: {
      type: String,
      default: "Not Inspected",
    },
    aiAssessment: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    // Media URLs (images/videos) for the produce.
    media: {
      type: [String],
      default: [],
      validate: {
        validator: (urls) => Array.isArray(urls) && urls.length <= 10,
        message: "A listing can have at most 10 media URLs",
      },
    },
    coverImage: {
      type: String,
      trim: true,
      default: "",
    },
    videoUrl: {
      type: String,
      trim: true,
      default: "",
    },
    cropVideoUrl: {
      type: String,
      trim: true,
      default: "",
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
    harvestDate: {
      type: Date,
    },
    expiryDate: {
      type: Date,
    },
    status: {
      type: String,
      enum: LISTING_STATUSES,
      default: "available",
    },
    // Negotiation / offer tracking (enables the farmer side of escrow).
    minimumOffer: {
      type: Number,
      min: [0, "Minimum offer cannot be negative"],
    },
    offersCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

// Geospatial index on the location field for $near / $geoWithin queries.
listingSchema.index({ location: "2dsphere" });

// Secondary helpful indexes for common marketplace queries.
listingSchema.index({ cropName: 1, status: 1 });
listingSchema.index({ sellerId: 1, createdAt: -1 });

listingSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.Listing || mongoose.model("Listing", listingSchema);
