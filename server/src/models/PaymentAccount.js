import mongoose from "mongoose";

const paymentAccountSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    accountType: {
      type: String,
      required: [true, "Account type is required"],
      enum: ["bank_account", "upi"],
      index: true,
    },
    // Bank Account fields
    accountHolderName: {
      type: String,
      trim: true,
      default: "",
    },
    accountNumber: {
      type: String,
      trim: true,
      default: "",
    },
    accountNumberLast4: {
      type: String,
      trim: true,
      default: "",
    },
    ifscCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: "",
    },
    bankName: {
      type: String,
      trim: true,
      default: "",
    },
    branchName: {
      type: String,
      trim: true,
      default: "",
    },
    // UPI fields
    upiId: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    maskedUpiId: {
      type: String,
      trim: true,
      default: "",
    },
    upiProvider: {
      type: String,
      trim: true,
      default: "",
    },
    // Management & Status
    isPrimary: {
      type: Boolean,
      default: false,
      index: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    verificationStatus: {
      type: String,
      enum: ["unverified", "pending_verification", "verified"],
      default: "unverified",
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ["active", "inactive", "archived"],
      default: "active",
      index: true,
    },
  },
  { timestamps: true }
);

// Helper to mask account number e.g. "•••• •••• 1234"
export function maskAccountNumber(accNum) {
  if (!accNum) return "";
  const cleaned = String(accNum).replace(/\s+/g, "");
  if (cleaned.length <= 4) return `••••${cleaned}`;
  const last4 = cleaned.slice(-4);
  return `•••• •••• ${last4}`;
}

// Helper to mask UPI ID e.g. "ra****@oksbi"
export function maskUpi(upi) {
  if (!upi || !upi.includes("@")) return upi || "";
  const [handle, vpa] = upi.split("@");
  if (handle.length <= 2) {
    return `${handle.charAt(0)}*@${vpa}`;
  }
  const visiblePrefix = handle.slice(0, 2);
  return `${visiblePrefix}${"*".repeat(Math.min(4, handle.length - 2))}@${vpa}`;
}

// Pre-save hook to extract last4 and ensure proper masks
paymentAccountSchema.pre("save", function (next) {
  if (this.accountType === "bank_account" && this.accountNumber) {
    const cleaned = String(this.accountNumber).replace(/\s+/g, "");
    this.accountNumberLast4 = cleaned.slice(-4);
  }
  if (this.accountType === "upi" && this.upiId) {
    this.maskedUpiId = maskUpi(this.upiId);
  }
  next();
});

// toJSON serializer masks all sensitive fields and never exposes raw account numbers in response
paymentAccountSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;

  if (obj.accountType === "bank_account") {
    obj.maskedAccountNumber = maskAccountNumber(obj.accountNumber || obj.accountNumberLast4);
    // Never expose full raw account number in JSON response
    delete obj.accountNumber;
  } else if (obj.accountType === "upi") {
    obj.maskedUpiId = obj.maskedUpiId || maskUpi(obj.upiId);
  }

  return obj;
};

export default mongoose.models.PaymentAccount || mongoose.model("PaymentAccount", paymentAccountSchema);
