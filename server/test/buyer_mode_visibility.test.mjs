import assert from "assert";

const BASE_URL = "http://localhost:3000/api";

async function post(path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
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
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, { headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runTests() {
  console.log("==================================================");
  console.log("STARTING FARMER PRODUCE BUYER MODE VISIBILITY TESTS");
  console.log("==================================================");

  const randSuffix = Math.floor(1000 + Math.random() * 9000);
  const rand1 = Math.floor(10000000 + Math.random() * 90000000);
  const rand2 = Math.floor(10000000 + Math.random() * 90000000);
  const rand3 = Math.floor(10000000 + Math.random() * 90000000);
  const farmerMobile = `98${String(rand1).slice(0, 8)}`;
  const retailerMobile = `98${String(rand2).slice(0, 8)}`;
  const wholesalerMobile = `98${String(rand3).slice(0, 8)}`;

  // 1. Register / Login Farmer
  console.log("\n[SETUP] Registering/logging in Farmer, Retailer, Wholesaler...");
  await post("/auth/register", {
    name: "Test Farmer",
    mobile: farmerMobile,
    role: "farmer",
    password: "Password123!",
    location: "Ranchi, Jharkhand",
  });
  const farmerLogin = await post("/auth/login", { mobile: farmerMobile, password: "Password123!" });
  const farmerToken = farmerLogin.data.token;
  assert(farmerToken, `Farmer token required: ${JSON.stringify(farmerLogin.data)}`);

  // 2. Register / Login Retailer
  await post("/auth/register", {
    name: "Test Retailer",
    mobile: retailerMobile,
    role: "retailer",
    password: "Password123!",
    location: "Ranchi, Jharkhand",
  });
  const retailerLogin = await post("/auth/login", { mobile: retailerMobile, password: "Password123!" });
  const retailerToken = retailerLogin.data.token;
  assert(retailerToken, `Retailer token required: ${JSON.stringify(retailerLogin.data)}`);

  // 3. Register / Login Wholesaler
  await post("/auth/register", {
    name: "Test Wholesaler",
    businessName: "Agro Wholesalers Ltd",
    mobile: wholesalerMobile,
    role: "wholesaler",
    password: "Password123!",
    location: "Ranchi, Jharkhand",
  });
  const wholesalerLogin = await post("/auth/login", { mobile: wholesalerMobile, password: "Password123!" });
  const wholesalerToken = wholesalerLogin.data.token;
  assert(wholesalerToken, `Wholesaler token required: ${JSON.stringify(wholesalerLogin.data)}`);
  console.log("✅ All user roles registered & logged in successfully.");

  // Helper to publish produce
  async function publishProduce(cropName, quantity, unit, price) {
    const res = await post("/farmer/produce", {
      cropName,
      variety: "Desi",
      quantity,
      unit,
      expectedPrice: price,
      qualityGrade: "A",
      location: "Ranchi, Jharkhand",
      slotDate: new Date().toISOString().slice(0, 10),
      slotTime: "Morning (08:00 - 12:00)",
      slotType: "Logistics Pickup",
    }, farmerToken);
    assert(res.ok, `Publish failed: ${JSON.stringify(res.data)}`);
    return res.data.produce || res.data.listing;
  }

  // Helper to query listings
  async function searchListings(mode, token) {
    const res = await get(`/listings/search?mode=${mode}`, token);
    assert(res.ok, `Search failed: ${JSON.stringify(res.data)}`);
    return res.data.listings || [];
  }

  // ─── TEST 1: Farmer publishes 5 kg Potato ───
  console.log("\n--- TEST 1: 5 kg Potato (1 <= qty < 10 kg -> CONSUMER) ---");
  const p1 = await publishProduce("Potato_T1_" + randSuffix, 5, "kg", 20);
  const p1Id = String(p1._id || p1.id);

  const t1Consumer = await searchListings("CONSUMER", retailerToken);
  const t1Kirana = await searchListings("KIRANA", retailerToken);
  const t1Bulk = await searchListings("BULK", wholesalerToken);

  const t1InConsumer = t1Consumer.some((l) => String(l.produceId) === p1Id || String(l.id) === p1Id || String(l._id) === p1Id);
  const t1InKirana = t1Kirana.some((l) => String(l.produceId) === p1Id || String(l.id) === p1Id || String(l._id) === p1Id);
  const t1InBulk = t1Bulk.some((l) => String(l.produceId) === p1Id || String(l.id) === p1Id || String(l._id) === p1Id);

  console.log(`Consumer Mode contains 5kg Potato: ${t1InConsumer}`);
  console.log(`Kirana Mode contains 5kg Potato: ${t1InKirana}`);
  console.log(`Bulk Buyer Mode contains 5kg Potato: ${t1InBulk}`);

  assert(t1InConsumer, "TEST 1 FAIL: 5 kg Potato must appear in Consumer mode");
  assert(!t1InKirana, "TEST 1 FAIL: 5 kg Potato must NOT appear in Kirana mode");
  assert(!t1InBulk, "TEST 1 FAIL: 5 kg Potato must NOT appear in Bulk Buyer mode");
  console.log("✅ TEST 1 PASSED: 5 kg Potato appears ONLY in Consumer mode.");

  // ─── TEST 2: Farmer publishes 50 kg Onion ───
  console.log("\n--- TEST 2: 50 kg Onion (10 <= qty <= 100 kg -> KIRANA) ---");
  const p2 = await publishProduce("Onion_T2_" + randSuffix, 50, "kg", 25);
  const p2Id = String(p2._id || p2.id);

  const t2Consumer = await searchListings("CONSUMER", retailerToken);
  const t2Kirana = await searchListings("KIRANA", retailerToken);
  const t2Bulk = await searchListings("BULK", wholesalerToken);

  const t2InConsumer = t2Consumer.some((l) => String(l.produceId) === p2Id || String(l.id) === p2Id || String(l._id) === p2Id);
  const t2InKirana = t2Kirana.some((l) => String(l.produceId) === p2Id || String(l.id) === p2Id || String(l._id) === p2Id);
  const t2InBulk = t2Bulk.some((l) => String(l.produceId) === p2Id || String(l.id) === p2Id || String(l._id) === p2Id);

  console.log(`Consumer Mode contains 50kg Onion: ${t2InConsumer}`);
  console.log(`Kirana Mode contains 50kg Onion: ${t2InKirana}`);
  console.log(`Bulk Buyer Mode contains 50kg Onion: ${t2InBulk}`);

  assert(!t2InConsumer, "TEST 2 FAIL: 50 kg Onion must NOT appear in Consumer mode");
  assert(t2InKirana, "TEST 2 FAIL: 50 kg Onion must appear in Kirana mode");
  assert(!t2InBulk, "TEST 2 FAIL: 50 kg Onion must NOT appear in Bulk Buyer mode");
  console.log("✅ TEST 2 PASSED: 50 kg Onion appears ONLY in Kirana mode.");

  // ─── TEST 3: Farmer publishes 200 kg Tomato ───
  console.log("\n--- TEST 3: 200 kg Tomato (> 100 kg -> BULK BUYER) ---");
  const p3 = await publishProduce("Tomato_T3_" + randSuffix, 200, "kg", 30);
  const p3Id = String(p3._id || p3.id);

  const t3Consumer = await searchListings("CONSUMER", retailerToken);
  const t3Kirana = await searchListings("KIRANA", retailerToken);
  const t3Bulk = await searchListings("BULK", wholesalerToken);

  const t3InConsumer = t3Consumer.some((l) => String(l.produceId) === p3Id || String(l.id) === p3Id || String(l._id) === p3Id);
  const t3InKirana = t3Kirana.some((l) => String(l.produceId) === p3Id || String(l.id) === p3Id || String(l._id) === p3Id);
  const t3InBulk = t3Bulk.some((l) => String(l.produceId) === p3Id || String(l.id) === p3Id || String(l._id) === p3Id);

  console.log(`Consumer Mode contains 200kg Tomato: ${t3InConsumer}`);
  console.log(`Kirana Mode contains 200kg Tomato: ${t3InKirana}`);
  console.log(`Bulk Buyer Mode contains 200kg Tomato: ${t3InBulk}`);

  assert(!t3InConsumer, "TEST 3 FAIL: 200 kg Tomato must NOT appear in Consumer mode");
  assert(!t3InKirana, "TEST 3 FAIL: 200 kg Tomato must NOT appear in Kirana mode");
  assert(t3InBulk, "TEST 3 FAIL: 200 kg Tomato must appear in Bulk Buyer mode");
  console.log("✅ TEST 3 PASSED: 200 kg Tomato appears ONLY in Bulk Buyer mode.");

  // ─── TEST 4: 200 kg listing -> purchase 120 kg -> remaining 80 kg -> Kirana ───
  console.log("\n--- TEST 4: 200 kg listing -> purchase 120 kg -> 80 kg remaining ---");
  const dynProd = await publishProduce("Dynamic_Transition_" + randSuffix, 200, "kg", 40);
  const dynId = String(dynProd._id || dynProd.id);

  // Initially in Bulk
  let curBulk = await searchListings("BULK", wholesalerToken);
  assert(curBulk.some((l) => String(l.produceId) === dynId || String(l.id) === dynId), "Should be in Bulk at 200 kg");

  // Purchase 120 kg via Retailer / Order API
  const matchedListing = curBulk.find((l) => String(l.produceId) === dynId || String(l.id) === dynId);
  const orderRes1 = await post("/retailer/orders", {
    sourcingMode: "KIRANA",
    items: [
      {
        listingId: matchedListing._id || matchedListing.id,
        produceId: dynId,
        cropName: "Dynamic_Transition_" + randSuffix,
        quantity: 60,
        unit: "kg",
        price: 40,
        unitPrice: 40,
      },
      {
        listingId: matchedListing._id || matchedListing.id,
        produceId: dynId,
        cropName: "Dynamic_Transition_" + randSuffix,
        quantity: 60,
        unit: "kg",
        price: 40,
        unitPrice: 40,
      },
    ],
    deliveryAddress: "Shop 12, Ranchi Mandi",
  }, retailerToken);
  assert(orderRes1.ok, `Order 1 failed: ${JSON.stringify(orderRes1.data)}`);

  // Now remaining should be 80 kg -> MUST appear in Kirana mode, NOT Bulk, NOT Consumer
  const t4Consumer = await searchListings("CONSUMER", retailerToken);
  const t4Kirana = await searchListings("KIRANA", retailerToken);
  const t4Bulk = await searchListings("BULK", wholesalerToken);

  const t4InConsumer = t4Consumer.some((l) => String(l.produceId) === dynId || String(l.id) === dynId);
  const t4InKirana = t4Kirana.some((l) => String(l.produceId) === dynId || String(l.id) === dynId);
  const t4InBulk = t4Bulk.some((l) => String(l.produceId) === dynId || String(l.id) === dynId);

  console.log(`Remaining 80kg: In Consumer: ${t4InConsumer}, In Kirana: ${t4InKirana}, In Bulk: ${t4InBulk}`);
  assert(!t4InConsumer, "TEST 4 FAIL: 80 kg listing must NOT appear in Consumer mode");
  assert(t4InKirana, "TEST 4 FAIL: 80 kg listing MUST appear in Kirana mode");
  assert(!t4InBulk, "TEST 4 FAIL: 80 kg listing must NOT appear in Bulk Buyer mode");
  console.log("✅ TEST 4 PASSED: 200 kg listing after 120 kg purchase (80 kg left) qualifies for Kirana mode.");

  // ─── TEST 5: 80 kg listing -> purchase 75 kg -> remaining 5 kg -> Consumer ───
  console.log("\n--- TEST 5: 80 kg listing -> purchase 75 kg -> 5 kg remaining ---");
  const orderRes2 = await post("/retailer/orders", {
    sourcingMode: "KIRANA",
    items: [
      {
        listingId: matchedListing._id || matchedListing.id,
        produceId: dynId,
        cropName: "Dynamic_Transition_" + randSuffix,
        quantity: 75,
        unit: "kg",
        price: 40,
        unitPrice: 40,
      },
    ],
    deliveryAddress: "Shop 12, Ranchi Mandi",
  }, retailerToken);
  assert(orderRes2.ok, `Order 2 failed: ${JSON.stringify(orderRes2.data)}`);

  // Now remaining should be 5 kg -> MUST appear in Consumer mode, NOT Kirana, NOT Bulk
  const t5Consumer = await searchListings("CONSUMER", retailerToken);
  const t5Kirana = await searchListings("KIRANA", retailerToken);
  const t5Bulk = await searchListings("BULK", wholesalerToken);

  const t5InConsumer = t5Consumer.some((l) => String(l.produceId) === dynId || String(l.id) === dynId);
  const t5InKirana = t5Kirana.some((l) => String(l.produceId) === dynId || String(l.id) === dynId);
  const t5InBulk = t5Bulk.some((l) => String(l.produceId) === dynId || String(l.id) === dynId);

  console.log(`Remaining 5kg: In Consumer: ${t5InConsumer}, In Kirana: ${t5InKirana}, In Bulk: ${t5InBulk}`);
  assert(t5InConsumer, "TEST 5 FAIL: 5 kg listing MUST appear in Consumer mode");
  assert(!t5InKirana, "TEST 5 FAIL: 5 kg listing must NOT appear in Kirana mode");
  assert(!t5InBulk, "TEST 5 FAIL: 5 kg listing must NOT appear in Bulk Buyer mode");
  console.log("✅ TEST 5 PASSED: 80 kg listing after 75 kg purchase (5 kg left) qualifies for Consumer mode.");

  // ─── TEST 6: 5 kg listing -> purchase 5 kg -> remaining 0 kg -> hidden from all ───
  console.log("\n--- TEST 6: 5 kg listing -> purchase 5 kg -> 0 kg remaining ---");
  const orderRes3 = await post("/retailer/orders", {
    sourcingMode: "CONSUMER",
    items: [
      {
        listingId: matchedListing._id || matchedListing.id,
        produceId: dynId,
        cropName: "Dynamic_Transition_" + randSuffix,
        quantity: 5,
        unit: "kg",
        price: 40,
        unitPrice: 40,
      },
    ],
    deliveryAddress: "Consumer Home, Ranchi",
  }, retailerToken);
  assert(orderRes3.ok, `Order 3 failed: ${JSON.stringify(orderRes3.data)}`);

  const t6Consumer = await searchListings("CONSUMER", retailerToken);
  const t6Kirana = await searchListings("KIRANA", retailerToken);
  const t6Bulk = await searchListings("BULK", wholesalerToken);

  const t6InConsumer = t6Consumer.some((l) => String(l.produceId) === dynId || String(l.id) === dynId);
  const t6InKirana = t6Kirana.some((l) => String(l.produceId) === dynId || String(l.id) === dynId);
  const t6InBulk = t6Bulk.some((l) => String(l.produceId) === dynId || String(l.id) === dynId);

  console.log(`Remaining 0kg: In Consumer: ${t6InConsumer}, In Kirana: ${t6InKirana}, In Bulk: ${t6InBulk}`);
  assert(!t6InConsumer, "TEST 6 FAIL: 0 kg listing must NOT appear in Consumer mode");
  assert(!t6InKirana, "TEST 6 FAIL: 0 kg listing must NOT appear in Kirana mode");
  assert(!t6InBulk, "TEST 6 FAIL: 0 kg listing must NOT appear in Bulk Buyer mode");
  console.log("✅ TEST 6 PASSED: 0 kg listing is completely hidden from all buyer modes.");

  // ─── TEST 7: Test kg, quintal and ton inputs and verify conversion to kg ───
  console.log("\n--- TEST 7: Unit Conversion (quintal, ton, kg) before visibility calculation ---");
  // 0.05 tonne = 50 kg -> Kirana
  const pTon = await publishProduce("Wheat_Ton_" + randSuffix, 0.05, "tonne", 25000);
  const pTonId = String(pTon._id || pTon.id);

  // 2 quintal = 200 kg -> Bulk
  const pQuintal = await publishProduce("Rice_Quintal_" + randSuffix, 2, "quintal", 3500);
  const pQuintalId = String(pQuintal._id || pQuintal.id);

  // 0.08 quintal = 8 kg -> Consumer
  const pSmallQ = await publishProduce("Ginger_SmallQ_" + randSuffix, 0.08, "quintal", 8000);
  const pSmallQId = String(pSmallQ._id || pSmallQ.id);

  const t7Consumer = await searchListings("CONSUMER", retailerToken);
  const t7Kirana = await searchListings("KIRANA", retailerToken);
  const t7Bulk = await searchListings("BULK", wholesalerToken);

  const tonInKirana = t7Kirana.some((l) => String(l.produceId) === pTonId || String(l.id) === pTonId);
  const quintalInBulk = t7Bulk.some((l) => String(l.produceId) === pQuintalId || String(l.id) === pQuintalId);
  const smallQInConsumer = t7Consumer.some((l) => String(l.produceId) === pSmallQId || String(l.id) === pSmallQId);

  console.log(`0.05 ton (50kg) in Kirana: ${tonInKirana}`);
  console.log(`2 quintal (200kg) in Bulk: ${quintalInBulk}`);
  console.log(`0.08 quintal (8kg) in Consumer: ${smallQInConsumer}`);

  assert(tonInKirana, "TEST 7 FAIL: 0.05 ton (50 kg) must appear in Kirana mode");
  assert(quintalInBulk, "TEST 7 FAIL: 2 quintal (200 kg) must appear in Bulk mode");
  assert(smallQInConsumer, "TEST 7 FAIL: 0.08 quintal (8 kg) must appear in Consumer mode");
  console.log("✅ TEST 7 PASSED: Accurate unit conversion for ton, quintal, and kg before buyer mode filtering.");

  // ─── TEST 8: Re-login / Token refresh test across all dashboards ───
  console.log("\n--- TEST 8: Re-login persistence across Consumer, Kirana, and Bulk Buyer modes ---");
  const fLogin = await post("/auth/login", { mobile: farmerMobile, password: "Password123!" });
  const rLogin = await post("/auth/login", { mobile: retailerMobile, password: "Password123!" });
  const wLogin = await post("/auth/login", { mobile: wholesalerMobile, password: "Password123!" });

  assert(fLogin.ok && rLogin.ok && wLogin.ok, "Re-login should succeed");

  const refreshedConsumer = await searchListings("CONSUMER", rLogin.data.token);
  const refreshedKirana = await searchListings("KIRANA", rLogin.data.token);
  const refreshedBulk = await searchListings("BULK", wLogin.data.token);

  assert(refreshedConsumer.some((l) => String(l.produceId) === p1Id || String(l.id) === p1Id), "5kg Potato still in Consumer mode after re-login");
  assert(refreshedKirana.some((l) => String(l.produceId) === p2Id || String(l.id) === p2Id), "50kg Onion still in Kirana mode after re-login");
  assert(refreshedBulk.some((l) => String(l.produceId) === p3Id || String(l.id) === p3Id), "200kg Tomato still in Bulk mode after re-login");
  console.log("✅ TEST 8 PASSED: Re-login and persistent MongoDB state verified across all buyer modes.");

  console.log("\n==================================================");
  console.log("ALL TESTS (TEST 1 to TEST 8) PASSED 100% SUCCESSFULLY!");
  console.log("==================================================");
}

runTests().catch((err) => {
  console.error("❌ TEST FAILED:", err);
  process.exit(1);
});
