/**
 * Mandi Market Data Service for KishanRahat.
 *
 * Integrates authentic APMC mandi rates from data.gov.in Agmarknet feed,
 * real arrival dates, authentic modal/min/max prices, and distance calculations.
 *
 * Strictly NO synthetic/mock/seeded pricing or fake trend percentages.
 */

import { fetchRealAgmarknetRecords, processAgmarknetRecord } from "../routes/markets.js";

export const APMC_COMMODITIES = [
  {
    id: "tomato",
    name: "Tomato",
    aliases: ["tomato", "tomatoes", "tamatar", "टमाटर", "टोमॅटो", "ଟମାଟୋ"],
    category: "Vegetables",
    emoji: "🍅",
    unit: "₹/quintal",
  },
  {
    id: "wheat",
    name: "Wheat",
    aliases: ["wheat", "gehu", "gehun", "गेहूं", "गेहूँ", "गहू", "ଗହମ"],
    category: "Grains & Cereals",
    emoji: "🌾",
    unit: "₹/quintal",
  },
  {
    id: "rice",
    name: "Rice / Paddy",
    aliases: ["rice", "paddy", "chawal", "dhan", "चावल", "धान", "तांदूळ", "ଧାନ"],
    category: "Grains & Cereals",
    emoji: "🍚",
    unit: "₹/quintal",
  },
  {
    id: "onion",
    name: "Onion",
    aliases: ["onion", "onions", "pyaz", "pyaaz", "kanda", "कांदा", "प्याज", "ପିଆଜ"],
    category: "Vegetables",
    emoji: "🧅",
    unit: "₹/quintal",
  },
  {
    id: "potato",
    name: "Potato",
    aliases: ["potato", "potatoes", "aloo", "alu", "batata", "आलू", "बटाटा", "ଆଳୁ"],
    category: "Vegetables",
    emoji: "🥔",
    unit: "₹/quintal",
  },
  {
    id: "soybean",
    name: "Soybean",
    aliases: ["soybean", "soya", "soyabean", "सोयाबीन", "ସୋୟାବିନ"],
    category: "Grains & Cereals",
    emoji: "🌱",
    unit: "₹/quintal",
  },
  {
    id: "cotton",
    name: "Cotton",
    aliases: ["cotton", "kapas", "kapus", "ruhi", "कपास", "कापूस", "ରୁଇ", "କପା"],
    category: "Spices & Cash Crops",
    emoji: "☁️",
    unit: "₹/quintal",
  },
  {
    id: "gram",
    name: "Gram / Chana",
    aliases: ["gram", "chana", "chane", "harbhara", "चना", "हरभरा", "ବୁଟ"],
    category: "Grains & Cereals",
    emoji: "🧆",
    unit: "₹/quintal",
  },
  {
    id: "maize",
    name: "Maize / Corn",
    aliases: ["maize", "corn", "makka", "bhutta", "मक्का", "मका", "ମକା"],
    category: "Grains & Cereals",
    emoji: "🌽",
    unit: "₹/quintal",
  },
  {
    id: "garlic",
    name: "Garlic",
    aliases: ["garlic", "lahsun", "lasun", "लहसुन", "लसूण", "ରସୁଣ"],
    category: "Spices & Cash Crops",
    emoji: "🧄",
    unit: "₹/quintal",
  },
  {
    id: "mustard",
    name: "Mustard",
    aliases: ["mustard", "sarson", "mohari", "rai", "सरसों", "मोहरी", "ସୋରିଷ"],
    category: "Grains & Cereals",
    emoji: "🌼",
    unit: "₹/quintal",
  },
];

/**
 * Match crop from user input (name, alias, query string).
 */
export function identifyCrop(text) {
  if (!text) return null;
  const clean = String(text).toLowerCase().trim();

  for (const c of APMC_COMMODITIES) {
    if (c.name.toLowerCase() === clean || c.id === clean) return c;
    for (const alias of c.aliases) {
      const aliasLower = alias.toLowerCase();
      const regex = new RegExp(`(^|\\b|\\s)${aliasLower}(\\b|\\s|$)`, "i");
      if (regex.test(clean) || clean.includes(aliasLower)) {
        return c;
      }
    }
  }
  return null;
}

/**
 * Match state from user input.
 */
export function identifyState(text) {
  if (!text) return null;
  const clean = String(text).toLowerCase();
  const states = [
    "Maharashtra", "Madhya Pradesh", "Punjab", "Haryana", "Rajasthan",
    "Gujarat", "Uttar Pradesh", "Karnataka", "Telangana", "Tamil Nadu",
    "West Bengal", "Odisha", "Bihar", "Andhra Pradesh", "Delhi", "Jharkhand", "Chhattisgarh"
  ];
  for (const s of states) {
    if (clean.includes(s.toLowerCase())) return s;
  }
  if (clean.includes("mp")) return "Madhya Pradesh";
  if (clean.includes("up")) return "Uttar Pradesh";
  if (clean.includes("mh")) return "Maharashtra";
  if (clean.includes("jh")) return "Jharkhand";
  if (clean.includes("od")) return "Odisha";
  if (clean.includes("pb")) return "Punjab";
  if (clean.includes("hr")) return "Haryana";
  return null;
}

/**
 * Fetch real APMC Mandi rates for a crop using the real Agmarknet feed.
 */
export async function getRealMandiRates({ cropQuery = "", stateQuery = "", farmerLat = null, farmerLng = null } = {}) {
  const matchedCrop = identifyCrop(cropQuery);
  const commodity = matchedCrop ? matchedCrop.name : cropQuery;
  const state = stateQuery || identifyState(cropQuery);

  try {
    const { records } = await fetchRealAgmarknetRecords({
      state: state && state !== "All States" ? state : undefined,
      commodity: commodity || undefined,
    });

    if (!Array.isArray(records) || records.length === 0) {
      return null;
    }

    const processed = records
      .map((r) => processAgmarknetRecord(r, farmerLat, farmerLng))
      .filter((r) => r.commodity && r.modalPrice != null);

    let filtered = processed;
    if (commodity) {
      const q = commodity.toLowerCase();
      const isRiceQuery = q.includes("rice") || q.includes("paddy") || q.includes("chawal") || q.includes("dhan");
      const isWheatQuery = q.includes("wheat") || q.includes("gehu") || q.includes("gehun");
      const isGramQuery = q.includes("gram") || q.includes("chana");

      filtered = processed.filter((r) => {
        const cLower = r.commodity.toLowerCase();
        const rawLower = r.commodityRaw.toLowerCase();
        if (cLower.includes(q) || rawLower.includes(q)) return true;
        if (isRiceQuery && (cLower.includes("paddy") || cLower.includes("rice") || rawLower.includes("paddy") || rawLower.includes("rice"))) return true;
        if (isWheatQuery && (cLower.includes("wheat") || rawLower.includes("wheat"))) return true;
        if (isGramQuery && (cLower.includes("gram") || cLower.includes("chana") || rawLower.includes("gram") || rawLower.includes("chana"))) return true;
        return false;
      });
    }

    if (filtered.length === 0) return null;

    // Prioritize closest mandi if farmer coordinates are provided
    if (farmerLat != null && farmerLng != null) {
      filtered.sort((a, b) => {
        if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm != null) return -1;
        if (b.distanceKm != null) return 1;
        return 0;
      });
    }

    return filtered[0];
  } catch (err) {
    console.error("[mandiService getRealMandiRates error]:", err.message);
    return null;
  }
}

/**
 * Backward compatible helper for existing route callers.
 */
export async function getMandiRates(cropQuery = "", stateQuery = "", farmerLat = null, farmerLng = null) {
  return getRealMandiRates({ cropQuery, stateQuery, farmerLat, farmerLng });
}

/**
 * Generate real mandi analysis for the AI assistant without synthetic pricing.
 */
export async function generateMandiAnalysis({
  cropQuery = "Tomato",
  stateQuery = "",
  farmerLat = null,
  farmerLng = null,
  language = "en",
} = {}) {
  const lang = language ? String(language).toLowerCase() : "en";
  const rate = await getRealMandiRates({ cropQuery, stateQuery, farmerLat, farmerLng });

  if (!rate) {
    let unavailableMsg = "Latest mandi data is temporarily unavailable.";
    if (lang === "hi") {
      unavailableMsg = "नवीनतम मंडी भाव डेटा वर्तमान में अस्थायी रूप से अनुपलब्ध है। कृपया कुछ समय बाद पुनः प्रयास करें।";
    } else if (lang === "or") {
      unavailableMsg = "ସର୍ବଶେଷ ମଣ୍ଡି ମୂଲ୍ୟ ତଥ୍ୟ ବର୍ତ୍ତମାନ ଅସ୍ଥାୟୀ ଭାବରେ ଅନୁପଲବ୍ଧ ଅଛି। ଦୟାକରି କିଛି ସମୟ ପରେ ପୁନର୍ବାର ଚେଷ୍ଟା କରନ୍ତୁ।";
    } else if (lang === "mr") {
      unavailableMsg = "नवीनतम बाजार समिती दर माहिती सध्या तात्पुरती अनुपलब्ध आहे. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.";
    }

    return {
      success: false,
      crop: cropQuery || "Produce",
      reply: unavailableMsg,
      source: "data.gov.in/Agmarknet",
      timestamp: new Date().toISOString(),
    };
  }

  let replyText = "";
  if (lang === "hi") {
    replyText = `📊 ${rate.commodity} मंडी भाव रिपोर्ट (${rate.mandi}, ${rate.district || rate.state}):
• मॉडल भाव: ₹${rate.modalPrice.toLocaleString("en-IN")}/क्विंटल (₹${rate.pricePerKg}/किलो) [न्यूनतम: ₹${rate.minPrice} - अधिकतम: ₹${rate.maxPrice}]
• आवक तिथि: ${rate.arrivalDate}
• मंडी: ${rate.mandi} (${rate.state})${rate.distanceKm != null ? ` · ~${rate.distanceKm} किमी दूर` : ""}
• सलाह: स्थानीय मांग और परिवहन लागत के आधार पर अपना सौदा तय करें।`;
  } else if (lang === "or") {
    replyText = `📊 ${rate.commodity} ମଣ୍ଡି ଦର ରିପୋର୍ଟ (${rate.mandi}, ${rate.district || rate.state}):
• ମୋଡାଲ ଦର: ₹${rate.modalPrice.toLocaleString("en-IN")}/କ୍ୱିଣ୍ଟାଲ (₹${rate.pricePerKg}/କେଜି) [ସର୍ବନିମ୍ନ: ₹${rate.minPrice} - ସର୍ବାଧିକ: ₹${rate.maxPrice}]
• ଆଗମନ ତାରିଖ: ${rate.arrivalDate}
• ମଣ୍ଡି: ${rate.mandi} (${rate.state})${rate.distanceKm != null ? ` · ~${rate.distanceKm} କି.ମି. ଦୂର` : ""}`;
  } else if (lang === "mr") {
    replyText = `📊 ${rate.commodity} बाजार समिती दर (${rate.mandi}, ${rate.district || rate.state}):
• सरासरी दर: ₹${rate.modalPrice.toLocaleString("en-IN")}/क्विंटल (₹${rate.pricePerKg}/किलो) [किमान: ₹${rate.minPrice} - कमाल: ₹${rate.maxPrice}]
• दिनांक: ${rate.arrivalDate}
• बाजार समिती: ${rate.mandi} (${rate.state})${rate.distanceKm != null ? ` · ~${rate.distanceKm} किमी अंतरावर` : ""}`;
  } else {
    replyText = `📊 ${rate.commodity} Real APMC Mandi Rate (${rate.mandi}, ${rate.district || rate.state}):
• Modal Price: ₹${rate.modalPrice.toLocaleString("en-IN")}/quintal (₹${rate.pricePerKg}/kg) [Range: ₹${rate.minPrice} - ₹${rate.maxPrice}]
• Arrival Date: ${rate.arrivalDate}
• Mandi: ${rate.mandi}, ${rate.state}${rate.distanceKm != null ? ` (~${rate.distanceKm} km away)` : ""}
• Source: Authentic Agmarknet APMC feed (data.gov.in).`;
  }

  return {
    success: true,
    crop: rate.commodity,
    state: rate.state,
    district: rate.district,
    mandi: rate.mandi,
    modalPrice: rate.modalPrice,
    minPrice: rate.minPrice,
    maxPrice: rate.maxPrice,
    pricePerKg: rate.pricePerKg,
    arrivalDate: rate.arrivalDate,
    distanceKm: rate.distanceKm,
    reply: replyText,
    source: "data.gov.in/Agmarknet",
    timestamp: new Date().toISOString(),
  };
}
