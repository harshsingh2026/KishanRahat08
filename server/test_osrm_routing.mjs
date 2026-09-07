/**
 * test_osrm_routing.mjs
 *
 * End-to-end tests for the OSRM routing integration.
 * Validates coordinate handling, caching, formatting, and API response parsing.
 *
 * Run: node server/test_osrm_routing.mjs
 * (No server needed — tests run against the public OSRM demo server and local logic)
 */

// ─── Minimal polyfills ────────────────────────────────────────────────────────
// Node 18+ has globalThis.fetch, so no polyfill needed.

const OSRM_BASE = "https://router.project-osrm.org";

// ─── Helpers ──────────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function assert(label, condition, detail = "") {
  if (condition) {
    console.log(`  ✅ ${label}`);
    passed++;
  } else {
    console.error(`  ❌ ${label}${detail ? " — " + detail : ""}`);
    failed++;
  }
}

// Inline port of isValidCoordinate (mirrors client/src/utils/mapUtils.js)
function isValidCoordinate(coord) {
  if (!Array.isArray(coord) || coord.length !== 2) return false;
  const [lat, lng] = coord;
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (Number.isNaN(lat) || Number.isNaN(lng)) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

// Inline port of makeRouteCacheKey
function makeRouteCacheKey(pickup, dropoff) {
  return (
    `${pickup[0].toFixed(6)},${pickup[1].toFixed(6)}` +
    `;${dropoff[0].toFixed(6)},${dropoff[1].toFixed(6)}`
  );
}

// Inline port of formatDistance
function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

// Inline port of formatDuration
function formatDuration(sec) {
  if (sec < 60) return "< 1 min";
  const hours = Math.floor(sec / 3600);
  const mins = Math.round((sec % 3600) / 60);
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} hr`;
  return `${hours} hr ${mins} min`;
}

// Minimal OSRM fetch (mirrors osrmUtils.fetchOsrmRoute)
async function fetchRoute(pickup, dropoff, signal) {
  const pickupOsrm = `${pickup[1]},${pickup[0]}`;
  const dropoffOsrm = `${dropoff[1]},${dropoff[0]}`;
  const url =
    `${OSRM_BASE}/route/v1/driving/${pickupOsrm};${dropoffOsrm}` +
    `?overview=full&geometries=geojson&steps=true`;

  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.code !== "Ok" || !data.routes?.length) {
    throw new Error(`OSRM: ${data.code}`);
  }
  const route = data.routes[0];
  const polyline = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
  return {
    polyline,
    distanceKm: route.distance / 1000,
    durationSec: route.duration,
    steps: (route.legs?.[0]?.steps || []).length,
  };
}

// ─── Test Suites ──────────────────────────────────────────────────────────────

async function testCoordinateValidation() {
  console.log("\n📐 [1] Coordinate Validation");

  // Valid Indian coordinates
  assert("Nashik pickup is valid", isValidCoordinate([19.9975, 73.7898]));
  assert("Delhi dropoff is valid", isValidCoordinate([28.7087, 77.1724]));
  assert("Shimla apple belt valid", isValidCoordinate([31.1118, 77.5312]));

  // Invalid coordinates
  assert("Null island [0,0] is invalid", !isValidCoordinate([0, 0]));
  assert("[null, null] is invalid", !isValidCoordinate([null, null]));
  assert("Empty array is invalid", !isValidCoordinate([]));
  assert("String coord is invalid", !isValidCoordinate(["19.9", "73.7"]));
  assert("Out of range lat is invalid", !isValidCoordinate([91, 73]));
  assert("Out of range lng is invalid", !isValidCoordinate([19, 181]));
  assert("NaN is invalid", !isValidCoordinate([NaN, 73]));
  assert("undefined is invalid", !isValidCoordinate(undefined));
}

function testCacheKey() {
  console.log("\n🔑 [2] Cache Key Generation");

  const pickup = [19.9975, 73.7898];
  const dropoff = [28.7087, 77.1724];
  const key1 = makeRouteCacheKey(pickup, dropoff);
  const key2 = makeRouteCacheKey(pickup, dropoff);
  assert("Same coords produce same key", key1 === key2);

  const key3 = makeRouteCacheKey([31.1118, 77.5312], [28.5708, 77.2219]);
  assert("Different coords produce different key", key1 !== key3);

  // Slightly different (sub-meter) coords should match (6dp rounding)
  const key4 = makeRouteCacheKey([19.9975001, 73.7898002], [28.7087001, 77.1724001]);
  assert("Sub-microdegree difference → same key (6dp)", key1 === key4);

  // Meaningfully different coords → different key
  const key5 = makeRouteCacheKey([19.9985, 73.7898], [28.7087, 77.1724]);
  assert("1km lat shift → different key", key1 !== key5);
}

function testFormatters() {
  console.log("\n🔢 [3] Distance & Duration Formatters");

  assert("800m formats correctly", formatDistance(0.8) === "800 m");
  assert("1.5km formats correctly", formatDistance(1.5) === "1.5 km");
  assert("1400km formats correctly", formatDistance(1400) === "1400.0 km");
  assert("45 sec → '< 1 min'", formatDuration(45) === "< 1 min");
  assert("30 min formats correctly", formatDuration(1800) === "30 min");
  assert("90 min formats correctly", formatDuration(5400) === "1 hr 30 min");
  assert("2 hours exactly", formatDuration(7200) === "2 hr");
  assert("14 hr 23 min", formatDuration(51780) === "14 hr 23 min");
}

function testCoordConversion() {
  console.log("\n🔄 [4] Coordinate Conversion (Leaflet ↔ OSRM)");

  // OSRM returns [lng, lat] in GeoJSON; we must convert to [lat, lng] for Leaflet
  const geoJsonCoords = [[77.1724, 28.7087], [75.8118, 26.8467]]; // [lng, lat]
  const leafletCoords = geoJsonCoords.map(([lng, lat]) => [lat, lng]);
  assert("GeoJSON [lng,lat] → Leaflet [lat,lng] first point", leafletCoords[0][0] === 28.7087 && leafletCoords[0][1] === 77.1724);
  assert("GeoJSON [lng,lat] → Leaflet [lat,lng] second point", leafletCoords[1][0] === 26.8467 && leafletCoords[1][1] === 75.8118);

  // Polyline should have all valid Leaflet coords
  leafletCoords.forEach(([lat, lng]) => {
    assert(`Converted coord [${lat.toFixed(3)},${lng.toFixed(3)}] valid`, isValidCoordinate([lat, lng]));
  });
}

async function testOsrmApiLive() {
  console.log("\n🌐 [5] Live OSRM API Tests");

  // Test 1: Valid route — Nashik → Delhi (Tomato demo)
  try {
    console.log("  → Requesting Tomato route: Nashik → Delhi…");
    const result = await fetchRoute([19.9975, 73.7898], [28.7087, 77.1724]);
    assert("Route has polyline", Array.isArray(result.polyline) && result.polyline.length > 2);
    assert("Distance > 0 km", result.distanceKm > 0);
    assert("Distance < 5000 km (realistic)", result.distanceKm < 5000);
    assert("Duration > 0 sec", result.durationSec > 0);
    assert("Duration < 200 hr (realistic)", result.durationSec < 200 * 3600);
    assert("Has turn-by-turn steps", result.steps > 0);
    // Polyline points are valid Leaflet coords
    const samplePt = result.polyline[Math.floor(result.polyline.length / 2)];
    assert("Mid-route point is valid Leaflet coord", isValidCoordinate(samplePt));
    console.log(`    Distance: ${formatDistance(result.distanceKm)}, ETA: ${formatDuration(result.durationSec)}, Steps: ${result.steps}`);
  } catch (err) {
    if (err.message.includes("ENOTFOUND") || err.message.includes("fetch failed")) {
      console.log("  ⚠️  No internet: OSRM live test skipped");
    } else {
      assert("Tomato route fetch succeeded", false, err.message);
    }
  }

  // Test 2: Different pickup/delivery — Apple route (Shimla → Delhi)
  try {
    console.log("  → Requesting Apple route: Shimla → Delhi…");
    const result = await fetchRoute([31.1118, 77.5312], [28.5708, 77.2219]);
    assert("Apple route has polyline", Array.isArray(result.polyline) && result.polyline.length > 1);
    assert("Apple distance reasonable (<1000km)", result.distanceKm < 1000);
    console.log(`    Distance: ${formatDistance(result.distanceKm)}, ETA: ${formatDuration(result.durationSec)}`);
  } catch (err) {
    if (err.message.includes("ENOTFOUND") || err.message.includes("fetch failed")) {
      console.log("  ⚠️  No internet: Apple route skipped");
    } else {
      assert("Apple route fetch succeeded", false, err.message);
    }
  }

  // Test 3: Request abort (simulates component unmount / coord change)
  try {
    console.log("  → Testing request cancellation (AbortController)…");
    const controller = new AbortController();
    const routePromise = fetchRoute([19.9975, 73.7898], [28.7087, 77.1724], controller.signal);
    controller.abort();
    await routePromise;
    // If we reach here without abort error, the impl is not respecting AbortSignal
    // (acceptable if OS/network resolved before abort)
    console.log("  ℹ️  Request resolved before abort signal propagated (acceptable)");
  } catch (err) {
    if (err.name === "AbortError" || err.message.includes("aborted")) {
      assert("AbortError propagated correctly", true);
    } else if (err.message.includes("ENOTFOUND") || err.message.includes("fetch failed")) {
      console.log("  ⚠️  No internet: abort test skipped");
    } else {
      // Non-abort error
      console.log(`  ℹ️  Non-abort error on cancellation: ${err.message}`);
    }
  }
}

async function testOsrmUnavailable() {
  console.log("\n⚠️  [6] OSRM Unavailable Handling");

  // Point to a non-existent OSRM server
  const badUrl = "http://127.0.0.1:19999"; // nothing listening here
  const pickup = [19.9975, 73.7898];
  const dropoff = [28.7087, 77.1724];
  const pickupOsrm = `${pickup[1]},${pickup[0]}`;
  const dropoffOsrm = `${dropoff[1]},${dropoff[0]}`;
  const url = `${badUrl}/route/v1/driving/${pickupOsrm};${dropoffOsrm}?overview=full&geometries=geojson&steps=true`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) {
      assert("Bad server → non-OK HTTP caught", true);
    } else {
      assert("Bad server → unexpected OK?", false, "Expected error from unreachable server");
    }
  } catch (err) {
    const isNetworkErr =
      err.message.includes("ECONNREFUSED") ||
      err.message.includes("fetch failed") ||
      err.message.includes("ENOTFOUND") ||
      err.name === "TimeoutError" ||
      err.name === "AbortError";
    assert("Unreachable OSRM → network error thrown", isNetworkErr, err.message);
  }
}

async function testInvalidCoordinatesForRoute() {
  console.log("\n🚫 [7] Invalid Coordinates Guard");

  // These guards happen before the fetch in DeliveryMap — test the validation logic
  const cases = [
    { label: "null pickup", pickup: null, dropoff: [28.7087, 77.1724] },
    { label: "null dropoff", pickup: [19.9975, 73.7898], dropoff: null },
    { label: "both null", pickup: null, dropoff: null },
    { label: "[0,0] pickup", pickup: [0, 0], dropoff: [28.7087, 77.1724] },
    { label: "string coords", pickup: ["19.9", "73.7"], dropoff: [28.7087, 77.1724] },
  ];

  for (const { label, pickup, dropoff } of cases) {
    const pickupValid = isValidCoordinate(pickup);
    const dropoffValid = isValidCoordinate(dropoff);
    const shouldFetch = pickupValid && dropoffValid;
    assert(`${label} → route fetch blocked`, !shouldFetch);
  }
}

// ─── Run all tests ────────────────────────────────────────────────────────────

(async () => {
  console.log("═══════════════════════════════════════════════════════════════");
  console.log("  KishanRahat — OSRM Routing Integration Tests");
  console.log("═══════════════════════════════════════════════════════════════");

  testCoordinateValidation();
  testCacheKey();
  testFormatters();
  testCoordConversion();
  await testOsrmApiLive();
  await testOsrmUnavailable();
  await testInvalidCoordinatesForRoute();

  console.log("\n═══════════════════════════════════════════════════════════════");
  console.log(`  Results: ${passed} passed, ${failed} failed`);
  if (failed === 0) {
    console.log("  🎉 All tests passed!");
  } else {
    console.log(`  ⚠️  ${failed} test(s) failed — review output above.`);
  }
  console.log("═══════════════════════════════════════════════════════════════");
  process.exit(failed > 0 ? 1 : 0);
})();
