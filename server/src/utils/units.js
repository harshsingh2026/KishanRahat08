/**
 * Canonical unit conversion to kilograms (kg) and buyer mode classification.
 * Supports: kg, quintal, tonne/ton, litre, dozen, piece.
 */

export function convertToKg(quantity, unit) {
  const q = Number(quantity);
  if (!Number.isFinite(q) || q <= 0) return 0;
  const u = String(unit || "kg").trim().toLowerCase();

  switch (u) {
    case "quintal":
    case "q":
      return q * 100;
    case "tonne":
    case "ton":
    case "t":
      return q * 1000;
    case "kg":
    case "kilogram":
    case "litre":
    case "liter":
    case "l":
      return q * 1;
    case "dozen":
      return q * 1.5;
    case "piece":
      return q * 0.2;
    default:
      return q;
  }
}

/**
 * Convert quantity from one unit to another.
 */
export function convertUnit(quantity, fromUnit, toUnit) {
  const q = Number(quantity);
  if (!Number.isFinite(q)) return 0;
  const from = String(fromUnit || "kg").trim().toLowerCase();
  const to = String(toUnit || "kg").trim().toLowerCase();
  if (from === to) return q;

  const inKg = convertToKg(q, from);
  switch (to) {
    case "quintal":
    case "q":
      return inKg / 100;
    case "tonne":
    case "ton":
    case "t":
      return inKg / 1000;
    case "kg":
    case "kilogram":
    case "litre":
    case "liter":
    case "l":
      return inKg;
    case "dozen":
      return inKg / 1.5;
    case "piece":
      return inKg / 0.2;
    default:
      return inKg;
  }
}

/**
 * Determine the buyer mode for a listing based on current available quantity in kg.
 * Rules:
 *   - 1 <= qtyKg < 10    -> "CONSUMER"
 *   - 10 <= qtyKg <= 100 -> "KIRANA"
 *   - qtyKg > 100        -> "BULK" (Wholesaler / Bulk Buyer)
 *   - otherwise (< 1)    -> null (hidden)
 */
export function getBuyerMode(quantity, unit) {
  const qtyKg = convertToKg(quantity, unit);
  if (qtyKg >= 1 && qtyKg < 10) return "CONSUMER";
  if (qtyKg >= 10 && qtyKg < 100) return "KIRANA";
  if (qtyKg >= 100) return "BULK";
  return null;
}

/**
 * Check if a listing qualifies for a given buyer mode.
 * @param {number} quantity
 * @param {string} unit
 * @param {string} mode - "CONSUMER", "KIRANA", "BULK", "WHOLESALER", "RETAILER", "ALL"
 */
export function matchesBuyerMode(quantity, unit, mode) {
  if (!mode || mode === "ALL") {
    const qtyKg = convertToKg(quantity, unit);
    return qtyKg >= 0.01;
  }
  const target = String(mode).trim().toUpperCase();
  const actual = getBuyerMode(quantity, unit);
  if (!actual) return false;
  if (target === "CONSUMER") return actual === "CONSUMER";
  if (target === "KIRANA" || target === "RETAILER") return actual === "KIRANA";
  if (target === "BULK" || target === "WHOLESALER" || target === "BULK_BUYER") return actual === "BULK";
  return true;
}

