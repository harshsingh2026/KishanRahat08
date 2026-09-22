import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_FILE = path.resolve(__dirname, "../../data/dev-produce.json");

let storeEnabled = true;
let storeFile = DEFAULT_STORE_FILE;

export function setDevProducePersistence({ enabled = true, file } = {}) {
  storeEnabled = enabled;
  if (file) storeFile = file;
}

export const DEV_PRODUCE = new Map();
export const DEV_LISTINGS = new Map();

export function createDevProduce(data) {
  const objectId = (data._id && mongoose.Types.ObjectId.isValid(data._id))
    ? new mongoose.Types.ObjectId(String(data._id))
    : (data.id && mongoose.Types.ObjectId.isValid(data.id))
      ? new mongoose.Types.ObjectId(String(data.id))
      : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const farmerIdStr = data.farmerId ? String(data.farmerId) : "";
  const farmerObjectId = mongoose.Types.ObjectId.isValid(farmerIdStr)
    ? new mongoose.Types.ObjectId(farmerIdStr)
    : objectId;

  const images = Array.isArray(data.images)
    ? data.images.filter((img) => typeof img === "string")
    : [];

  const slotBooking = data.slotBooking && typeof data.slotBooking === "object"
    ? {
        slotDate: data.slotBooking.slotDate ? new Date(data.slotBooking.slotDate) : new Date(),
        slotTime: data.slotBooking.slotTime || "Morning (08:00 - 12:00)",
        slotType: data.slotBooking.slotType || "Logistics Pickup",
        slotStatus: data.slotBooking.slotStatus || "booked",
      }
    : {
        slotDate: new Date(),
        slotTime: "Morning (08:00 - 12:00)",
        slotType: "Logistics Pickup",
        slotStatus: "booked",
      };

  const qualityGrade = String(data.farmerDeclaredGrade || data.qualityGrade || "B").trim();
  const farmerDeclaredGrade = String(data.farmerDeclaredGrade || data.qualityGrade || "B").trim();
  const aiQualityGrade = String(data.aiQualityGrade || (data.aiAssessment?.grade) || "Not Inspected").trim();
  const aiAssessment = data.aiAssessment || null;

  const produce = {
    _id: objectId,
    id: idStr,
    farmerId: farmerObjectId,
    cropName: String(data.cropName || "").trim(),
    variety: String(data.variety || "").trim(),
    quantity: Number(data.quantity) || 0,
    unit: String(data.unit || "quintal").trim(),
    expectedPrice: Number(data.expectedPrice || data.price) || 0,
    qualityGrade,
    farmerDeclaredGrade,
    aiQualityGrade,
    aiAssessment,
    harvestDate: data.harvestDate ? new Date(data.harvestDate) : null,
    availability: data.availability || "Ready to Sell",
    additionalNotes: String(data.additionalNotes || data.notes || "").trim(),
    location: String(data.location || "").trim(),
    locationName: String(data.locationName || data.location || "").trim(),
    latitude: data.latitude !== undefined && data.latitude !== null ? Number(data.latitude) : null,
    longitude: data.longitude !== undefined && data.longitude !== null ? Number(data.longitude) : null,
    locationCoordinates: data.locationCoordinates || {
      latitude: data.latitude !== undefined && data.latitude !== null ? Number(data.latitude) : null,
      longitude: data.longitude !== undefined && data.longitude !== null ? Number(data.longitude) : null,
      accuracy: data.locationAccuracy || null,
      source: data.locationSource || "manual",
    },
    coordinates: Array.isArray(data.coordinates) ? data.coordinates : (data.latitude && data.longitude ? [Number(data.longitude), Number(data.latitude)] : undefined),
    locationSource: data.locationSource || "manual",
    images,
    videoUrl: String(data.videoUrl || data.cropVideoUrl || "").trim(),
    cropVideoUrl: String(data.cropVideoUrl || data.videoUrl || "").trim(),
    slotBooking,
    availableSlots: Array.isArray(data.availableSlots) ? data.availableSlots : [],
    status: data.status || "available",
    isDemo: Boolean(data.isDemo),
    createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
    updatedAt: data.updatedAt ? new Date(data.updatedAt) : new Date(),
    toJSON() {
      const obj = { ...this };
      obj.id = idStr;
      obj._id = idStr;
      obj.farmerId = farmerIdStr;
      return obj;
    },
  };

  DEV_PRODUCE.set(idStr, produce);

  // Auto-create/sync corresponding marketplace listing
  const listingObjectId = new mongoose.Types.ObjectId();
  const listingIdStr = listingObjectId.toString();
  const coords = Array.isArray(data.coordinates) && data.coordinates.length === 2
    ? data.coordinates
    : (data.latitude && data.longitude ? [Number(data.longitude), Number(data.latitude)] : [85.3096, 23.3441]);

  const listing = {
    _id: listingObjectId,
    id: listingIdStr,
    sellerId: farmerObjectId,
    produceId: objectId,
    type: "crop",
    cropName: produce.cropName,
    variety: produce.variety,
    quantity: produce.quantity,
    unit: produce.unit,
    price: produce.expectedPrice,
    qualityGrade: produce.qualityGrade,
    farmerDeclaredGrade: produce.farmerDeclaredGrade,
    aiQualityGrade: produce.aiQualityGrade,
    aiAssessment: produce.aiAssessment,
    location: { type: "Point", coordinates: coords },
    locationLabel: produce.location || "Ranchi, Jharkhand",
    latitude: produce.latitude,
    longitude: produce.longitude,
    locationSource: produce.locationSource,
    images,
    videoUrl: produce.videoUrl,
    cropVideoUrl: produce.cropVideoUrl,
    status: produce.status,
    isDemo: produce.isDemo,
    createdAt: produce.createdAt,
    updatedAt: produce.updatedAt,
    toJSON() {
      const obj = { ...this };
      obj.id = listingIdStr;
      obj._id = listingIdStr;
      obj.sellerId = farmerIdStr;
      obj.produceId = idStr;
      return obj;
    },
  };

  DEV_LISTINGS.set(listingIdStr, listing);
  DEV_LISTINGS.set(`produce_${idStr}`, listing);

  persistDevProduce();
  return produce;
}

export function findDevProduceByFarmer(farmerId) {
  if (!farmerId) return [];
  const fId = String(farmerId);
  const result = [];
  for (const item of DEV_PRODUCE.values()) {
    if (String(item.farmerId) === fId || String(item.farmerId?._id) === fId) {
      result.push(item);
    }
  }
  result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return result;
}

export function findDevProduceById(id) {
  if (!id) return null;
  return DEV_PRODUCE.get(String(id)) || null;
}

export function updateDevProduce(id, farmerId, updates = {}) {
  const item = findDevProduceById(id);
  if (!item) return null;
  if (farmerId && String(item.farmerId) !== String(farmerId)) return null;

  if (updates.expectedPrice !== undefined) item.expectedPrice = Number(updates.expectedPrice);
  if (updates.quantity !== undefined) item.quantity = Number(updates.quantity);
  if (updates.status !== undefined) item.status = updates.status;
  if (updates.variety !== undefined) item.variety = String(updates.variety).trim();
  if (updates.location !== undefined) item.location = String(updates.location).trim();
  if (updates.availability !== undefined) item.availability = updates.availability;
  if (updates.additionalNotes !== undefined) item.additionalNotes = String(updates.additionalNotes).trim();
  if (updates.farmerDeclaredGrade !== undefined) {
    item.farmerDeclaredGrade = String(updates.farmerDeclaredGrade).trim();
    item.qualityGrade = item.farmerDeclaredGrade;
  }
  if (updates.qualityGrade !== undefined && updates.farmerDeclaredGrade === undefined) {
    item.farmerDeclaredGrade = String(updates.qualityGrade).trim();
    item.qualityGrade = item.farmerDeclaredGrade;
  }
  if (updates.aiQualityGrade !== undefined) item.aiQualityGrade = updates.aiQualityGrade;
  if (updates.aiAssessment !== undefined) item.aiAssessment = updates.aiAssessment;
  if (updates.availableSlots !== undefined) item.availableSlots = updates.availableSlots;
  item.updatedAt = new Date();

  const listing = DEV_LISTINGS.get(`produce_${id}`);
  if (listing) {
    if (updates.availableSlots !== undefined) listing.availableSlots = updates.availableSlots;
    if (updates.expectedPrice !== undefined) listing.price = Number(updates.expectedPrice);
    if (updates.quantity !== undefined) listing.quantity = Number(updates.quantity);
    if (updates.status !== undefined) listing.status = updates.status;
    if (updates.variety !== undefined) listing.variety = String(updates.variety).trim();
    if (updates.location !== undefined) listing.locationLabel = String(updates.location).trim();
    if (updates.farmerDeclaredGrade !== undefined) {
      listing.farmerDeclaredGrade = String(updates.farmerDeclaredGrade).trim();
      listing.qualityGrade = listing.farmerDeclaredGrade;
    }
    if (updates.qualityGrade !== undefined && updates.farmerDeclaredGrade === undefined) {
      listing.farmerDeclaredGrade = String(updates.qualityGrade).trim();
      listing.qualityGrade = listing.farmerDeclaredGrade;
    }
    if (updates.aiQualityGrade !== undefined) listing.aiQualityGrade = updates.aiQualityGrade;
    if (updates.aiAssessment !== undefined) listing.aiAssessment = updates.aiAssessment;
    listing.updatedAt = new Date();
  }

  persistDevProduce();
  return item;
}

export function deleteDevProduce(id, farmerId) {
  const item = findDevProduceById(id);
  if (!item) return null;
  if (farmerId && String(item.farmerId) !== String(farmerId)) return null;

  DEV_PRODUCE.delete(String(id));
  const listing = DEV_LISTINGS.get(`produce_${id}`);
  if (listing) {
    DEV_LISTINGS.delete(listing.id);
    DEV_LISTINGS.delete(`produce_${id}`);
  }

  persistDevProduce();
  return item;
}

export function searchDevListings(filters = {}) {
  const result = [];
  const crop = typeof filters.crop === "string" ? filters.crop.trim().toLowerCase() : "";
  const grades = Array.isArray(filters.grade) ? filters.grade : filters.grade ? [filters.grade] : [];
  const seenIds = new Set();

  for (const item of DEV_LISTINGS.values()) {
    const id = String(item.id || item._id);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    if (item.status && item.status !== "available") continue;
    if (filters.minQty !== undefined && item.quantity < filters.minQty) continue;
    if (filters.maxQty !== undefined && item.quantity > filters.maxQty) continue;
    if (crop && !item.cropName.toLowerCase().includes(crop)) continue;
    if (grades.length > 0 && !grades.includes(item.qualityGrade)) continue;

    result.push(item);
  }
  result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return result;
}

export function persistDevProduce() {
  if (!storeEnabled) return;
  try {
    const list = Array.from(DEV_PRODUCE.values()).map((p) => {
      const plain = { ...p };
      plain.id = String(p.id || p._id);
      plain._id = String(p._id);
      plain.farmerId = String(p.farmerId);
      return plain;
    });
    fs.mkdirSync(path.dirname(storeFile), { recursive: true });
    fs.writeFileSync(storeFile, JSON.stringify({ version: 1, produce: list }, null, 2), "utf-8");
  } catch (err) {
    console.warn("[DevProduceStore] Could not persist produce to disk:", err.message);
  }
}

export function loadDevProduceFromDisk() {
  if (!storeEnabled || !fs.existsSync(storeFile)) return 0;
  try {
    const raw = fs.readFileSync(storeFile, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.produce)) return 0;

    DEV_PRODUCE.clear();
    DEV_LISTINGS.clear();

    for (const p of parsed.produce) {
      createDevProduce({ ...p, _id: p._id || p.id });
    }
    console.log(`✅ Restored ${DEV_PRODUCE.size} produce listing(s) from ${storeFile}`);
    return DEV_PRODUCE.size;
  } catch (err) {
    console.warn("[DevProduceStore] Failed to load produce from disk:", err.message);
    return 0;
  }
}
