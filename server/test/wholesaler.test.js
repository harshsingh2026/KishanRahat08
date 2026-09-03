/**
 * Wholesaler Dashboard — Geospatial discovery, Reverse Demand RFQ, and
 * Forward Contract (15% escrow) backend integration tests.
 *
 * Uses Node's built-in test runner (`node --test`) and `supertest` against the
 * REAL Express app + REAL MongoDB (MONGODB_URI from .env), mirroring
 * produce.test.js. These are real-database tests.
 *
 * Run:  cd server && node --test test/
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import supertest from "supertest";
import app from "../src/app.js";
import { MONGODB_URI } from "../src/config/env.js";
import { calculateEscrowAdvance, DEFAULT_ESCROW_PERCENT } from "../src/models/Contract.js";
import Listing from "../src/models/Listing.js";

function randomMobile() {
  return `9${String(Math.floor(100000000 + Math.random() * 899999999))}`;
}

async function registerAgent(mobile, role) {
  const res = await request.post("/api/auth/register").send({
    name: "Test User",
    mobile,
    role,
    password: "secret123",
    ...(role === "wholesaler" ? { businessName: "BuyCo" } : {}),
  });
  assert.equal(res.status, 201, "register should succeed");
  return { token: res.body.token, user: res.body.user };
}

let request;
let wsToken;
let wsId;
let farmerId;

const CENTER = [81.82, 21.24]; // Raipur-ish [lng, lat]

before(async () => {
  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI is not set. Cannot run real DB tests.");
  }
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  request = supertest(app);

  const ws = await registerAgent(randomMobile(), "wholesaler");
  wsToken = ws.token;
  wsId = ws.user.id;

  const farmer = await registerAgent(randomMobile(), "farmer");
  farmerId = farmer.user.id;

  // Seed a Listing geospatially near the center for discovery tests.
  await Listing.create({
    sellerId: farmerId,
    type: "crop",
    location: { type: "Point", coordinates: CENTER },
    locationLabel: "Raipur Centre",
    cropName: "Wheat",
    variety: "HD-2967",
    quantity: 60,
    unit: "quintal",
    price: 2350,
    qualityGrade: "A",
    status: "available",
  });
});

after(async () => {
  await mongoose.disconnect();
});

test("Escrow advance calculation is 15% of contract value", () => {
  assert.equal(DEFAULT_ESCROW_PERCENT, 15);
  assert.equal(calculateEscrowAdvance(100000, 15), 15000);
  assert.equal(calculateEscrowAdvance(120000, 15), 18000);
  // 15% of 999999 = 149999.85 -> ceil to 150000 (no rounding to fewer paise)
  assert.equal(calculateEscrowAdvance(999999, 15), 150000);
});

test("A. Geospatial listing search requires lng/lat", async () => {
  const res = await request
    .get("/api/listings/search")
    .set("Authorization", `Bearer ${wsToken}`);
  assert.equal(res.status, 400);
});

test("B. Geospatial listing search finds nearby seeded listing", async () => {
  const res = await request
    .get(`/api/listings/search?lng=${CENTER[0]}&lat=${CENTER[1]}&radiusKm=50&grade=A`)
    .set("Authorization", `Bearer ${wsToken}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(res.body.count >= 1);
  assert.ok(
    res.body.listings.some((l) => l.cropName === "Wheat"),
    "should find the seeded Wheat listing"
  );
});

test("C. Grade filter narrows results", async () => {
  // Seed a Grade B listing slightly outside grade A search.
  await Listing.create({
    sellerId: farmerId,
    type: "crop",
    location: { type: "Point", coordinates: CENTER },
    locationLabel: "Raipur B",
    cropName: "Rice",
    quantity: 40,
    unit: "quintal",
    price: 2800,
    qualityGrade: "B",
    status: "available",
  });

  const gradeA = await request
    .get(`/api/listings/search?lng=${CENTER[0]}&lat=${CENTER[1]}&radiusKm=50&grade=A`)
    .set("Authorization", `Bearer ${wsToken}`);
  assert.ok(gradeA.body.listings.every((l) => l.qualityGrade === "A"));

  const bothGrades = await request
    .get(`/api/listings/search?lng=${CENTER[0]}&lat=${CENTER[1]}&radiusKm=50&grade=A&grade=B`)
    .set("Authorization", `Bearer ${wsToken}`);
  assert.ok(
    bothGrades.body.listings.some((l) => l.qualityGrade === "B"),
    "should include the Grade B listing when B is in filter set"
  );
});

test("D. Quantity slab filter works", async () => {
  // minQty=50, maxQty=100 => 10–50 slab excluded, 50–100 slab included.
  const res = await request
    .get(`/api/listings/search?lng=${CENTER[0]}&lat=${CENTER[1]}&radiusKm=50&minQty=50&maxQty=100`)
    .set("Authorization", `Bearer ${wsToken}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.listings.every((l) => l.quantity >= 50 && l.quantity <= 100));
});

test("E. Unauthenticated listing search is rejected", async () => {
  const res = await request.get(`/api/listings/search?lng=${CENTER[0]}&lat=${CENTER[1]}`);
  assert.equal(res.status, 401);
});

test("F. Wholesaler broadcasts a Reverse Demand RFQ", async () => {
  const res = await request
    .post("/api/rfqs")
    .set("Authorization", `Bearer ${wsToken}`)
    .send({
      cropName: "Wheat",
      quantitySlab: "s_50_100",
      targetQuantity: 80,
      unit: "quintal",
      qualityGrades: ["A", "premium"],
      maxPricePerUnit: 2400,
      radiusKm: 60,
      location: CENTER,
      locationLabel: "Raipur",
      description: "Needed by next month",
    });
  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.rfq.cropName, "Wheat");
  assert.ok(res.body.rfq.rfqNumber, "RFQ should have a generated number");
  assert.equal(res.body.rfq.status, "open");
});

test("G. Wholesaler lists own RFQs", async () => {
  const res = await request
    .get("/api/rfqs")
    .set("Authorization", `Bearer ${wsToken}`);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.rfqs));
  assert.ok(res.body.rfqs.some((r) => r.cropName === "Wheat"));
});

test("H. Invalid RFQ is rejected", async () => {
  const res = await request
    .post("/api/rfqs")
    .set("Authorization", `Bearer ${wsToken}`)
    .send({ cropName: "", quantitySlab: "nope", targetQuantity: -1, maxPricePerUnit: 0, location: "x" });
  assert.equal(res.status, 400);
});

test("I. RFQ slabs endpoint returns slab ranges", async () => {
  const res = await request
    .get("/api/rfqs/slabs")
    .set("Authorization", `Bearer ${wsToken}`);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.slabs));
  assert.ok(res.body.slabs.length >= 4);
});

test("J. Contract preview computes 15% escrow advance", async () => {
  const res = await request
    .get("/api/contracts/preview?value=100000&escrowPercent=15")
    .set("Authorization", `Bearer ${wsToken}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.escrowAdvance, 15000);
  assert.equal(res.body.escrowPercent, 15);
});

test("K. Wholesaler creates a Forward Contract with escrow advance", async () => {
  const res = await request
    .post("/api/contracts")
    .set("Authorization", `Bearer ${wsToken}`)
    .send({
      sellerId: farmerId,
      cropName: "Wheat",
      variety: "HD-2967",
      quantity: 100,
      unit: "quintal",
      unitPrice: 2400,
      qualityGrade: "A",
      escrowPercent: 15,
      expectedDeliveryStart: "2026-10-01",
      expectedDeliveryEnd: "2026-10-15",
      notes: "Grade A wheat for Diwali supply",
    });
  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.ok(res.body.contract.contractNumber, "contract should have a number");
  // contractValue = 100 * 2400 = 240000; 15% = 36000
  assert.equal(res.body.contract.contractValue, 240000);
  assert.equal(res.body.contract.escrowAdvance, 36000);
  assert.equal(res.body.contract.status, "draft");
});

test("L. Wholesaler advances contract to escrow_paid", async () => {
  const created = await request
    .post("/api/contracts")
    .set("Authorization", `Bearer ${wsToken}`)
    .send({
      sellerId: farmerId,
      cropName: "Rice",
      quantity: 50,
      unit: "quintal",
      unitPrice: 3000,
      qualityGrade: "B",
      escrowPercent: 15,
      expectedDeliveryStart: "2026-11-01",
      expectedDeliveryEnd: "2026-11-10",
    });
  assert.equal(created.status, 201);
  const contractId = created.body.contract.id;

  const res = await request
    .patch(`/api/contracts/${contractId}/status`)
    .set("Authorization", `Bearer ${wsToken}`)
    .send({ status: "escrow_paid", gatewayTransactionId: "txn_demo_001" });
  assert.equal(res.status, 200);
  assert.equal(res.body.contract.status, "escrow_paid");
  assert.equal(res.body.contract.payment.advanceStatus, "escrow_held");
  assert.ok(res.body.contract.payment.paidAt);
});

test("M. Contract list returns contract", async () => {
  const res = await request
    .get("/api/contracts")
    .set("Authorization", `Bearer ${wsToken}`);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.contracts));
  assert.ok(res.body.contracts.length >= 1);
});

test("N. Farmer cannot access wholesaler RFQ endpoints", async () => {
  const farmer = await registerAgent(randomMobile(), "farmer");
  const res = await request
    .get("/api/rfqs")
    .set("Authorization", `Bearer ${farmer.token}`);
  assert.equal(res.status, 403);
});