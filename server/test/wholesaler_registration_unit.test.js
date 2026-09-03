import { test } from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import app from "../src/app.js";
import User from "../src/models/User.js";
import mongoose from "mongoose";

const request = supertest(app);

test("Unit 1: Mongoose User model accepts wholesalerProfile with the 5 fields", async () => {
  const userDoc = new User({
    name: "Ramesh Sharma",
    mobile: "9876543210",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz123456",
    roles: ["wholesaler"],
    primaryRole: "wholesaler",
    wholesalerProfile: {
      businessName: "Sharma Agro Traders",
      gstin: "27AAPFU0939F1ZV",
      pan: "AAPFU0939F",
      businessAddress: "Plot 12, APMC Market, Pune",
      businessType: "wholesaler",
    },
  });

  const validationError = userDoc.validateSync();
  assert.equal(validationError, undefined, "User doc validation should pass with all 5 wholesaler fields");

  assert.equal(userDoc.wholesalerProfile.businessName, "Sharma Agro Traders");
  assert.equal(userDoc.wholesalerProfile.gstin, "27AAPFU0939F1ZV");
  assert.equal(userDoc.wholesalerProfile.pan, "AAPFU0939F");
  assert.equal(userDoc.wholesalerProfile.businessAddress, "Plot 12, APMC Market, Pune");
  assert.equal(userDoc.wholesalerProfile.businessType, "wholesaler");
  assert.equal(userDoc.wholesalerProfile.verificationStatus, "PENDING");
});

test("Unit 2: Mongoose User model rejects invalid businessType", () => {
  const userDoc = new User({
    name: "Ramesh Sharma",
    mobile: "9876543210",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz123456",
    roles: ["wholesaler"],
    primaryRole: "wholesaler",
    wholesalerProfile: {
      businessName: "Sharma Agro",
      businessType: "not_a_real_type",
    },
  });

  const err = userDoc.validateSync();
  assert.ok(err, "Validation error must be raised for invalid businessType");
  assert.ok(err.errors["wholesalerProfile.businessType"]);
});

test("Unit 3: GSTIN format validation rejects invalid GSTIN via /api/auth/register", async () => {
  const res = await request.post("/api/auth/register").send({
    role: "wholesaler",
    name: "Test Wholesaler",
    mobile: "9876543210",
    password: "Password123!",
    businessName: "Valid Business",
    gstin: "INVALID_GSTIN",
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.error, "validation");
  assert.ok(res.body.message.includes("GSTIN"), "Error message should mention GSTIN");
});

test("Unit 4: PAN format validation rejects invalid PAN via /api/auth/register", async () => {
  const res = await request.post("/api/auth/register").send({
    role: "wholesaler",
    name: "Test Wholesaler",
    mobile: "9876543210",
    password: "Password123!",
    businessName: "Valid Business",
    pan: "BADPAN123",
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.error, "validation");
  assert.ok(res.body.message.includes("PAN"), "Error message should mention PAN");
});

test("Unit 5: Wholesaler registration requires businessName", async () => {
  const res = await request.post("/api/auth/register").send({
    role: "wholesaler",
    name: "Test Wholesaler",
    mobile: "9876543210",
    password: "Password123!",
    businessName: "",
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.error, "validation");
  assert.ok(res.body.message.includes("Business name is required"));
});

test("Unit 6: Wholesaler registration rejects unexpected fields (role isolation)", async () => {
  const res = await request.post("/api/auth/register").send({
    role: "wholesaler",
    name: "Test Wholesaler",
    mobile: "9876543210",
    password: "Password123!",
    businessName: "Valid Business",
    vehicleNumber: "MH12AB1234", // logistics only field
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.error, "validation");
  assert.ok(res.body.message.includes("Unexpected field: vehicleNumber"));
});

test("Unit 7: Frontend GSTIN and PAN Regex basic format validation", () => {
  const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

  // Valid GSTINs
  assert.equal(gstinRegex.test("27AAPFU0939F1ZV"), true);
  assert.equal(gstinRegex.test("22AAAAA0000A1Z5"), true);

  // Invalid GSTINs
  assert.equal(gstinRegex.test("123"), false);
  assert.equal(gstinRegex.test("27AAPFU0939F1Z"), false);
  assert.equal(gstinRegex.test("27AAPFU0939F1ZVV"), false);
  assert.equal(gstinRegex.test("XXAAPFU0939F1ZV"), false);

  // Valid PANs
  assert.equal(panRegex.test("AAPFU0939F"), true);
  assert.equal(panRegex.test("ABCDE1234F"), true);

  // Invalid PANs
  assert.equal(panRegex.test("12345"), false);
  assert.equal(panRegex.test("ABCDE12345"), false);
  assert.equal(panRegex.test("ABCD12345F"), false);
  assert.equal(panRegex.test("abcde1234f"), false); // must be uppercase
});

test("Unit 8: toSafeJSON masks GSTIN and PAN for privacy", () => {
  const userDoc = new User({
    name: "Ramesh Sharma",
    mobile: "9876543210",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz123456",
    roles: ["wholesaler"],
    primaryRole: "wholesaler",
    wholesalerProfile: {
      businessName: "Sharma Agro Traders",
      gstin: "27AAPFU0939F1ZV",
      pan: "AAPFU0939F",
      businessAddress: "Plot 12, APMC Market, Pune",
      businessType: "wholesaler",
    },
  });

  const safe = userDoc.toSafeJSON();
  assert.equal(safe.password, undefined);
  assert.equal(safe.passwordHash, undefined);
  assert.ok(safe.wholesalerProfile);
  assert.equal(safe.wholesalerProfile.businessName, "Sharma Agro Traders");
  assert.equal(safe.wholesalerProfile.businessAddress, "Plot 12, APMC Market, Pune");
  assert.equal(safe.wholesalerProfile.businessType, "wholesaler");
  assert.equal(safe.wholesalerProfile.gstin, undefined, "Raw GSTIN should be masked");
  assert.equal(safe.wholesalerProfile.gstinMasked, "***********F1ZV");
  assert.equal(safe.wholesalerProfile.pan, undefined, "Raw PAN should be masked");
  assert.equal(safe.wholesalerProfile.panMasked, "*******39F");
});

test("Unit 9: Endpoint /api/auth/register persists all 5 wholesaler fields to MongoDB User.create", async () => {
  const origReadyState = mongoose.connection.readyState;
  const origFindOne = User.findOne;
  const origCreate = User.create;

  let capturedData = null;

  try {
    // Simulate active MongoDB connection
    Object.defineProperty(mongoose.connection, "readyState", { value: 1, configurable: true });
    User.findOne = () => ({
      select: () => ({
        catch: () => Promise.resolve(null),
      }),
    });
    User.create = async (docData) => {
      capturedData = docData;
      return { _id: "mock_mongo_id_123", ...docData };
    };

    const res = await request.post("/api/auth/register").send({
      role: "wholesaler",
      name: "Kishan Wholesaler",
      mobile: "9123456789",
      password: "StrongPassword123!",
      location: "Kalyan Mandi, Maharashtra",
      businessName: "Kishan Wholesale Corp",
      gstin: "27AAPFU0939F1ZV",
      pan: "AAPFU0939F",
      businessAddress: "Gala No 5, APMC Yard",
      businessType: "distributor",
    });

    assert.equal(res.status, 201, `Expected 201, got ${res.status}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.success, true);
    assert.ok(capturedData, "User.create must have been called with data to save to MongoDB");
    assert.equal(capturedData.primaryRole, "wholesaler");
    assert.deepEqual(capturedData.roles, ["wholesaler"]);
    assert.ok(capturedData.wholesalerProfile, "wholesalerProfile must exist in saved MongoDB data");
    assert.equal(capturedData.wholesalerProfile.businessName, "Kishan Wholesale Corp");
    assert.equal(capturedData.wholesalerProfile.gstin, "27AAPFU0939F1ZV");
    assert.equal(capturedData.wholesalerProfile.pan, "AAPFU0939F");
    assert.equal(capturedData.wholesalerProfile.businessAddress, "Gala No 5, APMC Yard");
    assert.equal(capturedData.wholesalerProfile.businessType, "distributor");
  } finally {
    Object.defineProperty(mongoose.connection, "readyState", { value: origReadyState, configurable: true });
    User.findOne = origFindOne;
    User.create = origCreate;
  }
});

