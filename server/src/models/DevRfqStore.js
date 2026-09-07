import mongoose from "mongoose";
import { findDevUserByMobile, findDevUserById } from "./DevUserStore.js";

export const DEV_RFQS = new Map();
export const DEV_OFFERS = new Map();

const DEMO_BUYER_MOBILE = "9899000003";

function haversineKm(lat1, lng1, lat2, lng2) {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * 6378.1 * Math.asin(Math.sqrt(a));
}

function devRfqBuyer(rfq) {
  const user =
    rfq.buyerMobile && findDevUserByMobile(rfq.buyerMobile)
      ? findDevUserByMobile(rfq.buyerMobile)
      : rfq.buyerId
        ? findDevUserById(rfq.buyerId)
        : null;
  return user
    ? {
        id: String(user._id),
        name: user.name,
        mobile: user.mobile,
        location: user.location,
      }
    : null;
}

export function getDevRfqBuyerId(rfq) {
  const buyer = devRfqBuyer(rfq);
  return buyer ? buyer.id : rfq.buyerId ? String(rfq.buyerId) : "";
}

function serializeRfq(rfq) {
  const buyer = devRfqBuyer(rfq);
  return {
    id: rfq.id,
    rfqNumber: rfq.rfqNumber,
    buyerId: buyer ? buyer.id : rfq.buyerId,
    cropName: rfq.cropName,
    variety: rfq.variety,
    qualityGrades: rfq.qualityGrades,
    quantitySlab: rfq.quantitySlab,
    targetQuantity: rfq.targetQuantity,
    unit: rfq.unit,
    maxPricePerUnit: rfq.maxPricePerUnit,
    location: rfq.location,
    locationLabel: rfq.locationLabel,
    radiusKm: rfq.radiusKm,
    committedQuantity: rfq.committedQuantity,
    requiredDate: rfq.requiredDate,
    description: rfq.description,
    status: rfq.status,
    isDemo: rfq.isDemo,
    createdAt: rfq.createdAt,
    updatedAt: rfq.updatedAt,
  };
}

function serializeOffer(offer) {
  const rfq = DEV_RFQS.get(String(offer.rfqId)) || null;
  const wholesaler =
    offer.wholesalerId && findDevUserById(offer.wholesalerId)
      ? findDevUserById(offer.wholesalerId)
      : offer.wholesalerMobile
        ? findDevUserByMobile(offer.wholesalerMobile)
        : null;
  const farmer = offer.farmerId ? findDevUserById(offer.farmerId) : null;
  return {
    id: offer.id,
    status: offer.status,
    crop: offer.crop,
    offeredPrice: offer.offeredPrice,
    offeredPricePerUnit: offer.offeredPricePerUnit,
    offeredQuantity: offer.offeredQuantity,
    unit: offer.unit,
    qualityGrade: offer.qualityGrade,
    deliveryDate: offer.deliveryDate,
    message: offer.message,
    notes: offer.notes,
    createdAt: offer.createdAt,
    updatedAt: offer.updatedAt,
    rfqId: rfq
      ? {
          id: rfq.id,
          rfqNumber: rfq.rfqNumber,
          cropName: rfq.cropName,
          targetQuantity: rfq.targetQuantity,
          unit: rfq.unit,
          maxPricePerUnit: rfq.maxPricePerUnit,
          status: rfq.status,
        }
      : String(offer.rfqId),
    wholesalerId: wholesaler
      ? {
          id: String(wholesaler._id),
          name: wholesaler.name,
          mobile: wholesaler.mobile,
          location: wholesaler.location,
        }
      : undefined,
    farmerId: farmer
      ? {
          id: String(farmer._id),
          name: farmer.name,
          mobile: farmer.mobile,
          location: farmer.location,
          preferredLanguage: farmer.preferredLanguage,
        }
      : String(offer.farmerId),
  };
}

function makeToJSON(fn) {
  return function toJSON() {
    return fn(this);
  };
}

export function createDevRfq(data) {
  if (!data || typeof data !== "object") return null;
  const id =
    data._id && mongoose.Types.ObjectId.isValid(String(data._id))
      ? new mongoose.Types.ObjectId(String(data._id))
      : new mongoose.Types.ObjectId();
  const idStr = id.toString();
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, "");
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  const coords =
    Array.isArray(data.location?.coordinates) && data.location.coordinates.length === 2
      ? data.location.coordinates
      : [85.3096, 23.3441];

  const rfq = {
    _id: id,
    id: idStr,
    rfqNumber: data.rfqNumber || `RFQ-${dateStr}-${random}`,
    buyerId: data.buyerId ? String(data.buyerId) : "",
    buyerMobile: data.buyerMobile ? String(data.buyerMobile).trim() : "",
    cropName: String(data.cropName || "").trim(),
    variety: String(data.variety || "").trim(),
    qualityGrades: Array.isArray(data.qualityGrades) ? data.qualityGrades : ["A", "premium"],
    quantitySlab: data.quantitySlab || "s_10_50",
    targetQuantity: Number(data.targetQuantity) || 0,
    unit: data.unit || "kg",
    maxPricePerUnit: Number(data.maxPricePerUnit) || 0,
    location: { type: "Point", coordinates: coords },
    locationLabel: String(data.locationLabel || "").trim(),
    radiusKm: Number(data.radiusKm) || 50,
    committedQuantity: Number(data.committedQuantity) || 0,
    requiredDate: data.requiredDate ? new Date(data.requiredDate) : null,
    description: String(data.description || "").trim(),
    status: data.status || "open",
    isDemo: Boolean(data.isDemo),
    createdAt: data.createdAt ? new Date(data.createdAt) : now,
    updatedAt: data.updatedAt ? new Date(data.updatedAt) : now,
    toJSON: makeToJSON(serializeRfq),
  };

  DEV_RFQS.set(idStr, rfq);
  return rfq;
}

export function findDevRfqById(id) {
  if (!id) return null;
  const idStr = String(id);
  if (!mongoose.Types.ObjectId.isValid(idStr)) return null;
  return DEV_RFQS.get(idStr) || null;
}

export function listDevRfqsByBuyer(buyerId) {
  if (!buyerId) return [];
  const idStr = String(buyerId);
  const result = [];
  for (const rfq of DEV_RFQS.values()) {
    if (getDevRfqBuyerId(rfq) === idStr) result.push(serializeRfq(rfq));
  }
  result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return result;
}

export function searchDevNearbyRfqs({ lng, lat, radiusKm = 100, crop = "" } = {}) {
  const searchLng = Number(lng);
  const searchLat = Number(lat);
  const cropLower = String(crop || "").trim().toLowerCase();
  const results = [];

  for (const rfq of DEV_RFQS.values()) {
    if (rfq.status !== "open") continue;
    if (cropLower && !String(rfq.cropName || "").toLowerCase().includes(cropLower)) continue;

    const rlng = rfq.location?.coordinates?.[0];
    const rlat = rfq.location?.coordinates?.[1];
    if (typeof rlng !== "number" || typeof rlat !== "number") continue;

    const distance = haversineKm(searchLat, searchLng, rlat, rlng);
    if (distance > Number(radiusKm)) continue;

    const obj = serializeRfq(rfq);
    obj.distanceKm = Math.round(distance * 10) / 10;
    obj.remainingQuantity = Math.max(0, Number(rfq.targetQuantity) - Number(rfq.committedQuantity || 0));
    results.push(obj);
  }

  results.sort((a, b) => a.distanceKm - b.distanceKm);
  return results;
}

export function createDevOffer(data) {
  if (!data || typeof data !== "object") return null;
  const id = new mongoose.Types.ObjectId();
  const idStr = id.toString();
  const now = new Date();

  const offer = {
    _id: id,
    id: idStr,
    rfqId: String(data.rfqId),
    farmerId: data.farmerId ? String(data.farmerId) : "",
    wholesalerId: data.wholesalerId ? String(data.wholesalerId) : "",
    wholesalerMobile: data.wholesalerMobile ? String(data.wholesalerMobile).trim() : "",
    crop: String(data.crop || "").trim(),
    offeredPrice: Number(data.offeredPrice ?? data.offeredPricePerUnit ?? 0),
    offeredPricePerUnit: Number(data.offeredPricePerUnit ?? data.offeredPrice ?? 0),
    offeredQuantity: Number(data.offeredQuantity) || 0,
    unit: data.unit || "kg",
    qualityGrade: data.qualityGrade || "A",
    deliveryDate: data.deliveryDate ? new Date(data.deliveryDate) : null,
    message: String(data.message || "").trim(),
    notes: String(data.notes || "").trim(),
    status: data.status || "pending",
    createdAt: now,
    updatedAt: now,
    toJSON: makeToJSON(serializeOffer),
  };

  DEV_OFFERS.set(idStr, offer);
  return offer;
}

export function findDevOfferById(id) {
  if (!id) return null;
  const idStr = String(id);
  if (!mongoose.Types.ObjectId.isValid(idStr)) return null;
  return DEV_OFFERS.get(idStr) || null;
}

export function findDevActiveOffer(rfqId, farmerId) {
  for (const offer of DEV_OFFERS.values()) {
    if (
      String(offer.rfqId) === String(rfqId) &&
      String(offer.farmerId) === String(farmerId) &&
      ["pending", "accepted"].includes(offer.status)
    ) {
      return offer;
    }
  }
  return null;
}

export function listDevOffersByFarmer(farmerId) {
  if (!farmerId) return [];
  const idStr = String(farmerId);
  const result = [];
  for (const offer of DEV_OFFERS.values()) {
    if (String(offer.farmerId) === idStr) result.push(serializeOffer(offer));
  }
  result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return result;
}

export function listDevOffersByRfq(rfqId) {
  if (!rfqId) return [];
  const idStr = String(rfqId);
  const result = [];
  for (const offer of DEV_OFFERS.values()) {
    if (String(offer.rfqId) === idStr) result.push(serializeOffer(offer));
  }
  result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return result;
}

export function updateDevOfferStatus(offerId, status) {
  const offer = findDevOfferById(offerId);
  if (!offer) return null;

  offer.status = status;
  offer.updatedAt = new Date();

  let rfq = null;
  if (status === "accepted") {
    rfq = findDevRfqById(offer.rfqId);
    if (rfq) {
      rfq.committedQuantity = Number(rfq.committedQuantity || 0) + Number(offer.offeredQuantity || 0);
      if (rfq.committedQuantity >= rfq.targetQuantity) {
        rfq.status = "matched";
      }
    }
  }
  return { offer, rfq };
}

export function seedOpenRfqs() {
  if (DEV_RFQS.size > 0) return;
  const base = {
    buyerMobile: DEMO_BUYER_MOBILE,
    isDemo: true,
    location: { type: "Point", coordinates: [85.3096, 23.3441] },
    locationLabel: "Ranchi Mandi Wholesale Sourcing Point, Jharkhand",
    radiusKm: 300,
    status: "open",
  };
  createDevRfq({
    ...base,
    rfqNumber: "RFQ-DEMO-ONION-01",
    cropName: "Onion",
    variety: "Nashik Red",
    quantitySlab: "s_100_500",
    targetQuantity: 2000,
    unit: "kg",
    maxPricePerUnit: 26,
    qualityGrades: ["A", "premium"],
    description: "Bulk Onion requirement for Delhi wholesale distribution. Grades A / premium accepted.",
  });
  createDevRfq({
    ...base,
    rfqNumber: "RFQ-DEMO-WHEAT-02",
    cropName: "Wheat",
    variety: "Lok-1",
    quantitySlab: "s_500_plus",
    targetQuantity: 8000,
    unit: "kg",
    maxPricePerUnit: 23,
    qualityGrades: ["A"],
    description: "Open wheat requirement for flour mill supply. Grade A, fresh harvest.",
  });
}

seedOpenRfqs();