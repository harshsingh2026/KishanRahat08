import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { EXPENSE_CATEGORIES } from "./FarmExpense.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_FILE = path.resolve(__dirname, "../../data/dev-farm-expenses.json");

let storeEnabled = true;
let storeFile = DEFAULT_STORE_FILE;

export function setDevExpensePersistence({ enabled = true, file } = {}) {
  storeEnabled = enabled;
  if (file) storeFile = file;
}

export const DEV_EXPENSES = new Map();
// Stores crop-level expected production target overrides: key = `${farmerId}_${crop.toLowerCase()}`
export const DEV_CROP_TARGETS = new Map();

export function createDevExpense(data) {
  const objectId =
    data._id && mongoose.Types.ObjectId.isValid(data._id)
      ? new mongoose.Types.ObjectId(String(data._id))
      : data.id && mongoose.Types.ObjectId.isValid(data.id)
      ? new mongoose.Types.ObjectId(String(data.id))
      : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const farmerIdStr = data.farmerId ? String(data.farmerId) : "";
  const farmerObjectId = mongoose.Types.ObjectId.isValid(farmerIdStr)
    ? new mongoose.Types.ObjectId(farmerIdStr)
    : objectId;

  const crop = String(data.crop || "").trim();
  const category = EXPENSE_CATEGORIES.includes(data.category) ? data.category : "Other";
  const amount = Number(data.amount) || 0;
  const description = String(data.description || "").trim();
  const date = data.date ? new Date(data.date) : new Date();
  const expectedProductionKg = Number(data.expectedProductionKg) >= 0 ? Number(data.expectedProductionKg) : 0;

  const expense = {
    _id: objectId,
    id: idStr,
    farmerId: farmerObjectId,
    crop,
    date,
    category,
    amount,
    description,
    expectedProductionKg,
    createdAt: new Date(),
    updatedAt: new Date(),
    toObject() {
      return { ...this };
    },
    toJSON() {
      return { ...this };
    },
  };

  DEV_EXPENSES.set(idStr, expense);
  if (expectedProductionKg > 0 && crop) {
    DEV_CROP_TARGETS.set(`${farmerObjectId.toString()}_${crop.toLowerCase()}`, expectedProductionKg);
  }
  saveDevExpensesToDisk();
  return expense;
}

export function findDevExpensesByFarmer(farmerId, { crop } = {}) {
  const farmerIdStr = farmerId ? String(farmerId) : "";
  const results = [];
  for (const exp of DEV_EXPENSES.values()) {
    const expFarmerId = exp.farmerId ? exp.farmerId.toString() : "";
    if (expFarmerId === farmerIdStr) {
      if (crop && crop.toLowerCase() !== "all" && exp.crop.toLowerCase() !== crop.toLowerCase()) {
        continue;
      }
      results.push(exp);
    }
  }
  return results.sort((a, b) => new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime());
}

export function findDevExpenseById(id) {
  if (!id) return null;
  return DEV_EXPENSES.get(String(id)) || null;
}

export function updateDevExpense(id, farmerId, data) {
  const expense = findDevExpenseById(id);
  if (!expense) return null;
  const farmerIdStr = farmerId ? String(farmerId) : "";
  if (expense.farmerId && expense.farmerId.toString() !== farmerIdStr) {
    return { unauthorized: true };
  }

  if (data.crop !== undefined) expense.crop = String(data.crop).trim();
  if (data.category !== undefined && EXPENSE_CATEGORIES.includes(data.category)) {
    expense.category = data.category;
  }
  if (data.amount !== undefined && Number(data.amount) > 0) {
    expense.amount = Number(data.amount);
  }
  if (data.description !== undefined) {
    expense.description = String(data.description).trim();
  }
  if (data.date !== undefined) {
    expense.date = new Date(data.date);
  }
  if (data.expectedProductionKg !== undefined && Number(data.expectedProductionKg) >= 0) {
    expense.expectedProductionKg = Number(data.expectedProductionKg);
    if (expense.crop) {
      DEV_CROP_TARGETS.set(`${farmerIdStr}_${expense.crop.toLowerCase()}`, expense.expectedProductionKg);
    }
  }

  expense.updatedAt = new Date();
  DEV_EXPENSES.set(String(id), expense);
  saveDevExpensesToDisk();
  return expense;
}

export function deleteDevExpense(id, farmerId) {
  const expense = findDevExpenseById(id);
  if (!expense) return null;
  const farmerIdStr = farmerId ? String(farmerId) : "";
  if (expense.farmerId && expense.farmerId.toString() !== farmerIdStr) {
    return { unauthorized: true };
  }
  DEV_EXPENSES.delete(String(id));
  saveDevExpensesToDisk();
  return true;
}

export function updateDevCropTarget(farmerId, crop, expectedProductionKg) {
  const farmerIdStr = farmerId ? String(farmerId) : "";
  const cropClean = String(crop || "").trim().toLowerCase();
  const kg = Number(expectedProductionKg) || 0;
  if (!farmerIdStr || !cropClean) return null;

  DEV_CROP_TARGETS.set(`${farmerIdStr}_${cropClean}`, kg);
  // Also update existing expenses for this farmer and crop
  for (const exp of DEV_EXPENSES.values()) {
    if (exp.farmerId?.toString() === farmerIdStr && exp.crop?.toLowerCase() === cropClean) {
      exp.expectedProductionKg = kg;
    }
  }
  saveDevExpensesToDisk();
  return kg;
}

export function getDevCropTarget(farmerId, crop) {
  const farmerIdStr = farmerId ? String(farmerId) : "";
  const cropClean = String(crop || "").trim().toLowerCase();
  return DEV_CROP_TARGETS.get(`${farmerIdStr}_${cropClean}`) || 0;
}

export function saveDevExpensesToDisk() {
  if (!storeEnabled) return;
  try {
    const dir = path.dirname(storeFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const expensesArr = Array.from(DEV_EXPENSES.values()).map((e) => ({
      _id: e._id ? e._id.toString() : e.id,
      id: e.id,
      farmerId: e.farmerId ? e.farmerId.toString() : "",
      crop: e.crop,
      date: e.date,
      category: e.category,
      amount: e.amount,
      description: e.description,
      expectedProductionKg: e.expectedProductionKg || 0,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
    }));
    const targetsObj = Object.fromEntries(DEV_CROP_TARGETS.entries());

    fs.writeFileSync(storeFile, JSON.stringify({ expenses: expensesArr, cropTargets: targetsObj }, null, 2), "utf8");
  } catch (err) {
    console.error("⚠️ Failed to persist dev farm expenses:", err.message);
  }
}

export function loadDevExpensesFromDisk() {
  if (!storeEnabled) return;
  try {
    if (!fs.existsSync(storeFile)) return;
    const raw = fs.readFileSync(storeFile, "utf8");
    const data = JSON.parse(raw);
    DEV_EXPENSES.clear();
    DEV_CROP_TARGETS.clear();

    if (Array.isArray(data.expenses)) {
      for (const item of data.expenses) {
        const objectId = mongoose.Types.ObjectId.isValid(item._id || item.id)
          ? new mongoose.Types.ObjectId(String(item._id || item.id))
          : new mongoose.Types.ObjectId();
        const farmerObjectId = mongoose.Types.ObjectId.isValid(item.farmerId)
          ? new mongoose.Types.ObjectId(String(item.farmerId))
          : new mongoose.Types.ObjectId();
        const expense = {
          ...item,
          _id: objectId,
          id: objectId.toString(),
          farmerId: farmerObjectId,
          date: item.date ? new Date(item.date) : new Date(),
          toObject() {
            return { ...this };
          },
          toJSON() {
            return { ...this };
          },
        };
        DEV_EXPENSES.set(expense.id, expense);
      }
    }
    if (data.cropTargets && typeof data.cropTargets === "object") {
      for (const [k, v] of Object.entries(data.cropTargets)) {
        DEV_CROP_TARGETS.set(k, Number(v) || 0);
      }
    }
  } catch (err) {
    console.error("⚠️ Failed to load dev farm expenses:", err.message);
  }
}
