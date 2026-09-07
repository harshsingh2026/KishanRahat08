import mongoose from "mongoose";

export const SHIPMENT_STATUSES = [
  "assigned",
  "scheduled",
  "at_pickup",
  "picked_up",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "returned",
  "cancelled",
];

export const DELIVERY_STATUSES = [
  "CREATED",
  "ASSIGNED",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_PICKUP",
  "PICKED_UP",
  "IN_TRANSIT",
  "ARRIVED_DELIVERY",
  "DELIVERED",
  "COMPLETED",
  "CANCELLED",
];

export const TRACKING_EVENT_TYPES = [
  "created",
  "assigned",
  "scheduled",
  "at_pickup",
  "pickup_otp_verified",
  "picked_up",
  "in_transit",
  "out_for_delivery",
  "delivery_otp_verified",
  "delivered",
  "returned",
  "cancelled",
];

// A single tracking event appended as the shipment progresses.
const trackingEventSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: TRACKING_EVENT_TYPES,
      required: true,
    },
    status: {
      type: String,
      enum: SHIPMENT_STATUSES,
    },
    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      coordinates: {
        type: [Number],
        default: [0, 0],
      },
    },
    note: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    // Who recorded this event (driver, system, dispatcher).
    actor: {
      type: String,
      enum: ["logistics", "system", "dispatcher"],
      default: "system",
    },
  },
  { _id: false, timestamps: { createdAt: "at" } }
);

const shipmentSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: [true, "Order ID is required"],
      index: true,
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    // The logistics user/agent delivering this shipment.
    logisticsPartnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    driverName: {
      type: String,
      trim: true,
      default: "",
    },
    vehicleNumber: {
      type: String,
      trim: true,
      default: "",
    },
    pickupCoordinates: {
      type: [Number],
      default: [0, 0],
    },
    deliveryCoordinates: {
      type: [Number],
      default: [0, 0],
    },
    trackingNumber: {
      type: String,
      unique: true,
      index: true,
      trim: true,
    },
    status: {
      type: String,
      enum: SHIPMENT_STATUSES,
      default: "assigned",
    },
    deliveryStatus: {
      type: String,
      enum: DELIVERY_STATUSES,
      default: "ASSIGNED",
      index: true,
    },
    // True once the logistics partner has picked the goods up from the seller.
    pickedUp: {
      type: Boolean,
      default: false,
    },
    // True once the recipient (buyer) has received the goods.
    delivered: {
      type: Boolean,
      default: false,
    },
    pickupAddress: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    deliveryAddress: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    scheduledPickupAt: {
      type: Date,
    },
    scheduledDeliveryAt: {
      type: Date,
    },
    pickedUpAt: {
      type: Date,
    },
    deliveredAt: {
      type: Date,
    },
    // Snapshot of the OTPs verified for pickup and delivery.
    pickupOtpVerified: {
      type: Boolean,
      default: false,
    },
    deliveryOtpVerified: {
      type: Boolean,
      default: false,
    },
    trackingEvents: {
      type: [trackingEventSchema],
      default: [],
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

shipmentSchema.index({ logisticsPartnerId: 1, status: 1 });
shipmentSchema.index({ status: 1, createdAt: -1 });

// Generate a unique tracking number before inserting.
shipmentSchema.pre("save", function (next) {
  if (!this.trackingNumber) {
    const random = Math.random().toString(36).slice(2, 8).toUpperCase();
    this.trackingNumber = `SH-${random}`;
  }
  next();
});

shipmentSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.Shipment || mongoose.model("Shipment", shipmentSchema);
