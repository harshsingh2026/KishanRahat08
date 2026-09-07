import mongoose from "mongoose";

// A forward contract is a pre-booking between a buyer (wholesaler) and a
// seller (farmer) for produce to be delivered at a future date. The buyer pays
// an escrow advance (default 15% of the contract value) to secure the deal.
export const CONTRACT_STATUSES = [
  "draft",
  "active",
  "escrow_paid",
  "in_progress",
  "awaiting_delivery",
  "delivered",
  "completed",
  "cancelled",
  "disputed",
];

// Default percentage of contract value held up-front in escrow (advance).
export const DEFAULT_ESCROW_PERCENT = 15;

// Compute the escrow advance for a contract value.
// advance = ceil(value * percent / 100), always at least 1 paisa.
export function calculateEscrowAdvance(contractValue, percent = DEFAULT_ESCROW_PERCENT) {
  const total = typeof contractValue === "number" && contractValue > 0 ? contractValue : 0;
  const rate = typeof percent === "number" && percent >= 0 ? percent : DEFAULT_ESCROW_PERCENT;
  return Math.ceil((total * rate) / 100);
}

// A forward contract locks in crop, agreed unit price, quantity, expected
// delivery window, and the escrow advance that secures the pre-booking.
const contractSchema = new mongoose.Schema(
  {
    // Auto-generated human-friendly reference, e.g. "FC-20260901-XXXXXX".
    contractNumber: {
      type: String,
      unique: true,
      index: true,
    },
    // Wholesaler who is pre-booking the produce.
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Buyer ID is required"],
      index: true,
    },
    // Farmer who will supply the produce.
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Seller ID is required"],
      index: true,
    },
    // The listing being pre-booked (optional until the farmer accepts).
    listingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Listing",
      default: null,
    },
    // The RFQ this contract originates from (optional).
    rfqId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Rfq",
      default: null,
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
    qualityGrade: {
      type: String,
      enum: ["A", "B", "C", "premium"],
      default: "A",
    },
    // Agreed quantity (in `unit`) and unit price (INR).
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [0.01, "Quantity must be greater than 0"],
    },
    unit: {
      type: String,
      required: [true, "Unit is required"],
      enum: ["kg", "quintal", "tonne"],
    },
    unitPrice: {
      type: Number,
      required: [true, "Unit price is required"],
      min: [0, "Unit price cannot be negative"],
    },
    // Contract value = quantity * unitPrice.
    contractValue: {
      type: Number,
      required: [true, "Contract value is required"],
      min: [0, "Contract value cannot be negative"],
    },
    // Escrow advance seeded automatically via calculateEscrowAdvance().
    escrowPercent: {
      type: Number,
      default: DEFAULT_ESCROW_PERCENT,
      min: [0, "Escrow percent cannot be negative"],
      max: [100, "Escrow percent cannot exceed 100"],
    },
    escrowAdvance: {
      type: Number,
      required: [true, "Escrow advance is required"],
      min: [0, "Escrow advance cannot be negative"],
    },
    // Expected harvest date (when the crop will be ready).
    harvestDate: {
      type: Date,
    },
    // Expected delivery window for the pre-booked produce.
    expectedDeliveryStart: {
      type: Date,
      required: [true, "Expected delivery start date is required"],
    },
    expectedDeliveryEnd: {
      type: Date,
      required: [true, "Expected delivery end date is required"],
    },
    // Payment/escrow lifecycle.
    payment: {
      advanceStatus: {
        type: String,
        enum: ["unpaid", "pending", "escrow_held", "released", "refunded", "failed"],
        default: "unpaid",
      },
      gatewayTransactionId: {
        type: String,
        trim: true,
        default: "",
      },
      paidAt: {
        type: Date,
      },
    },
    status: {
      type: String,
      enum: CONTRACT_STATUSES,
      default: "draft",
    },
    // Cancellation / breaking the pre-booking (escrow refund rule).
    cancelledBy: {
      type: String,
      enum: ["buyer", "seller", "system", ""],
      default: "",
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    statusLog: {
      type: [{ status: String, note: { type: String, default: "" } }],
      _id: false,
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    // Flexible Logistics Switch
    logisticsMode: {
      type: String,
      enum: ["PLATFORM", "SELF_PICKUP", ""],
      default: "",
    },
    // Populated when logisticsMode === "PLATFORM"
    shipmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shipment",
      default: null,
    },
    // Populated when logisticsMode === "SELF_PICKUP"
    gatePass: {
      type: new mongoose.Schema(
        {
          gatePassId: { type: String, trim: true, default: "" },
          pickupLocation: { type: String, trim: true, default: "", maxlength: 500 },
          pickupDateTime: { type: Date },
          status: {
            type: String,
            enum: ["issued", "used", "expired"],
            default: "issued",
          },
          generatedAt: { type: Date, default: Date.now },
        },
        { _id: false }
      ),
      default: undefined,
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

contractSchema.index({ buyerId: 1, createdAt: -1 });
contractSchema.index({ sellerId: 1, createdAt: -1 });
contractSchema.index({ rfqId: 1 });

// Auto-generate a contract number and seed the escrow advance.
contractSchema.pre("save", async function (next) {
  if (!this.contractNumber) {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const random = Math.random().toString(36).slice(2, 6).toUpperCase();
    this.contractNumber = `FC-${dateStr}-${random}`;
  }
  if (!this.escrowAdvance || this.isNew) {
    this.escrowAdvance = calculateEscrowAdvance(this.contractValue, this.escrowPercent);
  }
  next();
});

contractSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id.toString();
  delete obj._id;
  delete obj.__v;
  return obj;
};

export default mongoose.models.Contract || mongoose.model("Contract", contractSchema);
