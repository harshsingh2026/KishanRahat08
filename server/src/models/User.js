import mongoose from "mongoose";
import bcrypt from "bcryptjs";

// bcrypt cost factor. 10 is the standard, recommended balance between brute-force
// resistance and login latency (≈50-100ms with bcryptjs). Deliberately kept here
// as a single constant so it is never bumped by mistake and can be asserted in tests.
export const BCRYPT_ROUNDS = 10;

// A single account can act in multiple capacities on the platform.
export const ROLES = ["farmer", "wholesaler", "retailer", "logistics"];

// The "primary role" is the first role used when signing up. It drives which
// UI onboarding flow a user sees first and which role-specific fields are shown
// initially. These are the same set as ROLES.
export const PRIMARY_ROLES = ROLES;

export const VEHICLE_TYPES = ["truck", "van", "tempo", "miniTruck", "other"];

// Basic Indian mobile validation: 10 digits, optional leading country code.
function mobileValidator(value) {
  if (typeof value !== "string") return false;
  // Accept formats like: 9876543210, +919876543210, 919876543210
  const cleaned = value.replace(/[^0-9]/g, "");
  return cleaned.length === 10 || cleaned.length === 12;
}

// Farmer-specific profile fields (farming identity, farm details).
const farmerProfileSchema = new mongoose.Schema(
  {
    farmSizeAcres: {
      type: Number,
      min: [0, "Farm size cannot be negative"],
    },
    primaryCrops: {
      type: [String],
      default: [],
      maxlength: [20, "Too many primary crops"],
    },
    // OTP-based voice registration. Tracks the interim profile created before
    // the farmer completes a voice verification flow.
    voiceRegistered: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

// Wholesaler / bulk buyer profile fields.
const wholesalerProfileSchema = new mongoose.Schema(
  {
    businessName: {
      type: String,
      trim: true,
      default: "",
      maxlength: 150,
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: "",
      maxlength: 15,
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      default: "",
      maxlength: 10,
      select: false,
    },
    businessAddress: {
      type: String,
      trim: true,
      default: "",
      maxlength: 300,
    },
    businessType: {
      type: String,
      trim: true,
      default: "",
      enum: [
        "",
        "wholesaler",
        "distributor",
        "commission_agent",
        "exporter",
        "processor",
        "other",
      ],
    },
    // Verification status — starts as PENDING.
    verificationStatus: {
      type: String,
      enum: ["PENDING", "VERIFIED", "REJECTED"],
      default: "PENDING",
    },
    // Timestamp when verification workflow was completed
    verifiedAt: {
      type: Date,
      default: null,
    },
    // Verification result details (provider, message, status)
    verificationResult: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: false }
);

const retailerProfileSchema = new mongoose.Schema(
  {
    shopName: {
      type: String,
      trim: true,
      default: "",
      maxlength: 150,
    },
    shopType: {
      type: String,
      trim: true,
      default: "",
      maxlength: 100,
    },
  },
  { _id: false }
);

// Logistics profile fields (vehicle + service area).
const logisticsProfileSchema = new mongoose.Schema(
  {
    vehicleNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: "",
      maxlength: 20,
    },
    vehicleType: {
      type: String,
      enum: [...VEHICLE_TYPES, ""],
      default: "",
    },
    serviceRadiusKm: {
      type: Number,
      min: [0, "Service radius cannot be negative"],
      default: 50,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    mobile: {
      type: String,
      required: [true, "Mobile number is required"],
      unique: true, // unique index → WHERE mobile = ? lookups are indexed and duplicate signup throws a duplicate-key error
      trim: true,
      validate: {
        validator: mobileValidator,
        message: "Please enter a valid 10-digit mobile number",
      },
    },
    location: {
      type: String,
      trim: true,
      default: "",
      maxlength: 200,
    },
    // Geospatial coordinates (lat, lng) of the user's primary location.
    coordinates: {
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
    preferredLanguage: {
      type: String,
      enum: ["en", "hi", "or", "mr"],
      default: "en",
    },
    // One user can hold multiple roles, e.g. ["farmer", "retailer"].
    roles: {
      type: [String],
      required: true,
      default: ["farmer"],
      enum: ROLES,
      validate: {
        validator: (roles) =>
          Array.isArray(roles) &&
          roles.length > 0 &&
          new Set(roles).size === roles.length,
        message: "At least one valid, unique role is required",
      },
    },
    // The role selected at signup or used to seed the first onboarding flow.
    primaryRole: {
      type: String,
      enum: PRIMARY_ROLES,
      default: "farmer",
    },
    // Role-specific profile details. Only populated for the roles a user has.
    farmerProfile: {
      type: farmerProfileSchema,
      default: undefined,
    },
    wholesalerProfile: {
      type: wholesalerProfileSchema,
      default: undefined,
    },
    retailerProfile: {
      type: retailerProfileSchema,
      default: undefined,
    },
    logisticsProfile: {
      type: logisticsProfileSchema,
      default: undefined,
    },
    status: {
      type: String,
      enum: ["active", "suspended", "deactivated"],
      default: "active",
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Create a geospatial index so listers can be found by distance and searched
// with $near / $geoIntersects.
userSchema.index({ coordinates: "2dsphere" });

// Hash the password before saving (only when it has been modified).
// Guard: if passwordHash is not a non-empty string (e.g. field excluded by
// select:false and the document was loaded without it), skip hashing to avoid
// overwriting the stored hash with a hash of "undefined".
userSchema.pre("save", async function (next) {
  if (!this.isModified("passwordHash")) return next();
  const raw = this.passwordHash;
  if (!raw || typeof raw !== "string") return next();
  // Prevent double-hashing if passwordHash is already a bcrypt hash
  if (raw.startsWith("$2a$") || raw.startsWith("$2b$")) return next();
  try {
    const salt = await bcrypt.genSalt(BCRYPT_ROUNDS);
    this.passwordHash = await bcrypt.hash(raw, salt);
    return next();
  } catch (err) {
    return next(err);
  }
});

// Compare a plaintext candidate password with the stored hash.
userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.passwordHash);
};

// Convenience helpers for role checks.
userSchema.methods.hasRole = function (role) {
  return Array.isArray(this.roles) && this.roles.includes(role);
};

userSchema.methods.isFarmer = function () {
  return this.hasRole("farmer");
};

userSchema.methods.isWholesaler = function () {
  return this.hasRole("wholesaler");
};

userSchema.methods.isRetailer = function () {
  return this.hasRole("retailer");
};

userSchema.methods.isLogistics = function () {
  return this.hasRole("logistics");
};

// Return a safe projection of the user, never exposing the password hash.
// PAN and GSTIN are masked so full numbers are never sent to the client.
userSchema.methods.toSafeJSON = function (activeRole) {
  let safeWholesalerProfile;
  if (this.wholesalerProfile) {
    const wp = this.wholesalerProfile.toObject
      ? this.wholesalerProfile.toObject()
      : { ...this.wholesalerProfile };
    // Mask GSTIN: show only last 4 characters  e.g. "***********1Z5"
    if (wp.gstin) {
      wp.gstinMasked =
        wp.gstin.length > 4
          ? "*".repeat(wp.gstin.length - 4) + wp.gstin.slice(-4)
          : wp.gstin;
      delete wp.gstin;
    }
    // Mask PAN: show only last 3 characters  e.g. "*******23A"
    if (wp.pan) {
      wp.panMasked =
        wp.pan.length > 3
          ? "*".repeat(wp.pan.length - 3) + wp.pan.slice(-3)
          : wp.pan;
      delete wp.pan;
    }
    // Sanitize verificationResult: never expose internal keys or tokens
    if (wp.verificationResult && typeof wp.verificationResult === "object") {
      const { apiKey, secret, token, ...sanitized } = wp.verificationResult;
      wp.verificationResult = sanitized;
    }
    safeWholesalerProfile = wp;
  }

  const currentRole = activeRole || this.primaryRole || (this.roles && this.roles[0]) || "farmer";
  return {
    id: this._id ? this._id.toString() : this.id,
    name: this.name,
    mobile: this.mobile,
    location: this.location,
    ...(this.coordinates && this.coordinates.coordinates
      ? {
          coordinates: this.coordinates.coordinates,
          latitude: this.coordinates.coordinates[1],
          longitude: this.coordinates.coordinates[0],
        }
      : {}),
    preferredLanguage: this.preferredLanguage,
    // `role` is the active role for the current session/dashboard
    role: currentRole,
    roles: this.roles || [currentRole],
    primaryRole: this.primaryRole || currentRole,
    ...(this.farmerProfile ? { farmerProfile: this.farmerProfile } : {}),
    ...(safeWholesalerProfile
      ? { wholesalerProfile: safeWholesalerProfile }
      : {}),
    ...(this.retailerProfile ? { retailerProfile: this.retailerProfile } : {}),
    ...(this.logisticsProfile
      ? { logisticsProfile: this.logisticsProfile }
      : {}),
    status: this.status,
    createdAt: this.createdAt,
  };
};

export default mongoose.models.User || mongoose.model("User", userSchema);
