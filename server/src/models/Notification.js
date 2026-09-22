import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    recipientUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    userRole: {
      type: String,
      default: "farmer",
      index: true,
    },
    type: {
      type: String,
      enum: [
        "order",
        "payment",
        "contract",
        "rfq",
        "buyer",
        "pickup",
        "delivery",
        "chat",
        "call",
        "logistics",
        "market",
        "inspection",
        "complaint",
        "general",
      ],
      default: "general",
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    icon: {
      type: String,
      default: "🔔",
    },
    targetFeature: {
      type: String,
      default: "", // "delivery", "payments", "contracts", "requirements", "produce", "market", "inspections", "complaint", "costs"
    },
    referenceId: {
      type: String,
      default: "",
    },
    relatedOrderId: {
      type: String,
      default: "",
    },
    relatedBookingId: {
      type: String,
      default: "",
    },
    relatedTransactionId: {
      type: String,
      default: "",
    },
    priority: {
      type: String,
      enum: ["low", "normal", "medium", "high", "urgent"],
      default: "normal",
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.pre("save", function (next) {
  if (!this.recipientUserId && this.userId) {
    this.recipientUserId = this.userId;
  }
  if (!this.userId && this.recipientUserId) {
    this.userId = this.recipientUserId;
  }
  next();
});

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ recipientUserId: 1, createdAt: -1 });

export default mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
