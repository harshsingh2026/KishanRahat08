/**
 * Shared coordinate helpers for tracking/navigation routes.
 *
 * All public tracking responses use Leaflet-style [lat, lng] arrays.
 * Handles the different storage shapes used across the codebase:
 *  - Shipment.pickupCoordinates / deliveryCoordinates: [lat, lng] arrays
 *  - NavigationTrip.pickupCoordinates / dropoffCoordinates: [lat, lng] arrays
 *  - NavigationTrip.currentLocation: GeoJSON-like { type, coordinates: [lat, lng] }
 *  - Order.deliveryCoordinates: GeoJSON-like { type, coordinates }
 *  - User coordinates: GeoJSON-like { coordinates: [lng, lat] }
 */

/** Comprehensive database of coordinates for Indian cities, districts, and APMCs. */
const LOCATION_COORDINATES = {
  // Jharkhand
  ranchi: [23.3441, 85.3096],
  ranchimandi: [23.3700, 85.3350],
  jamshedpur: [22.8046, 86.2029],
  eastsinghbhum: [22.8046, 86.2029],
  dhanbad: [23.7957, 86.4304],
  bokaro: [23.6693, 86.1511],
  hazaribagh: [23.9925, 85.3637],
  deoghar: [24.4826, 86.7001],
  dumka: [24.2676, 87.2494],
  giridih: [24.1855, 86.3056],
  palamu: [24.0377, 84.0722],
  ramgarh: [23.6332, 85.5149],

  // Maharashtra
  nashik: [19.9975, 73.7898],
  dindori: [20.2014, 73.8344],
  lasalgaon: [20.1444, 74.2284],
  pimplegaon: [20.1697, 73.9856],
  pimpalgaon: [20.1697, 73.9856],
  mumbai: [19.0760, 72.8777],
  dadar: [19.0178, 72.8478],
  navimumbai: [19.0330, 73.0297],
  vashi: [19.0771, 72.9986],
  thane: [19.2183, 72.9781],
  pune: [18.5204, 73.8567],
  satara: [17.6805, 73.9996],
  latur: [18.4088, 76.5604],
  yavatmal: [20.3888, 78.1204],
  nagpur: [21.1458, 79.0882],
  solapur: [17.6599, 75.9064],
  ahmednagar: [19.0948, 74.7480],
  jalgaon: [21.0077, 75.5626],
  kolhapur: [16.7050, 74.2433],

  // Odisha
  bhubaneswar: [20.2961, 85.8245],
  cuttack: [20.4625, 85.8828],
  puri: [19.8135, 85.8312],
  sambalpur: [21.4669, 83.9812],
  bargarh: [21.3323, 83.6198],
  balasore: [21.4934, 86.9135],
  berhampur: [19.3150, 84.7941],
  ganjam: [19.3150, 84.7941],
  koraput: [18.8135, 82.7123],
  rourkela: [22.2604, 84.8536],

  // Himachal Pradesh
  shimla: [31.1048, 77.1734],
  kotkhai: [31.1192, 77.5348],
  solan: [30.9084, 77.0999],
  kullu: [31.9579, 77.1095],

  // Delhi NCR
  delhi: [28.6139, 77.2090],
  azadpur: [28.7087, 77.1724],
  southextension: [28.5708, 77.2219],
  sanjaygandhi: [28.7400, 77.1400],
  noida: [28.5355, 77.3910],
  gurugram: [28.4595, 77.0266],
  gurgaon: [28.4595, 77.0266],

  // Madhya Pradesh
  indore: [22.7196, 75.8577],
  ujjain: [23.1765, 75.7885],
  mandsaur: [24.0725, 75.0682],
  neemuch: [24.4646, 74.8722],
  bhopal: [23.2599, 77.4126],
  jabalpur: [23.1815, 79.9864],
  gwalior: [26.2183, 78.1828],

  // Uttar Pradesh
  agra: [27.1767, 78.0081],
  lucknow: [26.8467, 80.9462],
  kanpur: [26.4499, 80.3319],
  varanasi: [25.3176, 82.9739],
  prayagraj: [25.4358, 81.8463],
  allahabad: [25.4358, 81.8463],
  meerut: [28.9845, 77.7064],
  bareilly: [28.3670, 79.4304],
  aligarh: [27.8974, 78.0880],

  // Punjab & Haryana
  amritsar: [31.6340, 74.8723],
  khanna: [30.7027, 76.2205],
  ludhiana: [30.9010, 75.8573],
  jalandhar: [31.3260, 75.5762],
  karnal: [29.6857, 76.9905],
  ambala: [30.3782, 76.7767],

  // Rajasthan
  jaipur: [26.9124, 75.7873],
  jodhpur: [26.2389, 73.0243],
  kota: [25.2138, 75.8648],
  bikaner: [28.0229, 73.3119],
  alwar: [27.5530, 76.6346],

  // Gujarat
  ahmedabad: [23.0225, 72.5714],
  surat: [21.1702, 72.8311],
  rajkot: [22.3039, 70.8022],
  vadodara: [22.3072, 73.1812],

  // Karnataka
  bangalore: [12.9716, 77.5946],
  bengaluru: [12.9716, 77.5946],
  kolar: [13.1367, 78.1291],
  davangere: [14.4644, 75.9218],
  mysore: [12.2958, 76.6394],

  // Bihar
  patna: [25.5941, 85.1376],
  muzaffarpur: [26.1209, 85.3647],
  gaya: [24.7914, 85.0002],

  // West Bengal
  kolkata: [22.5726, 88.3639],
  siliguri: [26.7271, 88.3953],
  burdwan: [23.2324, 87.8615],

  // Telangana & Andhra Pradesh
  hyderabad: [17.3850, 78.4867],
  warangal: [17.9689, 79.5941],
  vijayawada: [16.5062, 80.6480],
  visakhapatnam: [17.6868, 83.2185],

  // Tamil Nadu
  chennai: [13.0827, 80.2707],
  coimbatore: [11.0168, 76.9558],
  madurai: [9.9252, 78.1198],
};

/** Reject missing, non-finite, out-of-range, or [0, 0] coordinate pairs. */
export function isValidCoordinates(coords) {
  if (!Array.isArray(coords) || coords.length !== 2) return false;
  const [lat, lng] = [Number(coords[0]), Number(coords[1])];
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  return true;
}

/** Treat input as [lat, lng]; returns normalized numbers or null. */
export function arrayToLatLng(coords) {
  if (!isValidCoordinates(coords)) return null;
  const [c0, c1] = [Number(coords[0]), Number(coords[1])];
  // In India: lat ~8-37, lng ~68-98
  if (c0 > 50 && c1 < 45 && c1 >= -90) {
    return [c1, c0]; // Converted GeoJSON [lng, lat] -> [lat, lng]
  }
  return [c0, c1];
}

/**
 * Treat input as a GeoJSON Point-ish object:
 *   { type: "Point", coordinates: [first, second] }
 */
export function geoPointToLatLng(geo) {
  if (!geo || !Array.isArray(geo.coordinates) || geo.coordinates.length !== 2) return null;
  const a = Number(geo.coordinates[0]);
  const b = Number(geo.coordinates[1]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a === b && a === 0) return null;

  const latLike = (v) => v > 5 && v < 40;
  const lngLike = (v) => v > 50 && v < 110;

  if (latLike(a) && lngLike(b)) return [a, b]; // [lat, lng]
  if (lngLike(a) && latLike(b)) return [b, a]; // [lng, lat] (GeoJSON)
  if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return [a, b];
  if (Math.abs(b) <= 90 && Math.abs(a) <= 180) return [b, a];
  return null;
}

/** Accepts either a [lat, lng] array, a GeoJSON point object, or object with lat/lng keys. */
export function toLatLng(input) {
  if (!input) return null;
  if (Array.isArray(input)) return arrayToLatLng(input);
  if (input.coordinates && Array.isArray(input.coordinates)) return geoPointToLatLng(input);
  if (typeof input.latitude === "number" && typeof input.longitude === "number") {
    const lat = Number(input.latitude);
    const lng = Number(input.longitude);
    if (isValidCoordinates([lat, lng])) return [lat, lng];
  }
  if (typeof input.lat === "number" && typeof input.lng === "number") {
    const lat = Number(input.lat);
    const lng = Number(input.lng);
    if (isValidCoordinates([lat, lng])) return [lat, lng];
  }
  return null;
}

/** Resolve location address string to real [lat, lng] coordinates. */
export function resolveAddressCoordinates(addressText) {
  if (!addressText || typeof addressText !== "string") return null;
  const clean = addressText.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [key, coords] of Object.entries(LOCATION_COORDINATES)) {
    if (clean.includes(key)) {
      return coords;
    }
  }
  return null;
}