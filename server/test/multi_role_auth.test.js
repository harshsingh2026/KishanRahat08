import { test, before } from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import app from "../src/app.js";
import { connectDB } from "../src/config/db.js";

let request;

function randomMobile() {
  return `9${String(Math.floor(100000000 + Math.random() * 899999999))}`;
}

before(async () => {
  await connectDB().catch(() => {});
  request = supertest(app);
});

test("Multi-Role Flow: Same mobile number can log in and access different dashboards seamlessly", async () => {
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

  // 3. Login with the SAME number as Wholesaler (Buyer)
  const loginBuyerRes = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "wholesaler",
  });
  assert.equal(loginBuyerRes.status, 200, "Should successfully log in as Wholesaler");
  assert.equal(loginBuyerRes.body.user.role, "wholesaler");
  assert.ok(loginBuyerRes.body.user.roles.includes("wholesaler"), "roles list must now include wholesaler");
  assert.ok(loginBuyerRes.body.user.roles.includes("farmer"), "roles list must retain farmer");
  const buyerToken = loginBuyerRes.body.token;

  // Verify Wholesaler route access with buyer token
  const slabsRes = await request
    .get("/api/rfqs/slabs")
    .set("Authorization", `Bearer ${buyerToken}`);
  assert.equal(slabsRes.status, 200, "Wholesaler token should be authorized for wholesaler routes");

  // 4. Login with the SAME number as Retailer
  const loginRetailerRes = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "retailer",
  });
  assert.equal(loginRetailerRes.status, 200, "Should successfully log in as Retailer");
  assert.equal(loginRetailerRes.body.user.role, "retailer");
  assert.ok(loginRetailerRes.body.user.roles.includes("retailer"));

  // 5. Login with the SAME number as Logistics
  const loginLogisticsRes = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "logistics",
  });
  assert.equal(loginLogisticsRes.status, 200, "Should successfully log in as Logistics");
  assert.equal(loginLogisticsRes.body.user.role, "logistics");
  assert.ok(loginLogisticsRes.body.user.roles.includes("logistics"));

  // 6. Login back as Farmer
  const loginBackFarmer = await request.post("/api/auth/login").send({
    mobile,
    password,
    role: "farmer",
  });
  assert.equal(loginBackFarmer.status, 200);
  assert.equal(loginBackFarmer.body.user.role, "farmer");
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
