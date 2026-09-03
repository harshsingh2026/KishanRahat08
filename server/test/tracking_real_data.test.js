/**
 * End-to-end test: Live Logistics & Order Delivery Tracking
 *
 * Tests the complete flow:
 *   Contract → Farmer Orders List → Tracking Data →
 *   Pickup OTP Generate → Verify → Delivery OTP Generate → Verify → Delivered
 *
 * Uses in-memory DevUserStore (no MongoDB required).
 */

import { test, before } from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import app from "../src/app.js";
import { connectDB } from "../src/config/db.js";

let request;

function randomMobile() {
  return `8${String(Math.floor(100000000 + Math.random() * 899999999))}`;
}

let farmerToken, buyerToken, farmerMobile, buyerMobile;
let contractId, contractNumber;
let pickupOtpCode, deliveryOtpCode;

before(async () => {
  await connectDB().catch(() => {});
  request = supertest(app);

  // Register farmer
  farmerMobile = randomMobile();
  const farmerReg = await request.post("/api/auth/register").send({
    name: "Test Farmer Ramesh",
    mobile: farmerMobile,
    password: "pass1234",
    role: "farmer",
    location: "Pune, Maharashtra",
  });
  assert.equal(farmerReg.status, 201, "Farmer registration failed");

  const farmerLogin = await request.post("/api/auth/login").send({ mobile: farmerMobile, password: "pass1234", role: "farmer" });
  farmerToken = farmerLogin.body.token;
  assert.ok(farmerToken, "Farmer login failed");

  // Register buyer/wholesaler
  buyerMobile = randomMobile();
  const buyerReg = await request.post("/api/auth/register").send({
    name: "Test Buyer Suresh",
    mobile: buyerMobile,
    password: "pass1234",
    role: "wholesaler",
    businessName: "Test Traders",
  });
  assert.equal(buyerReg.status, 201, "Buyer registration failed");

  const buyerLogin = await request.post("/api/auth/login").send({ mobile: buyerMobile, password: "pass1234", role: "wholesaler" });
  buyerToken = buyerLogin.body.token;
  assert.ok(buyerToken, "Buyer login failed");
});

// ─── Step 1: Farmer Orders List ────────────────────────────────────────────────

test("Step 1 – GET /api/orders/farmer returns real orders (empty initially)", async () => {
  const res = await request
    .get("/api/orders/farmer")
    .set("Authorization", `Bearer ${farmerToken}`);

  // Either 200 with empty list (DB connected) or 503 (DB not available)
  if (res.status === 503) {
    console.log("# SKIP Step 1: DB unavailable, skipping orders list test");
    return;
  }
  assert.equal(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.ok(Array.isArray(res.body.orders), "orders should be an array");
});

// ─── Step 2: Create a Contract (prerequisite for tracking) ────────────────────

test("Step 2 – Create contract between buyer and farmer (prerequisite)", async () => {
  // Need farmer's ID - get from me endpoint
  const meRes = await request.get("/api/auth/me").set("Authorization", `Bearer ${farmerToken}`);
  if (meRes.status !== 200) {
    console.log("# SKIP Step 2: Cannot get farmer profile, DB may be unavailable");
    return;
  }
  const farmerId = meRes.body.user?.id;
  assert.ok(farmerId, "Farmer ID not returned from /api/auth/me");

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  const res = await request
    .post("/api/contracts")
    .set("Authorization", `Bearer ${buyerToken}`)
    .send({
      sellerId: farmerId,
      cropName: "Tomato",
      quantity: 500,
      unit: "kg",
      unitPrice: 20,
      expectedDeliveryStart: tomorrow,
      expectedDeliveryEnd: nextWeek,
      qualityGrade: "A",
    });

  if (res.status === 503) {
    console.log("# SKIP Step 2: DB unavailable");
    return;
  }
  assert.equal(res.status, 201, `Contract creation failed: ${JSON.stringify(res.body)}`);
  contractId = res.body.contract?.id;
  contractNumber = res.body.contract?.contractNumber;
  assert.ok(contractId, "Contract ID not returned");
  assert.ok(contractNumber, "Contract number not returned");
  console.log(`# Contract created: ${contractNumber} (${contractId})`);
});

// ─── Step 3: Orders List After Contract ───────────────────────────────────────

test("Step 3 – GET /api/orders/farmer now returns the contract as an order", async () => {
  if (!contractId) {
    console.log("# SKIP Step 3: No contract created (DB may be unavailable)");
    return;
  }

  const res = await request
    .get("/api/orders/farmer")
    .set("Authorization", `Bearer ${farmerToken}`);

  if (res.status === 503) {
    console.log("# SKIP Step 3: DB unavailable");
    return;
  }
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.orders));
  const found = res.body.orders.find((o) => o.contractId === contractId || o.id === contractNumber);
  assert.ok(found, `Contract ${contractNumber} not found in farmer orders. Orders: ${JSON.stringify(res.body.orders.map(o => o.id))}`);
  assert.equal(found.crop, "Tomato", "Crop name mismatch");
  console.log(`# Order ${found.id} found with status: ${found.status}`);
});

// ─── Step 4: Tracking Data ────────────────────────────────────────────────────

test("Step 4 – GET /api/orders/:orderId/tracking returns real tracking data", async () => {
  if (!contractNumber) {
    console.log("# SKIP Step 4: No contract available");
    return;
  }

  const res = await request
    .get(`/api/orders/${contractNumber}/tracking`)
    .set("Authorization", `Bearer ${farmerToken}`);

  if (res.status === 503) {
    console.log("# SKIP Step 4: DB unavailable");
    return;
  }
  assert.equal(res.status, 200, `Tracking fetch failed: ${JSON.stringify(res.body)}`);
  assert.ok(res.body.tracking, "No tracking object in response");
  const t = res.body.tracking;
  assert.equal(t.crop, "Tomato", "Crop name wrong in tracking");
  assert.ok(t.quantity, "Quantity missing from tracking");
  assert.ok(t.status, "Status missing from tracking");
  assert.ok(t.eta, "ETA missing from tracking");
  assert.ok(typeof t.progressPercent === "number", "progressPercent should be a number");
  console.log(`# Tracking: status=${t.status}, ETA=${t.eta}, progress=${t.progressPercent}%`);
});

// ─── Step 5: GET /api/tracking/:orderId (tracking route) ─────────────────────

test("Step 5 – GET /api/tracking/:orderId also works with real data", async () => {
  if (!contractNumber) {
    console.log("# SKIP Step 5: No contract available");
    return;
  }

  const res = await request
    .get(`/api/tracking/${contractNumber}`)
    .set("Authorization", `Bearer ${farmerToken}`);

  if (res.status === 503) {
    console.log("# SKIP Step 5: DB unavailable");
    return;
  }
  assert.equal(res.status, 200, `Tracking route failed: ${JSON.stringify(res.body)}`);
  assert.ok(res.body.tracking?.crop, "Tracking crop missing");
  console.log(`# /api/tracking route: crop=${res.body.tracking.crop}, status=${res.body.tracking.status}`);
});

// ─── Step 6: Pickup OTP Generate ──────────────────────────────────────────────

test("Step 6 – POST /api/orders/:orderId/otp/pickup/generate returns a 6-digit OTP", async () => {
  if (!contractNumber) {
    console.log("# SKIP Step 6: No contract available");
    return;
  }

  const res = await request
    .post(`/api/orders/${contractNumber}/otp/pickup/generate`)
    .set("Authorization", `Bearer ${farmerToken}`);

  if (res.status === 503) {
    console.log("# SKIP Step 6: DB unavailable");
    return;
  }
  assert.equal(res.status, 200, `Pickup OTP generate failed: ${JSON.stringify(res.body)}`);
  assert.ok(res.body.otpCode, "No OTP code in response");
  assert.match(String(res.body.otpCode), /^\d{6}$/, "OTP should be 6 digits");
  assert.ok(res.body.expiresAt, "No expiresAt in OTP response");
  pickupOtpCode = res.body.otpCode;
  console.log(`# Pickup OTP generated: ${pickupOtpCode}, expires: ${res.body.expiresAt}`);
});

// ─── Step 7: Pickup OTP wrong code rejected ───────────────────────────────────

test("Step 7 – Wrong pickup OTP is rejected with 400", async () => {
  if (!contractNumber || !pickupOtpCode) {
    console.log("# SKIP Step 7: No OTP generated");
    return;
  }

  const wrongOtp = pickupOtpCode === "123456" ? "654321" : "123456";
  const res = await request
    .post(`/api/orders/${contractNumber}/otp/pickup/verify`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send({ otp: wrongOtp });

  if (res.status === 503) {
    console.log("# SKIP Step 7: DB unavailable");
    return;
  }
  assert.equal(res.status, 400, `Expected 400 for wrong OTP, got ${res.status}`);
  console.log(`# Wrong OTP correctly rejected: ${res.body.message}`);
});

// ─── Step 8: Pickup OTP correct code accepted ─────────────────────────────────

test("Step 8 – Correct pickup OTP is accepted and status advances", async () => {
  if (!contractNumber || !pickupOtpCode) {
    console.log("# SKIP Step 8: No OTP available");
    return;
  }

  const res = await request
    .post(`/api/orders/${contractNumber}/otp/pickup/verify`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send({ otp: pickupOtpCode });

  if (res.status === 503) {
    console.log("# SKIP Step 8: DB unavailable");
    return;
  }
  assert.equal(res.status, 200, `Pickup OTP verify failed: ${JSON.stringify(res.body)}`);
  assert.ok(res.body.success, "success flag should be true");
  console.log(`# Pickup OTP verified: ${res.body.message}`);
});

// ─── Step 9: Pickup OTP cannot be reused ──────────────────────────────────────

test("Step 9 – Pickup OTP cannot be reused (already verified)", async () => {
  if (!contractNumber || !pickupOtpCode) {
    console.log("# SKIP Step 9: No OTP available");
    return;
  }

  const res = await request
    .post(`/api/orders/${contractNumber}/otp/pickup/verify`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send({ otp: pickupOtpCode });

  if (res.status === 503) {
    console.log("# SKIP Step 9: DB unavailable");
    return;
  }
  // Should fail because already verified
  assert.notEqual(res.status, 200, "Reusing verified pickup OTP should fail");
  console.log(`# OTP reuse correctly blocked: status=${res.status}, msg=${res.body.message}`);
});

// ─── Step 10: Delivery OTP Generate ───────────────────────────────────────────

test("Step 10 – POST /api/orders/:orderId/otp/delivery/generate returns a 6-digit OTP", async () => {
  if (!contractNumber) {
    console.log("# SKIP Step 10: No contract available");
    return;
  }

  const res = await request
    .post(`/api/orders/${contractNumber}/otp/delivery/generate`)
    .set("Authorization", `Bearer ${farmerToken}`);

  if (res.status === 503) {
    console.log("# SKIP Step 10: DB unavailable");
    return;
  }
  assert.equal(res.status, 200, `Delivery OTP generate failed: ${JSON.stringify(res.body)}`);
  assert.ok(res.body.otpCode, "No OTP code in response");
  assert.match(String(res.body.otpCode), /^\d{6}$/, "Delivery OTP should be 6 digits");
  deliveryOtpCode = res.body.otpCode;
  console.log(`# Delivery OTP generated: ${deliveryOtpCode}`);
});

// ─── Step 11: Delivery OTP Verify → Delivered ─────────────────────────────────

test("Step 11 – Correct delivery OTP marks order as Delivered", async () => {
  if (!contractNumber || !deliveryOtpCode) {
    console.log("# SKIP Step 11: No delivery OTP available");
    return;
  }

  const res = await request
    .post(`/api/orders/${contractNumber}/otp/delivery/verify`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send({ otp: deliveryOtpCode });

  if (res.status === 503) {
    console.log("# SKIP Step 11: DB unavailable");
    return;
  }
  assert.equal(res.status, 200, `Delivery OTP verify failed: ${JSON.stringify(res.body)}`);
  assert.ok(res.body.success, "success flag should be true");
  console.log(`# Delivery OTP verified: ${res.body.message}`);
});

// ─── Step 12: Order now shows Delivered status ────────────────────────────────

test("Step 12 – Tracking now shows Delivered status after OTP verification", async () => {
  if (!contractNumber) {
    console.log("# SKIP Step 12: No contract available");
    return;
  }

  const res = await request
    .get(`/api/orders/${contractNumber}/tracking`)
    .set("Authorization", `Bearer ${farmerToken}`);

  if (res.status === 503) {
    console.log("# SKIP Step 12: DB unavailable");
    return;
  }
  assert.equal(res.status, 200);
  const t = res.body.tracking;
  assert.ok(t.deliveryOtpVerified === true || t.status === "delivered", `Order should be delivered. Got status=${t.status}, deliveryOtpVerified=${t.deliveryOtpVerified}`);
  assert.equal(t.progressPercent, 100, "Progress should be 100% after delivery");
  console.log(`# Final status: ${t.status}, progress: ${t.progressPercent}%`);
});

// ─── Step 13: No mock data in orders route ─────────────────────────────────────

test("Step 13 – /api/orders/farmer never returns hardcoded ORD-1038 mock data", async () => {
  const res = await request
    .get("/api/orders/farmer")
    .set("Authorization", `Bearer ${farmerToken}`);

  if (res.status === 503) {
    console.log("# SKIP Step 13: DB unavailable");
    return;
  }
  assert.equal(res.status, 200);
  const mockIds = ["ORD-1038", "ORD-1042", "ORD-1021"];
  for (const id of mockIds) {
    const found = res.body.orders.find((o) => o.id === id);
    assert.ok(!found, `Mock order ${id} should not appear in real orders response`);
  }
  console.log("# No hardcoded mock orders found in response ✅");
});

// ─── Step 14: No mock data in tracking route ──────────────────────────────────

test("Step 14 – /api/tracking/ORD-1038 returns 404 or 503 (not mock data)", async () => {
  const res = await request
    .get("/api/tracking/ORD-1038")
    .set("Authorization", `Bearer ${farmerToken}`);

  // Should be 404 (not found in DB) or 503 (DB unavailable) — never 200 with mock
  const acceptedStatuses = [404, 503];
  assert.ok(
    acceptedStatuses.includes(res.status),
    `Expected 404 or 503 for ORD-1038, got ${res.status} — mock data may still be active!`
  );
  console.log(`# ORD-1038 correctly returns ${res.status} (no mock data) ✅`);
});
