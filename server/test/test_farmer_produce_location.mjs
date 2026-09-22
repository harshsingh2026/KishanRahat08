import fs from "fs";

const API_BASE = "http://localhost:3000";

async function runTests() {
  console.log("=== STARTING STEP 3: FARMER PRODUCE LOCATION & GPS TESTS ===\n");
  const results = {};

  const randomDigits = Math.floor(10000000 + Math.random() * 90000000);
  const farmerPhone = `98${randomDigits}`;
  const password = "password123";

  console.log(`1. Registering & logging in test farmer (${farmerPhone})...`);
  await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mobile: farmerPhone,
      name: "Test Farmer GPS Location",
      role: "farmer",
      password,
      location: "Cuttack, Odisha",
    }),
  });

  const loginRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mobile: farmerPhone,
      password,
      role: "farmer",
    }),
  });
  const loginData = await loginRes.json();
  const farmerToken = loginData.token;

  if (!farmerToken) {
    console.error("Farmer authentication failed!");
    process.exit(1);
  }
  console.log("   Farmer logged in successfully.");

  // ── TEST A: GPS allowed (simulating browser geolocation permission granted) ─
  console.log("\n--- TEST A: GPS allowed ---");
  const testLatitude = 20.2961;
  const testLongitude = 85.8245;
  const testAccuracy = 15;

  const gpsPayload = {
    cropName: "Tomato",
    variety: "Hybrid",
    quantity: 120,
    unit: "kg",
    expectedPrice: 35,
    qualityGrade: "Grade A",
    location: "Bhubaneswar Farm Sector 4",
    latitude: testLatitude,
    longitude: testLongitude,
    locationAccuracy: testAccuracy,
    locationSource: "gps",
    coordinates: [testLongitude, testLatitude],
    availability: "Ready to Sell",
  };

  const createGpsRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${farmerToken}`,
    },
    body: JSON.stringify(gpsPayload),
  });
  const createGpsData = await createGpsRes.json();
  const gpsProduce = createGpsData.produce;

  if (createGpsRes.status === 201 && gpsProduce) {
    results["A"] = "PASS";
    console.log("✅ TEST A PASSED: Produce listing created with GPS location request");
  } else {
    results["A"] = "FAIL";
    console.error("❌ TEST A FAILED:", createGpsData);
  }

  // ── TEST B: Coordinates saved ──────────────────────────────────────────
  console.log("\n--- TEST B: Coordinates saved ---");
  const savedLat = gpsProduce?.latitude ?? gpsProduce?.coordinates?.[1];
  const savedLng = gpsProduce?.longitude ?? gpsProduce?.coordinates?.[0];

  if (
    Math.abs(Number(savedLat) - testLatitude) < 0.0001 &&
    Math.abs(Number(savedLng) - testLongitude) < 0.0001 &&
    gpsProduce?.location === "Bhubaneswar Farm Sector 4"
  ) {
    results["B"] = "PASS";
    console.log(`✅ TEST B PASSED: Latitude (${savedLat}) and Longitude (${savedLng}) accurately saved with readable name '${gpsProduce.location}'`);
  } else {
    results["B"] = "FAIL";
    console.error("❌ TEST B FAILED: Coordinates not properly saved:", gpsProduce);
  }

  // ── TEST C: MongoDB / Store verification ───────────────────────────────
  console.log("\n--- TEST C: MongoDB / Store verification ---");
  const fetchProduceRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    headers: { Authorization: `Bearer ${farmerToken}` },
  });
  const fetchProduceData = await fetchProduceRes.json();
  const foundGpsProduce = (fetchProduceData.produce || []).find(
    (p) => (p._id || p.id) === (gpsProduce?._id || gpsProduce?.id)
  );

  if (
    foundGpsProduce &&
    Math.abs(Number(foundGpsProduce.latitude ?? foundGpsProduce.coordinates?.[1]) - testLatitude) < 0.0001 &&
    Math.abs(Number(foundGpsProduce.longitude ?? foundGpsProduce.coordinates?.[0]) - testLongitude) < 0.0001
  ) {
    results["C"] = "PASS";
    console.log("✅ TEST C PASSED: Verified in database/store with exact GPS coordinates and location");
  } else {
    results["C"] = "FAIL";
    console.error("❌ TEST C FAILED:", foundGpsProduce);
  }

  // ── TEST D: Refresh persistence ────────────────────────────────────────
  console.log("\n--- TEST D: Refresh persistence ---");
  const refreshRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    headers: { Authorization: `Bearer ${farmerToken}` },
  });
  const refreshData = await refreshRes.json();
  const refreshedItem = (refreshData.produce || []).find(
    (p) => (p._id || p.id) === (gpsProduce?._id || gpsProduce?.id)
  );

  if (
    refreshedItem &&
    refreshedItem.latitude !== null &&
    refreshedItem.longitude !== null &&
    refreshedItem.location
  ) {
    results["D"] = "PASS";
    console.log("✅ TEST D PASSED: Coordinates and readable location intact upon data reload");
  } else {
    results["D"] = "FAIL";
    console.error("❌ TEST D FAILED:", refreshedItem);
  }

  // ── TEST E: Logout/Login persistence ───────────────────────────────────
  console.log("\n--- TEST E: Logout/Login persistence ---");
  const reLoginRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile: farmerPhone, password, role: "farmer" }),
  });
  const reLoginData = await reLoginRes.json();
  const reLoginToken = reLoginData.token;

  const reFetchRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    headers: { Authorization: `Bearer ${reLoginToken}` },
  });
  const reFetchData = await reFetchRes.json();
  const reFound = (reFetchData.produce || []).find(
    (p) => (p._id || p.id) === (gpsProduce?._id || gpsProduce?.id)
  );

  if (
    reFound &&
    Math.abs(Number(reFound.latitude ?? reFound.coordinates?.[1]) - testLatitude) < 0.0001 &&
    Math.abs(Number(reFound.longitude ?? reFound.coordinates?.[0]) - testLongitude) < 0.0001
  ) {
    results["E"] = "PASS";
    console.log("✅ TEST E PASSED: Coordinates persist cleanly after logout and re-login");
  } else {
    results["E"] = "FAIL";
    console.error("❌ TEST E FAILED:", reFound);
  }

  // ── TEST F: GPS denied (simulating user rejecting browser location prompt) ──
  console.log("\n--- TEST F: GPS denied (no GPS forced) ---");
  // When GPS permission is denied by user, no GPS coordinates are sent, only manual location string
  const manualOnlyPayload = {
    cropName: "Wheat",
    variety: "Sharbati",
    quantity: 200,
    unit: "kg",
    expectedPrice: 28,
    qualityGrade: "Grade B",
    location: "Khurda Rural Village",
    locationSource: "manual",
    availability: "Ready to Sell",
  };

  const createManualRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${farmerToken}`,
    },
    body: JSON.stringify(manualOnlyPayload),
  });
  const createManualData = await createManualRes.json();
  const manualProduce = createManualData.produce;

  if (createManualRes.status === 201 && manualProduce && manualProduce.location === "Khurda Rural Village") {
    results["F"] = "PASS";
    console.log("✅ TEST F PASSED: GPS is not forced when permission is denied; listing succeeds with manual location");
  } else {
    results["F"] = "FAIL";
    console.error("❌ TEST F FAILED:", createManualData);
  }

  // ── TEST G: Manual location fallback ──────────────────────────────────
  console.log("\n--- TEST G: Manual location fallback ---");
  if (
    manualProduce &&
    manualProduce.location === "Khurda Rural Village" &&
    (manualProduce.locationSource === "manual" || !manualProduce.locationSource || manualProduce.locationSource === "default")
  ) {
    results["G"] = "PASS";
    console.log(`✅ TEST G PASSED: Manual location '${manualProduce.location}' functions as complete fallback`);
  } else {
    results["G"] = "FAIL";
    console.error("❌ TEST G FAILED:", manualProduce);
  }

  // ── TEST H: Invalid coordinate handling ────────────────────────────────
  console.log("\n--- TEST H: Invalid coordinate handling ---");
  // Test invalid latitude (> 90)
  const invalidLatRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${farmerToken}`,
    },
    body: JSON.stringify({
      cropName: "Onion",
      quantity: 50,
      unit: "kg",
      expectedPrice: 30,
      location: "Test Farm",
      latitude: 195.5, // INVALID latitude
      longitude: 85.0,
      availability: "Ready to Sell",
    }),
  });

  // Test non-numeric latitude
  const invalidTypeRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${farmerToken}`,
    },
    body: JSON.stringify({
      cropName: "Onion",
      quantity: 50,
      unit: "kg",
      expectedPrice: 30,
      location: "Test Farm",
      latitude: "NOT_A_NUMBER",
      longitude: 85.0,
      availability: "Ready to Sell",
    }),
  });

  if (invalidLatRes.status === 400 && invalidTypeRes.status === 400) {
    results["H"] = "PASS";
    console.log("✅ TEST H PASSED: Invalid coordinates (> 90 or non-numeric) properly rejected (400 validation error)");
  } else {
    results["H"] = "FAIL";
    console.error("❌ TEST H FAILED: Invalid coordinates were not rejected:", invalidLatRes.status, invalidTypeRes.status);
  }

  // ── TEST I: Same produceId relationship ────────────────────────────────
  console.log("\n--- TEST I: Same produceId relationship ---");
  // Verify that GPS coordinates belong to the SAME Produce record/ID and are not split across other collections
  const pId = gpsProduce?._id || gpsProduce?.id;
  const listingId = createGpsData.listing?._id || createGpsData.listing?.id;

  if (
    pId &&
    (gpsProduce.latitude === testLatitude || Number(gpsProduce.coordinates?.[1]) === testLatitude) &&
    (createGpsData.listing?.produceId === pId || createGpsData.listing?.produceId?.toString() === pId.toString())
  ) {
    results["I"] = "PASS";
    console.log(`✅ TEST I PASSED: GPS coordinates bound directly to the same Produce record (${pId})`);
  } else {
    results["I"] = "FAIL";
    console.error("❌ TEST I FAILED: Relationship broken:", { pId, listingId, gpsProduce });
  }

  // ── TEST J: No fake/random coordinates ─────────────────────────────────
  console.log("\n--- TEST J: No fake/random coordinates ---");
  // Check that saved coordinates strictly match the genuine input and are not Math.random() generated
  if (
    Number(gpsProduce.latitude) === testLatitude &&
    Number(gpsProduce.longitude) === testLongitude &&
    Number(gpsProduce.latitude) !== 0
  ) {
    results["J"] = "PASS";
    console.log("✅ TEST J PASSED: Coordinates are exact deterministic user/device inputs, zero random/fake data");
  } else {
    results["J"] = "FAIL";
    console.error("❌ TEST J FAILED: Fake/random coordinates detected");
  }

  console.log("\n=======================================================");
  console.log("                 TEST RESULTS SUMMARY                  ");
  console.log("=======================================================");
  for (const [tKey, status] of Object.entries(results)) {
    console.log(`TEST ${tKey}: ${status}`);
  }
  console.log("=======================================================\n");

  const allPassed = Object.values(results).every((s) => s === "PASS");
  if (!allPassed) {
    console.error("SOME TESTS FAILED!");
    process.exit(1);
  } else {
    console.log("ALL STEP 3 TESTS PASSED PERFECTLY!");
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error("Step 3 Test execution failed with error:", err);
  process.exit(1);
});
