/**
 * Map utilities and configuration for Leaflet + OpenStreetMap foundation.
 */

export const DEFAULT_TILE_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_MAP_TILE_URL) ||
  "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

export const DEFAULT_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

/**
 * OSRM routing server base URL.
 * Override with VITE_OSRM_URL in your .env file for self-hosted or
 * commercial OSRM instances. Defaults to the public OSRM demo server.
 */
export const DEFAULT_OSRM_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_OSRM_URL) ||
  "https://router.project-osrm.org";

/**
 * Validates that a coordinate pair is a real [latitude, longitude] number tuple.
 * Disallows NaN, Infinity, out-of-range bounds, non-arrays, and [0, 0] null island.
 */
export function isValidCoordinate(coord) {
  if (!Array.isArray(coord) || coord.length !== 2) return false;
  const [lat, lng] = coord;
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (Number.isNaN(lat) || Number.isNaN(lng)) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  // Disallow [0, 0] (uninitialized coordinates)
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

/**
 * Safely converts MongoDB GeoJSON Point or coordinates array [lng, lat]
 * into Leaflet format [lat, lng].
 * Returns null if invalid or uninitialized.
 */
export function toLeafletCoordinates(geoJsonOrArray) {
  if (!geoJsonOrArray) return null;
  
  // If it's a GeoJSON object: { type: "Point", coordinates: [lng, lat] }
  if (geoJsonOrArray.coordinates && Array.isArray(geoJsonOrArray.coordinates)) {
    return toLeafletCoordinates(geoJsonOrArray.coordinates);
  }

  // If it's an array of length 2
  if (Array.isArray(geoJsonOrArray) && geoJsonOrArray.length === 2) {
    const [c0, c1] = geoJsonOrArray;
    if (typeof c0 !== "number" || typeof c1 !== "number") return null;
    if (Number.isNaN(c0) || Number.isNaN(c1)) return null;

    // Detect if GeoJSON [lng, lat] (lng ~60-180 in Asia/India, lat ~8-40)
    // or standard Leaflet [lat, lng]
    if (c0 > 50 && c1 < 45 && c1 >= -90) {
      // In Asia/India: c0 is longitude (>50), c1 is latitude (<45) -> GeoJSON [lng, lat]
      const candidate = [c1, c0];
      return isValidCoordinate(candidate) ? candidate : null;
    }

    const candidate = [c0, c1];
    return isValidCoordinate(candidate) ? candidate : null;
  }

  return null;
}
