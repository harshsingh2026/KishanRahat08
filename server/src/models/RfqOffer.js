import mongoose from "mongoose";

export const OFFER_STATUSES = ["pending", "accepted", "rejected", "withdrawn"];

const rfqOfferSchema = new mongoose.Schema(
  {
    rfqId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Rfq",
      required: [true, "RFQ ID is required"],
      index: true,
    },
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Farmer ID is required"],
      index: true,
    },
    wholesalerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    crop: {
      type: String,
      trim: true,
      default: "",
      maxlength: 100,
    },
    offeredPrice: {
      type: Number,
      min: [0, "Price cannot be negative"],
    },
    offeredPricePerUnit: {
      type: Number,
      required: [true, "Offered price is required"],
      min: [0, "Price cannot be negative"],
    },
    offeredQuantity: {
      type: Number,
      required: [true, "Offered quantity is required"],
      min: [0.01, "Quantity must be greater than 0"],
    },
    unit: {
      type: String,
      required: [true, "Unit is required"],
      enum: ["kg", "quintal", "tonne"],
    },
    qualityGrade: {
      type: String,
      default: "A",
      enum: ["A", "B", "C", "premium"],
    },
    deliveryDate: {
      type: Date,
    },
    message: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: OFFER_STATUSES,
      default: "pending",
    },
  },
  { timestamps: true }
);

rfqOfferSchema.index({ rfqId: 1, createdAt: -1 });
rfqOfferSchema.index({ farmerId: 1, createdAt: -1 });
rfqOfferSchema.index({ wholesalerId: 1, createdAt: -1 });
rfqOfferSchema.index({ rfqId: 1, farmerId: 1 });

// Ensure offeredPrice/offeredPricePerUnit and message/notes are always synchronized
rfqOfferSchema.pre("validate", function (next) {
  if (this.offeredPrice !== undefined && this.offeredPricePerUnit === undefined) {
    this.offeredPricePerUnit = this.offeredPrice;
  } else if (this.offeredPricePerUnit !== undefined && this.offeredPrice === undefined) {
    this.offeredPrice = this.offeredPricePerUnit;
  }

  if (this.message && !this.notes) {
    this.notes = this.message;
  } else if (this.notes && !this.message) {
    this.message = this.notes;
  }

  next();
});

rfqOfferSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  // Ensure both aliases are present in JSON
  obj.offeredPrice = obj.offeredPrice ?? obj.offeredPricePerUnit;
  obj.offeredPricePerUnit = obj.offeredPricePerUnit ?? obj.offeredPrice;
  obj.message = obj.message ?? obj.notes ?? "";
  obj.notes = obj.notes ?? obj.message ?? "";
  return obj;
};

export default mongoose.models.RfqOffer || mongoose.model("RfqOffer", rfqOfferSchema);
