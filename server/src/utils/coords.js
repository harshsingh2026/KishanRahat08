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
  return [Number(coords[0]), Number(coords[1])];
}

/**
 * Treat input as a GeoJSON Point-ish object:
 *   { type: "Point", coordinates: [first, second] }
 * The stored order of `coordinates` varies across the codebase (some places
 * store [lat, lng], others proper GeoJSON [lng, lat]). We resolve it with the
 * same India-aware heuristic navigation.js uses: for in-range Indian coordinates
 * (lat ~8..37, lng ~68..98) we can always recover [lat, lng].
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
  // Fall back to standard lat/lng ranges when outside India.
  if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return [a, b];
  if (Math.abs(b) <= 90 && Math.abs(a) <= 180) return [b, a];
  return null;
}

/** Accepts either a [lat, lng] array or a GeoJSON point object. */
export function toLatLng(input) {
  if (Array.isArray(input)) return arrayToLatLng(input);
  return geoPointToLatLng(input);
}