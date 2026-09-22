import mongoose from "mongoose";

const orderMessageSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      index: true,
    },
    orderNumber: {
      type: String,
      trim: true,
      index: true,
    },
    produceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Produce",
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    senderRole: {
      type: String,
      enum: ["farmer", "buyer", "wholesaler", "bulk_buyer", "logistics", "driver", "system"],
      default: "farmer",
    },
    senderName: {
      type: String,
      trim: true,
      default: "",
    },
    receiverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    receiverRole: {
      type: String,
      enum: ["farmer", "buyer", "wholesaler", "bulk_buyer", "logistics", "driver", "system"],
      default: "buyer",
    },
    receiverName: {
      type: String,
      trim: true,
      default: "",
    },
    channel: {
      type: String,
      enum: ["farmer_buyer", "buyer_logistics", "farmer_logistics", "general"],
      default: "farmer_buyer",
      index: true,
    },
    bookingId: {
      type: String,
      trim: true,
      index: true,
    },
    shipmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shipment",
      index: true,
    },
    message: {
      type: String,
      required: [true, "Message text is required"],
      trim: true,
      maxlength: 2000,
    },
    read: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

orderMessageSchema.index({ orderId: 1, createdAt: 1 });

const OrderMessage = mongoose.models.OrderMessage || mongoose.model("OrderMessage", orderMessageSchema);

export default OrderMessage;
