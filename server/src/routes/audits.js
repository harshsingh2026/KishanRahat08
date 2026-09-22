import { Router } from "express";
import mongoose from "mongoose";
import FairPriceAudit from "../models/FairPriceAudit.js";
import { authenticate } from "../middleware/auth.js";
import { fetchRealAgmarknetRecords } from "./markets.js";

const router = Router();
router.use(authenticate);

const FALLBACK_AUDITS = [];

// Helper: Query real APMC/mandi rate for a crop from data.gov.in
async function getBenchmarkRate(cropName, state = "", district = "") {
  try {
    const { records } = await fetchRealAgmarknetRecords({
      commodity: cropName,
      state: state && state !== "All States" ? state : undefined,
      district: district || undefined,
    });

    if (Array.isArray(records) && records.length > 0) {
      const q = String(cropName).toLowerCase();
      const matchedRecords = records.filter(
        (r) =>
          r.modal_price &&
          Number(r.modal_price) > 0 &&
          (String(r.commodity || "").toLowerCase().includes(q) ||
            q.includes(String(r.commodity || "").toLowerCase()))
      );

      const listToUse = matchedRecords.length > 0 ? matchedRecords : records.filter((r) => r.modal_price && Number(r.modal_price) > 0);

      if (listToUse.length > 0) {
        const sumModal = listToUse.reduce((s, r) => s + Number(r.modal_price), 0);
        const avgModalPerQuintal = Math.round((sumModal / listToUse.length) * 100) / 100;
        return {
          ratePerKg: Math.round((avgModalPerQuintal / 100) * 100) / 100,
          modalPricePerQuintal: avgModalPerQuintal,
          source: "data.gov.in Agmarknet",
        };
      }
    }
  } catch (e) {
    console.warn("[FairPriceAuditor] Live market rate lookup notice:", e.message);
  }

  return null;
}

// POST /api/audits
// Create a new Fair-Price Audit record
router.post("/", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { cropName, quantity, paidPricePerKg, purchaseDate, mandiLocation, state, district } = body;

  const errors = [];
  if (!cropName || typeof cropName !== "string" || !cropName.trim()) {
    errors.push("Crop/Product name is required.");
  }
  const qtyNum = Number(quantity);
  if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
    errors.push("Quantity must be a positive number.");
  }
  const paidPriceNum = Number(paidPricePerKg);
  if (!Number.isFinite(paidPriceNum) || paidPriceNum < 0) {
    errors.push("Paid price per kg must be a non-negative number.");
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const userId = String(req.user._id || req.user.id);

  // Fetch benchmark rate
  const benchmark = await getBenchmarkRate(cropName.trim(), state, district);

  if (!benchmark) {
    return res.status(404).json({
      error: "no_rate_found",
      message: `No real APMC benchmark rate found for '${cropName}'.`,
    });
  }

  const benchmarkRatePerKg = benchmark.ratePerKg;
  const benchmarkTotal = Math.round(benchmarkRatePerKg * qtyNum * 100) / 100;
  const paidTotal = Math.round(paidPriceNum * qtyNum * 100) / 100;
  const difference = Math.round((paidTotal - benchmarkTotal) * 100) / 100;

  const rawOverchargePct = ((paidPriceNum - benchmarkRatePerKg) / benchmarkRatePerKg) * 100;
  const overchargePercent = Math.round(rawOverchargePct * 100) / 100;

  let statusLabel = "Fair Price";
  if (overchargePercent > 10) {
    statusLabel = "Overcharged";
  } else if (overchargePercent > 0) {
    statusLabel = "Slightly Above";
  }

  let explanation = "";
  if (overchargePercent > 0) {
    explanation = `You paid Rs.${paidPriceNum.toFixed(2)}/kg. Today's benchmark is Rs.${benchmarkRatePerKg.toFixed(2)}/kg. You paid ${Math.abs(overchargePercent).toFixed(2)}% above the benchmark.`;
  } else if (overchargePercent < 0) {
    explanation = `You paid Rs.${paidPriceNum.toFixed(2)}/kg. Today's benchmark is Rs.${benchmarkRatePerKg.toFixed(2)}/kg. You paid ${Math.abs(overchargePercent).toFixed(2)}% below the benchmark.`;
  } else {
    explanation = `You paid Rs.${paidPriceNum.toFixed(2)}/kg, which matches today's APMC benchmark rate exactly.`;
  }

  const auditPayload = {
    userId,
    cropName: cropName.trim(),
    quantity: qtyNum,
    paidPricePerKg: paidPriceNum,
    purchaseDate: purchaseDate ? new Date(purchaseDate) : new Date(),
    mandiLocation: mandiLocation?.trim() || "APMC Mandi",
    benchmarkRatePerKg,
    benchmarkTotal,
    paidTotal,
    difference,
    overchargePercent,
    statusLabel,
    explanation,
  };

  // Save to DB if connected
  if (mongoose.connection.readyState === 1) {
    try {
      const audit = await FairPriceAudit.create(auditPayload);
      return res.status(201).json({ success: true, audit });
    } catch (err) {
      console.error("Create audit DB error:", err.message);
    }
  }

  // Fallback in-memory save
  const fallbackId = `audit_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const fallbackAudit = {
    ...auditPayload,
    id: fallbackId,
    _id: fallbackId,
    createdAt: new Date().toISOString(),
  };
  FALLBACK_AUDITS.unshift(fallbackAudit);

  return res.status(201).json({ success: true, audit: fallbackAudit });
});

// GET /api/audits
// List authenticated user's previous audit records
router.get("/", async (req, res) => {
  const userId = String(req.user._id || req.user.id);

  if (mongoose.connection.readyState === 1) {
    try {
      const dbAudits = await FairPriceAudit.find({ userId }).sort({ createdAt: -1 }).limit(50);
      return res.json({ success: true, count: dbAudits.length, audits: dbAudits });
    } catch (err) {
      console.error("List audits DB error:", err.message);
    }
  }

  const myAudits = FALLBACK_AUDITS.filter((a) => String(a.userId) === userId);
  return res.json({ success: true, count: myAudits.length, audits: myAudits });
});

export default router;
