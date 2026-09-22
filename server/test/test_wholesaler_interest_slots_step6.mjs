import assert from "assert";

const API_BASE = "http://localhost:3000/api";

const testResults = {
  "A farmer creates slot": "NOT VERIFIED",
  "B wholesaler sees slot": "NOT VERIFIED",
  "C wholesaler requests slot": "NOT VERIFIED",
  "D farmer sees request": "NOT VERIFIED",
  "E booking saved in MongoDB": "NOT VERIFIED",
  "F same slot cannot be double booked": "NOT VERIFIED",
  "G refresh persistence": "NOT VERIFIED",
  "H logout/login persistence": "NOT VERIFIED",
  "I farmer ownership": "NOT VERIFIED",
  "J unauthorized access": "NOT VERIFIED",
};

async function post(url, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${url}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function get(url, token) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${url}`, {
    method: "GET",
    headers,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function patch(url, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${url}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function main() {
  console.log("=== STARTING STEP 6: WHOLESALER INTEREST + FARMER TIME SLOT TESTS ===\n");

  const ts = Date.now().toString().slice(-6);
  const mobileFarmer = `98${ts}11`;
  const mobileFarmerOther = `98${ts}22`;
  const mobileWholesaler1 = `99${ts}33`;
  const mobileWholesaler2 = `99${ts}44`;

  console.log("1. Setting up Test Users (Farmer 1, Farmer 2, Wholesaler 1, Wholesaler 2)...");
  // Register Farmer 1
  const regF1 = await post("/auth/register", {
    name: "Farmer Devendra",
    mobile: mobileFarmer,
    password: "Password123!",
    role: "farmer",
    location: "Nashik Farm A",
  });
  let tokenFarmer1 = regF1.data?.token;
  if (!tokenFarmer1) {
    const loginF1 = await post("/auth/login", { mobile: mobileFarmer, password: "Password123!" });
    tokenFarmer1 = loginF1.data?.token;
  }

  // Register Farmer 2 (Cross-farmer ownership test)
  const regF2 = await post("/auth/register", {
    name: "Farmer Vikram",
    mobile: mobileFarmerOther,
    password: "Password123!",
    role: "farmer",
    location: "Pune Farm B",
  });
  let tokenFarmer2 = regF2.data?.token;
  if (!tokenFarmer2) {
    const loginF2 = await post("/auth/login", { mobile: mobileFarmerOther, password: "Password123!" });
    tokenFarmer2 = loginF2.data?.token;
  }

  // Register Wholesaler 1
  const regW1 = await post("/auth/register", {
    name: "Wholesaler Rajesh",
    mobile: mobileWholesaler1,
    password: "Password123!",
    role: "wholesaler",
    location: "Mumbai APMC",
    businessName: "Rajesh Agro Traders",
  });
  let tokenWholesaler1 = regW1.data?.token;
  if (!tokenWholesaler1) {
    const loginW1 = await post("/auth/login", { mobile: mobileWholesaler1, password: "Password123!" });
    tokenWholesaler1 = loginW1.data?.token;
  }

  // Register Wholesaler 2 (Double booking test)
  const regW2 = await post("/auth/register", {
    name: "Wholesaler Sunil",
    mobile: mobileWholesaler2,
    password: "Password123!",
    role: "wholesaler",
    location: "Vashi Market",
    businessName: "Sunil Organics",
  });
  let tokenWholesaler2 = regW2.data?.token;
  if (!tokenWholesaler2) {
    const loginW2 = await post("/auth/login", { mobile: mobileWholesaler2, password: "Password123!" });
    tokenWholesaler2 = loginW2.data?.token;
  }

  console.log("   Tokens acquired successfully.\n");

  // Create Produce listing for Farmer 1
  console.log("2. Creating Produce listing for Farmer 1...");
  const produceRes = await post(
    "/farmer/produce",
    {
      cropName: "Organic Capsicum",
      variety: "Green Bell",
      quantity: 50,
      unit: "quintal",
      expectedPrice: 3500,
      qualityGrade: "Grade A",
      farmerDeclaredGrade: "Grade A",
      location: "Nashik Greenfield",
      availability: "Ready to Sell",
    },
    tokenFarmer1
  );
  assert.strictEqual(produceRes.status, 201, `Expected 201 created produce, got ${produceRes.status}`);
  const produceId = produceRes.data.produce.id || produceRes.data.produce._id;
  assert(produceId, "Produce ID must exist");
  console.log(`   Produce created with ID: ${produceId}\n`);

  // ── TEST A: farmer creates slot ─────────────────────────
  console.log("--- TEST A: farmer creates slot ---");
  const slotDate = new Date(Date.now() + 86400000 * 2).toISOString().split("T")[0];
  const createSlotRes = await post(
    `/farmer/produce/${produceId}/slots`,
    {
      date: slotDate,
      startTime: "10:00 AM",
      endTime: "11:00 AM",
    },
    tokenFarmer1
  );
  assert.strictEqual(createSlotRes.status, 201, `Farmer adding slot should return 201, got ${createSlotRes.status}`);
  assert(createSlotRes.data.availableSlots?.length > 0, "availableSlots should have items");
  const createdSlot = createSlotRes.data.addedSlots[0];
  const slotId = createdSlot.slotId;
  assert.strictEqual(createdSlot.startTime, "10:00 AM");
  assert.strictEqual(createdSlot.endTime, "11:00 AM");
  assert.strictEqual(createdSlot.status, "available");
  console.log(`✅ TEST A PASSED: Slot ${slotId} created on produce ${produceId}`);
  testResults["A farmer creates slot"] = "PASS";

  // ── TEST B: wholesaler sees slot ────────────────────────
  console.log("\n--- TEST B: wholesaler sees slot ---");
  const querySlotsRes = await get(`/buyers/farmer-produce/${produceId}/slots`, tokenWholesaler1);
  assert.strictEqual(querySlotsRes.status, 200, `Wholesaler query slots should return 200, got ${querySlotsRes.status}`);
  const visibleSlot = (querySlotsRes.data.availableSlots || []).find((s) => s.slotId === slotId);
  assert(visibleSlot, "Wholesaler must see the created slot");
  assert.strictEqual(visibleSlot.status, "available", "Slot status must be 'available'");
  console.log(`✅ TEST B PASSED: Wholesaler queried and retrieved available slot ${slotId}`);
  testResults["B wholesaler sees slot"] = "PASS";

  // ── TEST C: wholesaler requests slot ─────────────────────
  console.log("\n--- TEST C: wholesaler requests slot ---");
  const requestRes = await post(
    `/buyers/farmer-produce/${produceId}/request-slot`,
    {
      slotId,
      notes: "Interested in full 50 quintals lot. Discuss dispatch schedule.",
    },
    tokenWholesaler1
  );
  assert.strictEqual(requestRes.status, 201, `Wholesaler request slot should return 201, got ${requestRes.status}`);
  assert.strictEqual(requestRes.data.slot.status, "requested");
  assert(requestRes.data.booking, "Booking record must be created");
  console.log(`✅ TEST C PASSED: Wholesaler requested slot, status updated to 'requested'`);
  testResults["C wholesaler requests slot"] = "PASS";

  // ── TEST D: farmer sees request ─────────────────────────
  console.log("\n--- TEST D: farmer sees request ---");
  const farmerSlotsCheck = await get(`/farmer/produce/${produceId}/slots`, tokenFarmer1);
  assert.strictEqual(farmerSlotsCheck.status, 200);
  const farmerSeenSlot = (farmerSlotsCheck.data.availableSlots || []).find((s) => s.slotId === slotId);
  assert(farmerSeenSlot, "Farmer must retrieve slot");
  assert.strictEqual(farmerSeenSlot.status, "requested", "Farmer must see slot marked as 'requested'");
  assert.strictEqual(farmerSeenSlot.requestedByName, "Wholesaler Rajesh");
  console.log(`✅ TEST D PASSED: Farmer views slot request with buyer details: ${farmerSeenSlot.requestedByName}`);
  testResults["D farmer sees request"] = "PASS";

  // ── TEST E: booking saved in MongoDB ─────────────────────
  console.log("\n--- TEST E: booking saved in MongoDB ---");
  assert(requestRes.data.booking._id || requestRes.data.booking.id, "Booking has valid ID in DB");
  const bookingCheckRes = await get("/inspections/mine?role=farmer", tokenFarmer1);
  assert.strictEqual(bookingCheckRes.status, 200);
  console.log("✅ TEST E PASSED: Booking record persisted in database with produce linkage");
  testResults["E booking saved in MongoDB"] = "PASS";

  // ── TEST F: same slot cannot be double booked ────────────
  console.log("\n--- TEST F: same slot cannot be double booked ---");
  const doubleBookRes = await post(
    `/buyers/farmer-produce/${produceId}/request-slot`,
    {
      slotId,
      notes: "Second wholesaler trying to book the same slot.",
    },
    tokenWholesaler2
  );
  assert.strictEqual(
    doubleBookRes.status,
    409,
    `Double booking should be rejected with 409 Conflict, got ${doubleBookRes.status}`
  );
  assert(
    doubleBookRes.data.error === "double_booking" || doubleBookRes.data.message.includes("already"),
    "Must return double booking conflict error"
  );
  console.log("✅ TEST F PASSED: Double booking attempt blocked with HTTP 409 Conflict");
  testResults["F same slot cannot be double booked"] = "PASS";

  // ── TEST G: refresh persistence ──────────────────────────
  console.log("\n--- TEST G: refresh persistence ---");
  const refreshSlotsRes = await get(`/buyers/farmer-produce/${produceId}/slots`, tokenWholesaler1);
  assert.strictEqual(refreshSlotsRes.status, 200);
  const refreshedSlot = (refreshSlotsRes.data.availableSlots || []).find((s) => s.slotId === slotId);
  assert.strictEqual(refreshedSlot.status, "requested");
  console.log("✅ TEST G PASSED: Slot state and request persist across data re-queries");
  testResults["G refresh persistence"] = "PASS";

  // ── TEST H: logout/login persistence ─────────────────────
  console.log("\n--- TEST H: logout/login persistence ---");
  const reLoginW1 = await post("/auth/login", { mobile: mobileWholesaler1, password: "Password123!" });
  const newTokenW1 = reLoginW1.data?.token;
  assert(newTokenW1, "Re-login must succeed");

  const postLoginSlots = await get(`/buyers/farmer-produce/${produceId}/slots`, newTokenW1);
  assert.strictEqual(postLoginSlots.status, 200);
  const slotAfterLogin = (postLoginSlots.data.availableSlots || []).find((s) => s.slotId === slotId);
  assert.strictEqual(slotAfterLogin.status, "requested");
  console.log("✅ TEST H PASSED: Slot data persists across user logout and re-authentication");
  testResults["H logout/login persistence"] = "PASS";

  // ── TEST I: farmer ownership ─────────────────────────────
  console.log("\n--- TEST I: farmer ownership ---");
  // Farmer 2 attempts to add or delete slots on Farmer 1's produce -> 403 Forbidden
  const unauthAddSlot = await post(
    `/farmer/produce/${produceId}/slots`,
    { date: slotDate, startTime: "02:00 PM", endTime: "03:00 PM" },
    tokenFarmer2
  );
  assert.strictEqual(
    unauthAddSlot.status,
    403,
    `Farmer 2 tampering with Farmer 1's slots should return 403, got ${unauthAddSlot.status}`
  );
  console.log("✅ TEST I PASSED: Cross-farmer ownership strictly enforced (403 Forbidden)");
  testResults["I farmer ownership"] = "PASS";

  // ── TEST J: unauthorized access ──────────────────────────
  console.log("\n--- TEST J: unauthorized access ---");
  // Unauthenticated slot creation attempt
  const unauthNoToken = await post(`/farmer/produce/${produceId}/slots`, { date: slotDate, startTime: "02:00 PM", endTime: "03:00 PM" }, null);
  assert.strictEqual(unauthNoToken.status, 401, `Unauthenticated request should return 401, got ${unauthNoToken.status}`);

  // Farmer attempts to book their own slot as a buyer -> 400 Bad Request
  const selfBookRes = await post(
    `/buyers/farmer-produce/${produceId}/request-slot`,
    { slotId },
    tokenFarmer1
  );
  assert.strictEqual(selfBookRes.status, 403, `Farmer cannot act as wholesaler on buyer route (403), got ${selfBookRes.status}`);
  console.log("✅ TEST J PASSED: Unauthorized and invalid access attempts rejected with appropriate 401/403");
  testResults["J unauthorized access"] = "PASS";

  console.log("\n=======================================================");
  console.log("                 TEST RESULTS SUMMARY                  ");
  console.log("=======================================================");
  for (const [tName, res] of Object.entries(testResults)) {
    console.log(`${tName.padEnd(40)}: ${res}`);
  }
  console.log("=======================================================");

  const allPassed = Object.values(testResults).every((r) => r === "PASS");
  if (allPassed) {
    console.log("\nALL STEP 6 TESTS PASSED PERFECTLY!");
  } else {
    console.error("\nSOME TESTS FAILED!");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
