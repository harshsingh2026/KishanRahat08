/**
 * Phase 2 E2E Verification Suite: Farmer Accept / Decline Order Flow
 * 
 * Verifies:
 * 1. Farmer publishes real Produce.
 * 2. Bulk Buyer places order request (ORDER_REQUESTED).
 * 3. Farmer views real order request details.
 * 4. Flow A: Farmer accepts order -> updates SAME MongoDB record to ORDER_CONFIRMED -> Bulk Buyer sees ORDER_CONFIRMED.
 * 5. Flow B: Farmer declines order -> updates SAME MongoDB record to ORDER_DECLINED -> restores inventory -> Bulk Buyer sees ORDER_DECLINED.
 * 6. Security Isolation: Farmer A cannot accept/decline Farmer B's order (403 Forbidden).
 * 7. Unauthenticated access prevention (401 Unauthorized).
 * 8. Duplicate Action Prevention: Cannot re-accept or decline an already processed order (400 Bad Request).
 * 9. Refresh persistence & Logout/Login persistence.
 */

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
    console.error(`❌ ASSERTION FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runPhase2Tests() {
  console.log("================================================================");
  console.log("   STARTING PHASE 2 FARMER ACCEPT/DECLINE VERIFICATION SUITE   ");
  console.log("================================================================\n");

  const rand = Math.floor(100000 + Math.random() * 900000);
  const farmer1Mobile = `9811${rand.toString().slice(0, 6)}`;
  const farmer2Mobile = `9822${rand.toString().slice(0, 6)}`;
  const buyer1Mobile = `9833${rand.toString().slice(0, 6)}`;
  const buyer2Mobile = `9844${rand.toString().slice(0, 6)}`;

  // Setup: 2 Farmers and 2 Buyers
  console.log("[Setup] Registering and authenticating Farmers and Buyers...");

  // Farmer 1
  await post("/api/auth/register", {
    mobile: farmer1Mobile,
    password: "Password@123",
    role: "farmer",
    name: `Farmer Ramesh ${rand}`,
    location: "Nashik, Maharashtra",
  });
  const logF1 = await post("/api/auth/login", { mobile: farmer1Mobile, password: "Password@123", role: "farmer" });
  assert(logF1.ok, `Farmer 1 login failed: ${JSON.stringify(logF1.data)}`);
  const farmer1 = { user: logF1.data.user, token: logF1.data.token, mobile: farmer1Mobile, password: "Password@123" };

  // Farmer 2
  await post("/api/auth/register", {
    mobile: farmer2Mobile,
    password: "Password@123",
    role: "farmer",
    name: `Farmer Suresh ${rand}`,
    location: "Nagpur, Maharashtra",
  });
  const logF2 = await post("/api/auth/login", { mobile: farmer2Mobile, password: "Password@123", role: "farmer" });
  assert(logF2.ok, `Farmer 2 login failed: ${JSON.stringify(logF2.data)}`);
  const farmer2 = { user: logF2.data.user, token: logF2.data.token, mobile: farmer2Mobile, password: "Password@123" };

  // Buyer 1
  await post("/api/auth/register", {
    mobile: buyer1Mobile,
    password: "Password@123",
    role: "wholesaler",
    name: `Bulk Buyer Agarwal ${rand}`,
    businessName: `Agarwal Agro Trading ${rand}`,
    location: "Azadpur Mandi, Delhi",
  });
  const logB1 = await post("/api/auth/login", { mobile: buyer1Mobile, password: "Password@123", role: "wholesaler" });
  assert(logB1.ok, `Buyer 1 login failed: ${JSON.stringify(logB1.data)}`);
  const buyer1 = { user: logB1.data.user, token: logB1.data.token, mobile: buyer1Mobile, password: "Password@123" };

  // Buyer 2
  await post("/api/auth/register", {
    mobile: buyer2Mobile,
    password: "Password@123",
    role: "wholesaler",
    name: `Bulk Buyer Singhania ${rand}`,
    businessName: `Singhania Enterprises ${rand}`,
    location: "Vashi Mandi, Mumbai",
  });
  const logB2 = await post("/api/auth/login", { mobile: buyer2Mobile, password: "Password@123", role: "wholesaler" });
  assert(logB2.ok, `Buyer 2 login failed: ${JSON.stringify(logB2.data)}`);
  const buyer2 = { user: logB2.data.user, token: logB2.data.token, mobile: buyer2Mobile, password: "Password@123" };

  console.log("✓ Authenticated Farmer 1, Farmer 2, Buyer 1, Buyer 2.\n");

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 1: FLOW A — FARMER ACCEPTS ORDER (ORDER_REQUESTED -> ORDER_CONFIRMED)
  // ──────────────────────────────────────────────────────────────────────────
  console.log("[TEST 1: Flow A] Farmer 1 publishes Produce listing...");
  const pubRes1 = await post("/api/farmer/produce", {
    cropName: `Fresh Tomato ${rand}`,
    variety: "Desi Grade A",
    quantity: 600,
    unit: "kg",
    expectedPrice: 35,
    qualityGrade: "A",
    farmerDeclaredGrade: "A",
    availability: "Ready to Sell",
    location: "Nashik Farm Gate",
  }, farmer1.token);
  assert(pubRes1.ok, `Farmer 1 publish failed: ${JSON.stringify(pubRes1.data)}`);
  const produce1 = pubRes1.data.produce;
  const produceId1 = produce1._id || produce1.id;
  console.log(`✓ Produce published. ID: ${produceId1} (600 kg @ ₹35/kg)`);

  console.log("\n[TEST 1] Buyer 1 places order request for 200 kg @ ₹35/kg...");
  const orderRes1 = await post("/api/orders", {
    produceId: produceId1,
    crop: produce1.cropName,
    quantity: 200,
    unit: "kg",
    price: 35,
    totalAmount: 7000,
    status: "ORDER_REQUESTED",
    deliveryAddress: "Shop 42, Azadpur Mandi, New Delhi",
  }, buyer1.token);
  assert(orderRes1.ok && orderRes1.data.success, `Order request creation failed: ${JSON.stringify(orderRes1.data)}`);
  const orderId1 = orderRes1.data.orderId;
  assert(orderRes1.data.order.status === "ORDER_REQUESTED", "Initial order status must be ORDER_REQUESTED");
  console.log(`✓ Order request created. Order ID: ${orderId1}, Status: ${orderRes1.data.order.status}`);

  console.log("\n[TEST 1] Farmer 1 fetches incoming orders to review order request...");
  const farmerOrdersRes1 = await get("/api/orders/farmer", farmer1.token);
  assert(farmerOrdersRes1.ok && Array.isArray(farmerOrdersRes1.data.orders), "Farmer 1 orders should be an array");
  const matchingOrder1 = farmerOrdersRes1.data.orders.find((o) => o.id === orderId1 || o.orderId === orderId1);
  assert(matchingOrder1, "Farmer 1 must see the new order request");
  assert(matchingOrder1.status === "ORDER_REQUESTED", "Order status must be ORDER_REQUESTED in Farmer Dashboard");
  assert(matchingOrder1.buyerName === buyer1.user.name, "Buyer reference must match");
  console.log(`✓ Farmer 1 sees order request with required fields: Crop=${matchingOrder1.crop}, Qty=${matchingOrder1.quantity}, Price=₹${matchingOrder1.price}, Buyer=${matchingOrder1.buyerName}, OrderID=${matchingOrder1.id}`);

  console.log("\n[TEST 1] Farmer 1 clicks [Accept Order] (POST /api/orders/:orderId/accept)...");
  const acceptRes = await post(`/api/orders/${orderId1}/accept`, { note: "Order accepted by Farmer Ramesh" }, farmer1.token);
  assert(acceptRes.ok && acceptRes.data.success, `Farmer 1 accept order must succeed: ${JSON.stringify(acceptRes.data)}`);
  assert(acceptRes.data.status === "ORDER_CONFIRMED", "Returned status must be ORDER_CONFIRMED");
  console.log(`✓ Order successfully accepted. Status updated to: ${acceptRes.data.status}`);

  console.log("\n[TEST 1] Verifying that the SAME MongoDB record was updated without duplicate records...");
  const farmerOrdersAfterAcceptRes = await get("/api/orders/farmer", farmer1.token);
  const allMatchesAfterAccept = farmerOrdersAfterAcceptRes.data.orders.filter((o) => o.id === orderId1 || o.orderId === orderId1);
  assert(allMatchesAfterAccept.length === 1, "There must be exactly ONE record for this order (no duplicates)");
  assert(allMatchesAfterAccept[0].status === "ORDER_CONFIRMED", "Order status must be ORDER_CONFIRMED");
  console.log("✓ Verified: Exact same MongoDB record updated, no duplicates created.");

  console.log("\n[TEST 1] Bulk Buyer 1 fetches orders (GET /api/orders/buyer) to verify they see ORDER_CONFIRMED...");
  const buyerOrdersRes1 = await get("/api/orders/buyer", buyer1.token);
  const buyerMatching1 = buyerOrdersRes1.data.orders.find((o) => o.id === orderId1 || o.orderId === orderId1);
  assert(buyerMatching1, "Buyer 1 must see the order in their history");
  assert(buyerMatching1.status === "ORDER_CONFIRMED", `Buyer 1 must see ORDER_CONFIRMED (got ${buyerMatching1.status})`);
  console.log(`✓ Bulk Buyer 1 sees updated status: ${buyerMatching1.status}`);

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 2: FLOW B — FARMER DECLINES ORDER & RESTORES INVENTORY
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n----------------------------------------------------------------");
  console.log("[TEST 2: Flow B] Farmer 1 publishes another listing to test Decline...");
  const pubRes2 = await post("/api/farmer/produce", {
    cropName: `Organic Cauliflower ${rand}`,
    variety: "Snowball",
    quantity: 500,
    unit: "kg",
    expectedPrice: 25,
    qualityGrade: "A",
    farmerDeclaredGrade: "A",
    availability: "Ready to Sell",
  }, farmer1.token);
  assert(pubRes2.ok, `Farmer 1 publish produce 2 failed: ${JSON.stringify(pubRes2.data)}`);
  const produce2 = pubRes2.data.produce;
  const produceId2 = produce2._id || produce2.id;
  console.log(`✓ Produce 2 published. ID: ${produceId2} (500 kg initial quantity)`);

  console.log("\n[TEST 2] Buyer 2 places order request for 150 kg (DB inventory decrements to 350 kg)...");
  const orderRes2 = await post("/api/orders", {
    produceId: produceId2,
    crop: produce2.cropName,
    quantity: 150,
    unit: "kg",
    price: 25,
    totalAmount: 3750,
    status: "ORDER_REQUESTED",
    deliveryAddress: "Sector 18, Vashi Mandi, Navi Mumbai",
  }, buyer2.token);
  const orderId2 = orderRes2.data.orderId;
  assert(orderRes2.ok && orderRes2.data.success, "Order request 2 should succeed");
  console.log(`✓ Order request 2 created. Order ID: ${orderId2}, Status: ${orderRes2.data.order.status}`);

  // Check inventory after request
  const checkProdBeforeDecline = await get("/api/farmer/produce", farmer1.token);
  const prodBeforeDecline = checkProdBeforeDecline.data.produce?.find((p) => String(p.id || p._id) === String(produceId2));
  const qtyBeforeDecline = prodBeforeDecline?.quantity ?? prodBeforeDecline?.availableQuantity;
  assert(Number(qtyBeforeDecline) === 350, `Available quantity should be 350 kg before decline (got ${qtyBeforeDecline})`);
  console.log(`✓ Produce quantity before decline: ${qtyBeforeDecline} kg`);

  console.log("\n[TEST 2] Farmer 1 clicks [Decline] (POST /api/orders/:orderId/decline)...");
  const declineRes = await post(`/api/orders/${orderId2}/decline`, { reason: "Stock allocated to existing contract" }, farmer1.token);
  assert(declineRes.ok && declineRes.data.success, `Farmer 1 decline order must succeed: ${JSON.stringify(declineRes.data)}`);
  assert(declineRes.data.status === "ORDER_DECLINED", "Returned status must be ORDER_DECLINED");
  console.log(`✓ Order successfully declined. Status updated to: ${declineRes.data.status}`);

  console.log("\n[TEST 2] Verifying inventory restoration in MongoDB (should be back to 500 kg)...");
  const checkProdAfterDecline = await get("/api/farmer/produce", farmer1.token);
  const prodAfterDecline = checkProdAfterDecline.data.produce?.find((p) => String(p.id || p._id) === String(produceId2));
  const qtyAfterDecline = prodAfterDecline?.quantity ?? prodAfterDecline?.availableQuantity;
  assert(Number(qtyAfterDecline) === 500, `Available quantity must be restored to 500 kg after decline (got ${qtyAfterDecline})`);
  console.log(`✓ Verified: MongoDB availableQuantity restored to ${qtyAfterDecline} kg.`);

  console.log("\n[TEST 2] Bulk Buyer 2 fetches orders (GET /api/orders/buyer) to verify they see ORDER_DECLINED...");
  const buyerOrdersRes2 = await get("/api/orders/buyer", buyer2.token);
  const buyerMatching2 = buyerOrdersRes2.data.orders.find((o) => o.id === orderId2 || o.orderId === orderId2);
  assert(buyerMatching2, "Buyer 2 must see the order in their history");
  assert(buyerMatching2.status === "ORDER_DECLINED", `Buyer 2 must see ORDER_DECLINED (got ${buyerMatching2.status})`);
  console.log(`✓ Bulk Buyer 2 sees updated status: ${buyerMatching2.status}`);

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 3: SECURITY ISOLATION & UNAUTHORIZED ACCESS PREVENTION
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n----------------------------------------------------------------");
  console.log("[TEST 3: Security Isolation] Farmer 2 attempts to accept/decline Farmer 1's order...");
  
  // Create a new order for Farmer 1
  const orderRes3 = await post("/api/orders", {
    produceId: produceId1,
    crop: produce1.cropName,
    quantity: 50,
    unit: "kg",
    price: 35,
    totalAmount: 1750,
    status: "ORDER_REQUESTED",
  }, buyer1.token);
  const orderId3 = orderRes3.data.orderId;

  // Farmer 2 attempts to accept Farmer 1's order
  const unauthorizedAccept = await post(`/api/orders/${orderId3}/accept`, { note: "Malicious accept" }, farmer2.token);
  assert(unauthorizedAccept.status === 403, `Farmer 2 must receive 403 Forbidden (got ${unauthorizedAccept.status})`);
  console.log("✓ Unauthorized accept blocked with 403 Forbidden.");

  // Farmer 2 attempts to decline Farmer 1's order
  const unauthorizedDecline = await post(`/api/orders/${orderId3}/decline`, { reason: "Malicious decline" }, farmer2.token);
  assert(unauthorizedDecline.status === 403, `Farmer 2 must receive 403 Forbidden (got ${unauthorizedDecline.status})`);
  console.log("✓ Unauthorized decline blocked with 403 Forbidden.");

  // Unauthenticated request (no token)
  const unauthNoToken = await post(`/api/orders/${orderId3}/accept`, {});
  assert(unauthNoToken.status === 401, `Unauthenticated request must receive 401 Unauthorized (got ${unauthNoToken.status})`);
  console.log("✓ Unauthenticated request blocked with 401 Unauthorized.");

  // Non-existent order
  const notFoundRes = await post(`/api/orders/KR-NONEXISTENT-999/accept`, {}, farmer1.token);
  assert(notFoundRes.status === 404, `Non-existent order must return 404 (got ${notFoundRes.status})`);
  console.log("✓ Non-existent order returns 404 Not Found.");

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 4: DUPLICATE ACTION PREVENTION
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n----------------------------------------------------------------");
  console.log("[TEST 4: Duplicate Action Prevention] Testing double-accept and accept-after-decline...");
  
  // Farmer 1 accepts order 3
  const validAccept3 = await post(`/api/orders/${orderId3}/accept`, {}, farmer1.token);
  assert(validAccept3.ok, "First accept must succeed");
  console.log("✓ Initial accept succeeded. Status is now ORDER_CONFIRMED.");

  // Re-accepting order 3 (duplicate action)
  const duplicateAccept = await post(`/api/orders/${orderId3}/accept`, {}, farmer1.token);
  assert(duplicateAccept.status === 400, `Re-accepting must return 400 Bad Request (got ${duplicateAccept.status})`);
  assert(duplicateAccept.data.error === "invalid_status", "Error should be invalid_status");
  console.log(`✓ Duplicate accept rejected: "${duplicateAccept.data.message}"`);

  // Declining after already accepting
  const declineAfterAccept = await post(`/api/orders/${orderId3}/decline`, {}, farmer1.token);
  assert(declineAfterAccept.status === 400, `Decline after accept must return 400 Bad Request (got ${declineAfterAccept.status})`);
  console.log("✓ Decline after confirmed rejected with 400 Bad Request.");

  // Accepting after already declining (on order 2)
  const acceptAfterDecline = await post(`/api/orders/${orderId2}/accept`, {}, farmer1.token);
  assert(acceptAfterDecline.status === 400, `Accept after decline must return 400 Bad Request (got ${acceptAfterDecline.status})`);
  console.log("✓ Accept after declined rejected with 400 Bad Request.");

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 5: PERSISTENCE TESTING (Refresh & Re-login)
  // ──────────────────────────────────────────────────────────────────────────
  console.log("\n----------------------------------------------------------------");
  console.log("[TEST 5: Persistence] Testing state persistence across refresh and fresh login...");

  // Simulating fresh login for Farmer 1
  const freshLoginFarmer = await post("/api/auth/login", { mobile: farmer1.mobile, password: farmer1.password, role: "farmer" });
  const freshFarmerToken = freshLoginFarmer.data.token;

  // Simulating fresh login for Buyer 1
  const freshLoginBuyer = await post("/api/auth/login", { mobile: buyer1.mobile, password: buyer1.password, role: "wholesaler" });
  const freshBuyerToken = freshLoginBuyer.data.token;

  // Verify farmer still sees ORDER_CONFIRMED for order 1 & 3, and ORDER_DECLINED for order 2
  const reloadedFarmerOrders = await get("/api/orders/farmer", freshFarmerToken);
  const reloadedFarmerData = reloadedFarmerOrders.data.orders;
  const ord1ReloadedFarmer = reloadedFarmerData.find((o) => o.id === orderId1 || o.orderId === orderId1);
  const ord2ReloadedFarmer = reloadedFarmerData.find((o) => o.id === orderId2 || o.orderId === orderId2);
  const ord3ReloadedFarmer = reloadedFarmerData.find((o) => o.id === orderId3 || o.orderId === orderId3);
  assert(ord1ReloadedFarmer.status === "ORDER_CONFIRMED", "Order 1 must persist as ORDER_CONFIRMED");
  assert(ord2ReloadedFarmer.status === "ORDER_DECLINED", "Order 2 must persist as ORDER_DECLINED");
  assert(ord3ReloadedFarmer.status === "ORDER_CONFIRMED", "Order 3 must persist as ORDER_CONFIRMED");
  console.log("✓ Farmer login/refresh persistence verified for all orders.");

  // Verify buyer still sees ORDER_CONFIRMED for order 1 & 3
  const reloadedBuyerOrders = await get("/api/orders/buyer", freshBuyerToken);
  const reloadedBuyerData = reloadedBuyerOrders.data.orders;
  const ord1ReloadedBuyer = reloadedBuyerData.find((o) => o.id === orderId1 || o.orderId === orderId1);
  const ord3ReloadedBuyer = reloadedBuyerData.find((o) => o.id === orderId3 || o.orderId === orderId3);
  assert(ord1ReloadedBuyer.status === "ORDER_CONFIRMED", "Buyer must see persisted ORDER_CONFIRMED for Order 1");
  assert(ord3ReloadedBuyer.status === "ORDER_CONFIRMED", "Buyer must see persisted ORDER_CONFIRMED for Order 3");
  console.log("✓ Buyer login/refresh persistence verified.");

  console.log("\n================================================================");
  console.log("   🎉 ALL PHASE 2 FARMER ACCEPT/DECLINE TESTS PASSED!          ");
  console.log("================================================================\n");
}

runPhase2Tests().catch((err) => {
  console.error("FATAL TEST FAILURE:", err);
  process.exit(1);
});
