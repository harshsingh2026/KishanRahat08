import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_FILE = path.resolve(__dirname, "../../data/dev-payments.json");

let storeEnabled = true;
let storeFile = DEFAULT_STORE_FILE;

export const DEV_PAYMENTS = new Map();

export function setDevPaymentPersistence({ enabled = true, file } = {}) {
  storeEnabled = enabled;
  if (file) storeFile = file;
}

export function createDevPayment(data) {
  const objectId = data._id && mongoose.Types.ObjectId.isValid(data._id)
    ? new mongoose.Types.ObjectId(String(data._id))
    : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();
  const paymentId = data.paymentId || `PAY-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

  const payment = {
    _id: objectId,
    id: idStr,
    paymentId,
    buyerId: data.buyerId ? String(data.buyerId) : "",
    sellerId: data.sellerId ? String(data.sellerId) : null,
    orderId: data.orderId ? String(data.orderId) : null,
    contractId: data.contractId ? String(data.contractId) : null,
    shipmentId: data.shipmentId ? String(data.shipmentId) : null,
    paymentType: data.paymentType || "MARKETPLACE_ORDER",
    amount: Number(data.amount) || 0,
    currency: data.currency || "INR",
    status: data.status || "CREATED",
    gatewayOrderId: data.gatewayOrderId || "",
    gatewayPaymentId: data.gatewayPaymentId || "",
    gatewaySignature: data.gatewaySignature || "",
    notes: data.notes || {},
    createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
    updatedAt: data.updatedAt ? new Date(data.updatedAt) : new Date(),
    paidAt: data.paidAt ? new Date(data.paidAt) : null,
    toJSON() {
      const plain = { ...this };
      plain.id = idStr;
      plain._id = idStr;
      return plain;
    },
  };

  DEV_PAYMENTS.set(idStr, payment);
  DEV_PAYMENTS.set(paymentId, payment);
  if (payment.gatewayOrderId) {
    DEV_PAYMENTS.set(payment.gatewayOrderId, payment);
  }

  persistDevPayments();
  return payment;
}

export function findDevPaymentById(idOrPaymentId) {
  if (!idOrPaymentId) return null;
  return DEV_PAYMENTS.get(String(idOrPaymentId)) || null;
}

export function findDevPaymentsByBuyer(buyerId) {
  if (!buyerId) return [];
  const bId = String(buyerId);
  const seen = new Set();
  const list = [];
  for (const p of DEV_PAYMENTS.values()) {
    if (seen.has(p.paymentId)) continue;
    seen.add(p.paymentId);
    if (String(p.buyerId) === bId || String(p.buyerId?._id) === bId) {
      list.push(p);
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

export function findDevPaymentsBySeller(sellerId) {
  if (!sellerId) return [];
  const sId = String(sellerId);
  const seen = new Set();
  const list = [];
  for (const p of DEV_PAYMENTS.values()) {
    if (seen.has(p.paymentId)) continue;
    seen.add(p.paymentId);
    if (String(p.sellerId) === sId || String(p.sellerId?._id) === sId) {
      list.push(p);
    }
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

export function updateDevPaymentStatus(idOrPaymentId, status, { gatewayPaymentId, gatewaySignature, paidAt } = {}) {
  const p = findDevPaymentById(idOrPaymentId);
  if (!p) return null;

  p.status = status;
  if (gatewayPaymentId) p.gatewayPaymentId = gatewayPaymentId;
  if (gatewaySignature) p.gatewaySignature = gatewaySignature;
  if (paidAt) p.paidAt = paidAt;
  p.updatedAt = new Date();

  persistDevPayments();
  return p;
}

export function persistDevPayments() {
  if (!storeEnabled) return;
  try {
    const seen = new Set();
    const list = [];
    for (const p of DEV_PAYMENTS.values()) {
      if (seen.has(p.paymentId)) continue;
      seen.add(p.paymentId);
      list.push(p);
    }
    fs.mkdirSync(path.dirname(storeFile), { recursive: true });
    fs.writeFileSync(storeFile, JSON.stringify({ version: 1, payments: list }, null, 2), "utf-8");
  } catch (err) {
    console.warn("[DevPaymentStore] Could not persist payments to disk:", err.message);
  }
}

export function loadDevPaymentsFromDisk() {
  if (!storeEnabled || !fs.existsSync(storeFile)) return 0;
  try {
    const raw = fs.readFileSync(storeFile, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.payments)) return 0;

    DEV_PAYMENTS.clear();
    for (const p of parsed.payments) {
      createDevPayment(p);
    }
    console.log(`✅ Restored ${DEV_PAYMENTS.size / 2} payment(s) from ${storeFile}`);
    return DEV_PAYMENTS.size;
  } catch (err) {
    console.warn("[DevPaymentStore] Failed to load payments from disk:", err.message);
    return 0;
  }
}
