import mongoose from "mongoose";

const INSPECTION_STATUSES = [
  "pending",      // Buyer booked, awaiting farmer confirmation
  "confirmed",    // Farmer confirmed the slot
  "rejected",     // Farmer rejected
  "cancelled",    // Cancelled by either party
  "scheduled",    // Confirmed and within the booking window (auto-set)
  "in_progress",  // Call is active
  "completed",    // Call ended successfully
  "missed",       // Slot window passed without a call
];

const CALL_TYPES = ["video", "audio"];

const inspectionBookingSchema = new mongoose.Schema(
  {
    produceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Produce",
      required: [true, "Produce ID is required"],
      index: true,
    },
    listingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Listing",
      default: null,
    },
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Farmer ID is required"],
      index: true,
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Buyer ID is required"],
      index: true,
    },
    buyerRole: {
      type: String,
      enum: ["wholesaler", "retailer", "buyer", "consumer"],
      default: "wholesaler",
    },
    cropName: {
      type: String,
      trim: true,
      default: "",
    },
    bookingDate: {
      type: Date,
      required: [true, "Booking date is required"],
    },
    startTime: {
      type: String,
      required: [true, "Start time is required"],
    },
    endTime: {
      type: String,
      default: "",
    },
    serviceType: {
      type: String,
      default: "Live Video Inspection",
    },
    callType: {
      type: String,
      enum: CALL_TYPES,
      default: "video",
    },
    status: {
      type: String,
      enum: INSPECTION_STATUSES,
      default: "pending",
      index: true,
    },
    sessionId: {
      type: String,
      default: null,
      index: true,
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    rejectedReason: {
      type: String,
      default: "",
    },
    notes: {
      type: String,
      default: "",
      maxlength: 500,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

inspectionBookingSchema.index({ farmerId: 1, status: 1 });
inspectionBookingSchema.index({ buyerId: 1, status: 1 });
inspectionBookingSchema.index({ produceId: 1, status: 1 });
inspectionBookingSchema.index({ bookingDate: 1 });

inspectionBookingSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export const INSPECTION_STATUS_LIST = INSPECTION_STATUSES;
export const CALL_TYPE_LIST = CALL_TYPES;

export default mongoose.models.InspectionBooking ||
  mongoose.model("InspectionBooking", inspectionBookingSchema);
