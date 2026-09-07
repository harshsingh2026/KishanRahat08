import mongoose from "mongoose";
import crypto from "crypto";

const gpsPointSchema = new mongoose.Schema(
  {
    coordinates: { type: [Number], required: true },
    timestamp: { type: Date, default: Date.now },
    speed: { type: Number, default: 0 },
    heading: { type: Number, default: 0 },
  },
  { _id: false }
);

const otpRecordSchema = new mongoose.Schema(
  {
    code: { type: String, select: false, default: "" },
    hashedCode: { type: String, select: false, default: "" },
    generatedAt: { type: Date },
    expiresAt: { type: Date },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 5 },
    verified: { type: Boolean, default: false },
    verifiedAt: { type: Date },
  },
  { _id: false }
);

const navigationTripSchema = new mongoose.Schema(
  {
    navigationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    orderId: {
      type: String,
      default: null,
      index: true,
    },
    shipmentId: {
      type: String,
      default: null,
    },
    driverId: {
      type: String,
      required: true,
      index: true,
    },
    driverName: { type: String, default: "" },
    vehicleNumber: { type: String, default: "" },
    status: {
      type: String,
      enum: [
        "navigating_to_pickup",
        "at_pickup",
        "pickup_verified",
        "navigating_to_dropoff",
        "at_dropoff",
        "dropoff_verified",
        "completed",
        "cancelled",
      ],
      default: "navigating_to_pickup",
      index: true,
    },
    pickupAddress: { type: String, default: "" },
    pickupCoordinates: { type: [Number], default: [0, 0] },
    dropoffAddress: { type: String, default: "" },
    dropoffCoordinates: { type: [Number], default: [0, 0] },
    currentLocation: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], default: [0, 0] },
    },
    pickupOtp: { type: otpRecordSchema, default: undefined },
    dropoffOtp: { type: otpRecordSchema, default: undefined },
    gpsTrack: { type: [gpsPointSchema], default: [] },
    totalDistanceKm: { type: Number, default: 0 },
    estimatedDurationMins: { type: Number, default: 0 },
    startedAt: { type: Date, default: Date.now },
    pickupVerifiedAt: { type: Date },
    dropoffVerifiedAt: { type: Date },
    completedAt: { type: Date },
    driverNotes: { type: String, default: "", maxlength: 500 },
    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

navigationTripSchema.index({ driverId: 1, status: 1 });
navigationTripSchema.index({ currentLocation: "2dsphere" });

function generateOtpCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function hashOtp(code) {
  return crypto.createHash("sha256").update(String(code).trim()).digest("hex");
}

navigationTripSchema.methods.generatePickupOtp = function () {
  const code = generateOtpCode();
  const now = new Date();
  this.pickupOtp = {
    code,
    hashedCode: hashOtp(code),
    generatedAt: now,
    expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
    attempts: 0,
    maxAttempts: 5,
    verified: false,
    verifiedAt: null,
  };
  return code;
};

navigationTripSchema.methods.generateDropoffOtp = function () {
  const code = generateOtpCode();
  const now = new Date();
  this.dropoffOtp = {
    code,
    hashedCode: hashOtp(code),
    generatedAt: now,
    expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
    attempts: 0,
    maxAttempts: 5,
    verified: false,
    verifiedAt: null,
  };
  return code;
};

navigationTripSchema.methods.verifyPickupOtp = function (inputCode) {
  if (!this.pickupOtp || !this.pickupOtp.code) {
    return { success: false, message: "No pickup OTP generated." };
  }
  if (this.pickupOtp.verified) {
    return { success: false, message: "Pickup OTP already verified." };
  }
  if (new Date() > new Date(this.pickupOtp.expiresAt)) {
    return { success: false, message: "Pickup OTP has expired. Please regenerate." };
  }
  if (this.pickupOtp.attempts >= this.pickupOtp.maxAttempts) {
    return { success: false, message: "Maximum OTP attempts exceeded. Please regenerate." };
  }
  this.pickupOtp.attempts += 1;
  if (String(inputCode).trim() === String(this.pickupOtp.code).trim()) {
    this.pickupOtp.verified = true;
    this.pickupOtp.verifiedAt = new Date();
    return { success: true, message: "Pickup OTP verified successfully." };
  }
  return {
    success: false,
    message: `Invalid OTP. ${this.pickupOtp.maxAttempts - this.pickupOtp.attempts} attempts remaining.`,
  };
};

navigationTripSchema.methods.verifyDropoffOtp = function (inputCode) {
  if (!this.dropoffOtp || !this.dropoffOtp.code) {
    return { success: false, message: "No drop-off OTP generated." };
  }
  if (this.dropoffOtp.verified) {
    return { success: false, message: "Drop-off OTP already verified." };
  }
  if (new Date() > new Date(this.dropoffOtp.expiresAt)) {
    return { success: false, message: "Drop-off OTP has expired. Please regenerate." };
  }
  if (this.dropoffOtp.attempts >= this.dropoffOtp.maxAttempts) {
    return { success: false, message: "Maximum OTP attempts exceeded. Please regenerate." };
  }
  this.dropoffOtp.attempts += 1;
  if (String(inputCode).trim() === String(this.dropoffOtp.code).trim()) {
    this.dropoffOtp.verified = true;
    this.dropoffOtp.verifiedAt = new Date();
    return { success: true, message: "Drop-off OTP verified successfully." };
  }
  return {
    success: false,
    message: `Invalid OTP. ${this.dropoffOtp.maxAttempts - this.dropoffOtp.attempts} attempts remaining.`,
  };
};

navigationTripSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = obj._id ? obj._id.toString() : obj.id;
  delete obj._id;
  delete obj.__v;
  if (obj.pickupOtp) delete obj.pickupOtp.code;
  if (obj.pickupOtp) delete obj.pickupOtp.hashedCode;
  if (obj.dropoffOtp) delete obj.dropoffOtp.code;
  if (obj.dropoffOtp) delete obj.dropoffOtp.hashedCode;
  return obj;
};

export default mongoose.models.NavigationTrip ||
  mongoose.model("NavigationTrip", navigationTripSchema);
