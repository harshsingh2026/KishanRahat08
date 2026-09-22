/**
 * Test Suite: PHASE 17 ONLY — POST-COMPLETION FEEDBACK
 *
 * Verifies:
 * 1. Completed order feedback:
 *    - Bulk Buyer → Farmer
 *    - Farmer → Bulk Buyer
 *    - Bulk Buyer/Farmer → Logistics
 * 2. Uncompleted order rating blocked (HTTP 400 order_not_completed)
 * 3. Duplicate rating blocked (HTTP 400 duplicate_feedback)
 * 4. Unauthorized / unrelated users blocked (HTTP 403 forbidden)
 * 5. MongoDB persistence across query endpoints
 * 6. Refresh / Logout / Login session persistence directly from MongoDB
 */

const BASE_URL = "http://localhost:3000";

let testsPassed = 0;
let testsFailed = 0;
const results = [];

function assert(condition, name, details = "") {
  if (condition) {
    testsPassed++;
    results.push({ name, status: "PASS", details });
    console.log(`✅ [PASS] ${name}${details ? ` — ${details}` : ""}`);
  } else {
    testsFailed++;
    results.push({ name, status: "FAIL", details });
    console.error(`❌ [FAIL] ${name}${details ? ` — ${details}` : ""}`);
  }
}

async function api(path, { method = "GET", token = null, body = null } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch (_) {}
  return { status: res.status, ok: res.ok, data };
}

function randMobile() {
  return `98${Math.floor(10000000 + Math.random() * 90000000)}`;
}

async function runPhase17Tests() {
  console.log("\n========================================================");
  console.log("   PHASE 17: POST-COMPLETION FEEDBACK TEST SUITE");
  console.log("========================================================\n");

  // 1. Create primary participants: Farmer, Bulk Buyer, Logistics, Unrelated Third Party
  const fMobile = randMobile();
  const bMobile = randMobile();
  const lMobile = randMobile();
  const uMobile = randMobile();

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Phase17 Farmer Ramesh", mobile: fMobile, password: "Password@123", role: "farmer", location: "Nashik, MH" },
  });
  const fLog = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: fMobile, password: "Password@123", role: "farmer" },
  });
  const fToken = fLog.data?.token;
  const fId = fLog.data?.user?._id || fLog.data?.user?.id;

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Phase17 Buyer DMart", businessName: "Avenue Supermarts", mobile: bMobile, password: "Password@123", role: "wholesaler", location: "Mumbai, MH" },
  });
  const bLog = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: bMobile, password: "Password@123", role: "wholesaler" },
  });
  const bToken = bLog.data?.token;
  const bId = bLog.data?.user?._id || bLog.data?.user?.id;

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Phase17 Swift Logistics", vehicleNumber: "MH-15-FB-9999", vehicleType: "truck", mobile: lMobile, password: "Password@123", role: "logistics", location: "Nashik Transport Hub" },
  });
  const lLog = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: lMobile, password: "Password@123", role: "logistics" },
  });
  const lToken = lLog.data?.token;
  const lId = lLog.data?.user?._id || lLog.data?.user?.id;

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Phase17 Unrelated User", businessName: "Unrelated Store", mobile: uMobile, password: "Password@123", role: "wholesaler", location: "Pune, MH" },
  });
  const uLog = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: uMobile, password: "Password@123", role: "wholesaler" },
  });
  const uToken = uLog.data?.token;
  const uId = uLog.data?.user?._id || uLog.data?.user?.id;

  assert(Boolean(fToken && bToken && lToken && uToken), "1. Participants and Unrelated User Authenticated");

  // 2. Create Active Order (Order 1 - Uncompleted)
  const order1Res = await api("/api/orders", {
    method: "POST",
    token: bToken,
    body: {
      sellerId: fId,
      items: [{ cropName: "Uncompleted Fresh Onions", quantity: 100, unit: "kg", price: 25, unitPrice: 25 }],
      deliveryAddress: "Mumbai APMC",
      pickupAddress: "Nashik Farm",
    },
  });
  const order1Id = order1Res.data?.order?.orderNumber || order1Res.data?.order?._id;
  assert(order1Res.ok && order1Id, "2. Created Uncompleted Order 1", `Order #${order1Id}`);

  // 3. Test: Uncompleted Order Rating Blocked
  const prematureRating = await api(`/api/orders/${order1Id}/feedback`, {
    method: "POST",
    token: bToken,
    body: {
      targetType: "farmer",
      rating: 5,
      feedbackText: "Great harvest, but order not finished yet!",
    },
  });
  assert(
    prematureRating.status === 400 && prematureRating.data?.error === "order_not_completed",
    "3. Feedback on Uncompleted Order Rejected with HTTP 400 (order_not_completed)",
    `Received: ${prematureRating.data?.error}`
  );

  // 4. Create Order 2 and progress it through the full lifecycle to COMPLETED
  const order2Res = await api("/api/orders", {
    method: "POST",
    token: bToken,
    body: {
      sellerId: fId,
      items: [{ cropName: "Certified Grade-A Tomatoes", quantity: 500, unit: "kg", price: 40, unitPrice: 40 }],
      deliveryAddress: "DMart Central Hub, Thane",
      pickupAddress: "Organic Farm, Dindori, Nashik",
    },
  });
  const order2Id = order2Res.data?.order?.orderNumber || order2Res.data?.order?._id;
  assert(order2Res.ok && order2Id, "4. Created Order 2 for Completion Flow", `Order #${order2Id}`);

  // Lifecycle Progression:
  await api(`/api/orders/${order2Id}/accept`, { method: "POST", token: fToken, body: { note: "Accepted dispatch" } });
  await api(`/api/orders/${order2Id}/logistics`, {
    method: "POST",
    token: bToken,
    body: {
      partnerName: "Swift Logistics Partner",
      vehicleNumber: "MH-15-FB-9999",
      driverName: "Swift Driver",
      driverPhone: lMobile,
      pickupAddress: "Organic Farm, Dindori, Nashik",
      deliveryAddress: "DMart Central Hub, Thane",
      calculatedFare: 1500,
    },
  });

  const pOtpGen = await api(`/api/orders/${order2Id}/otp/pickup/generate`, { method: "POST", token: fToken });
  const pOtp = pOtpGen.data?.otpCode;
  await api(`/api/orders/${order2Id}/otp/pickup/verify`, { method: "POST", token: lToken, body: { otp: pOtp } });

  await api(`/api/orders/${order2Id}/transition`, {
    method: "POST",
    token: lToken,
    body: { targetStatus: "IN_TRANSIT", note: "Consignment loaded and en route" },
  });

  const dOtpGen = await api(`/api/orders/${order2Id}/otp/delivery/generate`, { method: "POST", token: bToken });
  const dOtp = dOtpGen.data?.otpCode;
  await api(`/api/orders/${order2Id}/otp/delivery/verify`, { method: "POST", token: lToken, body: { otp: dOtp } });

  await api(`/api/orders/${order2Id}/settle`, { method: "POST", token: bToken, body: {} });
  const compRes = await api(`/api/orders/${order2Id}/complete`, { method: "POST", token: bToken, body: {} });
  assert(compRes.ok && (compRes.data?.deliveryStatus === "COMPLETED" || compRes.data?.status === "COMPLETED"), "5. Order 2 successfully moved to COMPLETED state");

  // 5. Test: Bulk Buyer → Farmer Feedback on Completed Order
  const buyerToFarmer = await api(`/api/orders/${order2Id}/feedback`, {
    method: "POST",
    token: bToken,
    body: {
      targetType: "farmer",
      rating: 5,
      categoryRatings: { produceQuality: 5, packaging: 5, fulfillment: 4 },
      feedbackText: "Outstanding organic tomatoes! Freshness and grading exceeded expectations.",
    },
  });
  assert(buyerToFarmer.status === 201 && buyerToFarmer.data?.success, "6. Bulk Buyer → Farmer Feedback submitted successfully (HTTP 201 Created)");
  assert(buyerToFarmer.data?.feedback?.rating === 5, "7. Farmer received 5-star rating recorded in MongoDB");
  assert(buyerToFarmer.data?.feedback?.targetType === "farmer", "8. Feedback targetType is 'farmer'");

  // 6. Test: Duplicate Rating Blocked (Bulk Buyer attempts to rate Farmer again)
  const dupBuyerToFarmer = await api(`/api/orders/${order2Id}/feedback`, {
    method: "POST",
    token: bToken,
    body: {
      targetType: "farmer",
      rating: 4,
      feedbackText: "Attempting duplicate review submission.",
    },
  });
  assert(
    dupBuyerToFarmer.status === 400 && dupBuyerToFarmer.data?.error === "duplicate_feedback",
    "9. Duplicate Feedback from Bulk Buyer to Farmer Blocked (HTTP 400 duplicate_feedback)",
    `Received: ${dupBuyerToFarmer.data?.error}`
  );

  // 7. Test: Farmer → Bulk Buyer Feedback on Completed Order
  const farmerToBuyer = await api(`/api/orders/${order2Id}/feedback`, {
    method: "POST",
    token: fToken,
    body: {
      targetType: "buyer",
      rating: 5,
      categoryRatings: { paymentPunctuality: 5, communication: 5, pickupCoordination: 5 },
      feedbackText: "Excellent buyer! Smooth OTP verification and instant payment settlement.",
    },
  });
  assert(farmerToBuyer.status === 201 && farmerToBuyer.data?.success, "10. Farmer → Bulk Buyer Feedback submitted successfully (HTTP 201 Created)");
  assert(farmerToBuyer.data?.feedback?.targetType === "buyer", "11. Feedback targetType is 'buyer'");

  // 8. Test: Duplicate Rating Blocked (Farmer attempts to rate Bulk Buyer again)
  const dupFarmerToBuyer = await api(`/api/orders/${order2Id}/feedback`, {
    method: "POST",
    token: fToken,
    body: {
      targetType: "buyer",
      rating: 5,
      feedbackText: "Duplicate attempt",
    },
  });
  assert(
    dupFarmerToBuyer.status === 400 && dupFarmerToBuyer.data?.error === "duplicate_feedback",
    "12. Duplicate Feedback from Farmer to Bulk Buyer Blocked (HTTP 400 duplicate_feedback)"
  );

  // 9. Test: Bulk Buyer → Logistics Feedback on Completed Order
  const buyerToLogistics = await api(`/api/orders/${order2Id}/feedback`, {
    method: "POST",
    token: bToken,
    body: {
      targetType: "logistics",
      rating: 5,
      categoryRatings: { deliverySpeed: 5, handling: 5, driverProfessionalism: 5 },
      feedbackText: "Punctual delivery, careful cargo handling with no transit damage.",
    },
  });
  assert(buyerToLogistics.status === 201 && buyerToLogistics.data?.success, "13. Bulk Buyer → Logistics Feedback submitted successfully (HTTP 201 Created)");
  assert(buyerToLogistics.data?.feedback?.targetType === "logistics", "14. Feedback targetType is 'logistics'");

  // 10. Test: Farmer → Logistics Feedback on Completed Order
  const farmerToLogistics = await api(`/api/orders/${order2Id}/feedback`, {
    method: "POST",
    token: fToken,
    body: {
      targetType: "logistics",
      rating: 5,
      categoryRatings: { farmPickupPunctuality: 5, vehicleCondition: 5 },
      feedbackText: "Driver arrived right on schedule at farm gate. Clean truck.",
    },
  });
  assert(farmerToLogistics.status === 201 && farmerToLogistics.data?.success, "15. Farmer → Logistics Feedback submitted successfully (HTTP 201 Created)");

  // 11. Test: Unauthorized / Unrelated User Blocked
  const unauthRating = await api(`/api/orders/${order2Id}/feedback`, {
    method: "POST",
    token: uToken,
    body: {
      targetType: "farmer",
      rating: 1,
      feedbackText: "Malicious unrelated rating attempt",
    },
  });
  assert(
    unauthRating.status === 403 && (unauthRating.data?.error === "unauthorized" || unauthRating.data?.error === "forbidden"),
    "16. Unrelated Third Party User Blocked from Rating Order Participants (HTTP 403 Forbidden)",
    `Received status: ${unauthRating.status}`
  );

  // 12. Test: Invalid relationship attempts blocked
  const farmerRateFarmer = await api(`/api/orders/${order2Id}/feedback`, {
    method: "POST",
    token: fToken,
    body: {
      targetType: "farmer",
      rating: 5,
      feedbackText: "Self rating attempt",
    },
  });
  assert(
    farmerRateFarmer.status === 403 && farmerRateFarmer.data?.error === "forbidden",
    "17. Farmer Attempting to Rate Farmer Blocked with HTTP 403 (forbidden)"
  );

  const buyerRateBuyer = await api(`/api/orders/${order2Id}/feedback`, {
    method: "POST",
    token: bToken,
    body: {
      targetType: "buyer",
      rating: 5,
      feedbackText: "Self buyer rating attempt",
    },
  });
  assert(
    buyerRateBuyer.status === 403 && buyerRateBuyer.data?.error === "forbidden",
    "18. Bulk Buyer Attempting to Rate Buyer Blocked with HTTP 403 (forbidden)"
  );

  // 13. Test: Fetch Order Feedback Summary (`GET /api/orders/:orderId/feedback`)
  const orderFeedbacks = await api(`/api/orders/${order2Id}/feedback`, { token: bToken });
  assert(orderFeedbacks.ok && orderFeedbacks.data?.success, "19. GET /api/orders/:orderId/feedback returns HTTP 200");
  assert(orderFeedbacks.data?.feedbacks?.length >= 4, "20. Order Feedback contains all submitted feedback records", `Count: ${orderFeedbacks.data?.feedbacks?.length}`);
  assert(orderFeedbacks.data?.submittedByCaller?.length >= 2, "21. Caller-submitted feedback list accurately tracked");

  // 14. Test: User Public Reputation (`GET /api/feedback/user/:userId`)
  const farmerRep = await api(`/api/feedback/user/${fId}`, { token: bToken });
  assert(farmerRep.ok && farmerRep.data?.success, "22. GET /api/feedback/user/:userId returns public reputation");
  assert(farmerRep.data?.averageRating === 5, "23. Farmer average rating computed accurately (5.0★)", `Rating: ${farmerRep.data?.averageRating}`);
  assert(farmerRep.data?.totalReviews >= 1, "24. Farmer total reviews count is >= 1", `Count: ${farmerRep.data?.totalReviews}`);

  // 15. Test: My Feedback Summary (`GET /api/feedback/my-feedback`)
  const buyerMyFb = await api("/api/feedback/my-feedback", { token: bToken });
  assert(buyerMyFb.ok && buyerMyFb.data?.success, "25. GET /api/feedback/my-feedback returns user's feedback history");
  assert(buyerMyFb.data?.givenCount >= 2, "26. Feedback given by Bulk Buyer accurately reflects submissions", `Count: ${buyerMyFb.data?.givenCount}`);

  // 16. Test: MongoDB Persistence Across Logout / Login / Refresh
  const bFreshLog = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: bMobile, password: "Password@123", role: "wholesaler" },
  });
  const bFreshToken = bFreshLog.data?.token;
  assert(bFreshLog.ok && bFreshToken, "27. Bulk Buyer Session Refresh / Re-login");

  const bPersistFb = await api(`/api/orders/${order2Id}/feedback`, { token: bFreshToken });
  assert(bPersistFb.ok && bPersistFb.data?.feedbacks?.length >= 4, "28. Completed order feedback records persist in MongoDB across re-login/refresh", `Persisted feedbacks: ${bPersistFb.data?.feedbacks?.length}`);

  const fFreshLog = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: fMobile, password: "Password@123", role: "farmer" },
  });
  const fFreshToken = fFreshLog.data?.token;
  assert(fFreshLog.ok && fFreshToken, "29. Farmer Session Refresh / Re-login");

  const fPersistRep = await api(`/api/feedback/user/${fId}`, { token: fFreshToken });
  assert(fPersistRep.ok && fPersistRep.data?.totalReviews >= 1, "30. Farmer reputation persists in MongoDB across re-login/refresh");

  // Summary
  console.log("\n========================================================");
  console.log(`   PHASE 17 TEST RESULTS: ${testsPassed} PASSED / ${testsFailed} FAILED`);
  console.log("========================================================\n");

  if (testsFailed > 0) {
    process.exit(1);
  }
}

runPhase17Tests().catch((err) => {
  console.error("Fatal Phase 17 Test Runner Error:", err);
  process.exit(1);
});
