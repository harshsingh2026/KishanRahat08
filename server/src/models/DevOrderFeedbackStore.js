import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_FILE = path.resolve(__dirname, "../../data/dev-feedbacks.json");

let storeEnabled = true;
let storeFile = DEFAULT_STORE_FILE;

export const DEV_FEEDBACKS = new Map();

export function setDevFeedbackPersistence({ enabled = true, file } = {}) {
  storeEnabled = enabled;
  if (file) storeFile = file;
}

export function createDevFeedback(data) {
  const objectId = data._id && mongoose.Types.ObjectId.isValid(data._id)
    ? new mongoose.Types.ObjectId(String(data._id))
    : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const feedback = {
    _id: objectId,
    id: idStr,
    orderId: String(data.orderId || ""),
    orderMongoId: data.orderMongoId ? String(data.orderMongoId) : null,
    fromUserId: String(data.fromUserId || ""),
    fromRole: data.fromRole || "wholesaler",
    fromUserName: data.fromUserName || "Verified User",
    toUserId: data.toUserId ? String(data.toUserId) : null,
    toRole: data.toRole || "farmer",
    toUserName: data.toUserName || "",
    targetType: data.targetType || "farmer",
    rating: Number(data.rating) || 5,
    categoryRatings: data.categoryRatings || {},
    feedbackText: String(data.feedbackText || "").trim(),
    createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
    updatedAt: data.updatedAt ? new Date(data.updatedAt) : new Date(),
    toJSON() {
      const plain = { ...this };
      plain.id = idStr;
      plain._id = idStr;
      return plain;
    },
  };

  const key = `${feedback.orderId}:${feedback.fromUserId}:${feedback.targetType}`;
  DEV_FEEDBACKS.set(idStr, feedback);
  DEV_FEEDBACKS.set(key, feedback);

  persistDevFeedbacks();
  return feedback;
}

export function findDevFeedbackByOrderAndUser(orderId, fromUserId, targetType) {
  const key = `${orderId}:${fromUserId}:${targetType}`;
  return DEV_FEEDBACKS.get(key) || null;
}

export function findDevFeedbacksByOrder(orderId) {
  if (!orderId) return [];
  const oId = String(orderId);
  const seen = new Set();
  const list = [];
  for (const f of DEV_FEEDBACKS.values()) {
    if (seen.has(f.id)) continue;
    seen.add(f.id);
    if (f.orderId === oId || f.orderMongoId === oId) {
      list.push(f);
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

export function findDevFeedbacksByUser(userId) {
  if (!userId) return [];
  const uId = String(userId);
  const seen = new Set();
  const list = [];
  for (const f of DEV_FEEDBACKS.values()) {
    if (seen.has(f.id)) continue;
    seen.add(f.id);
    if (String(f.toUserId) === uId || String(f.fromUserId) === uId) {
      list.push(f);
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

export function persistDevFeedbacks() {
  if (!storeEnabled) return;
  try {
    const seen = new Set();
    const list = [];
    for (const f of DEV_FEEDBACKS.values()) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      list.push(f);
    }
    fs.mkdirSync(path.dirname(storeFile), { recursive: true });
    fs.writeFileSync(storeFile, JSON.stringify({ version: 1, feedbacks: list }, null, 2), "utf-8");
  } catch (err) {
    console.warn("[DevFeedbackStore] Could not persist feedbacks to disk:", err.message);
  }
}

export function loadDevFeedbacksFromDisk() {
  if (!storeEnabled || !fs.existsSync(storeFile)) return 0;
  try {
    const raw = fs.readFileSync(storeFile, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.feedbacks)) return 0;

    DEV_FEEDBACKS.clear();
    for (const f of parsed.feedbacks) {
      createDevFeedback(f);
    }
    console.log(`✅ Restored ${DEV_FEEDBACKS.size / 2} feedback(s) from ${storeFile}`);
    return DEV_FEEDBACKS.size;
  } catch (err) {
    console.warn("[DevFeedbackStore] Failed to load feedbacks from disk:", err.message);
    return 0;
  }
}
