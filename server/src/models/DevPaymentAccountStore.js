import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { maskAccountNumber, maskUpi } from "./PaymentAccount.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_FILE = path.resolve(__dirname, "../../data/dev-payment-accounts.json");

let storeEnabled = true;
let storeFile = DEFAULT_STORE_FILE;

export const DEV_PAYMENT_ACCOUNTS = new Map();

export function setDevPaymentAccountPersistence({ enabled = true, file } = {}) {
  storeEnabled = enabled;
  if (file) storeFile = file;
}

export function createDevPaymentAccount(data) {
  const objectId = data._id && mongoose.Types.ObjectId.isValid(data._id)
    ? new mongoose.Types.ObjectId(String(data._id))
    : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const accountType = data.accountType || "bank_account";
  const accNum = String(data.accountNumber || "").replace(/\s+/g, "");
  const last4 = data.accountNumberLast4 || accNum.slice(-4);
  const upi = String(data.upiId || "").trim().toLowerCase();

  const account = {
    _id: objectId,
    id: idStr,
    userId: String(data.userId || ""),
    accountType,
    accountHolderName: String(data.accountHolderName || "").trim(),
    accountNumber: accNum,
    accountNumberLast4: last4,
    maskedAccountNumber: maskAccountNumber(accNum || last4),
    ifscCode: String(data.ifscCode || "").trim().toUpperCase(),
    bankName: String(data.bankName || "").trim(),
    branchName: String(data.branchName || "").trim(),
    upiId: upi,
    maskedUpiId: maskUpi(upi),
    upiProvider: data.upiProvider || (upi.includes("@ok") ? "Google Pay" : upi.includes("@ybl") || upi.includes("@ibl") ? "PhonePe" : upi.includes("@paytm") ? "Paytm" : "UPI"),
    isPrimary: Boolean(data.isPrimary),
    isVerified: Boolean(data.isVerified),
    verificationStatus: data.verificationStatus || (data.isVerified ? "verified" : "unverified"),
    verifiedAt: data.verifiedAt ? new Date(data.verifiedAt) : null,
    status: data.status || "active",
    createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
    updatedAt: data.updatedAt ? new Date(data.updatedAt) : new Date(),
    toJSON() {
      const plain = { ...this };
      plain.id = idStr;
      plain._id = idStr;
      if (plain.accountType === "bank_account") {
        delete plain.accountNumber;
      }
      return plain;
    },
  };

  // If this account is primary, unset primary on previous accounts of this user
  if (account.isPrimary) {
    for (const a of DEV_PAYMENT_ACCOUNTS.values()) {
      if (String(a.userId) === String(account.userId) && a.id !== idStr) {
        a.isPrimary = false;
      }
    }
  }

  DEV_PAYMENT_ACCOUNTS.set(idStr, account);
  persistDevPaymentAccounts();
  return account;
}

export function findDevPaymentAccountById(id) {
  if (!id) return null;
  return DEV_PAYMENT_ACCOUNTS.get(String(id)) || null;
}

export function findDevPaymentAccountsByUser(userId) {
  if (!userId) return [];
  const uId = String(userId);
  const seen = new Set();
  const list = [];
  for (const a of DEV_PAYMENT_ACCOUNTS.values()) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    if (String(a.userId) === uId && a.status !== "archived") {
      list.push(a);
    }
  }
  list.sort((a, b) => {
    if (a.isPrimary && !b.isPrimary) return -1;
    if (!a.isPrimary && b.isPrimary) return 1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
  return list;
}

export function updateDevPaymentAccount(id, updateData) {
  const acc = findDevPaymentAccountById(id);
  if (!acc) return null;

  if (updateData.accountHolderName !== undefined) acc.accountHolderName = String(updateData.accountHolderName).trim();
  if (updateData.bankName !== undefined) acc.bankName = String(updateData.bankName).trim();
  if (updateData.branchName !== undefined) acc.branchName = String(updateData.branchName).trim();
  if (updateData.ifscCode !== undefined) acc.ifscCode = String(updateData.ifscCode).trim().toUpperCase();
  if (updateData.accountNumber !== undefined) {
    const cleaned = String(updateData.accountNumber).replace(/\s+/g, "");
    acc.accountNumber = cleaned;
    acc.accountNumberLast4 = cleaned.slice(-4);
    acc.maskedAccountNumber = maskAccountNumber(cleaned);
  }
  if (updateData.upiId !== undefined) {
    const u = String(updateData.upiId).trim().toLowerCase();
    acc.upiId = u;
    acc.maskedUpiId = maskUpi(u);
  }
  if (updateData.isPrimary !== undefined) {
    acc.isPrimary = Boolean(updateData.isPrimary);
    if (acc.isPrimary) {
      for (const a of DEV_PAYMENT_ACCOUNTS.values()) {
        if (String(a.userId) === String(acc.userId) && a.id !== String(id)) {
          a.isPrimary = false;
        }
      }
    }
  }
  if (updateData.status !== undefined) acc.status = updateData.status;
  acc.updatedAt = new Date();

  persistDevPaymentAccounts();
  return acc;
}

export function deleteDevPaymentAccount(id) {
  const acc = findDevPaymentAccountById(id);
  if (!acc) return false;
  acc.status = "archived";
  DEV_PAYMENT_ACCOUNTS.delete(String(id));

  // If deleted account was primary, set another active account as primary
  if (acc.isPrimary) {
    const remaining = findDevPaymentAccountsByUser(acc.userId);
    if (remaining.length > 0) {
      remaining[0].isPrimary = true;
    }
  }

  persistDevPaymentAccounts();
  return true;
}

export function persistDevPaymentAccounts() {
  if (!storeEnabled) return;
  try {
    const seen = new Set();
    const list = [];
    for (const a of DEV_PAYMENT_ACCOUNTS.values()) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      list.push(a);
    }
    fs.mkdirSync(path.dirname(storeFile), { recursive: true });
    fs.writeFileSync(storeFile, JSON.stringify({ version: 1, accounts: list }, null, 2), "utf-8");
  } catch (err) {
    console.warn("[DevPaymentAccountStore] Could not persist payment accounts to disk:", err.message);
  }
}

export function loadDevPaymentAccountsFromDisk() {
  if (!storeEnabled || !fs.existsSync(storeFile)) return 0;
  try {
    const raw = fs.readFileSync(storeFile, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.accounts)) return 0;

    DEV_PAYMENT_ACCOUNTS.clear();
    for (const a of parsed.accounts) {
      createDevPaymentAccount(a);
    }
    console.log(`✅ Restored ${DEV_PAYMENT_ACCOUNTS.size} payment account(s) from ${storeFile}`);
    return DEV_PAYMENT_ACCOUNTS.size;
  } catch (err) {
    console.warn("[DevPaymentAccountStore] Failed to load payment accounts from disk:", err.message);
    return 0;
  }
}
