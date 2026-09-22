import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { DATA_GOV_IN_API_KEY } from "./src/config/env.js";
import marketsRouter, {
  fetchRealAgmarknetRecords,
  processAgmarknetRecord,
  calculateDistanceKm,
  lookupCoordinates,
  MARKET_CACHE,
} from "./src/routes/markets.js";
import aiRouter from "./src/routes/ai.js";
import { getRealMandiRates, generateMandiAnalysis } from "./src/services/mandiService.js";
import { createDevUser } from "./src/models/DevUserStore.js";

// Helper to make mock requests to express router
async function simulateGetRates(query = {}) {
  return new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    app.use("/api/markets", marketsRouter);

    const qs = new URLSearchParams(query).toString();
    const server = app.listen(0, async () => {
      const port = server.address().port;
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/markets/rates?${qs}`);
        const data = await res.json();
        resolve({ status: res.status, data });
      } catch (err) {
        resolve({ error: err });
      } finally {
        server.close();
      }
    });
  });
}

async function simulateAiMandi(body = {}) {
  return new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    app.use("/api/ai", aiRouter);

    const server = app.listen(0, async () => {
      const port = server.address().port;
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/ai/mandi`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        resolve({ status: res.status, data });
      } catch (err) {
        resolve({ error: err });
      } finally {
        server.close();
      }
    });
  });
}

test("1. DATA_GOV_IN_API_KEY is configured in server .env", () => {
  assert.ok(DATA_GOV_IN_API_KEY, "DATA_GOV_IN_API_KEY must be defined in server environment");
  assert.strictEqual(typeof DATA_GOV_IN_API_KEY, "string");
  assert.ok(DATA_GOV_IN_API_KEY.length > 20, "API key should be valid format");
});

test("2. Farmer user toSafeJSON exposes explicit latitude and longitude", () => {
  const user = createDevUser({
    name: "Ramesh Farmer",
    mobile: "9988776655",
    password: "password123",
    roles: ["farmer"],
    primaryRole: "farmer",
    location: "Ranchi, Jharkhand",
    coordinates: { type: "Point", coordinates: [85.3096, 23.3441] },
    _forceOverwrite: true,
  });

  const safe = user.toSafeJSON();
  assert.strictEqual(safe.latitude, 23.3441, "safe user must include latitude = 23.3441");
  assert.strictEqual(safe.longitude, 85.3096, "safe user must include longitude = 85.3096");
  assert.deepStrictEqual(safe.coordinates, [85.3096, 23.3441]);
});

test("3. Real data.gov.in Agmarknet API responds with HTTP 200 and authentic records", async () => {
  const { records, isCached } = await fetchRealAgmarknetRecords();
  assert.ok(Array.isArray(records), "records must be an array");
  assert.ok(records.length > 0, "must retrieve real records from data.gov.in");

  const sample = records[0];
  assert.ok(sample.state, "record must have state");
  assert.ok(sample.district, "record must have district");
  assert.ok(sample.market, "record must have market");
  assert.ok(sample.commodity, "record must have commodity");
  assert.ok(sample.arrival_date, "record must have arrival_date");
  assert.ok(sample.modal_price != null, "record must have modal_price");
});

test("4. Real Agmarknet feed contains required test crops: Onion, Tomato, Potato, Rice, Wheat", async () => {
  const testCrops = ["Onion", "Tomato", "Potato", "Rice", "Wheat"];

  for (const crop of testCrops) {
    const { records } = await fetchRealAgmarknetRecords({ commodity: crop });
    assert.ok(Array.isArray(records), `records for ${crop} must be an array`);
    assert.ok(records.length > 0, `must retrieve real records for ${crop}`);

    const match = records.find((r) => {
      const c = (r.commodity || "").toLowerCase();
      if (crop.toLowerCase() === "rice") {
        return c.includes("rice") || c.includes("paddy");
      }
      return c.includes(crop.toLowerCase());
    });

    assert.ok(match, `at least one record must match ${crop}`);
    assert.ok(match.market, `${crop} record must have real market name`);
    assert.ok(match.modal_price > 0, `${crop} modal_price must be > 0`);
  }
});

test("5. Record processing preserves authentic API fields & applies exact ₹/kg conversion", () => {
  const mockApiRecord = {
    state: "Maharashtra",
    district: "Nashik",
    market: "Pimpalgaon APMC",
    commodity: "Tomato",
    variety: "Local",
    grade: "FAQ",
    arrival_date: "15/09/2026",
    min_price: 2200,
    max_price: 3400,
    modal_price: 2800,
  };

  const processed = processAgmarknetRecord(mockApiRecord, 19.9975, 73.7898);

  // Exact math: ₹/kg = ₹/quintal / 100
  assert.strictEqual(processed.modalPrice, 2800);
  assert.strictEqual(processed.pricePerKg, 28.00);
  assert.strictEqual(processed.minPrice, 2200);
  assert.strictEqual(processed.minPricePerKg, 22.00);
  assert.strictEqual(processed.maxPrice, 3400);
  assert.strictEqual(processed.maxPricePerKg, 34.00);

  // Preserved authentic fields
  assert.strictEqual(processed.state, "Maharashtra");
  assert.strictEqual(processed.district, "Nashik");
  assert.strictEqual(processed.mandi, "Pimpalgaon APMC");
  assert.strictEqual(processed.commodity, "Tomato");
  assert.strictEqual(processed.variety, "Local");
  assert.strictEqual(processed.grade, "FAQ");
  assert.strictEqual(processed.arrivalDate, "15/09/2026");

  // No fake trend percentages
  assert.strictEqual(processed.trend, null);
  assert.strictEqual(processed.changePercent, null);

  // Real distance calculated
  assert.ok(typeof processed.distanceKm === "number", "distanceKm must be calculated");
  assert.ok(processed.distanceKm >= 0, "distanceKm must be non-negative");
});

test("6. Farmer GPS Coordinates rank nearest mandis first across regions", () => {
  const farmerRanchi = { lat: 23.3441, lng: 85.3096 }; // Ranchi, Jharkhand
  const farmerNashik = { lat: 19.9975, lng: 73.7898 }; // Nashik, Maharashtra

  const mandiRecords = [
    { state: "Maharashtra", district: "Nashik", market: "Pimpalgaon APMC", commodity: "Tomato", modal_price: 2500, arrival_date: "15/09/2026" },
    { state: "Jharkhand", district: "Ranchi", market: "Ranchi Mandi", commodity: "Tomato", modal_price: 2600, arrival_date: "15/09/2026" },
    { state: "Punjab", district: "Ludhiana", market: "Ludhiana APMC", commodity: "Tomato", modal_price: 2400, arrival_date: "15/09/2026" },
  ];

  // For Ranchi farmer: Ranchi mandi must be closest
  const forRanchi = mandiRecords
    .map((r) => processAgmarknetRecord(r, farmerRanchi.lat, farmerRanchi.lng))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  assert.strictEqual(forRanchi[0].mandi, "Ranchi Mandi", "Ranchi Mandi must be rank 1 for Ranchi farmer");
  assert.ok(forRanchi[0].distanceKm < 50, "Ranchi Mandi distance should be close to 0 km");

  // For Nashik farmer: Pimpalgaon APMC must be closest
  const forNashik = mandiRecords
    .map((r) => processAgmarknetRecord(r, farmerNashik.lat, farmerNashik.lng))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  assert.strictEqual(forNashik[0].mandi, "Pimpalgaon APMC", "Pimpalgaon APMC must be rank 1 for Nashik farmer");
  assert.ok(forNashik[0].distanceKm < 50, "Pimpalgaon APMC distance should be close to Nashik");
});

test("7. In-Memory 10-Minute Caching avoids redundant data.gov.in requests", async () => {
  MARKET_CACHE.clear();

  const firstCall = await fetchRealAgmarknetRecords({ commodity: "Tomato" });
  assert.strictEqual(firstCall.isCached, false, "first call should be live fetch");

  const secondCall = await fetchRealAgmarknetRecords({ commodity: "Tomato" });
  assert.strictEqual(secondCall.isCached, true, "second call within TTL should be served from cache");
  assert.strictEqual(secondCall.records.length, firstCall.records.length);
});

test("8. Crop with no records returns empty array without synthetic fallback", async () => {
  const result = await getRealMandiRates({ cropQuery: "NonExistentExoticCropXYZ" });
  assert.strictEqual(result, null, "must return null when no real records exist (no fake prices)");

  const analysis = await generateMandiAnalysis({ cropQuery: "NonExistentExoticCropXYZ" });
  assert.strictEqual(analysis.success, false);
  assert.ok(analysis.reply.includes("temporarily unavailable") || analysis.reply.includes("अनुपलब्ध"));
});

test("9. Endpoint GET /api/markets/rates: Missing farmer location returns LOCATION_REQUIRED", async () => {
  const res = await simulateGetRates({});
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.success, false);
  assert.strictEqual(res.data.error, "LOCATION_REQUIRED");
  assert.ok(res.data.message.includes("Farmer GPS coordinates are missing"));
  assert.deepStrictEqual(res.data.rates, []);
});

test("10. Endpoint GET /api/markets/rates: Valid coordinates returns real mandi rates sorted by distance", async () => {
  const res = await simulateGetRates({
    lat: "23.3441",
    lng: "85.3096", // Ranchi farmer
    commodity: "Tomato",
  });

  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.success, true);
  assert.ok(Array.isArray(res.data.rates));
  assert.ok(res.data.rates.length > 0);

  // Check structure of first real rate
  const first = res.data.rates[0];
  assert.ok(first.mandi, "must have real APMC mandi");
  assert.ok(first.state, "must have real state");
  assert.ok(first.commodity, "must have real commodity");
  assert.ok(first.modalPrice > 0, "must have real modalPrice");
  assert.strictEqual(first.pricePerKg, Number((first.modalPrice / 100).toFixed(2)));
  assert.strictEqual(first.trend, null);
  assert.strictEqual(first.changePercent, null);

  // Check sorting by distance
  for (let i = 0; i < res.data.rates.length - 1; i++) {
    const cur = res.data.rates[i];
    const next = res.data.rates[i + 1];
    if (cur.distanceKm != null && next.distanceKm != null) {
      assert.ok(cur.distanceKm <= next.distanceKm, "rates must be sorted by distanceKm ascending");
    }
  }
});

test("11. Endpoint POST /api/ai/mandi: Real market rate integration with AI assistant", async () => {
  const res = await simulateAiMandi({
    crop: "Wheat",
    language: "en",
  });

  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.success, true);
  assert.ok(res.data.reply, "must produce AI reply with real context");
  assert.ok(res.data.modalPrice > 0, "must return real modal price");
  assert.strictEqual(res.data.pricePerKg, Number((res.data.modalPrice / 100).toFixed(2)));
});

test("12. Endpoint POST /api/ai/mandi: Nonexistent crop returns clear unavailable message", async () => {
  const res = await simulateAiMandi({
    crop: "NonExistentCrop123",
    language: "en",
  });

  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.success, false);
  assert.strictEqual(res.data.reply, "Latest mandi data is temporarily unavailable.");
});
