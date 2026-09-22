import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import jwt from "jsonwebtoken";
import marketsRouter from "./src/routes/markets.js";
import authRouter from "./src/routes/auth.js";
import { createDevUser, findDevUserByMobile } from "./src/models/DevUserStore.js";
import { JWT_SECRET } from "./src/config/env.js";

const signToken = (user, activeRole = "farmer") => {
  const id = user._id ? user._id.toString() : (user.id || String(user._id));
  return jwt.sign(
    { sub: id, role: activeRole, roles: user.roles || [activeRole] },
    JWT_SECRET || "dev-secret-key-123",
    { expiresIn: "7d" }
  );
};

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

async function simulatePatchProfile(token, body = {}) {
  return new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    app.use("/api/auth", authRouter);

    const server = app.listen(0, async () => {
      const port = server.address().port;
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/auth/profile`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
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

async function simulateGetMe(token) {
  return new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    app.use("/api/auth", authRouter);

    const server = app.listen(0, async () => {
      const port = server.address().port;
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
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

test("LOCATION CHAIN PROOF: Location A (Nashik) vs Location B (Ranchi) Mandi Selection", async () => {
  // ─── LOCATION A: Nashik, Maharashtra ─────────────────────────────
  const locA = { lat: 19.9975, lng: 73.7898, name: "Nashik, Maharashtra" };
  const resA = await simulateGetRates({
    lat: String(locA.lat),
    lng: String(locA.lng),
    commodity: "Onion",
  });

  assert.strictEqual(resA.status, 200);
  assert.strictEqual(resA.data.success, true);
  assert.ok(resA.data.rates.length > 0, "Location A must have Onion mandi rates");

  const nearestMandiA = resA.data.rates[0];
  console.log(`[Location A: ${locA.name}] Nearest Mandi:`, nearestMandiA.mandi, `(${nearestMandiA.state})`, `Price: ₹${nearestMandiA.modalPrice}/qtl (₹${nearestMandiA.pricePerKg}/kg)`, `Distance: ~${nearestMandiA.distanceKm} km`);

  // ─── LOCATION B: Ranchi, Jharkhand ───────────────────────────────
  const locB = { lat: 23.3441, lng: 85.3096, name: "Ranchi, Jharkhand" };
  const resB = await simulateGetRates({
    lat: String(locB.lat),
    lng: String(locB.lng),
    commodity: "Onion",
  });

  assert.strictEqual(resB.status, 200);
  assert.strictEqual(resB.data.success, true);
  assert.ok(resB.data.rates.length > 0, "Location B must have Onion mandi rates");

  const nearestMandiB = resB.data.rates[0];
  console.log(`[Location B: ${locB.name}] Nearest Mandi:`, nearestMandiB.mandi, `(${nearestMandiB.state})`, `Price: ₹${nearestMandiB.modalPrice}/qtl (₹${nearestMandiB.pricePerKg}/kg)`, `Distance: ~${nearestMandiB.distanceKm} km`);

  // Verify that the nearest mandi ranking changed to match Location B
  assert.notStrictEqual(
    nearestMandiA.distanceKm,
    nearestMandiB.distanceKm,
    "Calculated distance must reflect the changed coordinates"
  );
  assert.strictEqual(
    resB.data.farmerLocation.latitude,
    locB.lat,
    "Backend must use Location B latitude"
  );
  assert.strictEqual(
    resB.data.farmerLocation.longitude,
    locB.lng,
    "Backend must use Location B longitude"
  );
});

test("LOCATION UPDATE END-TO-END FLOW: Profile update -> Me -> Mandi Rates", async () => {
  // 1. Create a farmer account at initial Location A (Ranchi)
  const testMobile = "9876500001";
  const user = createDevUser({
    name: "Rajesh Kumar",
    mobile: testMobile,
    password: "password123",
    roles: ["farmer"],
    primaryRole: "farmer",
    location: "Ranchi, Jharkhand",
    coordinates: { type: "Point", coordinates: [85.3096, 23.3441] },
    _forceOverwrite: true,
  });
  const token = signToken(user, "farmer");

  // Verify initial state via /api/auth/me
  const initialMe = await simulateGetMe(token);
  assert.strictEqual(initialMe.data.user.latitude, 23.3441);
  assert.strictEqual(initialMe.data.user.longitude, 85.3096);

  // 2. Farmer changes location to Location B (Karnal, Haryana: 29.6857, 76.9905)
  const newLocation = {
    location: "Karnal, Haryana",
    latitude: 29.6857,
    longitude: 76.9905,
  };
  const patchRes = await simulatePatchProfile(token, newLocation);
  assert.strictEqual(patchRes.status, 200);
  assert.strictEqual(patchRes.data.success, true);
  assert.strictEqual(patchRes.data.user.latitude, 29.6857);
  assert.strictEqual(patchRes.data.user.longitude, 76.9905);
  assert.strictEqual(patchRes.data.user.location, "Karnal, Haryana");

  // 3. Verify that /api/auth/me (page refresh / login) reflects the new coordinates
  const updatedMe = await simulateGetMe(token);
  assert.strictEqual(updatedMe.data.user.latitude, 29.6857);
  assert.strictEqual(updatedMe.data.user.longitude, 76.9905);

  // 4. Query mandi prices using the new coordinates
  const ratesRes = await simulateGetRates({
    lat: String(updatedMe.data.user.latitude),
    lng: String(updatedMe.data.user.longitude),
    commodity: "Wheat",
  });
  assert.strictEqual(ratesRes.status, 200);
  assert.strictEqual(ratesRes.data.success, true);
  assert.ok(ratesRes.data.rates.length > 0);

  const topMandi = ratesRes.data.rates[0];
  console.log(`[After Location Change to Karnal] Nearest Wheat Mandi:`, topMandi.mandi, `(${topMandi.state})`, `Price: ₹${topMandi.modalPrice}/qtl (₹${topMandi.pricePerKg}/kg)`, `Distance: ~${topMandi.distanceKm} km`);
  assert.ok(topMandi.distanceKm != null);
  assert.strictEqual(ratesRes.data.farmerLocation.latitude, 29.6857);
  assert.strictEqual(ratesRes.data.farmerLocation.longitude, 76.9905);
});

test("Missing farmer coordinates returns LOCATION_REQUIRED without fallback mock data", async () => {
  const res = await simulateGetRates({ commodity: "Tomato" });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.success, false);
  assert.strictEqual(res.data.error, "LOCATION_REQUIRED");
  assert.deepStrictEqual(res.data.rates, []);
});

test("Crop with no matching records returns 'No latest mandi data available for this location.'", async () => {
  const res = await simulateGetRates({
    lat: "23.3441",
    lng: "85.3096",
    commodity: "CompletelyUnknownCrop9999",
  });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.success, true);
  assert.strictEqual(res.data.total, 0);
  assert.deepStrictEqual(res.data.rates, []);
  assert.strictEqual(res.data.message, "No latest mandi data available for this location.");
});
