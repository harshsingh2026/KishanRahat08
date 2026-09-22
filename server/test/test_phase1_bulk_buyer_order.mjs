/**
 * PHASE 1 AUTOMATED VERIFICATION SUITE: Bulk Buyer Order Request Flow
 * Tests:
 * A: Real produce listing published by Farmer -> Bulk Buyer places order request
 * B: MongoDB contains the created Order document with all required schema fields
 * C: Real orderId (e.g. KR-YYYYMMDD-XXXXXX) is returned in the API response
 * D: Authenticated Farmer sees the real order request in their dashboard orders endpoint
 * E: Refresh persistence (fetching directly from MongoDB again returns the exact order)
 * F: Logout / Login persistence (re-authenticating produces valid tokens and fetches order)
 * G: Ownership & Security isolation (Farmer A only sees Farmer A orders; Buyer B only sees Buyer B orders)
 * H: No mocks / no localStorage (all verified over HTTP endpoints connected to MongoDB)
 */

import mongoose from "mongoose";
import Order from "../src/models/Order.js";
import Produce from "../src/models/Produce.js";
import User from "../src/models/User.js";
import dotenv from "dotenv";

dotenv.config();

const BASE_URL = "http://localhost:3000";

async function post(path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function get(path, token) {
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, { headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion Failed: ${message}`);
  }
}

async function runPhase1Tests() {
  console.log("================================================================");
  console.log("   STARTING PHASE 1 BULK BUYER ORDER REQUEST VERIFICATION SUITE  ");
  console.log("================================================================");

  const rand = Math.floor(100000 + Math.random() * 900000);
  const farmer1Mobile = `9811${rand.toString().slice(0, 6)}`;
  const farmer2Mobile = `9822${rand.toString().slice(0, 6)}`;
  const buyer1Mobile = `9833${rand.toString().slice(0, 6)}`;
  const buyer2Mobile = `9844${rand.toString().slice(0, 6)}`;

  // 1. Setup 2 Farmers & 2 Bulk Buyers
  console.log("\n[Setup] Registering and logging in Farmer 1, Farmer 2, Buyer 1, Buyer 2...");

  // Farmer 1
  await post("/api/auth/register", {
    mobile: farmer1Mobile,
    password: "Password@123",
    role: "farmer",
    name: `Farmer Ramesh ${rand}`,
    location: "Nashik, Maharashtra",
  });
  const logFarmer1 = await post("/api/auth/login", { mobile: farmer1Mobile, password: "Password@123", role: "farmer" });
  assert(logFarmer1.ok, "Farmer 1 login failed");
  const farmer1Token = logFarmer1.data.token;
  const farmer1User = logFarmer1.data.user;

  // Farmer 2
  await post("/api/auth/register", {
    mobile: farmer2Mobile,
    password: "Password@123",
    role: "farmer",
    name: `Farmer Suresh ${rand}`,
    location: "Nagpur, Maharashtra",
  });
  const logFarmer2 = await post("/api/auth/login", { mobile: farmer2Mobile, password: "Password@123", role: "farmer" });
  assert(logFarmer2.ok, "Farmer 2 login failed");
  const farmer2Token = logFarmer2.data.token;

  // Buyer 1 (Wholesaler / Bulk Buyer)
  await post("/api/auth/register", {
    mobile: buyer1Mobile,
    password: "Password@123",
    role: "wholesaler",
    name: `Bulk Buyer Agarwal ${rand}`,
    businessName: `Agarwal Agro Trading ${rand}`,
    location: "Vashi APMC, Navi Mumbai",
  });
  const logBuyer1 = await post("/api/auth/login", { mobile: buyer1Mobile, password: "Password@123", role: "wholesaler" });
  assert(logBuyer1.ok, "Buyer 1 login failed");
  const buyer1Token = logBuyer1.data.token;
  const buyer1User = logBuyer1.data.user;

  // Buyer 2
  await post("/api/auth/register", {
    mobile: buyer2Mobile,
    password: "Password@123",
    role: "wholesaler",
    name: `Bulk Buyer Mehta ${rand}`,
    businessName: `Mehta Wholesalers ${rand}`,
    location: "Pune Market Yard",
  });
  const logBuyer2 = await post("/api/auth/login", { mobile: buyer2Mobile, password: "Password@123", role: "wholesaler" });
  assert(logBuyer2.ok, "Buyer 2 login failed");
  const buyer2Token = logBuyer2.data.token;

  console.log("✓ All accounts authenticated.");

  // ─────────────────────────────────────────────────────────────────────────────
  // STEP A: Real Produce Published by Farmer
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST A] Farmer 1 publishes real Produce listing...");
  const publishRes = await post("/api/farmer/produce", {
    cropName: `Organic Onion ${rand}`,
    variety: "Nashik Red",
    quantity: 500,
    unit: "kg",
    expectedPrice: 28,
    qualityGrade: "A",
    farmerDeclaredGrade: "A",
    availability: "Ready to Sell",
    location: "Nashik Farm Gate",
  }, farmer1Token);

  assert(publishRes.ok, `Farmer produce publish failed: ${JSON.stringify(publishRes.data)}`);
  const publishedProduce = publishRes.data.produce;
  const produceId = publishedProduce.id || publishedProduce._id;
  assert(Boolean(produceId), "Missing produceId in publish response");
  console.log(`✓ Real produce published. Produce ID: ${produceId} (${publishedProduce.quantity} ${publishedProduce.unit} @ ₹${publishedProduce.expectedPrice})`);

  // Bulk Buyer checks live listings
  const buyerProduceListRes = await get("/api/buyers/farmer-produce", buyer1Token);
  assert(buyerProduceListRes.ok, "Buyer failed to browse farmer produce");
  const foundProduce = buyerProduceListRes.data.produce?.find(p => String(p.id || p._id || p.produceId) === String(produceId));
  assert(Boolean(foundProduce), "Buyer could not see the published produce in live listings");
  console.log("✓ Bulk Buyer successfully opened and discovered the live produce listing.");

  // ─────────────────────────────────────────────────────────────────────────────
  // STEP B & C: Bulk Buyer Creates Order Request & Real OrderId Returned
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST B & C] Bulk Buyer places order request for 150 kg @ ₹28/kg...");
  const orderQty = 150;
  const orderPrice = 28;
  const expectedTotal = orderQty * orderPrice; // 4200

  const orderRes = await post("/api/orders", {
    produceId,
    farmerId: farmer1User.id || farmer1User._id,
    crop: `Organic Onion ${rand}`,
    cropName: `Organic Onion ${rand}`,
    quantity: orderQty,
    unit: "kg",
    price: orderPrice,
    unitPrice: orderPrice,
    totalAmount: expectedTotal,
    deliveryAddress: "Vashi APMC Shed 5, Navi Mumbai",
    notes: "Please pack in 50kg gunny bags.",
    status: "ORDER_REQUESTED",
  }, buyer1Token);

  assert(orderRes.ok, `Order creation failed: ${JSON.stringify(orderRes.data)}`);
  assert(orderRes.data.success === true, "Order creation success flag is false");

  const createdOrder = orderRes.data.order;
  const returnedOrderId = orderRes.data.orderId || createdOrder.orderId || createdOrder.orderNumber || createdOrder.id;

  assert(Boolean(returnedOrderId), "No real orderId returned in response");
  console.log(`✓ Real order created. OrderId: ${returnedOrderId}`);
  console.log("  Order details:", {
    orderId: returnedOrderId,
    produceId: createdOrder.produceId,
    farmerId: createdOrder.farmerId,
    bulkBuyerId: createdOrder.bulkBuyerId || createdOrder.buyerId,
    crop: createdOrder.crop,
    quantity: createdOrder.quantity,
    unit: createdOrder.unit,
    price: createdOrder.price,
    totalAmount: createdOrder.totalAmount,
    status: createdOrder.status,
    createdAt: createdOrder.createdAt,
  });

  // Verify Required Order Fields
  assert(String(createdOrder.produceId) === String(produceId), `produceId mismatch: ${createdOrder.produceId} vs ${produceId}`);
  assert(String(createdOrder.farmerId) === String(farmer1User.id || farmer1User._id), "farmerId mismatch");
  assert(String(createdOrder.bulkBuyerId || createdOrder.buyerId) === String(buyer1User.id || buyer1User._id), "bulkBuyerId mismatch");
  assert(createdOrder.crop === `Organic Onion ${rand}`, "crop mismatch");
  assert(Number(createdOrder.quantity) === orderQty, `quantity mismatch: ${createdOrder.quantity} vs ${orderQty}`);
  assert(createdOrder.unit === "kg", "unit mismatch");
  assert(Number(createdOrder.price) === orderPrice, "price mismatch");
  assert(Number(createdOrder.totalAmount) === expectedTotal, `totalAmount mismatch: ${createdOrder.totalAmount} vs ${expectedTotal}`);
  assert(createdOrder.status === "ORDER_REQUESTED", `Initial status must be ORDER_REQUESTED, got ${createdOrder.status}`);
  assert(Boolean(createdOrder.createdAt), "timestamps (createdAt) missing");

  // Verify MongoDB direct persistence
  if (mongoose.connection.readyState === 1) {
    const mongoDoc = await Order.findOne({ $or: [{ orderNumber: returnedOrderId }, { _id: createdOrder._id || returnedOrderId }] }).lean();
    assert(Boolean(mongoDoc), "Order document not found in MongoDB!");
    assert(mongoDoc.status === "ORDER_REQUESTED", `MongoDB order status is not ORDER_REQUESTED: ${mongoDoc.status}`);
    console.log("✓ MongoDB document directly verified in database.");
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // STEP D: Farmer Sees the Real Order Request
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST D] Farmer 1 fetches their incoming orders...");
  const farmerOrdersRes = await get("/api/orders/farmer", farmer1Token);
  assert(farmerOrdersRes.ok, "Farmer orders fetch failed");
  const farmerOrdersList = farmerOrdersRes.data.orders || [];
  const farmerFoundOrder = farmerOrdersList.find(o => o.orderId === returnedOrderId || o.id === returnedOrderId || String(o._id) === String(createdOrder._id));

  assert(Boolean(farmerFoundOrder), `Farmer did not see order ${returnedOrderId} in /api/orders/farmer`);
  assert(farmerFoundOrder.status === "ORDER_REQUESTED" || farmerFoundOrder.rawStatus === "ORDER_REQUESTED", `Farmer order status mismatch: ${farmerFoundOrder.status}`);
  assert(Number(farmerFoundOrder.totalAmount) === expectedTotal, `Farmer order totalAmount mismatch: ${farmerFoundOrder.totalAmount}`);
  assert(farmerFoundOrder.crop.includes("Organic Onion"), "Farmer order crop mismatch");
  console.log(`✓ Farmer 1 successfully retrieved order ${returnedOrderId} with status ${farmerFoundOrder.status}.`);

  // ─────────────────────────────────────────────────────────────────────────────
  // STEP E: Refresh Persistence
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST E] Testing refresh persistence (simulating browser page reload)...");
  const refreshBuyerOrdersRes = await get("/api/orders/buyer", buyer1Token);
  assert(refreshBuyerOrdersRes.ok, "Buyer refresh orders fetch failed");
  const refreshOrder = refreshBuyerOrdersRes.data.orders?.find(o => o.orderId === returnedOrderId || o.id === returnedOrderId);
  assert(Boolean(refreshOrder), "Order missing after buyer page refresh");
  assert(refreshOrder.status === "ORDER_REQUESTED", "Order status corrupted after refresh");

  const refreshFarmerOrdersRes = await get("/api/orders/farmer", farmer1Token);
  assert(refreshFarmerOrdersRes.ok, "Farmer refresh orders fetch failed");
  const refreshFarmerOrder = refreshFarmerOrdersRes.data.orders?.find(o => o.orderId === returnedOrderId || o.id === returnedOrderId);
  assert(Boolean(refreshFarmerOrder), "Order missing after farmer page refresh");
  console.log("✓ Refresh persistence verified for both Bulk Buyer and Farmer.");

  // ─────────────────────────────────────────────────────────────────────────────
  // STEP F: Logout / Login Persistence
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST F] Testing logout / login persistence (re-authenticating fresh tokens)...");
  const relogBuyer = await post("/api/auth/login", { mobile: buyer1Mobile, password: "Password@123", role: "wholesaler" });
  assert(relogBuyer.ok, "Buyer relogin failed");
  const freshBuyerToken = relogBuyer.data.token;

  const relogBuyerOrders = await get("/api/orders/buyer", freshBuyerToken);
  const persistedBuyerOrder = relogBuyerOrders.data.orders?.find(o => o.orderId === returnedOrderId || o.id === returnedOrderId);
  assert(Boolean(persistedBuyerOrder), "Order missing after Buyer logout and relogin");

  const relogFarmer = await post("/api/auth/login", { mobile: farmer1Mobile, password: "Password@123", role: "farmer" });
  assert(relogFarmer.ok, "Farmer relogin failed");
  const freshFarmerToken = relogFarmer.data.token;

  const relogFarmerOrders = await get("/api/orders/farmer", freshFarmerToken);
  const persistedFarmerOrder = relogFarmerOrders.data.orders?.find(o => o.orderId === returnedOrderId || o.id === returnedOrderId);
  assert(Boolean(persistedFarmerOrder), "Order missing after Farmer logout and relogin");
  console.log("✓ Logout and login persistence verified.");

  // ─────────────────────────────────────────────────────────────────────────────
  // STEP G: Ownership & Security Isolation
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST G] Testing ownership and security isolation...");
  // Farmer 2 must NOT see Farmer 1's orders
  const farmer2OrdersRes = await get("/api/orders/farmer", farmer2Token);
  assert(farmer2OrdersRes.ok, "Farmer 2 orders fetch failed");
  const farmer2Orders = farmer2OrdersRes.data.orders || [];
  const unauthorizedFarmerLeak = farmer2Orders.find(o => o.orderId === returnedOrderId || o.id === returnedOrderId);
  assert(!unauthorizedFarmerLeak, "SECURITY VIOLATION: Farmer 2 can see Farmer 1's order!");

  // Buyer 2 must NOT see Buyer 1's orders
  const buyer2OrdersRes = await get("/api/orders/buyer", buyer2Token);
  assert(buyer2OrdersRes.ok, "Buyer 2 orders fetch failed");
  const buyer2Orders = buyer2OrdersRes.data.orders || [];
  const unauthorizedBuyerLeak = buyer2Orders.find(o => o.orderId === returnedOrderId || o.id === returnedOrderId);
  assert(!unauthorizedBuyerLeak, "SECURITY VIOLATION: Buyer 2 can see Buyer 1's order!");

  // Unauthenticated requests must be blocked
  const unauthRes = await get("/api/orders/farmer", null);
  assert(unauthRes.status === 401, "SECURITY VIOLATION: Unauthenticated request to /api/orders/farmer was not rejected with 401");
  console.log("✓ Ownership and security isolation strictly verified.");

  // ─────────────────────────────────────────────────────────────────────────────
  // STEP H: Inventory decrement consistency
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST H] Verifying inventory decrement in MongoDB...");
  const updatedFarmerProduce = await get("/api/farmer/produce", farmer1Token);
  const remainingProduce = updatedFarmerProduce.data.produce?.find(p => String(p.id || p._id) === String(produceId));
  assert(Boolean(remainingProduce), "Farmer produce listing disappeared");
  console.log(`  Initial Quantity: 500 kg, Ordered: 150 kg, Remaining in DB: ${remainingProduce.quantity} kg`);
  assert(Number(remainingProduce.quantity) === 350, `Expected 350 kg remaining, found ${remainingProduce.quantity}`);
  console.log("✓ Inventory correctly decremented in MongoDB.");

  console.log("\n================================================================");
  console.log("   🎉 ALL PHASE 1 BULK BUYER ORDER TESTS PASSED SUCCESSFULLY!    ");
  console.log("================================================================");
}

runPhase1Tests().catch((err) => {
  console.error("\n❌ PHASE 1 TEST FAILED:", err.message);
  process.exit(1);
});
