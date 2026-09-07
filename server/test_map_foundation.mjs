import assert from "node:assert";
import {
  isValidCoordinate,
  toLeafletCoordinates,
  DEFAULT_TILE_URL,
  DEFAULT_ATTRIBUTION,
} from "../client/src/utils/mapUtils.js";

console.log("=========================================");
console.log("RUNNING MAP FOUNDATION TESTS (PART 2)");
console.log("=========================================\n");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`✅ PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`❌ FAIL: ${name}`);
    console.error(`   Error: ${err.message}`);
    failed++;
  }
}

// TEST SUITE 1: Valid Coordinates
test("Valid pickup coordinates (Sonipat: [28.9931, 77.0151])", () => {
  assert.strictEqual(isValidCoordinate([28.9931, 77.0151]), true);
});

test("Valid delivery coordinates (Delhi: [28.7087, 77.1724])", () => {
  assert.strictEqual(isValidCoordinate([28.7087, 77.1724]), true);
});

test("Valid vehicle coordinates (Transit point: [28.8509, 77.0937])", () => {
  assert.strictEqual(isValidCoordinate([28.8509, 77.0937]), true);
});

test("Valid extreme boundary coordinates (Equator & Meridian: [0.5, 0.5])", () => {
  assert.strictEqual(isValidCoordinate([0.5, 0.5]), true);
});

// TEST SUITE 2: Missing Coordinates
test("Missing coordinates: null returns false", () => {
  assert.strictEqual(isValidCoordinate(null), false);
});

test("Missing coordinates: undefined returns false", () => {
  assert.strictEqual(isValidCoordinate(undefined), false);
});

test("Missing coordinates: empty array returns false", () => {
  assert.strictEqual(isValidCoordinate([]), false);
});

test("Missing coordinates: single element array returns false", () => {
  assert.strictEqual(isValidCoordinate([28.9931]), false);
});

// TEST SUITE 3: Invalid Coordinates
test("Invalid coordinates: [0, 0] null island is rejected", () => {
  assert.strictEqual(isValidCoordinate([0, 0]), false);
});

test("Invalid coordinates: NaN latitude or longitude is rejected", () => {
  assert.strictEqual(isValidCoordinate([NaN, 77.0151]), false);
  assert.strictEqual(isValidCoordinate([28.9931, NaN]), false);
});

test("Invalid coordinates: Infinite values rejected", () => {
  assert.strictEqual(isValidCoordinate([Infinity, 77.0151]), false);
  assert.strictEqual(isValidCoordinate([28.9931, -Infinity]), false);
});

test("Invalid coordinates: Latitude out of range (> 90 or < -90) rejected", () => {
  assert.strictEqual(isValidCoordinate([91.5, 77.0151]), false);
  assert.strictEqual(isValidCoordinate([-95.0, 77.0151]), false);
});

test("Invalid coordinates: Longitude out of range (> 180 or < -180) rejected", () => {
  assert.strictEqual(isValidCoordinate([28.9931, 185.0]), false);
  assert.strictEqual(isValidCoordinate([28.9931, -195.0]), false);
});

test("Invalid coordinates: String representations rejected (strict numbers required)", () => {
  assert.strictEqual(isValidCoordinate(["28.9931", "77.0151"]), false);
});

test("Invalid coordinates: Object format rejected", () => {
  assert.strictEqual(isValidCoordinate({ lat: 28.9931, lng: 77.0151 }), false);
});

// TEST SUITE 4: Coordinate Transformation (GeoJSON [lng, lat] to Leaflet [lat, lng])
test("Coordinate transformation converts GeoJSON [lng, lat] to Leaflet [lat, lng]", () => {
  const sellerMongoGeoJSON = { type: "Point", coordinates: [85.8245, 20.2961] }; // Bhubaneswar: lng, lat
  assert.strictEqual(Array.isArray(sellerMongoGeoJSON.coordinates), true);
  
  const leafletCoords = [sellerMongoGeoJSON.coordinates[1], sellerMongoGeoJSON.coordinates[0]];
  assert.deepStrictEqual(leafletCoords, [20.2961, 85.8245]);
  assert.strictEqual(isValidCoordinate(leafletCoords), true);
});

// TEST SUITE 5: OpenStreetMap Attribution and Configurable Tile URL contract
test("Map defaults adhere to OSM attribution & configurable tile URL requirements", () => {
  assert.ok(DEFAULT_TILE_URL.includes("openstreetmap.org") || DEFAULT_TILE_URL.includes("{s}.tile"), "Tile URL must point to OSM");
  assert.ok(DEFAULT_ATTRIBUTION.includes("OpenStreetMap"), "Attribution must credit OpenStreetMap");
  assert.ok(DEFAULT_ATTRIBUTION.includes("https://www.openstreetmap.org/copyright"), "Attribution must link to OSM copyright");
});

// TEST SUITE 6: toLeafletCoordinates conversion utility
test("toLeafletCoordinates handles various real order formats", () => {
  // GeoJSON object format:
  assert.deepStrictEqual(
    toLeafletCoordinates({ type: "Point", coordinates: [77.0151, 28.9931] }),
    [28.9931, 77.0151]
  );
  // Leaflet format array:
  assert.deepStrictEqual(
    toLeafletCoordinates([28.7087, 77.1724]),
    [28.7087, 77.1724]
  );
  // Missing / invalid formats return null:
  assert.strictEqual(toLeafletCoordinates(null), null);
  assert.strictEqual(toLeafletCoordinates([0, 0]), null);
  assert.strictEqual(toLeafletCoordinates([NaN, 77.1]), null);
});

console.log("\n=========================================");
console.log(`RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log("=========================================\n");

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
