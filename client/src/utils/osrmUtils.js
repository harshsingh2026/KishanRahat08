/**
 * OSRM Routing Utilities — KishanRahat
 *
 * Handles road route fetching from the OSRM HTTP API.
 * - URL is configurable via VITE_OSRM_URL environment variable
 * - Uses the public OSRM demo server as default (no API key required)
 * - Caches routes by coordinate key so OSRM is never called twice for the
 *   same pickup → dropoff pair within the same page session
 * - Never draws straight-line/fake routes; throws on any OSRM failure
 */

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/**
 * OSRM base URL. Override by setting VITE_OSRM_URL in your .env file.
 * Default: OSRM public demo server (rate-limited; suitable for development).
 * For production, self-host OSRM or use a commercial routing provider.
 */
export const DEFAULT_OSRM_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_OSRM_URL) ||
  "https://router.project-osrm.org";

// ---------------------------------------------------------------------------
// In-memory route cache (session-scoped; clears on page reload)
// ---------------------------------------------------------------------------

/** @type {Map<string, OsrmRouteResult>} */
const ROUTE_CACHE = new Map();

/**
 * Build a stable cache key from Leaflet [lat, lng] coordinate pairs.
 * Rounded to 6 decimal places (~0.1 m precision) to avoid floating-point
 * key mismatches for coordinates that are effectively the same point.
 *
 * @param {[number, number]} pickup  Leaflet [lat, lng]
 * @param {[number, number]} dropoff Leaflet [lat, lng]
 * @returns {string}
 */
export function makeRouteCacheKey(pickup, dropoff) {
  return (
    `${pickup[0].toFixed(6)},${pickup[1].toFixed(6)}` +
    `;${dropoff[0].toFixed(6)},${dropoff[1].toFixed(6)}`
  );
}

/** Return cached route result or null if not cached. */
export function getCachedRoute(key) {
  return ROUTE_CACHE.get(key) ?? null;
}

/** Store a route result in the cache. */
export function setCachedRoute(key, result) {
  ROUTE_CACHE.set(key, result);
}

/** Clear all cached routes (useful for tests). */
export function clearRouteCache() {
  ROUTE_CACHE.clear();
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/**
 * Format a distance in kilometres to a human-readable string.
 * @param {number} km
 * @returns {string}
 */
export function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

/**
 * Format a duration in seconds to a human-readable string.
 * @param {number} sec
 * @returns {string}
 */
export function formatDuration(sec) {
  if (sec < 60) return "< 1 min";
  const hours = Math.floor(sec / 3600);
  const mins = Math.round((sec % 3600) / 60);
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} hr`;
  return `${hours} hr ${mins} min`;
}

/**
 * Convert an OSRM maneuver modifier string to a readable instruction prefix.
 * @param {string} modifier
 * @returns {string}
 */
function modifierToText(modifier) {
  const MAP = {
    uturn: "Make a U-turn",
    "sharp right": "Turn sharp right",
    right: "Turn right",
    "slight right": "Keep right",
    straight: "Continue straight",
    "slight left": "Keep left",
    left: "Turn left",
    "sharp left": "Turn sharp left",
  };
  return MAP[modifier] || modifier || "Continue";
}

/**
 * Convert an OSRM maneuver type to a readable verb phrase.
 * @param {string} type
 * @returns {string}
 */
function maneuverTypeToText(type) {
  const MAP = {
    depart: "Start",
    arrive: "Arrive at destination",
    turn: "Turn",
    "new name": "Continue",
    merge: "Merge",
    "on ramp": "Take on-ramp",
    "off ramp": "Take off-ramp",
    fork: "Take fork",
    "end of road": "At end of road, turn",
    roundabout: "Enter roundabout",
    rotary: "Enter rotary",
    "roundabout turn": "At roundabout, turn",
    notification: "Note",
    "exit roundabout": "Exit roundabout",
    "exit rotary": "Exit rotary",
  };
  return MAP[type] || type || "Continue";
}

/**
 * Build a human-readable turn instruction from an OSRM step.
 * @param {{ maneuver: { type: string, modifier?: string }, name?: string, distance: number }} step
 * @returns {string}
 */
function buildStepInstruction(step) {
  const type = step.maneuver?.type || "";
  const modifier = step.maneuver?.modifier || "";
  const roadName = step.name && step.name.trim() ? step.name.trim() : null;

  if (type === "depart") {
    return roadName ? `Start on ${roadName}` : "Start";
  }
  if (type === "arrive") {
    return "Arrive at destination";
  }

  let instruction = "";
  if (modifier) {
    instruction = modifierToText(modifier);
  } else {
    instruction = maneuverTypeToText(type);
  }

  if (roadName) {
    instruction += ` onto ${roadName}`;
  }

  return instruction;
}

// ---------------------------------------------------------------------------
// OSRM route fetch
// ---------------------------------------------------------------------------

/**
 * @typedef {Object} OsrmStep
 * @property {string}  instruction  Human-readable turn instruction
 * @property {number}  distance     Step distance in metres
 * @property {number}  duration     Step duration in seconds
 */

/**
 * @typedef {Object} OsrmRouteResult
 * @property {Array<[number,number]>} polyline    Leaflet [lat,lng] coordinate array for the route
 * @property {number}                 distanceKm  Total road distance in kilometres
 * @property {number}                 durationSec Total estimated travel time in seconds
 * @property {OsrmStep[]}             steps       Turn-by-turn navigation steps
 */

/**
 * Fetch a driving route from the OSRM HTTP API.
 *
 * Coordinates must be Leaflet format [lat, lng].
 * OSRM internally expects [lng, lat] — this function handles the conversion.
 *
 * @param {[number,number]} pickup       Leaflet [lat, lng] of pickup point
 * @param {[number,number]} dropoff      Leaflet [lat, lng] of dropoff point
 * @param {string}          [osrmBaseUrl] OSRM server base URL
 * @param {AbortSignal}     [signal]      Optional AbortSignal for cancellation
 * @returns {Promise<OsrmRouteResult>}
 * @throws {Error} When OSRM is unreachable, returns no route, or request is aborted
 */
export async function fetchOsrmRoute(
  pickup,
  dropoff,
  osrmBaseUrl = DEFAULT_OSRM_URL,
  signal = undefined
) {
  // OSRM API uses [lng, lat] order — convert from Leaflet [lat, lng]
  const pickupOsrm = `${pickup[1]},${pickup[0]}`;   // lng,lat
  const dropoffOsrm = `${dropoff[1]},${dropoff[0]}`; // lng,lat

  const url =
    `${osrmBaseUrl.replace(/\/$/, "")}/route/v1/driving/` +
    `${pickupOsrm};${dropoffOsrm}` +
    `?overview=full&geometries=geojson&steps=true`;

  let res;
  try {
    res = await fetch(url, { signal });
  } catch (err) {
    if (err.name === "AbortError") throw err; // let callers handle abort
    throw new Error(
      `OSRM unreachable: ${err.message}. ` +
      `Check your internet connection or VITE_OSRM_URL setting.`
    );
  }

  if (!res.ok) {
    throw new Error(
      `OSRM server returned HTTP ${res.status} ${res.statusText}. ` +
      `The routing server may be temporarily unavailable.`
    );
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("OSRM returned an invalid response (non-JSON body).");
  }

  if (data.code !== "Ok") {
    const msg =
      data.code === "NoRoute"
        ? "No drivable road route found between these locations."
        : data.code === "NoSegment"
        ? "One or both locations are not reachable by road."
        : `OSRM error: ${data.code}${data.message ? " — " + data.message : ""}`;
    throw new Error(msg);
  }

  if (!data.routes || data.routes.length === 0) {
    throw new Error("OSRM returned an empty routes array.");
  }

  const route = data.routes[0];

  // Convert GeoJSON geometry coordinates [lng, lat] → Leaflet [lat, lng]
  const polyline = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);

  const distanceKm = route.distance / 1000;
  const durationSec = route.duration;

  // Build turn-by-turn steps from the first leg
  const rawSteps = route.legs?.[0]?.steps || [];
  const steps = rawSteps
    .map((s) => ({
      instruction: buildStepInstruction(s),
      distance: s.distance,
      duration: s.duration,
    }))
    .filter((s) => s.instruction);

  return { polyline, distanceKm, durationSec, steps };
}
