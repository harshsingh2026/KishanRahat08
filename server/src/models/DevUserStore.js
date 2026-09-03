import mongoose from "mongoose";
import bcrypt from "bcryptjs";

// Shared in-memory user store for dev/offline resilience when MongoDB is reconnecting or IP whitelist pending.
export const DEV_USERS = new Map();

export function createDevUser(data) {
  const objectId = (data._id && mongoose.Types.ObjectId.isValid(data._id))
    ? new mongoose.Types.ObjectId(String(data._id))
    : (data.id && mongoose.Types.ObjectId.isValid(data.id))
      ? new mongoose.Types.ObjectId(String(data.id))
      : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const user = {
    _id: objectId,
    id: idStr,
    name: data.name,
    mobile: data.mobile,
    location: data.location || "",
    // GeoJSON Point: [longitude, latitude]. Set during registration.
    coordinates: data.coordinates,
    preferredLanguage: data.preferredLanguage || "en",
    roles: data.roles || [data.primaryRole || "farmer"],
    primaryRole: data.primaryRole || "farmer",
    wholesalerProfile: data.wholesalerProfile,
    farmerProfile: data.farmerProfile,
    retailerProfile: data.retailerProfile,
    logisticsProfile: data.logisticsProfile,
    // Store whatever hash was provided (already bcrypt-hashed by caller).
    passwordHash: data.passwordHash || data.password || "",
    status: "active",
    createdAt: new Date(),
    toSafeJSON(activeRole) {
      const currentRole = activeRole || this.primaryRole || (this.roles && this.roles[0]) || "farmer";
      return {
        id: this.id || this._id,
        _id: this._id,
        name: this.name,
        mobile: this.mobile,
        location: this.location,
        ...(this.coordinates &&
        Array.isArray(this.coordinates.coordinates) &&
        this.coordinates.coordinates.length === 2
          ? { coordinates: this.coordinates.coordinates }
          : {}),
        preferredLanguage: this.preferredLanguage,
        roles: this.roles || [currentRole],
        role: currentRole,
        primaryRole: this.primaryRole || currentRole,
        ...(this.wholesalerProfile
          ? {
              wholesalerProfile: (() => {
                const wp = { ...this.wholesalerProfile };
                if (wp.gstin) {
                  wp.gstinMasked =
                    wp.gstin.length > 4
                      ? "*".repeat(wp.gstin.length - 4) + wp.gstin.slice(-4)
                      : wp.gstin;
                  delete wp.gstin;
                }
                if (wp.pan) {
                  wp.panMasked =
                    wp.pan.length > 3
                      ? "*".repeat(wp.pan.length - 3) + wp.pan.slice(-3)
                      : wp.pan;
                  delete wp.pan;
                }
                if (wp.verificationResult && typeof wp.verificationResult === "object") {
                  const { apiKey, secret, token, ...sanitized } = wp.verificationResult;
                  wp.verificationResult = sanitized;
                }
                return wp;
              })(),
            }
          : {}),
        status: this.status,
        createdAt: this.createdAt,
      };
    },
    // Use bcrypt if the stored hash looks like a bcrypt hash, otherwise plain compare.
    async comparePassword(candidatePassword) {
      const hash = String(this.passwordHash || "");
      if (hash.startsWith("$2")) {
        // Bcrypt hash – use proper compare.
        return bcrypt.compare(String(candidatePassword), hash);
      }
      // Legacy plain-text fallback (should not occur after the auth.js fix).
      return String(candidatePassword) === hash;
    },
  };
  DEV_USERS.set(idStr, user);
  DEV_USERS.set(data.mobile, user);
  return user;
}

export function findDevUserByMobile(mobile) {
  return DEV_USERS.get(String(mobile).trim());
}

export function findDevUserById(id) {
  return DEV_USERS.get(String(id));
}
