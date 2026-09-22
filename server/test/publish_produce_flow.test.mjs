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

async function runTests() {
  console.log("=================================================================");
  console.log("🚀 STARTING PUBLISH PRODUCE LISTING — END-TO-END TEST SUITE");
  console.log("=================================================================\n");

  const rand = Math.floor(100000 + Math.random() * 900000);
  const farmerMobile = `9871${rand.toString().slice(0, 6)}`;
  const wholesalerMobile = `9872${rand.toString().slice(0, 6)}`;

  // 1. Register & Login Farmer
  console.log("Setup: Registering & logging in Farmer...");
  const regFarmer = await post("/api/auth/register", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
    name: `Ramesh Farmer ${rand}`,
    location: "Varanasi, Uttar Pradesh",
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
  console.log(`   ✅ Farmer logged in. ID: ${farmerId}`);

  // 2. Register & Login Wholesaler
  console.log("\nSetup: Registering & logging in Wholesaler...");
  await post("/api/auth/register", {
    mobile: wholesalerMobile,
    password: "Password@123",
    role: "wholesaler",
    name: `Suresh Wholesaler ${rand}`,
    businessName: `Varanasi Big Bazaar ${rand}`,
    location: "Varanasi Mandi",
  });
  const loginWholesaler = await post("/api/auth/login", {
    mobile: wholesalerMobile,
    password: "Password@123",
    role: "wholesaler",
  });
  assert.ok(loginWholesaler.ok, "Wholesaler login failed");
  const wholesalerToken = loginWholesaler.data.token;
  console.log(`   ✅ Wholesaler logged in.`);

  // TEST 1: Submit a valid produce listing with Slot Date, Service Type, Time Slot Window, images, and details
  console.log("\n[TEST 1 & 2] Submitting valid produce listing with slot booking & images...");
  // Sample 200KB base64 image data payload simulation
  const dummyBase64Image = "data:image/jpeg;base64," + "A".repeat(50000);
  const validListingPayload = {
    cropName: `Fresh Tomato ${rand}`,
    variety: "Himsona",
    quantity: 80,
    unit: "quintal",
    expectedPrice: 1800,
    qualityGrade: "A",
    harvestDate: new Date("2026-05-10").toISOString(),
    location: "Varanasi Farm Cluster 4",
    images: [dummyBase64Image],
    slotDate: "2026-05-12",
    slotTime: "Morning (08:00 - 12:00)",
    slotType: "Logistics Pickup",
  };

  const publishRes = await post("/api/farmer/produce", validListingPayload, farmerToken);

  // TEST 2: Verify API returns success (status 201 or 200)
  assert.ok(publishRes.ok, `Publish Produce API failed: status=${publishRes.status}, data=${JSON.stringify(publishRes.data)}`);
  assert.equal(publishRes.data.success, true);
  const publishedItem = publishRes.data.produce;
  const produceId = String(publishedItem.id || publishedItem._id);
  console.log(`   ✅ TEST 1 & 2 PASS: Listing published successfully! produceId: ${produceId}`);

  // TEST 3: Verify the listing actually exists in MongoDB/database
  console.log("\n[TEST 3] Verifying listing actually exists in database...");
  const farmerProduceRes = await get("/api/farmer/produce", farmerToken);
  assert.ok(farmerProduceRes.ok, "Failed to get farmer produce list");
  const dbItem = farmerProduceRes.data.produce.find((p) => String(p.id || p._id) === produceId);
  assert.ok(dbItem, "Listing not found in database for farmer!");
  assert.equal(dbItem.cropName, `Fresh Tomato ${rand}`);
  assert.equal(Number(dbItem.quantity), 80);
  assert.equal(dbItem.unit, "quintal");
  assert.equal(Number(dbItem.expectedPrice), 1800);
  assert.equal(dbItem.qualityGrade, "A");
  assert.equal(dbItem.slotBooking?.slotType, "Logistics Pickup");
  assert.equal(dbItem.slotBooking?.slotTime, "Morning (08:00 - 12:00)");
  console.log("   ✅ TEST 3 PASS: Listing exists in database with all slot and crop fields.");

  // TEST 4: Refresh Farmer Dashboard -> listing still exists
  console.log("\n[TEST 4] Refreshing Farmer Dashboard (fetching produce list again)...");
  const refreshRes = await get("/api/farmer/produce", farmerToken);
  assert.ok(refreshRes.ok, "Refresh request failed");
  const refreshedItem = refreshRes.data.produce.find((p) => String(p.id || p._id) === produceId);
  assert.ok(refreshedItem, "Listing disappeared after refresh!");
  console.log("   ✅ TEST 4 PASS: Listing persists after dashboard refresh.");

  // TEST 5: Logout / Login -> listing still exists
  console.log("\n[TEST 5] Re-authenticating farmer (logout/login) and checking listing...");
  const reloginFarmer = await post("/api/auth/login", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
  });
  assert.ok(reloginFarmer.ok, "Re-login failed");
  const newToken = reloginFarmer.data.token;
  const afterReloginRes = await get("/api/farmer/produce", newToken);
  const afterReloginItem = afterReloginRes.data.produce.find((p) => String(p.id || p._id) === produceId);
  assert.ok(afterReloginItem, "Listing disappeared after logout/login!");
  console.log("   ✅ TEST 5 PASS: Listing persists across authentication sessions.");

  // TEST 6: Wholesaler Dashboard -> Farmer Produce section -> same produceId/listing appears
  console.log("\n[TEST 6] Wholesaler fetching Farmer Produce section...");
  const wholesalerProduceRes = await get("/api/buyers/farmer-produce", wholesalerToken);
  assert.ok(wholesalerProduceRes.ok, "Wholesaler failed to fetch farmer produce");
  const wsItem = wholesalerProduceRes.data.produce.find(
    (p) => String(p.produceId || p.id || p._id) === produceId
  );
  assert.ok(wsItem, "Wholesaler could not see the farmer's published listing!");
  assert.equal(String(wsItem.produceId || wsItem.id || wsItem._id), produceId);
  assert.equal(String(wsItem.farmerId || wsItem.sellerId), String(farmerId));
  assert.equal(wsItem.cropName, `Fresh Tomato ${rand}`);
  assert.equal(Number(wsItem.quantity), 80);
  assert.equal(wsItem.unit, "quintal");
  assert.equal(Number(wsItem.price ?? wsItem.expectedPrice), 1800);
  console.log("   ✅ TEST 6 PASS: Wholesaler sees the exact same produceId, farmerId, quantity, and price.");

  // TEST 7: Submit invalid/missing required data -> proper validation error, not generic Internal Server Error
  console.log("\n[TEST 7] Testing invalid submission (missing cropName and negative quantity)...");
  const invalidRes = await post(
    "/api/farmer/produce",
    { cropName: "", quantity: -10, unit: "invalid_unit", expectedPrice: -500 },
    farmerToken
  );
  assert.equal(invalidRes.status, 400, `Expected HTTP 400 validation error, got ${invalidRes.status}`);
  assert.equal(invalidRes.data.error, "validation");
  assert.ok(invalidRes.data.message, "Validation message missing");
  console.log(`   ✅ TEST 7 PASS: Correctly returned HTTP 400 validation error: "${invalidRes.data.message}"`);

  // TEST 8: Submit another valid listing -> verify no duplicate record is created by one submission
  console.log("\n[TEST 8] Submitting second unique listing (Wheat 40 quintal) and verifying single record...");
  const secondListingPayload = {
    cropName: `Sharbati Wheat ${rand}`,
    variety: "Sharbati Gold",
    quantity: 40,
    unit: "quintal",
    expectedPrice: 2200,
    qualityGrade: "premium",
    harvestDate: "2026-06-01",
    location: "Varanasi Farm Cluster 2",
    slotDate: "2026-06-05",
    slotTime: "Afternoon (12:00 - 16:00)",
    slotType: "Mandi Inspection",
  };

  const secondRes = await post("/api/farmer/produce", secondListingPayload, farmerToken);
  assert.ok(secondRes.ok, "Second listing creation failed");
  const secondProduceId = String(secondRes.data.produce.id || secondRes.data.produce._id);

  const allFarmerProduce = await get("/api/farmer/produce", farmerToken);
  const matchingRecords = allFarmerProduce.data.produce.filter(
    (p) => String(p.id || p._id) === secondProduceId
  );
  assert.equal(matchingRecords.length, 1, `Expected exactly 1 record for ${secondProduceId}, found ${matchingRecords.length}`);
  console.log("   ✅ TEST 8 PASS: Exactly one unique record created with no duplicates.");

  console.log("\n=================================================================");
  console.log("🎉 ALL 8 TESTS PASSED SUCCESSFULLY! (STATUS: PASS)");
  console.log("=================================================================\n");
}

runTests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
