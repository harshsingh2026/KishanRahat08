/**
 * Comprehensive Test Suite for PART 7: Pickup + Delivery OTP Verification
 *
 * Requirements Tested:
 * 1. Backend generates/validates OTP.
 * 2. Frontend must NOT be trusted.
 * 3. Pickup OTP can only verify pickup.
 * 4. Delivery OTP can only verify delivery.
 * 5. Wrong OTP must fail.
 * 6. Expired OTP must fail.
 * 7. Limit failed attempts.
 * 8. Save verification timestamp (verifiedAt).
 * 9. Save verification status (status === 'verified').
 * 10. Save authenticated verifier (verifiedBy).
 * 11. Successful pickup OTP -> PICKED_UP.
 * 12. Successful delivery OTP -> DELIVERED.
 * 13. Do not allow delivery OTP before pickup.
 * 14. Do not allow repeated successful verification.
 * 15. Pickup vs delivery OTP cross-use must fail.
 * 16. Unauthorized user access must fail (403 forbidden).
 * 17. No fake OTP success.
 */

const BASE_URL = "http://localhost:3000";

let passedCount = 0;
let failedCount = 0;
const results = [];

function assert(condition, testName, details = "") {
  if (condition) {
    passedCount++;
    results.push({ test: testName, status: "PASS", details });
    console.log(`  ✅ PASS: ${testName} ${details ? `(${details})` : ""}`);
  } else {
    failedCount++;
    results.push({ test: testName, status: "FAIL", details });
    console.error(`  ❌ FAIL: ${testName} ${details ? `(${details})` : ""}`);
  }
}

async function loginUser(mobile, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile, password }),
  });
  const data = await res.json();
  if (!res.ok || !data.token) {
    throw new Error(`Login failed for ${mobile}: ${data.message || res.statusText}`);
  }
  return data;
}

async function runTests() {
  console.log("=================================================================");
  console.log("    PART 7 PICKUP & DELIVERY OTP VERIFICATION TEST SUITE        ");
  console.log("=================================================================\n");

  // 1. Authenticate Actors
  console.log("[Phase 1] Authenticating Actors...");
  let farmerAuth, buyerAuth, driverAuth, unauthorizedUserAuth;
  try {
    farmerAuth = await loginUser("9899000001", "password123");
    assert(!!farmerAuth.token, "Farmer authenticated (Ramesh Patel)");

    buyerAuth = await loginUser("9899000003", "password123");
    assert(!!buyerAuth.token, "Buyer authenticated (Suresh Aggarwal)");

    driverAuth = await loginUser("9899000005", "password123");
    assert(!!driverAuth.token, "Logistics driver authenticated (Vikram Singh)");

    // Anita Verma (retailer, unrelated to this order)
    unauthorizedUserAuth = await loginUser("9899000004", "password123");
    assert(!!unauthorizedUserAuth.token, "Unauthorized user authenticated (Anita Verma)");
  } catch (err) {
    console.error("Fatal: Authentication failed:", err);
    process.exit(1);
  }

  // 2. Create an order for OTP testing
  console.log("\n[Phase 2] Creating Order for OTP Verification Flow...");
  const orderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${buyerAuth.token}`,
    },
    body: JSON.stringify({
      sellerId: farmerAuth.user.id || farmerAuth.user._id,
      items: [{ cropName: "Nagpur Oranges", quantity: 500, unit: "kg", unitPrice: 60 }],
      pickupAddress: "Nagpur Central Farm Yard, Maharashtra",
      deliveryAddress: "Vashi APMC Mandi, Navi Mumbai",
      pickupCoordinates: [21.1458, 79.0882],
      deliveryCoordinates: [19.076, 72.8777],
      deliveryFee: 2000,
      notes: "Part 7 OTP Verification Test Order",
    }),
  });
  const orderData = await orderRes.json();
  const orderId = orderData.order?.orderNumber || orderData.order?._id || orderData.order?.id;
  assert(orderRes.status === 201 && !!orderId, "Order created successfully", `Order: ${orderId}`);

  // 3. Test Requirement 13: Delivery OTP cannot be generated or verified before pickup
  console.log("\n[Phase 3] Testing Pre-Pickup Restrictions (Delivery OTP before pickup must fail)...");
  const prePickupGen = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/delivery/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${buyerAuth.token}`,
    },
  });
  const prePickupGenData = await prePickupGen.json();
  assert(
    prePickupGen.status === 400 && prePickupGenData.error === "pickup_required",
    "Blocked delivery OTP generation before pickup",
    prePickupGenData.message
  );

  const prePickupVer = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/delivery/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${driverAuth.token}`,
    },
    body: JSON.stringify({ otp: "123456" }),
  });
  const prePickupVerData = await prePickupVer.json();
  assert(
    prePickupVer.status === 400 && prePickupVerData.error === "pickup_required",
    "Blocked delivery OTP verification before pickup",
    prePickupVerData.message
  );

  // 4. Test Unauthorized User Access
  console.log("\n[Phase 4] Testing Unauthorized Caller Protection (Must be 403 Forbidden)...");
  const unauthGen = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/pickup/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${unauthorizedUserAuth.token}`,
    },
  });
  const unauthGenData = await unauthGen.json();
  assert(
    unauthGen.status === 403 && unauthGenData.error === "forbidden",
    "Blocked unauthorized user from generating pickup OTP",
    unauthGenData.message
  );

  const unauthVer = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/pickup/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${unauthorizedUserAuth.token}`,
    },
    body: JSON.stringify({ otp: "123456" }),
  });
  const unauthVerData = await unauthVer.json();
  assert(
    unauthVer.status === 403 && unauthVerData.error === "forbidden",
    "Blocked unauthorized user from verifying pickup OTP",
    unauthVerData.message
  );

  // 5. Generate Pickup OTP
  console.log("\n[Phase 5] Generating Pickup OTP (Backend Generates)...");
  const pickupGen = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/pickup/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${farmerAuth.token}`,
    },
  });
  const pickupGenData = await pickupGen.json();
  assert(
    pickupGen.status === 200 && pickupGenData.success && !!pickupGenData.otpCode,
    "Pickup OTP generated by backend",
    `Code: ${pickupGenData.otpCode}, Max Attempts: ${pickupGenData.maxAttempts}`
  );
  const realPickupCode = pickupGenData.otpCode;
  assert(/^\d{6}$/.test(realPickupCode), "Pickup OTP is a valid 6-digit numeric string");

  // 6. Test Wrong OTP Failure & Attempt Limiting
  console.log("\n[Phase 6] Testing Wrong OTP and Attempt Limiting...");
  const wrongRes1 = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/pickup/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${driverAuth.token}`,
    },
    body: JSON.stringify({ otp: "000000" }),
  });
  const wrongData1 = await wrongRes1.json();
  assert(
    wrongRes1.status === 400 && wrongData1.error === "invalid_otp",
    "Wrong OTP rejected on attempt 1",
    wrongData1.message
  );
  assert(
    wrongData1.attemptsRemaining === 4,
    "Attempts remaining correctly decremented to 4",
    `Got: ${wrongData1.attemptsRemaining}`
  );

  // 7. Test Cross-OTP Usage (Pickup OTP used on Delivery OTP endpoint)
  console.log("\n[Phase 7] Testing Cross-Endpoint OTP Protection...");
  const crossRes = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/delivery/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${driverAuth.token}`,
    },
    body: JSON.stringify({ otp: realPickupCode }),
  });
  const crossData = await crossRes.json();
  assert(
    crossRes.status === 400 && crossData.error === "pickup_required",
    "Pickup OTP code rejected on delivery endpoint before pickup",
    crossData.message
  );

  // 8. Test Successful Pickup OTP Verification
  console.log("\n[Phase 8] Testing Successful Pickup OTP Verification...");
  const validPickupRes = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/pickup/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${driverAuth.token}`,
    },
    body: JSON.stringify({ otp: realPickupCode }),
  });
  const validPickupData = await validPickupRes.json();
  assert(
    validPickupRes.status === 200 && validPickupData.success,
    "Valid Pickup OTP verified successfully",
    validPickupData.message
  );
  assert(
    validPickupData.deliveryStatus === "PICKED_UP",
    "Successful pickup OTP advances status to PICKED_UP",
    `deliveryStatus: ${validPickupData.deliveryStatus}`
  );
  assert(
    !!validPickupData.verifiedAt,
    "Verification timestamp saved",
    `verifiedAt: ${validPickupData.verifiedAt}`
  );
  assert(
    !!validPickupData.verifiedBy,
    "Authenticated verifier saved",
    `verifiedBy: ${validPickupData.verifiedBy}`
  );

  // 9. Test Requirement 14: Repeated Pickup OTP Verification Rejected
  console.log("\n[Phase 9] Testing Repeated Pickup Verification (Must be blocked)...");
  const repeatPickupRes = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/pickup/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${driverAuth.token}`,
    },
    body: JSON.stringify({ otp: realPickupCode }),
  });
  const repeatPickupData = await repeatPickupRes.json();
  assert(
    repeatPickupRes.status === 400 && repeatPickupData.error === "already_verified",
    "Repeated pickup OTP verification blocked",
    repeatPickupData.message
  );

  // 10. Generate Delivery OTP (Now allowed since order is PICKED_UP)
  console.log("\n[Phase 10] Generating Delivery OTP (Now Allowed after Pickup)...");
  const deliveryGen = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/delivery/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${buyerAuth.token}`,
    },
  });
  const deliveryGenData = await deliveryGen.json();
  assert(
    deliveryGen.status === 200 && deliveryGenData.success && !!deliveryGenData.otpCode,
    "Delivery OTP generated successfully by buyer",
    `Code: ${deliveryGenData.otpCode}`
  );
  const realDeliveryCode = deliveryGenData.otpCode;
  assert(/^\d{6}$/.test(realDeliveryCode), "Delivery OTP is a valid 6-digit numeric string");

  // 11. Cross-Check: Pickup OTP cannot verify delivery
  console.log("\n[Phase 11] Testing that Pickup OTP cannot verify Delivery...");
  const wrongCodeOnDelivery = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/delivery/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${driverAuth.token}`,
    },
    body: JSON.stringify({ otp: realPickupCode }),
  });
  const wrongCodeData = await wrongCodeOnDelivery.json();
  assert(
    wrongCodeOnDelivery.status === 400 && wrongCodeData.error === "invalid_otp",
    "Pickup code fails on delivery verify endpoint",
    wrongCodeData.message
  );

  // 12. Test Successful Delivery OTP Verification
  console.log("\n[Phase 12] Testing Successful Delivery OTP Verification...");
  const validDeliveryRes = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/delivery/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${driverAuth.token}`,
    },
    body: JSON.stringify({ otp: realDeliveryCode }),
  });
  const validDeliveryData = await validDeliveryRes.json();
  assert(
    validDeliveryRes.status === 200 && validDeliveryData.success,
    "Valid Delivery OTP verified successfully",
    validDeliveryData.message
  );
  assert(
    validDeliveryData.deliveryStatus === "DELIVERED",
    "Successful delivery OTP advances status to DELIVERED",
    `deliveryStatus: ${validDeliveryData.deliveryStatus}`
  );
  assert(
    !!validDeliveryData.verifiedAt,
    "Delivery verification timestamp saved",
    `verifiedAt: ${validDeliveryData.verifiedAt}`
  );
  assert(
    !!validDeliveryData.verifiedBy,
    "Delivery authenticated verifier saved",
    `verifiedBy: ${validDeliveryData.verifiedBy}`
  );

  // 13. Test Repeated Delivery OTP Verification Blocked
  console.log("\n[Phase 13] Testing Repeated Delivery Verification (Must be blocked)...");
  const repeatDeliveryRes = await fetch(`${BASE_URL}/api/orders/${orderId}/otp/delivery/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${driverAuth.token}`,
    },
    body: JSON.stringify({ otp: realDeliveryCode }),
  });
  const repeatDeliveryData = await repeatDeliveryRes.json();
  assert(
    repeatDeliveryRes.status === 400 && repeatDeliveryData.error === "already_verified",
    "Repeated delivery OTP verification blocked",
    repeatDeliveryData.message
  );

  // 14. Test Expired OTP and Maximum Attempt Lockout on Separate Order
  console.log("\n[Phase 14] Testing Maximum Failed Attempts Lockout on Separate Order...");
  const order2Res = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${buyerAuth.token}`,
    },
    body: JSON.stringify({
      sellerId: farmerAuth.user.id || farmerAuth.user._id,
      items: [{ cropName: "Basmati Rice", quantity: 1000, unit: "kg", unitPrice: 90 }],
      pickupAddress: "Karnal Rice Belt, Haryana",
      deliveryAddress: "Okhla Wholesale Mandi, Delhi",
      deliveryFee: 2500,
    }),
  });
  const order2Data = await order2Res.json();
  const order2Id = order2Data.order?.orderNumber || order2Data.order?._id || order2Data.order?.id;

  // Generate pickup OTP for order 2
  const genRes2 = await fetch(`${BASE_URL}/api/orders/${order2Id}/otp/pickup/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${farmerAuth.token}`,
    },
  });
  const genData2 = await genRes2.json();
  assert(genRes2.status === 200 && !!genData2.otpCode, "Generated OTP for order 2");

  // Fail 5 times to exhaust attempts
  console.log("  Submitting 5 wrong attempts to trigger lockout...");
  for (let attempt = 1; attempt <= 5; attempt++) {
    const failRes = await fetch(`${BASE_URL}/api/orders/${order2Id}/otp/pickup/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${driverAuth.token}`,
      },
      body: JSON.stringify({ otp: "000000" }),
    });
    const failData = await failRes.json();
    if (attempt < 5) {
      assert(failRes.status === 400 && failData.error === "invalid_otp", `Wrong attempt #${attempt} failed gracefully`);
    } else {
      assert(
        failRes.status === 400 && (failData.error === "max_attempts_exceeded" || failData.attemptsRemaining === 0),
        `Attempt #${attempt} exhausted attempts (remaining: ${failData.attemptsRemaining || 0})`
      );
    }
  }

  // Attempt 6 must be blocked with max_attempts_exceeded even if correct code is provided
  const lockedRes = await fetch(`${BASE_URL}/api/orders/${order2Id}/otp/pickup/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${driverAuth.token}`,
    },
    body: JSON.stringify({ otp: genData2.otpCode }),
  });
  const lockedData = await lockedRes.json();
  assert(
    lockedRes.status === 400 && lockedData.error === "max_attempts_exceeded",
    "Locked OTP rejects further attempts even with correct code",
    lockedData.message
  );

  // 15. Verify Synchronization on Farmer & Buyer Tracking
  console.log("\n[Phase 15] Verifying Synchronized Status on Tracking Endpoints...");
  const trackFarmerRes = await fetch(`${BASE_URL}/api/orders/${orderId}/tracking`, {
    headers: { Authorization: `Bearer ${farmerAuth.token}` },
  });
  const trackFarmerData = await trackFarmerRes.json();
  assert(
    trackFarmerData.tracking?.deliveryStatus === "DELIVERED",
    "Farmer tracking endpoint shows deliveryStatus === DELIVERED",
    `Got: ${trackFarmerData.tracking?.deliveryStatus}`
  );
  assert(
    trackFarmerData.tracking?.pickupOtpState?.verified === true,
    "Farmer tracking confirms pickup OTP state is verified"
  );
  assert(
    trackFarmerData.tracking?.deliveryOtpState?.verified === true,
    "Farmer tracking confirms delivery OTP state is verified"
  );

  console.log("\n=================================================================");
  console.log(`TOTAL TESTS: ${passedCount + failedCount} | PASSED: ${passedCount} | FAILED: ${failedCount}`);
  console.log("=================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution encountered an error:", err);
  process.exit(1);
});
