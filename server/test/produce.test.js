/**
 * Step 6 — Farmer Produce Backend integration tests.
 *
 * Uses Node's built-in test runner (`node --test`) and `supertest` against the
 * REAL Express app + REAL MongoDB (MONGODB_URI from .env).
 *
 * IMPORTANT: These are real database tests. They connect to MongoDB and only
 * pass if the database is reachable. If MongoDB Atlas is unreachable (e.g. IP
 * not whitelisted / no network), these tests FAIL with a connection error and
 * report the limitation — we never simulate a fake success.
 *
 * Run:  cd server && node --test test/
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import supertest from "supertest";
import app from "../src/app.js";
import { MONGODB_URI } from "../src/config/env.js";

function randomMobile() {
  // 10-digit mobile that does not collide across runs.
  return `9${String(Math.floor(100000000 + Math.random() * 899999999))}`;
}

async function registerAgent(mobile, role) {
  const res = await request.post("/api/auth/register").send({
    name: "Test User",
    mobile,
    role,
    password: "secret123",
    ...(role === "wholesaler" ? { businessName: "BuyCo" } : {}),
    ...(role === "logistics" ? { vehicleNumber: "MH12" } : {}),
  });
  assert.equal(res.status, 201, "register should succeed");
  return res.body.token;
}

let request;
let farmerAToken;
let farmerBToken;
let buyerToken;

before(async () => {
  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI is not set. Cannot run real DB tests.");
  }
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  request = supertest(app);

  farmerAToken = await registerAgent(randomMobile(), "farmer");
  farmerBToken = await registerAgent(randomMobile(), "farmer");
  buyerToken = await registerAgent(randomMobile(), "wholesaler");
});

after(async () => {
  await mongoose.disconnect();
});

const validListing = {
  cropName: "Wheat",
  variety: "HD-2967",
  quantity: 25,
  unit: "quintal",
  expectedPrice: 2250,
  qualityGrade: "A",
  harvestDate: "2026-04-01",
  location: "Punjab",
};

test("A. Farmer creates produce", async () => {
  const res = await request
    .post("/api/farmer/produce")
    .set("Authorization", `Bearer ${farmerAToken}`)
    .send(validListing);

  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.produce.cropName, "Wheat");
  assert.equal(res.body.produce.quantity, 25);
  assert.ok(res.body.produce.farmerId, "farmerId should be present");
  assert.equal(res.body.produce.status, "available");
});

test("B. Farmer retrieves own produce", async () => {
  // farmer A already created one listing above.
  const res = await request
    .get("/api/farmer/produce")
    .set("Authorization", `Bearer ${farmerAToken}`);

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(Array.isArray(res.body.produce));
  assert.ok(res.body.produce.length >= 1);
  assert.ok(res.body.produce.every((p) => p.cropName));
});

test("C. Two farmers cannot see each other's produce", async () => {
  const aView = await request
    .get("/api/farmer/produce")
    .set("Authorization", `Bearer ${farmerAToken}`);
  const bView = await request
    .get("/api/farmer/produce")
    .set("Authorization", `Bearer ${farmerBToken}`);

  const aIds = new Set(aView.body.produce.map((p) => String(p.id || p._id)));
  // farmer B has created nothing, so must be empty.
  assert.equal(bView.body.produce.length, 0);

  // farmer B's (empty) list never overlaps farmer A's listings.
  for (const p of bView.body.produce) {
    assert.ok(!aIds.has(String(p.id || p._id)));
  }
});

test("D. Buyer cannot create farmer produce", async () => {
  const res = await request
    .post("/api/farmer/produce")
    .set("Authorization", `Bearer ${buyerToken}`)
    .send(validListing);
  assert.equal(res.status, 403);
});

test("E. Unauthenticated request is rejected", async () => {
  const postRes = await request.post("/api/farmer/produce").send(validListing);
  const getRes = await request.get("/api/farmer/produce");
  assert.equal(postRes.status, 401);
  assert.equal(getRes.status, 401);
});

test("F. Invalid data is rejected", async () => {
  const auth = { Authorization: `Bearer ${farmerAToken}` };

  const missingCrop = await request
    .post("/api/farmer/produce")
    .set(auth)
    .send({ ...validListing, cropName: "" });
  assert.equal(missingCrop.status, 400);

  const badQty = await request
    .post("/api/farmer/produce")
    .set(auth)
    .send({ ...validListing, quantity: 0 });
  assert.equal(badQty.status, 400);

  const badPrice = await request
    .post("/api/farmer/produce")
    .set(auth)
    .send({ ...validListing, expectedPrice: -5 });
  assert.equal(badPrice.status, 400);

  const badUnit = await request
    .post("/api/farmer/produce")
    .set(auth)
    .send({ ...validListing, unit: "bananas" });
  assert.equal(badUnit.status, 400);
});

test("G. farmerId spoofing attempt is ignored", async () => {
  const res = await request
    .post("/api/farmer/produce")
    .set("Authorization", `Bearer ${farmerAToken}`)
    .send({ ...validListing, farmerId: "507f1f77bcf86cd799439011" });

  assert.equal(res.status, 201);
  // The created record's farmerId must be the authenticated farmer's id,
  // never the spoofed value from the body.
  const me = await request
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${farmerAToken}`);
  const authFarmerId = me.body.user.id;
  assert.equal(res.body.produce.farmerId.toString(), authFarmerId);
});
