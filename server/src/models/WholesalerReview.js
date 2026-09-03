import mongoose from "mongoose";

const wholesalerReviewSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      index: true,
    },
    wholesalerId: {
      type: String,
      required: true,
      index: true,
    },
    buyerId: {
      type: String,
      required: true,
      index: true,
    },
    buyerName: {
      type: String,
      required: true,
    },
    overallRating: {
      type: Number,
      required: [true, "Overall rating is required"],
      min: [1, "Rating must be at least 1 star"],
      max: [5, "Rating cannot exceed 5 stars"],
    },
    fairPricingRating: {
      type: Number,
      required: [true, "Fair pricing rating is required"],
      min: 1,
      max: 5,
    },
    orderAccuracyRating: {
      type: Number,
      required: [true, "Order accuracy rating is required"],
      min: 1,
      max: 5,
    },
    fulfillmentRating: {
      type: Number,
      required: [true, "Fulfillment rating is required"],
      min: 1,
      max: 5,
    },
    reviewText: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
  },
  { timestamps: true }
);

wholesalerReviewSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.WholesalerReview || mongoose.model("WholesalerReview", wholesalerReviewSchema);
