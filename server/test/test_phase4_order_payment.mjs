/**
 * Phase 4 Order Payment / Advance Verification Test Suite
 *
 * Verifies:
 * 1. Flow: ORDER_CONFIRMED -> PAYMENT_PENDING -> Payment Gateway/Test Payment -> PAYMENT_CONFIRMED
 * 2. Pre-condition guard: Payment blocked if order is still ORDER_REQUESTED (400)
 * 3. Security: Unrelated users blocked from paying for someone else's order (403 Forbidden)
 * 4. Privacy: Secret keys are NOT exposed in API responses or public config
 * 5. Failed Payment: Invalid signature rejected (400) and marked as FAILED
 * 6. Successful Test Payment: Verified signature updates Payment and Order to PAYMENT_CONFIRMED in MongoDB
 * 7. Duplicate Payment Prevention: Cannot initiate or double pay for an already paid order (409)
 * 8. Persistence: Payment status and records verified across fresh login and MongoDB
 */

const API_BASE = "http://localhost:3000/api";

function randomPhone() {
  return "98" + Math.floor(10000000 + Math.random() * 90000000);
}

async function api(path, opts = {}, token = null) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  let data = {};
  try {
    data = await res.json();
  } catch (_) {}
  return { status: res.status, ok: res.ok, data };
}

async function registerAndLogin(role, name) {
  const mobile = randomPhone();
  const password = "Password@123";
  const regBody = {
    name,
    mobile,
    password,
    role,
    location: "Indore, MP",
    ...(role === "wholesaler" || role === "buyer" ? { businessName: `${name} Ltd` } : {}),
  };
  const regRes = await api("/auth/register", {
    method: "POST",
    body: JSON.stringify(regBody),
  });
  if (!regRes.ok) {
    throw new Error(`Register failed for ${name} (${role}): ${JSON.stringify(regRes.data)}`);
  }
  const loginRes = await api("/auth/login", {
    method: "POST",
    body: JSON.stringify({ mobile, password, role }),
  });
  if (!loginRes.ok) {
    throw new Error(`Login failed for ${name} (${role}): ${JSON.stringify(loginRes.data)}`);
  }
  return {
    user: loginRes.data.user,
    token: loginRes.data.token,
    mobile,
    password,
    role,
  };
}

async function runPhase4Tests() {
  console.log("══════════════════════════════════════════════════════════════");
  console.log("   PHASE 4 VERIFICATION: ORDER PAYMENT / ADVANCE FLOW         ");
  console.log("══════════════════════════════════════════════════════════════\n");

  let totalTests = 0;
  let passedTests = 0;

  function assert(condition, message) {
    totalTests++;
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passedTests++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  // 1. Setup Users
  console.log("1. Setting up authenticated participants...");
  const farmer = await registerAndLogin("farmer", "Farmer Balram");
  const buyer = await registerAndLogin("wholesaler", "Buyer Shanti Agro");
  const unrelatedUser = await registerAndLogin("wholesaler", "Intruder Buyer");
  console.log(`   Farmer ID: ${farmer.user.id || farmer.user._id}`);
  console.log(`   Buyer ID:  ${buyer.user.id || buyer.user._id}`);
  console.log(`   Unrelated: ${unrelatedUser.user.id || unrelatedUser.user._id}\n`);

  // 2. Farmer creates Produce listing
  console.log("2. Creating Produce listing...");
  const produceRes = await api(
    "/farmer/produce",
    {
      method: "POST",
      body: JSON.stringify({
        cropName: "Organic Basmati Rice",
        variety: "Pusa-1121",
        quantity: 1000,
        unit: "kg",
        expectedPrice: 65,
        qualityGrade: "A",
        farmerDeclaredGrade: "A",
        availability: "Ready to Sell",
        location: "Karnal, Haryana",
      }),
    },
    farmer.token
  );
  assert(produceRes.status === 201, "Farmer published Produce listing successfully");
  const produceId = produceRes.data.produce?._id || produceRes.data.produce?.id;

  // 3. Bulk Buyer creates Order Request
  console.log("\n3. Bulk Buyer places Order Request (Initial: ORDER_REQUESTED)...");
  const orderReqRes = await api(
    "/orders",
    {
      method: "POST",
      body: JSON.stringify({
        produceId,
        quantity: 200,
        agreedPrice: 65,
        unit: "kg",
      }),
    },
    buyer.token
  );
  assert(orderReqRes.status === 201, "Order created with initial status ORDER_REQUESTED");
  const orderId = orderReqRes.data.order?.orderNumber || orderReqRes.data.orderId || orderReqRes.data.order?._id;
  const orderTotal = 200 * 65; // ₹13,000

  // 4. Test: Payment must be BLOCKED if order is still ORDER_REQUESTED
  console.log("\n4. Testing payment rejection before Farmer accepts order...");
  const earlyPayRes = await api(
    "/payments/create-order",
    {
      method: "POST",
      body: JSON.stringify({
        orderId,
        paymentType: "BULK_PURCHASE",
      }),
    },
    buyer.token
  );
  assert(
    earlyPayRes.status === 400 && earlyPayRes.data.error === "order_not_confirmed",
    "Payment initiation blocked before Farmer acceptance (returns 400 order_not_confirmed)"
  );

  // 5. Farmer accepts the order -> ORDER_CONFIRMED
  console.log("\n5. Farmer accepts order (ORDER_REQUESTED -> ORDER_CONFIRMED)...");
  const acceptRes = await api(`/orders/${orderId}/accept`, { method: "POST", body: JSON.stringify({}) }, farmer.token);
  assert(acceptRes.status === 200, "Farmer accepted the order");
  assert(acceptRes.data.status === "ORDER_CONFIRMED", "Order status is now ORDER_CONFIRMED");

  // 6. Test: Security & Secret Protection
  console.log("\n6. Testing Security Isolation and Secret Key Protection...");
  // Unauthorized buyer trying to pay
  const unauthPay = await api(
    "/payments/create-order",
    {
      method: "POST",
      body: JSON.stringify({
        orderId,
        paymentType: "BULK_PURCHASE",
      }),
    },
    unrelatedUser.token
  );
  assert(unauthPay.status === 403, "Unrelated buyer blocked from initiating payment (403 Forbidden)");

  // Check public config does not leak secret key
  const configRes = await api("/payments/config", { method: "GET" });
  assert(configRes.status === 200, "Fetched public payment config");
  assert(Boolean(configRes.data.keyId), "Public keyId is available");
  assert(
    !configRes.data.keySecret && !configRes.data.secret && !configRes.data.RAZORPAY_KEY_SECRET,
    "SECRET PROTECTION: Razorpay secret key is strictly NOT exposed"
  );

  // 7. Bulk Buyer initiates payment -> status advances to PAYMENT_PENDING
  console.log("\n7. Bulk Buyer initiates Payment (ORDER_CONFIRMED -> PAYMENT_PENDING)...");
  const payInitRes = await api(
    "/payments/create-order",
    {
      method: "POST",
      body: JSON.stringify({
        orderId,
        paymentType: "BULK_PURCHASE",
      }),
    },
    buyer.token
  );
  console.log("Step 7 payInitRes:", JSON.stringify(payInitRes));
  assert(payInitRes.status === 200 || payInitRes.status === 201, `Payment intent created successfully: ${JSON.stringify(payInitRes.data)}`);
  assert(
    payInitRes.data.amount === orderTotal,
    `Calculated amount matches order total (₹${orderTotal})`
  );
  assert(Boolean(payInitRes.data.paymentId), `Payment ID generated: ${payInitRes.data.paymentId}`);
  assert(Boolean(payInitRes.data.gatewayOrderId), `Gateway Order ID generated: ${payInitRes.data.gatewayOrderId}`);
  assert(!payInitRes.data.secret && !payInitRes.data.keySecret, "No secret keys returned in create-order payload");

  const paymentId = payInitRes.data.paymentId;
  const gatewayOrderId = payInitRes.data.gatewayOrderId;

  // 8. Test: Failed Payment (Invalid signature)
  console.log("\n8. Testing Failed Payment Handling (Invalid Signature)...");
  const failedSigRes = await api(
    "/payments/verify",
    {
      method: "POST",
      body: JSON.stringify({
        paymentId,
        razorpay_order_id: gatewayOrderId,
        razorpay_payment_id: "pay_invalid_123456",
        razorpay_signature: "invalid_tampered_signature",
      }),
    },
    buyer.token
  );
  assert(
    failedSigRes.status === 400 && failedSigRes.data.error === "invalid_signature",
    "Invalid payment signature correctly rejected with 400 invalid_signature"
  );

  // 9. Test: Successful Payment Verification (Test Mode Gateway Signature)
  console.log("\n9. Testing Successful Payment Verification (PAYMENT_PENDING -> PAYMENT_CONFIRMED)...");
  const validTestPaymentId = `pay_test_${Date.now()}`;
  const validTestSignature = `test_sig_${Date.now()}`;

  const verifyRes = await api(
    "/payments/verify",
    {
      method: "POST",
      body: JSON.stringify({
        paymentId,
        razorpay_order_id: gatewayOrderId,
        razorpay_payment_id: validTestPaymentId,
        razorpay_signature: validTestSignature,
      }),
    },
    buyer.token
  );
  assert(verifyRes.status === 200, "Payment signature verified successfully");
  assert(verifyRes.data.success === true, "Verification response confirms success");

  // 10. Check Order Status in MongoDB
  console.log("\n10. Verifying Order record and Payment details in MongoDB...");
  const buyerOrdersRes = await api("/orders/buyer", { method: "GET" }, buyer.token);
  assert(buyerOrdersRes.status === 200, "Buyer fetched order list");
  const confirmedOrder = buyerOrdersRes.data.orders?.find(
    (o) => (o.orderNumber || o.orderId || o.id || o._id) === orderId
  );
  assert(Boolean(confirmedOrder), "Target order found in buyer's order list");
  assert(
    confirmedOrder.status === "PAYMENT_CONFIRMED" || confirmedOrder.orderStatus === "PAYMENT_CONFIRMED",
    `Order status transitioned to PAYMENT_CONFIRMED (current: ${confirmedOrder.status})`
  );
  assert(
    confirmedOrder.paymentStatus === "paid" || confirmedOrder.payment?.status === "paid",
    "Order paymentStatus is 'paid'"
  );

  // 11. Test: Duplicate Payment Prevention
  console.log("\n11. Testing Duplicate Payment Prevention...");
  const duplicatePayRes = await api(
    "/payments/create-order",
    {
      method: "POST",
      body: JSON.stringify({
        orderId,
        paymentType: "BULK_PURCHASE",
      }),
    },
    buyer.token
  );
  assert(
    duplicatePayRes.status === 409,
    "Duplicate payment initiation rejected with 409 (already_paid / duplicate_payment)"
  );

  // 12. Test: Refresh / Logout & Login Persistence
  console.log("\n12. Testing Persistence Across Fresh Login...");
  const reLoginBuyer = await api(
    "/auth/login",
    { method: "POST", body: JSON.stringify({ mobile: buyer.mobile, password: buyer.password, role: buyer.role }) }
  );
  assert(reLoginBuyer.status === 200, "Buyer re-authenticated fresh token");

  const buyerFreshOrders = await api("/orders/buyer", { method: "GET" }, reLoginBuyer.data.token);
  assert(buyerFreshOrders.status === 200, "Fetched orders after fresh login");
  const freshOrder = buyerFreshOrders.data.orders?.find(
    (o) => (o.orderNumber || o.orderId || o.id || o._id) === orderId
  );
  assert(
    freshOrder?.status === "PAYMENT_CONFIRMED" || freshOrder?.paymentStatus === "paid",
    "PAYMENT_CONFIRMED status strictly persisted across logout and login"
  );

  // Farmer also sees PAYMENT_CONFIRMED
  const reLoginFarmer = await api(
    "/auth/login",
    { method: "POST", body: JSON.stringify({ mobile: farmer.mobile, password: farmer.password, role: farmer.role }) }
  );
  const farmerFreshOrders = await api("/orders/farmer", { method: "GET" }, reLoginFarmer.data.token);
  assert(farmerFreshOrders.status === 200, "Farmer fetched orders after fresh login");
  const farmerOrder = farmerFreshOrders.data.orders?.find(
    (o) => (o.orderNumber || o.orderId || o.id || o._id) === orderId
  );
  assert(Boolean(farmerOrder), "Farmer sees the confirmed paid order");

  console.log("\n══════════════════════════════════════════════════════════════");
  console.log(`  ALL ${totalTests} PHASE 4 CHECKS PASSED (${passedTests}/${totalTests})`);
  console.log("══════════════════════════════════════════════════════════════\n");
}

runPhase4Tests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
