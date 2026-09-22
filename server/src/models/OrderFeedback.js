import mongoose from "mongoose";

const orderFeedbackSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      index: true,
    },
    orderMongoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: false,
    },
    fromUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    fromRole: {
      type: String,
      required: true,
      enum: ["farmer", "seller", "wholesaler", "buyer", "retailer", "logistics", "admin"],
    },
    fromUserName: {
      type: String,
      default: "Verified User",
    },
    toUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
    toRole: {
      type: String,
      required: true,
      enum: ["farmer", "seller", "wholesaler", "buyer", "retailer", "logistics"],
    },
    toUserName: {
      type: String,
      default: "",
    },
    targetType: {
      type: String,
      required: true,
      enum: ["farmer", "buyer", "logistics"],
    },
    rating: {
      type: Number,
      required: [true, "Rating is required"],
      min: [1, "Rating must be at least 1 star"],
      max: [5, "Rating cannot exceed 5 stars"],
    },
    categoryRatings: {
      type: Map,
      of: Number,
      default: {},
    },
    feedbackText: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
  },
  { timestamps: true }
);

// Prevent duplicate feedback by the same user for the same target on the same order
orderFeedbackSchema.index({ orderId: 1, fromUserId: 1, targetType: 1 }, { unique: true });

orderFeedbackSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  return obj;
};

export default mongoose.models.OrderFeedback || mongoose.model("OrderFeedback", orderFeedbackSchema);
