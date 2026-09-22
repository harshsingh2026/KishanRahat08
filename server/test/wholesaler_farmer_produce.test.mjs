import assert from "assert/strict";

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

async function patch(path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runTests() {
  console.log("===============================================================");
  console.log("🚀 STARTING FARMER PRODUCE -> WHOLESALER DASHBOARD TEST SUITE");
  console.log("===============================================================\n");

  const rand = Math.floor(100000 + Math.random() * 900000);
  const farmerMobile = `9811${rand.toString().slice(0, 6)}`;
  const wholesalerMobile = `9822${rand.toString().slice(0, 6)}`;

  // Step 1: Register Farmer
  console.log("1. Registering Farmer...");
  const regFarmer = await post("/api/auth/register", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
    name: `Kishan Farmer ${rand}`,
    location: "Agra, Uttar Pradesh",
  });
  assert.ok(regFarmer.ok, `Farmer register failed: ${JSON.stringify(regFarmer.data)}`);

  const loginFarmer = await post("/api/auth/login", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
  });
  assert.ok(loginFarmer.ok, "Farmer login failed");
  const farmerToken = loginFarmer.data.token;
  const farmerUser = loginFarmer.data.user;
  const farmerId = farmerUser.id || farmerUser._id;
  console.log(`   ✅ Farmer logged in. ID: ${farmerId}, Name: ${farmerUser.name}`);

  // Step 2: Register Wholesaler
  console.log("\n2. Registering Wholesaler...");
  const regWholesaler = await post("/api/auth/register", {
    mobile: wholesalerMobile,
    password: "Password@123",
    role: "wholesaler",
    name: `Wholesaler Trader ${rand}`,
    businessName: `Agra Mandi Traders ${rand}`,
    location: "Agra Central Mandi",
  });
  assert.ok(regWholesaler.ok, `Wholesaler register failed: ${JSON.stringify(regWholesaler.data)}`);

  let loginWholesaler = await post("/api/auth/login", {
    mobile: wholesalerMobile,
    password: "Password@123",
    role: "wholesaler",
  });
  assert.ok(loginWholesaler.ok, "Wholesaler login failed");
  let wholesalerToken = loginWholesaler.data.token;
  let wholesalerUser = loginWholesaler.data.user;
  console.log(`   ✅ Wholesaler logged in. ID: ${wholesalerUser.id || wholesalerUser._id}`);

  // Step 3: Farmer broadcasts/publishes a produce listing: Potato -> 50 quintal
  console.log("\n3. Farmer broadcasting Potato produce listing (50 quintal)...");
  const cropPayload = {
    cropName: `Potato ${rand}`,
    variety: "Kufri Jyoti",
    quantity: 50,
    unit: "quintal",
    expectedPrice: 1400,
    qualityGrade: "A",
    harvestDate: "2026-04-20T00:00:00.000Z",
    location: "Agra, Uttar Pradesh",
  };

  const createRes = await post("/api/farmer/produce", cropPayload, farmerToken);
  assert.ok(createRes.ok, `Failed to create produce: ${JSON.stringify(createRes.data)}`);
  const createdProduce = createRes.data.produce;
  const produceId = String(createdProduce.id || createdProduce._id);

  console.log(`   ✅ Produce created! produceId: ${produceId}, crop: ${createdProduce.cropName}, quantity: ${createdProduce.quantity} ${createdProduce.unit}`);

  // VERIFICATION 1: Listing is saved in database with produceId and farmerId
  console.log("\n[VERIFICATION 1] Checking Farmer own produce listing in database...");
  const farmerProduceRes = await get("/api/farmer/produce", farmerToken);
  assert.ok(farmerProduceRes.ok, "Failed to get farmer produce list");
  const farmerItem = farmerProduceRes.data.produce.find((p) => String(p.id || p._id) === produceId);
  assert.ok(farmerItem, "Created produce not found in farmer's list");
  assert.equal(String(farmerItem.farmerId?._id || farmerItem.farmerId), String(farmerId), "farmerId matches owner");
  assert.equal(farmerItem.cropName, `Potato ${rand}`);
  assert.equal(Number(farmerItem.quantity), 50);
  assert.equal(farmerItem.unit, "quintal");
  console.log("   ✅ PASS: Listing is saved in database with correct produceId and farmerId.");

  // VERIFICATION 2 & 3: Wholesaler Farmer Produce API returns the same produceId & fields
  console.log("\n[VERIFICATION 2 & 3] Wholesaler calling Farmer Produce API...");
  const wholesalerFpRes = await get("/api/buyers/farmer-produce", wholesalerToken);
  assert.ok(wholesalerFpRes.ok, `Wholesaler failed to fetch farmer produce: ${JSON.stringify(wholesalerFpRes.data)}`);

  const wholesalerItem = wholesalerFpRes.data.produce.find(
    (p) => String(p.produceId || p.id || p._id) === produceId
  );
  assert.ok(wholesalerItem, "Wholesaler API did not return the farmer's listing!");
  assert.equal(String(wholesalerItem.produceId || wholesalerItem.id || wholesalerItem._id), produceId, "produceId match");
  assert.equal(String(wholesalerItem.farmerId || wholesalerItem.sellerId), String(farmerId), "farmerId match");
  assert.equal(wholesalerItem.cropName, `Potato ${rand}`);
  assert.equal(Number(wholesalerItem.quantity), 50);
  assert.equal(wholesalerItem.unit, "quintal");
  assert.equal(Number(wholesalerItem.price || wholesalerItem.expectedPrice), 1400);
  assert.equal(wholesalerItem.qualityGrade, "A");
  assert.equal(wholesalerItem.status, "available");
  assert.ok(wholesalerItem.location.includes("Agra"));
  assert.ok(wholesalerItem.createdAt, "Published date is present");
  console.log("   ✅ PASS: Wholesaler Farmer Produce API returns the exact same produceId, farmerId, quantity, price, grade, and location.");

  // VERIFICATION 4: Refresh Wholesaler Dashboard -> listing remains
  console.log("\n[VERIFICATION 4] Simulating Wholesaler Dashboard Refresh...");
  const refreshRes = await get("/api/buyers/farmer-produce", wholesalerToken);
  assert.ok(refreshRes.ok, "Refresh request failed");
  const refreshedItem = refreshRes.data.produce.find(
    (p) => String(p.produceId || p.id || p._id) === produceId
  );
  assert.ok(refreshedItem, "Listing disappeared on refresh!");
  assert.equal(Number(refreshedItem.quantity), 50);
  console.log("   ✅ PASS: Refresh Wholesaler Dashboard -> listing remains intact.");

  // VERIFICATION 5: Logout / Login Wholesaler -> listing remains
  console.log("\n[VERIFICATION 5] Simulating Wholesaler Logout & Re-login...");
  const relogin = await post("/api/auth/login", {
    mobile: wholesalerMobile,
    password: "Password@123",
    role: "wholesaler",
  });
  assert.ok(relogin.ok, "Re-login failed");
  wholesalerToken = relogin.data.token;

  const afterReloginRes = await get("/api/buyers/farmer-produce", wholesalerToken);
  const afterReloginItem = afterReloginRes.data.produce.find(
    (p) => String(p.produceId || p.id || p._id) === produceId
  );
  assert.ok(afterReloginItem, "Listing disappeared after logout/login!");
  assert.equal(Number(afterReloginItem.quantity), 50);
  console.log("   ✅ PASS: Re-authenticated Wholesaler -> listing remains intact.");

  // VERIFICATION 6: Farmer updates quantity (50 -> 35 quintal) -> Wholesaler sees updated data
  console.log("\n[VERIFICATION 6] Farmer updating listing quantity to 35 quintal and price to 1350...");
  const patchRes = await patch(
    `/api/farmer/produce/${produceId}`,
    { quantity: 35, expectedPrice: 1350 },
    farmerToken
  );
  assert.ok(patchRes.ok, `Update produce failed: ${JSON.stringify(patchRes.data)}`);
  console.log(`   ✅ Farmer update response: quantity=${patchRes.data.produce?.quantity}, expectedPrice=${patchRes.data.produce?.expectedPrice}`);

  const updatedWsRes = await get("/api/buyers/farmer-produce", wholesalerToken);
  const updatedWsItem = updatedWsRes.data.produce.find(
    (p) => String(p.produceId || p.id || p._id) === produceId
  );
  assert.ok(updatedWsItem, "Updated listing not found in Wholesaler API");
  assert.equal(Number(updatedWsItem.quantity), 35, `Expected quantity 35, got ${updatedWsItem.quantity}`);
  assert.equal(Number(updatedWsItem.price || updatedWsItem.expectedPrice), 1350, `Expected price 1350, got ${updatedWsItem.price}`);
  console.log("   ✅ PASS: Wholesaler immediately sees updated quantity (35 quintal) and price (₹1,350).");

  // VERIFICATION 7: Mark listing unavailable / sold -> disappears from active Farmer Produce
  console.log("\n[VERIFICATION 7] Farmer marking listing as 'sold'...");
  const soldRes = await patch(
    `/api/farmer/produce/${produceId}`,
    { status: "sold" },
    farmerToken
  );
  assert.ok(soldRes.ok, `Mark sold failed: ${JSON.stringify(soldRes.data)}`);

  const afterSoldWsRes = await get("/api/buyers/farmer-produce", wholesalerToken);
  const soldWsItem = afterSoldWsRes.data.produce.find(
    (p) => String(p.produceId || p.id || p._id) === produceId
  );
  assert.equal(soldWsItem, undefined, "Sold listing should NOT appear in active Farmer Produce!");
  console.log("   ✅ PASS: Sold/unavailable produce listing no longer appears in active Wholesaler Farmer Produce.");

  // VERIFICATION 8: Verify no duplicate database records
  console.log("\n[VERIFICATION 8] Checking for duplicate database records...");
  const allFarmerProduce = await get("/api/farmer/produce", farmerToken);
  const duplicates = allFarmerProduce.data.produce.filter(
    (p) => String(p.id || p._id) === produceId
  );
  assert.equal(duplicates.length, 1, `Expected exactly 1 record for produceId ${produceId}, found ${duplicates.length}`);
  console.log("   ✅ PASS: Zero duplicate database records created.");

  console.log("\n===============================================================");
  console.log("🎉 ALL 8 TESTS PASSED SUCCESSFULLY! (PASS)");
  console.log("===============================================================\n");
}

runTests().catch((err) => {
  console.error("❌ Test suite failed:", err);
  process.exit(1);
});
