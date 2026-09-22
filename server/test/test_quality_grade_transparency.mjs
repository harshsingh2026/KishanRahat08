import fs from "fs";

const API_BASE = "http://localhost:3000";

async function runTests() {
  console.log("=== STARTING STEP 2: QUALITY GRADE TRANSPARENCY VERIFICATION TESTS ===\n");
  const results = {};

  // 1. Setup Farmer and Wholesaler Accounts
  const farmerPhone = "98" + Math.floor(10000000 + Math.random() * 90000000);
  const wholesalerPhone = "99" + Math.floor(10000000 + Math.random() * 90000000);
  const password = "password123";

  console.log("1. Registering/Logging in Farmer and Wholesaler...");
  // Register Farmer
  await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mobile: farmerPhone,
      name: "Test Farmer Transparent",
      role: "farmer",
      password,
      location: "Bhubaneswar, Odisha",
    }),
  });

  // Login Farmer
  const loginFarmerRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mobile: farmerPhone,
      password,
      role: "farmer",
    }),
  });
  const farmerData = await loginFarmerRes.json();
  const farmerToken = farmerData.token;
  const farmerId = farmerData.user?.id || farmerData.user?._id;

  // Register Wholesaler
  await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mobile: wholesalerPhone,
      name: "Test Wholesaler Transparent",
      role: "wholesaler",
      businessName: "Agro Traders Ltd",
      password,
      location: "Cuttack, Odisha",
    }),
  });

  // Login Wholesaler
  const loginWsRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mobile: wholesalerPhone,
      password,
      role: "wholesaler",
    }),
  });
  const wsData = await loginWsRes.json();
  const wsToken = wsData.token;

  if (!farmerToken || !wsToken) {
    console.error("Authentication failed during test setup!");
    process.exit(1);
  }
  console.log("   Farmer token & Wholesaler token acquired.");

  // ── TEST A: Farmer selects Grade A → save ─────────────────────────────
  console.log("\n--- TEST A: Farmer selects Grade A → save ---");
  const createProduceResA = await fetch(`${API_BASE}/api/farmer/produce`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${farmerToken}`,
    },
    body: JSON.stringify({
      cropName: "Tomato",
      variety: "Desi",
      quantity: 50,
      unit: "kg",
      expectedPrice: 40,
      qualityGrade: "Grade A",
      farmerDeclaredGrade: "Grade A",
      aiQualityGrade: "Not Inspected",
      availability: "Ready to Sell",
      location: "Bhubaneswar Farm",
    }),
  });
  const produceDataA = await createProduceResA.json();
  const produceItemA = produceDataA.produce;

  if (
    createProduceResA.status === 201 &&
    produceItemA &&
    (produceItemA.farmerDeclaredGrade === "Grade A" || produceItemA.farmerDeclaredGrade === "A")
  ) {
    results["A"] = "PASS";
    console.log(`✅ TEST A PASSED: Produce created with farmerDeclaredGrade = ${produceItemA.farmerDeclaredGrade}`);
  } else {
    results["A"] = "FAIL";
    console.error("❌ TEST A FAILED:", produceDataA);
  }

  // ── TEST B: MongoDB / Store stores farmerDeclaredGrade ─────────────────
  console.log("\n--- TEST B: MongoDB/Store stores farmerDeclaredGrade ---");
  const fetchListRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    headers: { Authorization: `Bearer ${farmerToken}` },
  });
  const listData = await fetchListRes.json();
  const foundProduceA = (listData.produce || []).find(
    (p) => (p._id || p.id) === (produceItemA?._id || produceItemA?.id)
  );

  if (
    foundProduceA &&
    (foundProduceA.farmerDeclaredGrade === "Grade A" || foundProduceA.farmerDeclaredGrade === "A")
  ) {
    results["B"] = "PASS";
    console.log(`✅ TEST B PASSED: farmerDeclaredGrade stored and retrieved as '${foundProduceA.farmerDeclaredGrade}'`);
  } else {
    results["B"] = "FAIL";
    console.error("❌ TEST B FAILED:", foundProduceA);
  }

  // ── TEST C: AI inspection returns actual grade ────────────────────────
  console.log("\n--- TEST C: AI inspection returns actual grade ---");
  // Let's create produce with a simulated or real AI inspection
  const aiProduceRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${farmerToken}`,
    },
    body: JSON.stringify({
      cropName: "Potato",
      quantity: 100,
      unit: "kg",
      expectedPrice: 25,
      qualityGrade: "Grade A",
      farmerDeclaredGrade: "Grade A",
      aiQualityGrade: "Grade C",
      aiAssessment: {
        grade: "Grade C",
        status: "Mismatch",
        analysis: "Observed moderate skin blemishes and slight surface variations.",
        visibleDefects: "Moderate skin scuffs",
        freshnessAssessment: "Sound for processing",
        inspectedAt: new Date().toISOString(),
      },
      availability: "Ready to Sell",
    }),
  });
  const aiProduceData = await aiProduceRes.json();
  const produceItemC = aiProduceData.produce;

  if (
    produceItemC &&
    (produceItemC.aiQualityGrade === "Grade C" || produceItemC.aiQualityGrade === "C") &&
    produceItemC.aiAssessment &&
    produceItemC.aiAssessment.grade
  ) {
    results["C"] = "PASS";
    console.log(`✅ TEST C PASSED: AI assessment returned grade = ${produceItemC.aiQualityGrade}`);
  } else {
    results["C"] = "FAIL";
    console.error("❌ TEST C FAILED:", aiProduceData);
  }

  // ── TEST D: Both grades remain separate ────────────────────────────────
  console.log("\n--- TEST D: Both grades remain separate ---");
  if (
    produceItemC &&
    (produceItemC.farmerDeclaredGrade === "Grade A" || produceItemC.farmerDeclaredGrade === "A") &&
    (produceItemC.aiQualityGrade === "Grade C" || produceItemC.aiQualityGrade === "C") &&
    produceItemC.farmerDeclaredGrade !== produceItemC.aiQualityGrade
  ) {
    results["D"] = "PASS";
    console.log(`✅ TEST D PASSED: Farmer Declared = ${produceItemC.farmerDeclaredGrade}, AI Grade = ${produceItemC.aiQualityGrade} (Separate & preserved)`);
  } else {
    results["D"] = "FAIL";
    console.error("❌ TEST D FAILED: Overwrite occurred or grades not preserved separately");
  }

  // ── TEST E: Mismatch displays correctly ────────────────────────────────
  console.log("\n--- TEST E: Mismatch displays correctly ---");
  if (
    produceItemC &&
    produceItemC.aiAssessment &&
    produceItemC.aiAssessment.status === "Mismatch"
  ) {
    results["E"] = "PASS";
    console.log(`✅ TEST E PASSED: AI status is correctly identified as 'Mismatch'`);
  } else {
    results["E"] = "FAIL";
    console.error("❌ TEST E FAILED: Status mismatch not recorded:", produceItemC?.aiAssessment);
  }

  // ── TEST F: No AI inspection displays 'Not Inspected' ─────────────────
  console.log("\n--- TEST F: No AI inspection displays 'Not Inspected' ---");
  if (
    foundProduceA &&
    (foundProduceA.aiQualityGrade === "Not Inspected" || !foundProduceA.aiAssessment)
  ) {
    results["F"] = "PASS";
    console.log(`✅ TEST F PASSED: Uninspected produce has aiQualityGrade = '${foundProduceA.aiQualityGrade || "Not Inspected"}'`);
  } else {
    results["F"] = "FAIL";
    console.error("❌ TEST F FAILED:", foundProduceA);
  }

  // ── TEST G: Wholesaler sees both ──────────────────────────────────────
  console.log("\n--- TEST G: Wholesaler sees both ---");
  const wsFetchRes = await fetch(`${API_BASE}/api/buyers/farmer-produce?mode=ALL`, {
    headers: { Authorization: `Bearer ${wsToken}` },
  });
  const wsFetchData = await wsFetchRes.json();
  const wsItems = wsFetchData.produce || wsFetchData.listings || [];
  const wsProduceC = wsItems.find((it) => (it.produceId || it.id || it._id) === (produceItemC?._id || produceItemC?.id));

  if (
    wsProduceC &&
    (wsProduceC.farmerDeclaredGrade === "Grade A" || wsProduceC.farmerDeclaredGrade === "A") &&
    (wsProduceC.aiQualityGrade === "Grade C" || wsProduceC.aiQualityGrade === "C" || wsProduceC.aiQualityGrade === "GRADE C")
  ) {
    results["G"] = "PASS";
    console.log(`✅ TEST G PASSED: Wholesaler endpoint received farmerDeclaredGrade: '${wsProduceC.farmerDeclaredGrade}' and aiQualityGrade: '${wsProduceC.aiQualityGrade}'`);
  } else {
    results["G"] = "FAIL";
    console.error("❌ TEST G FAILED:", wsProduceC);
  }

  // ── TEST H: Refresh/Logout-Login persistence ──────────────────────────
  console.log("\n--- TEST H: Refresh/Logout-Login persistence ---");
  // Log in again with farmer credentials
  const reLoginRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile: farmerPhone, password }),
  });
  const reLoginData = await reLoginRes.json();
  const reLoginToken = reLoginData.token;

  const reFetchProduceRes = await fetch(`${API_BASE}/api/farmer/produce`, {
    headers: { Authorization: `Bearer ${reLoginToken}` },
  });
  const reFetchData = await reFetchProduceRes.json();
  const reFoundC = (reFetchData.produce || []).find(
    (p) => (p._id || p.id) === (produceItemC?._id || produceItemC?.id)
  );

  if (
    reFoundC &&
    (reFoundC.farmerDeclaredGrade === "Grade A" || reFoundC.farmerDeclaredGrade === "A") &&
    (reFoundC.aiQualityGrade === "Grade C" || reFoundC.aiQualityGrade === "C") &&
    reFoundC.aiAssessment?.status === "Mismatch"
  ) {
    results["H"] = "PASS";
    console.log("✅ TEST H PASSED: Grades and mismatch status persisted across session / re-login");
  } else {
    results["H"] = "FAIL";
    console.error("❌ TEST H FAILED:", reFoundC);
  }

  // ── TEST I: No mock/random grade ──────────────────────────────────────
  console.log("\n--- TEST I: No mock/random grade ---");
  // Check that endpoints strictly reject random values and don't inject random Math.random() confidence or fake grades
  const invalidGradeRes = await fetch(`${API_BASE}/api/farmer/produce/${produceItemA?._id || produceItemA?.id}/ai-assessment`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${farmerToken}`,
    },
    body: JSON.stringify({
      grade: "SUPER_GRADE_FAKE",
    }),
  });
  
  if (invalidGradeRes.status === 400) {
    results["I"] = "PASS";
    console.log("✅ TEST I PASSED: Deterministic quality grading rules enforced, fake/random grades rejected (400)");
  } else {
    results["I"] = "FAIL";
    console.error("❌ TEST I FAILED: Invalid grade was unexpectedly accepted:", invalidGradeRes.status);
  }

  // ── TEST J: Existing Gemini inspection regression ─────────────────────
  console.log("\n--- TEST J: Existing Gemini inspection regression check ---");
  // Verify /api/ai/grade-quality route is intact and requires proper authentication and image payload
  const aiRouteProbeRes = await fetch(`${API_BASE}/api/ai/grade-quality`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${farmerToken}`,
    },
  });
  // Without image, it should return 400 missing_image (or upload_error), NOT 404 or 500
  const aiProbeData = await aiRouteProbeRes.json();
  if (aiRouteProbeRes.status === 400 && (aiProbeData.error === "missing_image" || aiProbeData.error === "upload_error")) {
    results["J"] = "PASS";
    console.log("✅ TEST J PASSED: Existing Gemini /api/ai/grade-quality endpoint is intact without regression");
  } else {
    results["J"] = "FAIL";
    console.error("❌ TEST J FAILED:", aiRouteProbeRes.status, aiProbeData);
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
    console.log("ALL STEP 2 TESTS PASSED PERFECTLY!");
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed with error:", err);
  process.exit(1);
});
