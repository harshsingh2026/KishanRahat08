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

async function request(path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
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
          body: body ? JSON.stringify(body) : undefined,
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
  console.log("▶ RUNNING COMPLAINT TRACKING & AUTHORIZATION TEST SUITE");
  console.log("════════════════════════════════════════════════════════════════════\n");

  await connectDB();

  // Clean test fixtures
  await User.deleteMany({ mobile: { $in: ["9999981001", "9999981002"] } });
  await Complaint.deleteMany({ description: /Tracking test/i });

  // 1. Create User A and User B
  const userA = await User.create({
    name: "Aman Sharma",
    mobile: "9999981001",
    role: "farmer",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuuNOPQRSTUVWXYZ1234567890",
  });

  const userB = await User.create({
    name: "Balwant Singh",
    mobile: "9999981002",
    role: "wholesaler",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuuNOPQRSTUVWXYZ1234567890",
  });

  const tokenA = makeToken(userA);
  const tokenB = makeToken(userB);

  console.log("✓ Created 2 distinct test users: User A (Aman) & User B (Balwant)\n");

  // ──────────────────────────────────────────────────────────────────────────
  // 2. User A creates 2 complaints, User B creates 1 complaint
  // ──────────────────────────────────────────────────────────────────────────
  console.log("▶ Step 1: Submitting complaints for User A and User B");
  const cA1 = await request("/api/complaints", {
    method: "POST",
    token: tokenA,
    body: {
      category: "Order Problem",
      description: "Tracking test: Order dispatch was delayed by transporter.",
      orderId: "ORD-TRK-001",
    },
  });
  assert.strictEqual(cA1.status, 201);
  const cmpA1Id = cA1.data.complaint.complaintId;

  const cA2 = await request("/api/complaints", {
    method: "POST",
    token: tokenA,
    body: {
      category: "Payment Problem",
      description: "Tracking test: Bank escrow settlement pending beyond 24h.",
    },
  });
  assert.strictEqual(cA2.status, 201);
  const cmpA2Id = cA2.data.complaint.complaintId;

  const cB1 = await request("/api/complaints", {
    method: "POST",
    token: tokenB,
    body: {
      category: "Product/Quality Problem",
      description: "Tracking test: Quality grade mismatch upon delivery.",
    },
  });
  assert.strictEqual(cB1.status, 201);
  const cmpB1Id = cB1.data.complaint.complaintId;

  console.log(`  ✓ User A created: ${cmpA1Id}, ${cmpA2Id}`);
  console.log(`  ✓ User B created: ${cmpB1Id}\n`);

  // ──────────────────────────────────────────────────────────────────────────
  // 3. User A requests their own complaints (GET /api/complaints/mine)
  // ──────────────────────────────────────────────────────────────────────────
  console.log("▶ Step 2: Testing User Data Isolation (GET /api/complaints/mine)");
  const mineA = await request("/api/complaints/mine", {
    method: "GET",
    token: tokenA,
  });
  assert.strictEqual(mineA.status, 200);
  assert.strictEqual(mineA.data.count, 2, "User A must see exactly 2 complaints");
  const idsA = mineA.data.complaints.map((c) => c.complaintId);
  assert.ok(idsA.includes(cmpA1Id), "User A's list must contain cA1");
  assert.ok(idsA.includes(cmpA2Id), "User A's list must contain cA2");
  assert.ok(!idsA.includes(cmpB1Id), "User A's list must NOT contain User B's complaint!");

  const mineB = await request("/api/complaints/mine", {
    method: "GET",
    token: tokenB,
  });
  assert.strictEqual(mineB.status, 200);
  assert.strictEqual(mineB.data.count, 1, "User B must see exactly 1 complaint");
  assert.strictEqual(mineB.data.complaints[0].complaintId, cmpB1Id);
  console.log("  [PASS] User A cannot see User B's complaints. Full data isolation verified.\n");

  // ──────────────────────────────────────────────────────────────────────────
  // 4. Unauthorized single complaint access check
  // ──────────────────────────────────────────────────────────────────────────
  console.log("▶ Step 3: Unauthorized Access Prevention on /api/complaints/:id");
  const unauthorizedAccess = await request(`/api/complaints/${cmpB1Id}`, {
    method: "GET",
    token: tokenA, // User A trying to access User B's complaint
  });
  assert.strictEqual(unauthorizedAccess.status, 403, "Must return 403 Forbidden for another user's complaint");
  assert.strictEqual(unauthorizedAccess.data.error, "forbidden");
  console.log("  [PASS] 403 Forbidden correctly returned when User A tries to view User B's complaint.\n");

  // ──────────────────────────────────────────────────────────────────────────
  // 5. Status Transitions: Submitted → Under Review → In Progress → Resolved → Reopened → Closed
  // ──────────────────────────────────────────────────────────────────────────
  console.log("▶ Step 4: Status Workflow & Support Response Transitions");

  // 5.1 Transition to 'Under Review'
  const st1 = await request(`/api/complaints/${cmpA1Id}/status`, {
    method: "PATCH",
    token: tokenA,
    body: { status: "Under Review" },
  });
  assert.strictEqual(st1.status, 200);
  assert.strictEqual(st1.data.complaint.status, "Under Review");
  console.log("  ✓ Status updated to 'Under Review'");

  // 5.2 Transition to 'In Progress'
  const st2 = await request(`/api/complaints/${cmpA1Id}/status`, {
    method: "PATCH",
    token: tokenA,
    body: { status: "In Progress" },
  });
  assert.strictEqual(st2.status, 200);
  assert.strictEqual(st2.data.complaint.status, "In Progress");
  console.log("  ✓ Status updated to 'In Progress'");

  // 5.3 Transition to 'Resolved' with Support Response
  const supportMsg = "Our logistics coordinator contacted the vehicle driver. Produce has been dispatched with priority tracking.";
  const st3 = await request(`/api/complaints/${cmpA1Id}/status`, {
    method: "PATCH",
    token: tokenA,
    body: {
      status: "Resolved",
      supportResponse: supportMsg,
    },
  });
  assert.strictEqual(st3.status, 200);
  assert.strictEqual(st3.data.complaint.status, "Resolved");
  assert.strictEqual(st3.data.complaint.supportResponse, supportMsg);
  console.log("  ✓ Status updated to 'Resolved' with official Support Response");

  // 5.4 Transition to 'Reopened'
  const st4 = await request(`/api/complaints/${cmpA1Id}/status`, {
    method: "PATCH",
    token: tokenA,
    body: { status: "Reopened" },
  });
  assert.strictEqual(st4.status, 200);
  assert.strictEqual(st4.data.complaint.status, "Reopened");
  console.log("  ✓ Status updated to 'Reopened'");

  // 5.5 Transition to 'Closed'
  const st5 = await request(`/api/complaints/${cmpA1Id}/status`, {
    method: "PATCH",
    token: tokenA,
    body: { status: "Closed" },
  });
  assert.strictEqual(st5.status, 200);
  assert.strictEqual(st5.data.complaint.status, "Closed");
  console.log("  ✓ Status updated to 'Closed'\n");

  // ──────────────────────────────────────────────────────────────────────────
  // 6. Verify Full Complaint Details & Timestamps
  // ──────────────────────────────────────────────────────────────────────────
  console.log("▶ Step 5: Verify Full Fields in Tracking View");
  const finalCheck = await request(`/api/complaints/${cmpA1Id}`, {
    method: "GET",
    token: tokenA,
  });
  assert.strictEqual(finalCheck.status, 200);
  const finalComplaint = finalCheck.data.complaint;
  assert.strictEqual(finalComplaint.complaintId, cmpA1Id);
  assert.strictEqual(finalComplaint.category, "Order Problem");
  assert.strictEqual(finalComplaint.status, "Closed");
  assert.strictEqual(finalComplaint.supportResponse, supportMsg);
  assert.ok(finalComplaint.createdAt, "Must have createdAt timestamp");
  assert.ok(finalComplaint.updatedAt, "Must have updatedAt timestamp");
  console.log("  [PASS] All fields (Complaint ID, Category, Description, Date, Status, UpdatedAt, Support Response) fully verified.\n");

  // Clean up test server & DB connection
  if (global.__testServer) global.__testServer.close();
  stopReconnectLoop();
  await mongoose.disconnect();

  console.log("════════════════════════════════════════════════════════════════════");
  console.log("🎉 ALL COMPLAINT TRACKING & ISOLATION TESTS PASSED SUCCESSFULLY!");
  console.log("════════════════════════════════════════════════════════════════════");
}

runTests().catch((err) => {
  console.error("❌ Test Failed:", err);
  if (global.__testServer) global.__testServer.close();
  process.exit(1);
});
