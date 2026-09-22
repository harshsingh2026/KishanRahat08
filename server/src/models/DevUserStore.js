import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

// bcrypt cost factor — mirrors the Mongoose User model (standard recommended cost).
export const BCRYPT_ROUNDS = 10;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_FILE = path.resolve(__dirname, "../../data/dev-users.json");

// Disk persistence is a starter safeguard ONLY: the in-memory dev store is
// wiped whenever the process restarts (e.g. `node --watch`), which previously
// made real users "lose" their accounts and forced them to re-register. With
// persistence enabled, previously-created accounts survive restarts until
// MongoDB actually connects.
let storeEnabled = false;
let storeFile = DEFAULT_STORE_FILE;

export function setDevStorePersistence({ enabled = true, file } = {}) {
  storeEnabled = enabled;
  if (file) storeFile = file;
}

// Shared in-memory user store for dev/offline resilience when MongoDB is reconnecting or IP whitelist pending.
export const DEV_USERS = new Map();

export function createDevUser(data) {
  const mobileKey = String(data.mobile || "").trim();
  const existingByMobile = mobileKey ? DEV_USERS.get(mobileKey) : undefined;
  if (existingByMobile && !data._forceOverwrite) {
    // Never silently replace an existing account: the mobile number is unique.
    // The caller must intentionally overwrite (e.g. syncing the authoritative
    // DB record back into the dev store) or handle the conflict.
    const err = new Error(
      "An account with this mobile number already exists. Please log in, or add the role through registration."
    );
    err.code = "mobile_in_use";
    throw err;
  }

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
    // Store bcrypt-hashed password.
    passwordHash: (() => {
      const raw = data.passwordHash || data.password || "";
      if (raw && !raw.startsWith("$2a$") && !raw.startsWith("$2b$")) {
        try {
          return bcrypt.hashSync(String(raw), BCRYPT_ROUNDS);
        } catch {
          return raw;
        }
      }
      return raw;
    })(),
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
          ? {
              coordinates: this.coordinates.coordinates,
              latitude: this.coordinates.coordinates[1],
              longitude: this.coordinates.coordinates[0],
            }
          : Array.isArray(this.coordinates) && this.coordinates.length === 2
          ? {
              coordinates: this.coordinates,
              latitude: this.coordinates[1],
              longitude: this.coordinates[0],
            }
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
      if (!hash) return false;
      if (hash.startsWith("$2")) {
        return bcrypt.compare(String(candidatePassword), hash);
      }
      return String(candidatePassword) === hash;
    },
  };
  DEV_USERS.set(idStr, user);
  if (mobileKey) DEV_USERS.set(mobileKey, user);
  return user;
}

export function findDevUserByMobile(mobile) {
  return DEV_USERS.get(String(mobile).trim());
}

export function findDevUserById(id) {
  return DEV_USERS.get(String(id));
}

function serializeUser(u) {
  return {
    _id: String(u._id),
    id: u.id,
    name: u.name,
    mobile: u.mobile,
    location: u.location,
    coordinates: u.coordinates,
    preferredLanguage: u.preferredLanguage,
    roles: u.roles,
    primaryRole: u.primaryRole,
    wholesalerProfile: u.wholesalerProfile,
    farmerProfile: u.farmerProfile,
    retailerProfile: u.retailerProfile,
    logisticsProfile: u.logisticsProfile,
    // bcrypt hashes only — a one-way value, so persisting it is safe.
    passwordHash: u.passwordHash,
    status: u.status,
    createdAt: u.createdAt,
  };
}

/**
 * Write the in-memory dev store to disk. No-op unless persistence is enabled
 * (enabled at server boot via setDevStorePersistence). The map holds two keys
 * per user (id + mobile), so entries are de-duplicated by mobile.
 */
export function persistDevUsers() {
  if (!storeEnabled) return;
  try {
    const seen = new Set();
    const users = [];
    for (const u of DEV_USERS.values()) {
      if (!u || !u.mobile || seen.has(String(u.mobile).trim())) continue;
      seen.add(String(u.mobile).trim());
      users.push(serializeUser(u));
    }
    fs.mkdirSync(path.dirname(storeFile), { recursive: true });
    fs.writeFileSync(storeFile, JSON.stringify({ version: 1, users }));
  } catch (err) {
    console.warn("Could not persist dev users:", err.message);
  }
}

/**
 * Restore previously-persisted dev accounts (already-hashed passwords) at server
 * boot so genuine users are not "lost" and forced to re-register after a
 * process restart while MongoDB is temporarily unreachable.
 */
export function loadDevUsersFromDisk() {
  if (!storeEnabled) return 0;
  try {
    if (!fs.existsSync(storeFile)) return 0;
    const parsed = JSON.parse(fs.readFileSync(storeFile, "utf8"));
    if (!parsed || !Array.isArray(parsed.users)) return 0;
    let loaded = 0;
    for (const u of parsed.users) {
      if (!u || !u.mobile) continue;
      createDevUser({ ...u, _forceOverwrite: true });
      loaded += 1;
    }
    if (loaded > 0) {
      console.log(`✅ Restored ${loaded} dev account(s) from ${storeFile}`);
    }
    return loaded;
  } catch (err) {
    console.warn("Could not load dev users from disk:", err.message);
    return 0;
  }
}

// Seed default demo users for dev resilience
createDevUser({
  name: "Ramesh Patel",
  mobile: "9899000001",
  password: "password123",
  roles: ["farmer"],
  primaryRole: "farmer",
  location: "Dindori Road, Nashik, Maharashtra",
  coordinates: { type: "Point", coordinates: [73.7898, 19.9975] },
  farmerProfile: { farmSizeAcres: 8, primaryCrops: ["Tomato", "Onion"] },
});

createDevUser({
  name: "Kuldeep Sharma",
  mobile: "9899000002",
  password: "password123",
  roles: ["farmer"],
  primaryRole: "farmer",
  location: "Kotkhai Apple Belt, Shimla, Himachal Pradesh",
  coordinates: { type: "Point", coordinates: [77.1734, 31.1048] },
  farmerProfile: { farmSizeAcres: 12, primaryCrops: ["Apple"] },
});

createDevUser({
  name: "Suresh Aggarwal",
  mobile: "9899000003",
  password: "password123",
  roles: ["wholesaler", "buyer"],
  primaryRole: "wholesaler",
  location: "Azadpur APMC Central Hub, Delhi",
  coordinates: { type: "Point", coordinates: [77.1724, 28.7087] },
  wholesalerProfile: {
    businessName: "Aggarwal Mandi Traders",
    gstin: "07AAAAA1111A1Z1",
  },
});

createDevUser({
  name: "Anita Verma",
  mobile: "9899000004",
  password: "password123",
  roles: ["retailer", "buyer"],
  primaryRole: "retailer",
  location: "Block D, South Extension Part II, New Delhi",
  coordinates: { type: "Point", coordinates: [77.2219, 28.5708] },
  retailerProfile: {
    storeName: "FreshChoice Mart",
    storeType: "kirana",
  },
});

createDevUser({
  name: "Vikram Singh",
  mobile: "9899000005",
  password: "password123",
  roles: ["logistics"],
  primaryRole: "logistics",
  location: "Sanjay Gandhi Transport Nagar, Delhi",
  coordinates: { type: "Point", coordinates: [77.14, 28.74] },
  logisticsProfile: {
    vehicleType: "truck",
    vehicleNumber: "DL-1LAB-4492",
  },
});

createDevUser({
  name: "Rajesh Logistics",
  mobile: "9876543210",
  password: "password123",
  roles: ["logistics"],
  primaryRole: "logistics",
  location: "Nashik, Maharashtra",
  coordinates: { type: "Point", coordinates: [73.7898, 19.9975] },
  logisticsProfile: {
    vehicleType: "mini_truck",
    vehicleNumber: "MH 15 AB 1234",
  },
});

createDevUser({
  name: "Chandan (Demo User)",
  mobile: "8825326369",
  password: "password123",
  roles: ["farmer", "wholesaler", "retailer", "logistics"],
  primaryRole: "farmer",
  location: "Ranchi, Jharkhand",
  coordinates: { type: "Point", coordinates: [85.3096, 23.3441] },
  farmerProfile: { farmSizeAcres: 10, primaryCrops: ["Tomato", "Wheat", "Paddy"] },
  wholesalerProfile: { businessName: "Chandan Mandi Traders", gstin: "20AAAAA0000A1Z5" },
  retailerProfile: { storeName: "Chandan Fresh Mart", storeType: "kirana" },
  logisticsProfile: { vehicleNumber: "JH-01-MX-3020", vehicleType: "truck" },
});


