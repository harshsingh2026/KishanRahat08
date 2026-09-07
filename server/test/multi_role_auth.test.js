import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import mongoose from "mongoose";
import app from "../src/app.js";
import { connectDB, stopReconnectLoop } from "../src/config/db.js";

let request;

function randomMobile() {
  return `9${String(Math.floor(100000000 + Math.random() * 899999999))}`;
}

before(async () => {
  await connectDB().catch(() => {});
  request = supertest(app);
});

after(async () => {
  // Stop the DB reconnect loop and release driver handles so the test runner
  // can exit without waiting on open sockets/timers.
  stopReconnectLoop();
  await mongoose.disconnect().catch(() => {});
});

test("Multi-Role Flow: Same mobile can add roles via registration and switch dashboards on login", async () => {
  const mobile = randomMobile();
  const password = "password123";

  // 1. Initial registration as Farmer
  const regFarmerRes = await request.post("/api/auth/register").send({
    name: "Ramesh Sharma",
    mobile,
    password,
    role: "farmer",
    location: "Pune, Maharashtra",
  });
  assert.equal(regFarmerRes.status, 201, "Farmer registration should succeed");

  // 2. Login as Farmer
  const loginFarmerRes = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "farmer",
  });
  assert.equal(loginFarmerRes.status, 200);
  assert.equal(loginFarmerRes.body.user.role, "farmer");
  assert.ok(loginFarmerRes.body.user.roles.includes("farmer"));
  const farmerToken = loginFarmerRes.body.token;

  // 3. Roles are granted through registration — NOT implicitly by logging in.
  const addBuyerRes = await request.post("/api/auth/register").send({
    name: "Ramesh Sharma",
    mobile,
    password,
    role: "wholesaler",
    businessName: "Ramesh Agro Traders",
  });
  assert.equal(addBuyerRes.status, 201, "Wholesaler role should be added via registration");

  // 4. Now the account can log in as Wholesaler (Buyer)
  const loginBuyerRes = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "wholesaler",
  });
  assert.equal(loginBuyerRes.status, 200, "Should successfully log in as Wholesaler");
  assert.equal(loginBuyerRes.body.user.role, "wholesaler");
  assert.ok(loginBuyerRes.body.user.roles.includes("wholesaler"), "roles list must include wholesaler");
  assert.ok(loginBuyerRes.body.user.roles.includes("farmer"), "roles list must retain farmer");
  const buyerToken = loginBuyerRes.body.token;

  // Verify Wholesaler route access with buyer token
  const slabsRes = await request
    .get("/api/rfqs/slabs")
    .set("Authorization", `Bearer ${buyerToken}`);
  assert.equal(slabsRes.status, 200, "Wholesaler token should be authorized for wholesaler routes");

  // 5. Add retailer + logistics roles via registration, then log in with them
  const addRetailerRes = await request.post("/api/auth/register").send({
    name: "Ramesh Sharma",
    mobile,
    password,
    role: "retailer",
    location: "Pune, Maharashtra",
  });
  assert.equal(addRetailerRes.status, 201);

  const loginRetailerRes = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "retailer",
  });
  assert.equal(loginRetailerRes.status, 200, "Should successfully log in as Retailer");
  assert.equal(loginRetailerRes.body.user.role, "retailer");
  assert.ok(loginRetailerRes.body.user.roles.includes("retailer"));

  const addLogisticsRes = await request.post("/api/auth/register").send({
    name: "Ramesh Sharma",
    mobile,
    password,
    role: "logistics",
    vehicleNumber: "MH12AB1234",
    vehicleType: "tempo",
    location: "Pune, Maharashtra",
  });
  assert.equal(addLogisticsRes.status, 201);

  const loginLogisticsRes = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "logistics",
  });
  assert.equal(loginLogisticsRes.status, 200, "Should successfully log in as Logistics");
  assert.equal(loginLogisticsRes.body.user.role, "logistics");
  assert.ok(loginLogisticsRes.body.user.roles.includes("logistics"));

  // 6. Login back as Farmer — roles and primaryRole from registration are intact
  const loginBackFarmer = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "farmer",
  });
  assert.equal(loginBackFarmer.status, 200);
  assert.equal(loginBackFarmer.body.user.role, "farmer");
  assert.ok(loginBackFarmer.body.user.roles.includes("logistics"), "roles must NOT have been reset by switching logins");
});

test("Login is SELECT-only: unassigned roles are rejected and the account is never mutated", async () => {
  const mobile = randomMobile();
  const password = "password123";

  // Register as a farmer only.
  await request.post("/api/auth/register").send({
    name: "Kiran Jadhav",
    mobile,
    password,
    role: "farmer",
    location: "Nashik, Maharashtra",
  });

  // Logging in as an unassigned role must be rejected, not silently granted.
  const unassignedRes = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "wholesaler",
  });
  assert.equal(unassignedRes.status, 403, "Unassigned role must not be granted by login");
  assert.equal(unassignedRes.body.error, "role_not_available");

  // The failed attempt must NOT have written anything: roles stay ["farmer"].
  const meRes = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "farmer",
  });
  assert.equal(meRes.status, 200);
  assert.deepEqual(meRes.body.user.roles, ["farmer"]);
  assert.equal(meRes.body.user.primaryRole, "farmer");
});

test("Registering another role with existing mobile number and correct password adds the role", async () => {
  const mobile = randomMobile();
  const password = "password123";

  // Register as farmer first
  await request.post("/api/auth/register").send({
    name: "Sunil Patil",
    mobile,
    password,
    role: "farmer",
  });

  // Register on Wholesaler page with the same mobile
  const addWholesalerRes = await request.post("/api/auth/register").send({
    name: "Sunil Patil",
    mobile,
    password,
    role: "wholesaler",
    businessName: "Patil Agro Traders",
  });
  assert.equal(addWholesalerRes.status, 201, "Should allow adding wholesaler role to existing account");

  // Login as wholesaler
  const loginWs = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "wholesaler",
  });
  assert.equal(loginWs.status, 200);
  assert.equal(loginWs.body.user.role, "wholesaler");
  assert.ok(loginWs.body.user.wholesalerProfile, "wholesaler profile should exist");
});
