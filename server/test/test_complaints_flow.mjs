import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { connectDB, stopReconnectLoop } from "../src/config/db.js";
import { JWT_SECRET } from "../src/config/env.js";
import User from "../src/models/User.js";
import Complaint from "../src/models/Complaint.js";

function makeToken(user) {
  return jwt.sign(
    {
      sub: String(user._id || user.id),
      mobile: user.mobile,
      role: user.role,
      name: user.name,
    },
    JWT_SECRET,
    { expiresIn: "1d" }
  );
}

async function request(path, { method = "GET", token, body, isFormData = false } = {}) {
  const headers = {};
  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return new Promise((resolve, reject) => {
    if (!global.__testServer) {
      const srv = app.listen(0, () => {
        global.__testServer = srv;
        const port = srv.address().port;
        global.__testBaseUrl = `http://127.0.0.1:${port}`;
        doFetch();
      });
    } else {
      doFetch();
    }

    async function doFetch() {
      try {
        const res = await fetch(`${global.__testBaseUrl}${path}`, {
          method,
          headers,
          body: isFormData ? body : (body ? JSON.stringify(body) : undefined),
        });
        const data = await res.json().catch(() => ({}));
        resolve({ status: res.status, ok: res.ok, data });
      } catch (err) {
        reject(err);
      }
    }
  });
}

async function runTests() {
  console.log("════════════════════════════════════════════════════════════════════");
  console.log("▶ RUNNING RAISE COMPLAINT FEATURE VERIFICATION TEST SUITE");
  console.log("════════════════════════════════════════════════════════════════════\n");

  await connectDB();

  // Clean test fixtures
  await User.deleteMany({ mobile: "9999980001" });
  await Complaint.deleteMany({ description: /Test complaint/i });

  const testUser = await User.create({
    name: "Vikram Farmer",
    mobile: "9999980001",
    role: "farmer",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuuNOPQRSTUVWXYZ1234567890",
    location: "Meerut, UP",
  });

  const userToken = makeToken(testUser);
  console.log("✓ Test user created:", testUser.name);

  // ──────────────────────────────────────────────────────────────────────────
  // 1. Validation Tests
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test 1: Required Field Validations");

  // Missing Category
  const resNoCat = await request("/api/complaints", {
    method: "POST",
    token: userToken,
    body: {
      category: "",
      description: "Test complaint with missing category.",
    },
  });
  assert.strictEqual(resNoCat.status, 400, "Should reject missing category");
  assert.ok(resNoCat.data.message.includes("category is required"));

  // Invalid Category
  const resBadCat = await request("/api/complaints", {
    method: "POST",
    token: userToken,
    body: {
      category: "Fake Random Category",
      description: "Test complaint with invalid category.",
    },
  });
  assert.strictEqual(resBadCat.status, 400, "Should reject invalid category");

  // Missing Description
  const resNoDesc = await request("/api/complaints", {
    method: "POST",
    token: userToken,
    body: {
      category: "Delivery Problem",
      description: "",
    },
  });
  assert.strictEqual(resNoDesc.status, 400, "Should reject missing description");

  // Description too short
  const resShortDesc = await request("/api/complaints", {
    method: "POST",
    token: userToken,
    body: {
      category: "Delivery Problem",
      description: "bad",
    },
  });
  assert.strictEqual(resShortDesc.status, 400, "Should reject description < 5 characters");
  console.log("  [PASS] All validation checks passed (category, description, min length).");

  // ──────────────────────────────────────────────────────────────────────────
  // 2. Successful Complaint Submission (Authenticated User + Order ID)
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test 2: Successful Complaint Submission");
  const validPayload = {
    category: "Payment Problem",
    description: "Test complaint: Payment was deducted from bank but escrow order status did not update.",
    orderId: "ORD-2026-9812",
  };

  const createRes = await request("/api/complaints", {
    method: "POST",
    token: userToken,
    body: validPayload,
  });

  assert.strictEqual(createRes.status, 201, `Submission failed: ${JSON.stringify(createRes.data)}`);
  assert.strictEqual(createRes.data.success, true);
  const complaint = createRes.data.complaint;
  assert.ok(complaint.complaintId, "Complaint ID must be generated");
  assert.ok(complaint.complaintId.startsWith("CMP-"), `Complaint ID must start with CMP-: ${complaint.complaintId}`);
  assert.strictEqual(complaint.status, "Submitted", "Initial status must be 'Submitted'");
  assert.strictEqual(complaint.category, "Payment Problem");
  assert.strictEqual(complaint.orderId, "ORD-2026-9812");
  assert.strictEqual(complaint.userName, "Vikram Farmer");
  console.log("  [PASS] Complaint created successfully with ID:", complaint.complaintId);

  // ──────────────────────────────────────────────────────────────────────────
  // 3. Database Persistence Verification
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test 3: Database Persistence Verification");
  const dbRecord = await Complaint.findOne({ complaintId: complaint.complaintId });
  assert.ok(dbRecord, "Complaint record must exist in MongoDB");
  assert.strictEqual(dbRecord.status, "Submitted");
  assert.strictEqual(dbRecord.category, "Payment Problem");
  assert.strictEqual(dbRecord.orderId, "ORD-2026-9812");
  assert.strictEqual(String(dbRecord.userId), String(testUser._id));
  console.log("  [PASS] Complaint accurately verified in MongoDB collection.");

  // ──────────────────────────────────────────────────────────────────────────
  // 4. Retrieve Complaint By ID
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test 4: Retrieve Complaint by Complaint ID");
  const getRes = await request(`/api/complaints/${complaint.complaintId}`, {
    method: "GET",
    token: userToken,
  });
  assert.strictEqual(getRes.status, 200);
  assert.strictEqual(getRes.data.complaint.complaintId, complaint.complaintId);
  assert.strictEqual(getRes.data.complaint.status, "Submitted");
  console.log("  [PASS] Successfully retrieved complaint details by Complaint ID.");

  // ──────────────────────────────────────────────────────────────────────────
  // 5. Test Categories Endpoint
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test 5: Verify Categories API");
  const catRes = await request("/api/complaints/categories");
  assert.strictEqual(catRes.status, 200);
  assert.ok(Array.isArray(catRes.data.categories));
  assert.ok(catRes.data.categories.includes("Order Problem"));
  assert.ok(catRes.data.categories.includes("Product/Quality Problem"));
  assert.ok(catRes.data.categories.includes("Technical Problem"));
  console.log("  [PASS] Categories API returns full list of supported categories.");

  // ──────────────────────────────────────────────────────────────────────────
  // 6. Test Multiple Category Submissions & Unique IDs
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test 6: Verify Unique ID generation across multiple submissions");
  const c2 = await request("/api/complaints", {
    method: "POST",
    token: userToken,
    body: {
      category: "Product/Quality Problem",
      description: "Test complaint: Produce received had lower moisture grade than agreed inspection.",
    },
  });
  assert.strictEqual(c2.status, 201);
  assert.notStrictEqual(c2.data.complaint.complaintId, complaint.complaintId);
  assert.strictEqual(c2.data.complaint.status, "Submitted");
  console.log("  [PASS] Second complaint received distinct unique ID:", c2.data.complaint.complaintId);

  // Clean up test server & DB connection
  if (global.__testServer) global.__testServer.close();
  stopReconnectLoop();
  await mongoose.disconnect();

  console.log("\n════════════════════════════════════════════════════════════════════");
  console.log("🎉 ALL RAISE COMPLAINT TESTS PASSED SUCCESSFULLY!");
  console.log("════════════════════════════════════════════════════════════════════");
}

runTests().catch((err) => {
  console.error("❌ Test Failed:", err);
  if (global.__testServer) global.__testServer.close();
  process.exit(1);
});
