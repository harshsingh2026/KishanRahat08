import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import supertest from "supertest";
import app from "../src/app.js";
import { MONGODB_URI } from "../src/config/env.js";
import User from "../src/models/User.js";
import Rfq from "../src/models/Rfq.js";
import RfqOffer from "../src/models/RfqOffer.js";

import { connectDB } from "../src/config/db.js";

let request;
let wholesalerToken;
let wholesalerId;
let farmerToken;
let farmerId;
let createdRfqId;
let createdOfferId;

const PUNE_COORDS = [73.8567, 18.5204]; // [lng, lat]
const NASHIK_COORDS = [73.7898, 19.9975];

function randomMobile() {
  return `9${String(Math.floor(100000000 + Math.random() * 899999999))}`;
}

async function registerAndLogin(name, role, mobile, coords, extra = {}) {
  // 1. Register
  const regRes = await request.post("/api/auth/register").send({
    name,
    mobile,
    role,
    password: "password123",
    location: "Maharashtra, India",
    latitude: coords ? coords[1] : undefined,
    longitude: coords ? coords[0] : undefined,
    ...extra,
  });
  assert.equal(regRes.status, 201, `Registration should succeed: ${JSON.stringify(regRes.body)}`);

  // 2. Login
  const loginRes = await request.post("/api/auth/login").send({
    mobile,
    password: "password123",
  });
  assert.equal(loginRes.status, 200, `Login should succeed: ${JSON.stringify(loginRes.body)}`);
  assert.ok(loginRes.body.token, "Login must return JWT token");
  return { token: loginRes.body.token, user: loginRes.body.user };
}

before(async () => {
  await connectDB();
  request = supertest(app);

  // Setup Wholesaler
  const ws = await registerAndLogin("Kishan Wholesaler", "wholesaler", randomMobile(), PUNE_COORDS, {
    businessName: "Kishan Wholesalers Ltd",
  });
  wholesalerToken = ws.token;
  wholesalerId = ws.user.id;

  // Setup Farmer
  const farmer = await registerAndLogin("Suresh Kisan", "farmer", randomMobile(), PUNE_COORDS);
  farmerToken = farmer.token;
  farmerId = farmer.user.id;
});

after(async () => {
  if (createdOfferId) {
    await RfqOffer.findByIdAndDelete(createdOfferId).catch(() => {});
  }
  if (createdRfqId) {
    await Rfq.findByIdAndDelete(createdRfqId).catch(() => {});
  }
});

// Step 1 & 2: Wholesaler creates an OPEN RFQ
test("Step 1-3: Wholesaler creates an OPEN RFQ and it is saved in MongoDB", async () => {
  const res = await request
    .post("/api/rfqs")
    .set("Authorization", `Bearer ${wholesalerToken}`)
    .send({
      cropName: "Soybean",
      variety: "JS-335",
      quantitySlab: "s_50_100",
      targetQuantity: 75,
      unit: "quintal",
      qualityGrades: ["A", "premium"],
      maxPricePerUnit: 4800,
      radiusKm: 150,
      location: PUNE_COORDS,
      locationLabel: "Pune Market Yard",
      requiredDate: new Date(Date.now() + 15 * 86400000).toISOString(),
      description: "Require clean, dry yellow soybean for export.",
    });

  assert.equal(res.status, 201, `RFQ creation must succeed: ${JSON.stringify(res.body)}`);
  assert.equal(res.body.success, true);
  assert.ok(res.body.rfq.id || res.body.rfq._id);
  createdRfqId = res.body.rfq.id || res.body.rfq._id;

  // Step 3: Verify in MongoDB directly
  const dbRfq = await Rfq.findById(createdRfqId);
  assert.ok(dbRfq, "RFQ must exist in MongoDB");
  assert.equal(dbRfq.cropName, "Soybean");
  assert.equal(dbRfq.status, "open");
  assert.equal(dbRfq.targetQuantity, 75);
  assert.equal(dbRfq.buyerId.toString(), wholesalerId);
});

// Step 4 & 5: Farmer sees OPEN RFQs in Nearby Requirements
test("Step 4-5: Farmer queries Nearby Requirements and discovers the OPEN RFQ", async () => {
  const res = await request
    .get(`/api/rfqs/nearby?lng=${PUNE_COORDS[0]}&lat=${PUNE_COORDS[1]}&radiusKm=150`)
    .set("Authorization", `Bearer ${farmerToken}`);

  assert.equal(res.status, 200, "Nearby RFQs query must succeed");
  assert.equal(res.body.success, true);
  assert.ok(Array.isArray(res.body.rfqs));

  const foundRfq = res.body.rfqs.find((r) => (r.id === createdRfqId || r._id === createdRfqId));
  assert.ok(foundRfq, "The newly created RFQ must be found in farmer nearby requirements");
  assert.equal(foundRfq.cropName, "Soybean");
  assert.equal(foundRfq.status, "open");
  assert.equal(foundRfq.remainingQuantity, 75);
});

// Step 7 & 14: Validation rules (quantity > 0, price > 0, quantity <= remaining)
test("Step 7 & 14: Validation rejects invalid price, negative quantity, or exceeding quantity", async () => {
  // Negative price
  const resPriceNeg = await request
    .post(`/api/rfqs/${createdRfqId}/offers`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send({
      offeredPrice: -100,
      offeredQuantity: 20,
      unit: "quintal",
    });
  assert.equal(resPriceNeg.status, 400);
  assert.equal(resPriceNeg.body.error, "validation");

  // Zero price
  const resPriceZero = await request
    .post(`/api/rfqs/${createdRfqId}/offers`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send({
      offeredPrice: 0,
      offeredQuantity: 20,
      unit: "quintal",
    });
  assert.equal(resPriceZero.status, 400);

  // Zero quantity
  const resQtyZero = await request
    .post(`/api/rfqs/${createdRfqId}/offers`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send({
      offeredPrice: 4700,
      offeredQuantity: 0,
      unit: "quintal",
    });
  assert.equal(resQtyZero.status, 400);

  // Exceeding remaining quantity (RFQ target is 75, offer is 100)
  const resQtyExceed = await request
    .post(`/api/rfqs/${createdRfqId}/offers`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send({
      offeredPrice: 4700,
      offeredQuantity: 100,
      unit: "quintal",
    });
  assert.equal(resQtyExceed.status, 400);
  assert.ok(resQtyExceed.body.message.includes("cannot exceed"));

  // Unauthenticated submission is rejected
  const resUnauth = await request
    .post(`/api/rfqs/${createdRfqId}/offers`)
    .send({
      offeredPrice: 4700,
      offeredQuantity: 25,
      unit: "quintal",
    });
  assert.equal(resUnauth.status, 401);
});

// Step 6, 8, 9, 10, 11: Farmer submits valid offer and it persists to MongoDB
test("Step 6, 8-11: Farmer submits offer -> Backend validates and saves to MongoDB with all required fields", async () => {
  const offerPayload = {
    offeredQuantity: 50,
    offeredPrice: 4750,
    unit: "quintal",
    qualityGrade: "A",
    message: "Ready for harvest this week, certified grade A.",
    deliveryDate: new Date(Date.now() + 7 * 86400000).toISOString(),
  };

  const res = await request
    .post(`/api/rfqs/${createdRfqId}/offers`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send(offerPayload);

  assert.equal(res.status, 201, `Offer submission should succeed: ${JSON.stringify(res.body)}`);
  assert.equal(res.body.success, true);
  assert.ok(res.body.offer);
  createdOfferId = res.body.offer.id || res.body.offer._id;

  // Verify in MongoDB directly
  const dbOffer = await RfqOffer.findById(createdOfferId);
  assert.ok(dbOffer, "Offer must exist in MongoDB");
  assert.equal(dbOffer.rfqId.toString(), createdRfqId);
  assert.equal(dbOffer.farmerId.toString(), farmerId);
  assert.equal(dbOffer.wholesalerId.toString(), wholesalerId);
  assert.equal(dbOffer.crop, "Soybean");
  assert.equal(dbOffer.offeredQuantity, 50);
  assert.equal(dbOffer.offeredPrice, 4750);
  assert.equal(dbOffer.message, "Ready for harvest this week, certified grade A.");
  assert.equal(dbOffer.status, "pending");
  assert.ok(dbOffer.createdAt instanceof Date);
});

// Step 12: Duplicate active offer prevention
test("Step 12: Duplicate offer from the same farmer on the same open RFQ is rejected", async () => {
  const res = await request
    .post(`/api/rfqs/${createdRfqId}/offers`)
    .set("Authorization", `Bearer ${farmerToken}`)
    .send({
      offeredQuantity: 20,
      offeredPrice: 4600,
      unit: "quintal",
    });

  assert.equal(res.status, 409, "Duplicate offer submission must return 409 conflict");
  assert.equal(res.body.error, "duplicate");
});

// Step 13, 14, 15, 16: Wholesaler views offers on RFQ and verifies persistence
test("Step 13-16: Wholesaler Dashboard views RFQ offers -> farmer offer is displayed with complete details", async () => {
  const res = await request
    .get(`/api/rfqs/${createdRfqId}/offers`)
    .set("Authorization", `Bearer ${wholesalerToken}`);

  assert.equal(res.status, 200, "Wholesaler listing offers must succeed");
  assert.equal(res.body.success, true);
  assert.ok(Array.isArray(res.body.offers));
  assert.equal(res.body.count, 1);

  const offer = res.body.offers[0];
  // 15. Verify all required fields for wholesaler view
  assert.equal(offer.crop, "Soybean");
  assert.equal(offer.offeredQuantity, 50);
  assert.equal(offer.offeredPrice, 4750);
  assert.equal(offer.message, "Ready for harvest this week, certified grade A.");
  assert.equal(offer.status, "pending");
  assert.ok(offer.createdAt, "Must have createdAt timestamp");
  assert.ok(offer.farmerId, "Must have populated farmer details");
  assert.equal(offer.farmerId.name, "Suresh Kisan");
});

// Farmer views their own submitted offers via /api/rfqs/offers/mine
test("Step 17: Farmer can view submitted offers in My Offers section", async () => {
  const res = await request
    .get("/api/rfqs/offers/mine")
    .set("Authorization", `Bearer ${farmerToken}`);

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(Array.isArray(res.body.offers));
  const myOffer = res.body.offers.find((o) => (o.id === createdOfferId || o._id === createdOfferId));
  assert.ok(myOffer, "Farmer must see their submitted offer");
  assert.equal(myOffer.offeredQuantity, 50);
  assert.equal(myOffer.offeredPrice, 4750);
});
