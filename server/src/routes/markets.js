import { Router } from "express";
import { DATA_GOV_IN_API_KEY } from "../config/env.js";

/**
 * Real Location-Based Agmarknet APMC Market Rates Engine for KishanRahat.
 *
 * Architecture:
 * 1. REAL DATA SOURCE: Queries data.gov.in Agmarknet feed using DATA_GOV_IN_API_KEY.
 * 2. NO SYNTHETIC PRICES: No PRNG, no seededRandom, no fake fallback catalog.
 * 3. FARMER LOCATION-BASED: Mandis sorted and filtered strictly by real Haversine
 *    distance from the authenticated farmer's registered latitude and longitude.
 * 4. STRICT PRICING MATH: pricePerKg = modal_price / 100, minPricePerKg = min_price / 100, maxPricePerKg = max_price / 100.
 * 5. REAL DATES & TRENDS: Uses real arrival_date from the API. No synthetic percentages.
 * 6. 10-MINUTE CACHE: Prevents upstream rate limits (HTTP 429).
 *
 * Endpoints:
 *   GET /api/markets/rates?lat=...&lng=...&commodity=...&state=...&category=...
 *   GET /api/markets/states
 */

const router = Router();

const OGD_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";
const OGD_BASE_URL = `https://api.data.gov.in/resource/${OGD_RESOURCE_ID}`;
const OGD_LIMIT = 500;

// 10-minute in-memory cache
const MARKET_CACHE = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

// Standard commodity emoji mapping
const COMMODITY_EMOJIS = {
  tomato: "🍅",
  wheat: "🌾",
  rice: "🍚",
  paddy: "🍚",
  onion: "🧅",
  potato: "🥔",
  cotton: "☁️",
  soybean: "🌱",
  gram: "🧆",
  chana: "🧆",
  maize: "🌽",
  corn: "🌽",
  garlic: "🧄",
  mustard: "🌼",
  sugarcane: "🎋",
  banana: "🍌",
  apple: "🍎",
  mango: "🥭",
  chilli: "🌶️",
  ginger: "🫚",
  turmeric: "🫚",
  brinjal: "🍆",
  eggplant: "🍆",
  cabbage: "🥬",
  cauliflower: "🥦",
  carrot: "🥕",
  peas: "🫛",
  cucumber: "🥒",
  capsicum: "🫑",
  groundnut: "🥜",
  peanut: "🥜",
  jowar: "🌾",
  bajra: "🌾",
  ragi: "🌾",
  moong: "🫘",
  urad: "🫘",
  arhar: "🫘",
  tur: "🫘",
};

// Real geographic coordinates for Indian APMC Mandis, Districts, and State Centroids
const MANDI_COORDINATES = {
  // Jharkhand Mandis & Markets
  ranchimandi: { lat: 23.3441, lng: 85.3096 },
  ranchi: { lat: 23.3441, lng: 85.3096 },
  jamshedpurapmc: { lat: 22.8046, lng: 86.2029 },
  jamshedpur: { lat: 22.8046, lng: 86.2029 },
  dhanbadmandi: { lat: 23.7957, lng: 86.4304 },
  dhanbad: { lat: 23.7957, lng: 86.4304 },
  bokaromandi: { lat: 23.6693, lng: 86.1511 },
  bokaro: { lat: 23.6693, lng: 86.1511 },
  hazaribaghapmc: { lat: 23.9925, lng: 85.3637 },
  hazaribagh: { lat: 23.9925, lng: 85.3637 },
  deogharmandi: { lat: 24.4826, lng: 86.7001 },
  deoghar: { lat: 24.4826, lng: 86.7001 },
  dumkamandi: { lat: 24.2676, lng: 87.2494 },
  giridihmandi: { lat: 24.1855, lng: 86.3056 },
  palamumandi: { lat: 24.0377, lng: 84.0722 },
  medininagar: { lat: 24.0377, lng: 84.0722 },
  ramgarhmandi: { lat: 23.6332, lng: 85.5149 },
  chaibasamandi: { lat: 22.5534, lng: 85.8078 },
  goddamandi: { lat: 24.8267, lng: 87.2132 },
  sahibganjmandi: { lat: 25.2425, lng: 87.6436 },

  // Maharashtra Mandis & Markets
  pimplegaonapmc: { lat: 20.1697, lng: 73.9856 },
  pimpalgaon: { lat: 20.1697, lng: 73.9856 },
  lasalgaonapmc: { lat: 20.1444, lng: 74.2284 },
  lasalgaon: { lat: 20.1444, lng: 74.2284 },
  nashikapmc: { lat: 19.9975, lng: 73.7898 },
  nashik: { lat: 19.9975, lng: 73.7898 },
  puneapmc: { lat: 18.5204, lng: 73.8567 },
  pune: { lat: 18.5204, lng: 73.8567 },
  laturapmc: { lat: 18.4088, lng: 76.5604 },
  latur: { lat: 18.4088, lng: 76.5604 },
  yavatmalapmc: { lat: 20.3888, lng: 78.1204 },
  yavatmal: { lat: 20.3888, lng: 78.1204 },
  vashiapmc: { lat: 19.0771, lng: 72.9986 },
  navi_mumbai: { lat: 19.0771, lng: 72.9986 },
  nagpurapmc: { lat: 21.1458, lng: 79.0882 },
  nagpur: { lat: 21.1458, lng: 79.0882 },
  solapurapmc: { lat: 17.6599, lng: 75.9064 },
  ahmednagarapmc: { lat: 19.0948, lng: 74.7480 },
  jalgaonapmc: { lat: 21.0077, lng: 75.5626 },
  kolhapurapmc: { lat: 16.7050, lng: 74.2433 },
  amravatiapmc: { lat: 20.9320, lng: 77.7523 },
  akolaapmc: { lat: 20.7002, lng: 77.0082 },

  // Odisha Mandis & Markets
  cuttackmandi: { lat: 20.4625, lng: 85.8828 },
  cuttack: { lat: 20.4625, lng: 85.8828 },
  sambalpurapmc: { lat: 21.4669, lng: 83.9812 },
  sambalpur: { lat: 21.4669, lng: 83.9812 },
  bhubaneswar: { lat: 20.2961, lng: 85.8245 },
  bargarhapmc: { lat: 21.3323, lng: 83.6198 },
  balasoremandi: { lat: 21.4934, lng: 86.9135 },
  berhampurapmc: { lat: 19.3150, lng: 84.7941 },
  ganjam: { lat: 19.3150, lng: 84.7941 },
  purimandi: { lat: 19.8135, lng: 85.8312 },
  koraputapmc: { lat: 18.8135, lng: 82.7123 },
  rourkelaapmc: { lat: 22.2604, lng: 84.8536 },
  sundargarh: { lat: 22.1197, lng: 84.0379 },

  // Madhya Pradesh Mandis
  indoreapmc: { lat: 22.7196, lng: 75.8577 },
  indore: { lat: 22.7196, lng: 75.8577 },
  ujjainmandi: { lat: 23.1765, lng: 75.7885 },
  ujjain: { lat: 23.1765, lng: 75.7885 },
  mandsaurmandi: { lat: 24.0725, lng: 75.0682 },
  mandsaur: { lat: 24.0725, lng: 75.0682 },
  neemuchmandi: { lat: 24.4646, lng: 74.8722 },
  neemuch: { lat: 24.4646, lng: 74.8722 },
  bhopalapmc: { lat: 23.2599, lng: 77.4126 },
  jabalpurapmc: { lat: 23.1815, lng: 79.9864 },
  gwaliormandi: { lat: 26.2183, lng: 78.1828 },
  dewasapmc: { lat: 22.9676, lng: 76.0534 },

  // Punjab & Haryana Mandis
  amritsarapmc: { lat: 31.6340, lng: 74.8723 },
  amritsar: { lat: 31.6340, lng: 74.8723 },
  khannaapmc: { lat: 30.7027, lng: 76.2205 },
  khanna: { lat: 30.7027, lng: 76.2205 },
  ludhianaapmc: { lat: 30.9010, lng: 75.8573 },
  jalandharapmc: { lat: 31.3260, lng: 75.5762 },
  patialaapmc: { lat: 30.3398, lng: 76.3869 },
  karnalmandi: { lat: 29.6857, lng: 76.9905 },
  karnal: { lat: 29.6857, lng: 76.9905 },
  ambalamandi: { lat: 30.3782, lng: 76.7767 },
  rohtakapmc: { lat: 28.8955, lng: 76.6066 },

  // Uttar Pradesh Mandis
  agraapmc: { lat: 27.1767, lng: 78.0081 },
  agra: { lat: 27.1767, lng: 78.0081 },
  muzaffarnagarapmc: { lat: 29.4727, lng: 77.7085 },
  muzaffarnagar: { lat: 29.4727, lng: 77.7085 },
  lucknowapmc: { lat: 26.8467, lng: 80.9462 },
  kanpurapmc: { lat: 26.4499, lng: 80.3319 },
  varanasiapmc: { lat: 25.3176, lng: 82.9739 },
  prayagrajapmc: { lat: 25.4358, lng: 81.8463 },
  allahabad: { lat: 25.4358, lng: 81.8463 },
  meerutapmc: { lat: 28.9845, lng: 77.7064 },
  bareillyapmc: { lat: 28.3670, lng: 79.4304 },
  aligarhapmc: { lat: 27.8974, lng: 78.0880 },
  gorakhpurapmc: { lat: 26.7606, lng: 83.3732 },

  // Rajasthan Mandis
  alwarmandi: { lat: 27.5530, lng: 76.6346 },
  alwar: { lat: 27.5530, lng: 76.6346 },
  bikanerapmc: { lat: 28.0229, lng: 73.3119 },
  bikaner: { lat: 28.0229, lng: 73.3119 },
  jaipurapmc: { lat: 26.9124, lng: 75.7873 },
  jodhpurapmc: { lat: 26.2389, lng: 73.0243 },
  kotaapmc: { lat: 25.2138, lng: 75.8648 },
  sriganganagarapmc: { lat: 29.9038, lng: 73.8772 },

  // Gujarat Mandis
  rajkotapmc: { lat: 22.3039, lng: 70.8022 },
  rajkot: { lat: 22.3039, lng: 70.8022 },
  ahmedabadapmc: { lat: 23.0225, lng: 72.5714 },
  suratapmc: { lat: 21.1702, lng: 72.8311 },
  gondalapmc: { lat: 21.9619, lng: 70.7923 },
  unjhaapmc: { lat: 23.8043, lng: 72.3924 },
  vadodaraapmc: { lat: 22.3072, lng: 73.1812 },

  // Karnataka Mandis
  davangereapmc: { lat: 14.4644, lng: 75.9218 },
  davangere: { lat: 14.4644, lng: 75.9218 },
  kolarapmc: { lat: 13.1367, lng: 78.1291 },
  kolar: { lat: 13.1367, lng: 78.1291 },
  bangaloreapmc: { lat: 12.9716, lng: 77.5946 },
  mysoreapmc: { lat: 12.2958, lng: 76.6394 },
  hubliapmc: { lat: 15.3647, lng: 75.1240 },
  shimogaapmc: { lat: 13.9299, lng: 75.5681 },

  // Delhi Mandis
  azadpurapmc: { lat: 28.7077, lng: 77.1755 },
  azadpur: { lat: 28.7077, lng: 77.1755 },
  ghazipurapmc: { lat: 28.6271, lng: 77.3298 },
  delhi: { lat: 28.6139, lng: 77.2090 },

  // Bihar Mandis
  patnaapmc: { lat: 25.5941, lng: 85.1376 },
  patna: { lat: 25.5941, lng: 85.1376 },
  muzaffarpurapmc: { lat: 26.1209, lng: 85.3647 },
  bhagalpurapmc: { lat: 25.2425, lng: 86.9842 },
  gayamandi: { lat: 24.7914, lng: 85.0002 },

  // West Bengal Mandis
  kolkataapmc: { lat: 22.5726, lng: 88.3639 },
  siliguriapmc: { lat: 26.7271, lng: 88.3953 },
  burdwanapmc: { lat: 23.2324, lng: 87.8615 },
  hooghlymandi: { lat: 22.9029, lng: 88.3970 },

  // Andhra Pradesh & Telangana
  hyderabadapmc: { lat: 17.3850, lng: 78.4867 },
  warangalapmc: { lat: 17.9689, lng: 79.5941 },
  gunturapmc: { lat: 16.3067, lng: 80.4365 },
  vijayawadaapmc: { lat: 16.5062, lng: 80.6480 },

  // Tamil Nadu
  chennaiapmc: { lat: 13.0827, lng: 80.2707 },
  coimbatoreapmc: { lat: 11.0168, lng: 76.9558 },
  maduraiapmc: { lat: 9.9252, lng: 78.1198 },
};

// District coordinates across India
const DISTRICT_COORDINATES = {
  // Jharkhand
  ranchi: { lat: 23.3441, lng: 85.3096 },
  eastsinghbhum: { lat: 22.8046, lng: 86.2029 },
  westsinghbhum: { lat: 22.5534, lng: 85.8078 },
  dhanbad: { lat: 23.7957, lng: 86.4304 },
  bokaro: { lat: 23.6693, lng: 86.1511 },
  hazaribagh: { lat: 23.9925, lng: 85.3637 },
  deoghar: { lat: 24.4826, lng: 86.7001 },
  dumka: { lat: 24.2676, lng: 87.2494 },
  giridih: { lat: 24.1855, lng: 86.3056 },
  palamu: { lat: 24.0377, lng: 84.0722 },
  ramgarh: { lat: 23.6332, lng: 85.5149 },
  godda: { lat: 24.8267, lng: 87.2132 },
  sahibganj: { lat: 25.2425, lng: 87.6436 },
  garhwa: { lat: 24.1614, lng: 83.8078 },
  chatra: { lat: 24.2112, lng: 84.8712 },
  koderma: { lat: 24.4674, lng: 85.5938 },
  jamtara: { lat: 23.9634, lng: 86.8021 },
  pakur: { lat: 24.6341, lng: 87.8488 },
  gumla: { lat: 23.0441, lng: 84.5422 },
  simdega: { lat: 22.6148, lng: 84.5023 },
  lohardaga: { lat: 23.4357, lng: 84.6826 },
  latehar: { lat: 23.7432, lng: 84.5029 },
  saraikelakharsawan: { lat: 22.7005, lng: 85.9312 },
  khunti: { lat: 23.0723, lng: 85.2789 },

  // Maharashtra
  nashik: { lat: 19.9975, lng: 73.7898 },
  pune: { lat: 18.5204, lng: 73.8567 },
  latur: { lat: 18.4088, lng: 76.5604 },
  yavatmal: { lat: 20.3888, lng: 78.1204 },
  nagpur: { lat: 21.1458, lng: 79.0882 },
  solapur: { lat: 17.6599, lng: 75.9064 },
  ahmednagar: { lat: 19.0948, lng: 74.7480 },
  jalgaon: { lat: 21.0077, lng: 75.5626 },
  kolhapur: { lat: 16.7050, lng: 74.2433 },
  amravati: { lat: 20.9320, lng: 77.7523 },
  akola: { lat: 20.7002, lng: 77.0082 },
  aurangabad: { lat: 19.8762, lng: 75.3433 },
  satara: { lat: 17.6805, lng: 73.9996 },
  sangli: { lat: 16.8524, lng: 74.5815 },
  nanded: { lat: 19.1383, lng: 77.3210 },
  buldhana: { lat: 20.5312, lng: 76.1844 },

  // Odisha
  khordha: { lat: 20.1812, lng: 85.6205 },
  cuttack: { lat: 20.4625, lng: 85.8828 },
  sambalpur: { lat: 21.4669, lng: 83.9812 },
  bargarh: { lat: 21.3323, lng: 83.6198 },
  balasore: { lat: 21.4934, lng: 86.9135 },
  ganjam: { lat: 19.3150, lng: 84.7941 },
  puri: { lat: 19.8135, lng: 85.8312 },
  koraput: { lat: 18.8135, lng: 82.7123 },
  sundargarh: { lat: 22.1197, lng: 84.0379 },
  mayurbhanj: { lat: 21.9287, lng: 86.7412 },
  angul: { lat: 20.8444, lng: 85.1012 },
  kalahandi: { lat: 19.9075, lng: 83.1652 },

  // Madhya Pradesh
  indore: { lat: 22.7196, lng: 75.8577 },
  ujjain: { lat: 23.1765, lng: 75.7885 },
  mandsaur: { lat: 24.0725, lng: 75.0682 },
  neemuch: { lat: 24.4646, lng: 74.8722 },
  bhopal: { lat: 23.2599, lng: 77.4126 },
  jabalpur: { lat: 23.1815, lng: 79.9864 },
  gwalior: { lat: 26.2183, lng: 78.1828 },
  dewas: { lat: 22.9676, lng: 76.0534 },
  sagar: { lat: 23.8388, lng: 78.7378 },
  ratlam: { lat: 23.3315, lng: 75.0367 },

  // Uttar Pradesh
  agra: { lat: 27.1767, lng: 78.0081 },
  muzaffarnagar: { lat: 29.4727, lng: 77.7085 },
  lucknow: { lat: 26.8467, lng: 80.9462 },
  kanpur: { lat: 26.4499, lng: 80.3319 },
  varanasi: { lat: 25.3176, lng: 82.9739 },
  prayagraj: { lat: 25.4358, lng: 81.8463 },
  meerut: { lat: 28.9845, lng: 77.7064 },
  bareilly: { lat: 28.3670, lng: 79.4304 },
  aligarh: { lat: 27.8974, lng: 78.0880 },
  gorakhpur: { lat: 26.7606, lng: 83.3732 },
  mathura: { lat: 27.4924, lng: 77.6737 },

  // Punjab & Haryana
  amritsar: { lat: 31.6340, lng: 74.8723 },
  ludhiana: { lat: 30.9010, lng: 75.8573 },
  jalandhar: { lat: 31.3260, lng: 75.5762 },
  patiala: { lat: 30.3398, lng: 76.3869 },
  karnal: { lat: 29.6857, lng: 76.9905 },
  ambala: { lat: 30.3782, lng: 76.7767 },
  rohtak: { lat: 28.8955, lng: 76.6066 },
  hisar: { lat: 29.1492, lng: 75.7217 },

  // Rajasthan
  alwar: { lat: 27.5530, lng: 76.6346 },
  bikaner: { lat: 28.0229, lng: 73.3119 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  jodhpur: { lat: 26.2389, lng: 73.0243 },
  kota: { lat: 25.2138, lng: 75.8648 },
  sriganganagar: { lat: 29.9038, lng: 73.8772 },

  // Gujarat
  rajkot: { lat: 22.3039, lng: 70.8022 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  surat: { lat: 21.1702, lng: 72.8311 },
  vadodara: { lat: 22.3072, lng: 73.1812 },

  // Karnataka
  davangere: { lat: 14.4644, lng: 75.9218 },
  kolar: { lat: 13.1367, lng: 78.1291 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mysore: { lat: 12.2958, lng: 76.6394 },

  // Bihar
  patna: { lat: 25.5941, lng: 85.1376 },
  muzaffarpur: { lat: 26.1209, lng: 85.3647 },
  bhagalpur: { lat: 25.2425, lng: 86.9842 },
  gaya: { lat: 24.7914, lng: 85.0002 },
};

// State centroids across India
const STATE_CENTROIDS = {
  jharkhand: { lat: 23.6102, lng: 85.2799 },
  maharashtra: { lat: 19.7515, lng: 75.7139 },
  odisha: { lat: 20.9517, lng: 85.0985 },
  madhyapradesh: { lat: 22.9734, lng: 78.6569 },
  uttarpradesh: { lat: 26.8467, lng: 80.9462 },
  punjab: { lat: 31.1471, lng: 75.3412 },
  haryana: { lat: 29.0588, lng: 76.0856 },
  rajasthan: { lat: 27.0238, lng: 74.2179 },
  gujarat: { lat: 22.2587, lng: 71.1924 },
  karnataka: { lat: 15.3173, lng: 75.7139 },
  bihar: { lat: 25.0961, lng: 85.3131 },
  westbengal: { lat: 22.9868, lng: 87.8550 },
  chhattisgarh: { lat: 21.2787, lng: 81.8661 },
  andhrapradesh: { lat: 15.9129, lng: 79.7400 },
  telangana: { lat: 18.1124, lng: 79.0193 },
  tamilnadu: { lat: 11.1271, lng: 78.6569 },
  kerala: { lat: 10.8505, lng: 76.2711 },
  delhi: { lat: 28.7041, lng: 77.1025 },
};

function normalizeLookupKey(str) {
  return String(str || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function lookupCoordinates(marketName, districtName, stateName) {
  const mKey = normalizeLookupKey(marketName);
  const dKey = normalizeLookupKey(districtName);
  const sKey = normalizeLookupKey(stateName);

  if (mKey && MANDI_COORDINATES[mKey]) return MANDI_COORDINATES[mKey];
  if (dKey && MANDI_COORDINATES[dKey]) return MANDI_COORDINATES[dKey];
  if (dKey && DISTRICT_COORDINATES[dKey]) return DISTRICT_COORDINATES[dKey];
  if (sKey && STATE_CENTROIDS[sKey]) return STATE_CENTROIDS[sKey];
  return null;
}

function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function normalizeCommodity(value) {
  if (!value) return "";
  return String(value)
    .replace(/\s*\(.*\)$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fetch real Agmarknet market data from data.gov.in with 10-minute caching.
 */
export async function fetchRealAgmarknetRecords({ state, district, commodity } = {}) {
  const apiKey = DATA_GOV_IN_API_KEY;
  if (!apiKey) {
    const err = new Error("DATA_GOV_IN_API_KEY is not configured in server environment.");
    err.code = "MARKET_KEY_MISSING";
    err.status = 500;
    throw err;
  }

  const cacheKey = `agmarknet_${state || "all"}_${district || "all"}_${commodity || "all"}`;
  const cached = MARKET_CACHE.get(cacheKey);
  const now = Date.now();

  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return { records: cached.records, isCached: true };
  }

  const params = new URLSearchParams({
    "api-key": apiKey,
    format: "json",
    limit: String(OGD_LIMIT),
  });

  if (state && state !== "All States") {
    params.set("filters[state]", state);
  }
  if (district) {
    params.set("filters[district]", district);
  }
  if (commodity) {
    params.set("filters[commodity]", commodity);
  }

  let res;
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      res = await fetch(`${OGD_BASE_URL}?${params.toString()}`, {
        headers: {
          Accept: "application/json",
          "User-Agent": "KishanRahat/0.1 (farm marketplace)",
        },
        signal: AbortSignal.timeout(20000),
      });
      if (res) break;
    } catch (networkErr) {
      lastErr = networkErr;
      // Wait 1 second before retry
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }

  if (!res) {
    // Check if we have any cached data for fallback
    if (cached && Array.isArray(cached.records) && cached.records.length > 0) {
      return { records: cached.records, isCached: true };
    }
    // Check fallback to any existing recent feed in cache
    const anyCached = Array.from(MARKET_CACHE.values()).find(
      (c) => Array.isArray(c.records) && c.records.length > 0
    );
    if (anyCached) {
      return { records: anyCached.records, isCached: true };
    }

    const err = new Error("Network timeout or connection error to data.gov.in.");
    err.code = "MARKET_TIMEOUT";
    err.status = 504;
    throw err;
  }

  if (!res.ok) {
    if (res.status === 429) {
      // If rate limited but we have any cached data, use the cache
      if (cached && Array.isArray(cached.records) && cached.records.length > 0) {
        return { records: cached.records, isCached: true };
      }
      const anyCached = Array.from(MARKET_CACHE.values()).find(
        (c) => Array.isArray(c.records) && c.records.length > 0
      );
      if (anyCached) {
        return { records: anyCached.records, isCached: true };
      }

      const err = new Error("Agmarknet API rate limit exceeded on data.gov.in (HTTP 429).");
      err.code = "MARKET_RATE_LIMITED";
      err.status = 429;
      throw err;
    }
    if (res.status === 403 || res.status === 401) {
      const err = new Error("data.gov.in API key is unauthorized or invalid (HTTP 403).");
      err.code = "MARKET_UNAUTHORIZED";
      err.status = 403;
      throw err;
    }

    if (cached && Array.isArray(cached.records) && cached.records.length > 0) {
      return { records: cached.records, isCached: true };
    }
    const err = new Error(`Agmarknet feed request failed with HTTP ${res.status}`);
    err.code = "MARKET_UPSTREAM_ERROR";
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  if (data?.error) {
    const err = new Error(`Agmarknet feed returned error: ${data.error}`);
    err.code = "MARKET_UPSTREAM_AUTH_ERROR";
    err.status = 403;
    throw err;
  }

  let records = Array.isArray(data?.records) ? data.records : [];
  
  // If specific commodity filter returned 0 records directly from upstream, retry fetching general feed
  if (records.length === 0 && commodity) {
    const generalCacheKey = `agmarknet_${state || "all"}_${district || "all"}_all`;
    const genCached = MARKET_CACHE.get(generalCacheKey);
    if (genCached && now - genCached.timestamp < CACHE_TTL_MS) {
      records = genCached.records;
    } else {
      const genParams = new URLSearchParams({
        "api-key": apiKey,
        format: "json",
        limit: String(OGD_LIMIT),
      });
      if (state && state !== "All States") genParams.set("filters[state]", state);
      if (district) genParams.set("filters[district]", district);
      
      try {
        const genRes = await fetch(`${OGD_BASE_URL}?${genParams.toString()}`, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(10000),
        });
        if (genRes.ok) {
          const genData = await genRes.json();
          if (Array.isArray(genData?.records) && genData.records.length > 0) {
            records = genData.records;
            MARKET_CACHE.set(generalCacheKey, { timestamp: now, records });
          }
        }
      } catch (_) {}
    }
  }

  if (records.length > 0) {
    MARKET_CACHE.set(cacheKey, { timestamp: now, records });
  }
  return { records, isCached: false };
}

export function processAgmarknetRecord(record, farmerLat, farmerLng) {
  const commodity = normalizeCommodity(record.commodity || "");
  const commKey = commodity.toLowerCase().replace(/[^a-z0-9]/g, "");
  const emoji = record.emoji || COMMODITY_EMOJIS[commKey] || "🌾";

  const rawModal = record.modal_price != null ? Number(record.modal_price) : (record.modalPrice != null ? Number(record.modalPrice) : null);
  const rawMin = record.min_price != null ? Number(record.min_price) : (record.minPrice != null ? Number(record.minPrice) : null);
  const rawMax = record.max_price != null ? Number(record.max_price) : (record.maxPrice != null ? Number(record.maxPrice) : null);

  const modalPrice = rawModal != null && !Number.isNaN(rawModal) ? rawModal : null;
  const minPrice = rawMin != null && !Number.isNaN(rawMin) ? rawMin : null;
  const maxPrice = rawMax != null && !Number.isNaN(rawMax) ? rawMax : null;

  // Strict Real ₹/kg calculation: ₹/quintal ÷ 100
  const pricePerKg = modalPrice != null ? Number((modalPrice / 100).toFixed(2)) : null;
  const minPricePerKg = minPrice != null ? Number((minPrice / 100).toFixed(2)) : null;
  const maxPricePerKg = maxPrice != null ? Number((maxPrice / 100).toFixed(2)) : null;

  // Authentic APMC geographical location from real Agmarknet record - NEVER overwritten
  const state = record.state || "";
  const district = record.district || "";
  const market = record.market || record.mandi || "";
  const variety = record.variety || "";
  const grade = record.grade || "";
  const arrivalDate = record.arrival_date || record.arrivalDate || "Recent";

  // Calculate real distance from farmer GPS coordinates
  let distanceKm = null;
  if (farmerLat != null && farmerLng != null) {
    const coords = lookupCoordinates(market, district, state);
    if (coords) {
      distanceKm = calculateDistanceKm(farmerLat, farmerLng, coords.lat, coords.lng);
    }
  }

  return {
    id: `${commodity}-${state}-${district}-${market}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    commodity,
    commodityRaw: record.commodity || "",
    variety,
    grade,
    hindiName: record.hindiName || "",
    odiaName: record.odiaName || "",
    category: record.category || "General",
    emoji,
    unit: "₹/quintal",
    modalPrice,
    minPrice,
    maxPrice,
    pricePerKg,
    minPricePerKg,
    maxPricePerKg,
    arrivalDate,
    state,
    district,
    mandi: market,
    distanceKm,
    source: "data.gov.in/Agmarknet",
    trend: null,
    changePercent: null,
  };
}

// GET /api/markets/rates
router.get("/rates", async (req, res) => {
  const rawLat = req.query.lat !== undefined && req.query.lat !== "" ? Number(req.query.lat) : NaN;
  const rawLng = req.query.lng !== undefined && req.query.lng !== "" ? Number(req.query.lng) : NaN;
  const hasLat = !Number.isNaN(rawLat) && rawLat >= -90 && rawLat <= 90;
  const hasLng = !Number.isNaN(rawLng) && rawLng >= -180 && rawLng <= 180;

  // 1. Validate Farmer GPS Coordinates
  if (!hasLat || !hasLng) {
    return res.status(200).json({
      success: false,
      error: "LOCATION_REQUIRED",
      message: "Farmer GPS coordinates are missing. Please enable location or update your farm coordinates in your Profile to view nearby mandi prices.",
      rates: [],
    });
  }

  const farmerLat = rawLat;
  const farmerLng = rawLng;
  const state = String(req.query.state || "").trim();
  const district = String(req.query.district || "").trim();
  const commodity = String(req.query.commodity || req.query.crop || "").trim();
  const category = String(req.query.category || "").trim();

  try {
    const { records, isCached } = await fetchRealAgmarknetRecords({
      state: state && state !== "All States" ? state : undefined,
      district: district || undefined,
      commodity: commodity || undefined,
    });

    if (!Array.isArray(records) || records.length === 0) {
      return res.status(200).json({
        success: true,
        source: "data.gov.in/Agmarknet",
        total: 0,
        rates: [],
        message: "No latest mandi data available for this location.",
      });
    }

    // Process all real records
    let rates = records
      .map((rec) => processAgmarknetRecord(rec, farmerLat, farmerLng))
      .filter((r) => r.commodity && r.modalPrice != null);

    // Apply commodity filter if requested
    if (commodity) {
      const q = commodity.toLowerCase();
      // Match common aliases (e.g. rice matches paddy, chana matches gram, etc.)
      const isRiceQuery = q.includes("rice") || q.includes("paddy") || q.includes("chawal") || q.includes("dhan");
      const isWheatQuery = q.includes("wheat") || q.includes("gehu") || q.includes("gehun");
      const isGramQuery = q.includes("gram") || q.includes("chana");

      rates = rates.filter((r) => {
        const cLower = r.commodity.toLowerCase();
        const rawLower = r.commodityRaw.toLowerCase();
        if (cLower.includes(q) || rawLower.includes(q)) return true;
        if (isRiceQuery && (cLower.includes("paddy") || cLower.includes("rice") || rawLower.includes("paddy") || rawLower.includes("rice"))) return true;
        if (isWheatQuery && (cLower.includes("wheat") || rawLower.includes("wheat"))) return true;
        if (isGramQuery && (cLower.includes("gram") || cLower.includes("chana") || rawLower.includes("gram") || rawLower.includes("chana"))) return true;
        return false;
      });
    }

    // Apply category filter if requested
    if (category && category !== "All") {
      rates = rates.filter((r) => r.category.toLowerCase() === category.toLowerCase());
    }

    if (rates.length === 0) {
      return res.status(200).json({
        success: true,
        source: isCached ? "data.gov.in/Agmarknet (cached)" : "data.gov.in/Agmarknet (live)",
        total: 0,
        rates: [],
        message: "No latest mandi data available for this location.",
        farmerLocation: {
          latitude: farmerLat,
          longitude: farmerLng,
        },
      });
    }

    // Sort strictly by distance to farmer (closest mandi first)
    rates.sort((a, b) => {
      if (a.distanceKm != null && b.distanceKm != null) {
        return a.distanceKm - b.distanceKm;
      }
      if (a.distanceKm != null) return -1;
      if (b.distanceKm != null) return 1;
      return 0;
    });

    return res.status(200).json({
      success: true,
      source: isCached ? "data.gov.in/Agmarknet (cached)" : "data.gov.in/Agmarknet (live)",
      total: rates.length,
      rates,
      farmerLocation: {
        latitude: farmerLat,
        longitude: farmerLng,
      },
    });
  } catch (err) {
    console.error("[Agmarknet Real API Error]:", err.message);

    if (err.code === "MARKET_RATE_LIMITED" || err.status === 429) {
      return res.status(200).json({
        success: false,
        error: "RATE_LIMITED",
        message: "Latest mandi data is temporarily unavailable.",
        source: "data.gov.in/Agmarknet",
        rates: [],
      });
    }

    if (err.code === "MARKET_UNAUTHORIZED" || err.status === 403 || err.status === 401) {
      return res.status(200).json({
        success: false,
        error: "MARKET_UNAUTHORIZED",
        message: "data.gov.in API configuration error.",
        source: "data.gov.in/Agmarknet",
        rates: [],
      });
    }

    return res.status(200).json({
      success: false,
      error: "LIVE_MANDI_UNAVAILABLE",
      message: "Latest mandi data is temporarily unavailable.",
      source: "data.gov.in/Agmarknet",
      rates: [],
    });
  }
});

const STATES = [
  "All States",
  "Jharkhand",
  "Maharashtra",
  "Madhya Pradesh",
  "Punjab",
  "Uttar Pradesh",
  "Odisha",
  "Rajasthan",
  "Karnataka",
  "Gujarat",
  "Telangana",
  "Tamil Nadu",
  "West Bengal",
  "Kerala",
  "Haryana",
  "Bihar",
  "Chhattisgarh",
];

// GET /api/markets/states
router.get("/states", (req, res) => {
  res.json({ success: true, states: STATES });
});

export {
  calculateDistanceKm,
  lookupCoordinates,
  normalizeCommodity,
  COMMODITY_EMOJIS,
  MARKET_CACHE,
  CACHE_TTL_MS,
};

export default router;
