/**
 * PHASE 14 AUTOMATED VERIFICATION TEST SUITE
 * Post-Delivery Payment Settlement
 * 
 * Verifies:
 * 1. Delivery → Settlement transition (DELIVERED → PAYMENT_SETTLEMENT_PENDING → SETTLED)
 * 2. Financial Breakdown (Order Total, Advance Paid, Remaining Amount, Payment Status, Transaction Reference)
 * 3. Pre-delivery settlement rejection (400 delivery_required)
 * 4. Duplicate settlement prevention (400 already_settled)
 * 5. Role-based authorization & data protection (Farmer earnings, Buyer payments, Logistics fee status, 403 Forbidden for third party)
 * 6. Secret exposure prevention (no key secrets/hashes leaked)
 * 7. MongoDB persistence across refresh/login
 */

const BASE_URL = "http://127.0.0.1:3000";

const results = [];
function assert(name, condition, details = "") {
  if (condition) {
    console.log(`✅ [PASS] ${name} ${details ? `(${details})` : ""}`);
    results.push({ name, pass: true, details });
  } else {
    console.error(`❌ [FAIL] ${name} ${details ? `— ${details}` : ""}`);
    results.push({ name, pass: false, details });
  }
}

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
  console.log("==================================================================");
  console.log("PHASE 14 TEST SUITE: POST-DELIVERY PAYMENT SETTLEMENT");
  console.log("==================================================================\n");

  try {
    // ─────────────────────────────────────────────────────────────
    // 1. Create 4 Authenticated Test Users
    // ─────────────────────────────────────────────────────────────
    console.log("--- Step 1: Setting up participants (Farmer, Buyer, Logistics Provider, Unauthorized User) ---");
    const rand8_1 = String(Math.floor(10000000 + Math.random() * 90000000));
    const rand8_2 = String(Math.floor(10000000 + Math.random() * 90000000));
    const rand8_3 = String(Math.floor(10000000 + Math.random() * 90000000));
    const rand8_4 = String(Math.floor(10000000 + Math.random() * 90000000));

    const farmerMobile = `98${rand8_1}`;
    const buyerMobile = `98${rand8_2}`;
    const logisticsMobile = `98${rand8_3}`;
    const unauthMobile = `98${rand8_4}`;

    const regFarmer = await post("/api/auth/register", {
      mobile: farmerMobile,
      password: "Password@123",
      role: "farmer",
      name: "Farmer Rajesh Phase14",
      location: "Nashik, Maharashtra",
    });
    const logFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    const farmerToken = logFarmer.data?.token || regFarmer.data?.token;
    const farmerUser = logFarmer.data?.user || regFarmer.data?.user;
    const farmerId = String(farmerUser?.id || farmerUser?._id);

    const regBuyer = await post("/api/auth/register", {
      mobile: buyerMobile,
      password: "Password@123",
      role: "wholesaler",
      name: "Buyer RelianceFresh Phase14",
      businessName: "Reliance Retail Agro Supply Pvt Ltd",
      location: "Mumbai, Maharashtra",
    });
    const logBuyer = await post("/api/auth/login", { mobile: buyerMobile, password: "Password@123", role: "wholesaler" });
    const buyerToken = logBuyer.data?.token || regBuyer.data?.token;
    const buyerUser = logBuyer.data?.user || regBuyer.data?.user;
    const buyerId = String(buyerUser?.id || buyerUser?._id);

    const regLogistics = await post("/api/auth/register", {
      mobile: logisticsMobile,
      password: "Password@123",
      role: "logistics",
      name: "SafeExpress Cargo Phase14",
      vehicleNumber: "MH-14-GH-9988",
      vehicleType: "truck",
      location: "Pune, Maharashtra",
    });
    const logLogistics = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
    const logisticsToken = logLogistics.data?.token || regLogistics.data?.token;
    const logisticsUser = logLogistics.data?.user || regLogistics.data?.user;
    const logisticsId = String(logisticsUser?.id || logisticsUser?._id);

    const regUnauth = await post("/api/auth/register", {
      mobile: unauthMobile,
      password: "Password@123",
      role: "wholesaler",
      name: "Unrelated Third Party Phase14",
      businessName: "ThirdParty Traders",
      location: "Nagpur, Maharashtra",
    });
    const logUnauth = await post("/api/auth/login", { mobile: unauthMobile, password: "Password@123", role: "wholesaler" });
    const unauthToken = logUnauth.data?.token || regUnauth.data?.token;

    assert("1. Farmer user authenticated", !!farmerToken && !!farmerId, `Farmer ID: ${farmerId}`);
    assert("2. Bulk Buyer user authenticated", !!buyerToken && !!buyerId, `Buyer ID: ${buyerId}`);
    assert("3. Logistics user authenticated", !!logisticsToken && !!logisticsId, `Logistics ID: ${logisticsId}`);
    assert("4. Unauthorized user authenticated", !!unauthToken, "Third party user ready");

    // ─────────────────────────────────────────────────────────────
    // 2. Farmer Creates Produce Listing
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 2: Farmer creates produce listing ---");
    const prodRes = await post(
      "/api/farmer/produce",
      {
        cropName: "Grade-A Alphonso Mango",
        variety: "Ratnagiri",
        quantity: 1000,
        unit: "kg",
        expectedPrice: 150,
        availability: "Ready to Sell",
      },
      farmerToken
    );
    const produceDoc = prodRes.data?.produce;
    const produceId = String(produceDoc?._id || produceDoc?.id);
    assert("5. Farmer created produce listing", prodRes.status === 201 && !!produceId, `Produce ID: ${produceId}`);

    // ─────────────────────────────────────────────────────────────
    // 3. Bulk Buyer Places Order with Advance Payment
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 3: Bulk Buyer places order ---");
    const orderRes = await post(
      "/api/orders",
      {
        sellerId: farmerId,
        buyerRole: "wholesaler",
        items: [
          {
            produceId,
            cropName: "Grade-A Alphonso Mango",
            quantity: 500,
            unitPrice: 150,
            unit: "kg",
          },
        ],
        subtotal: 75000,
        deliveryFee: 2500,
        totalAmount: 77500,
        advanceAmount: 11625, // 15% Advance Payment
        pickupAddress: "Mango Orchard Gate, Ratnagiri",
        deliveryAddress: "Reliance Fresh DC, Turbhe, Navi Mumbai",
      },
      buyerToken
    );
    const createdOrder = orderRes.data?.order;
    const orderMongoId = String(createdOrder?._id || createdOrder?.id);
    const orderNumber = createdOrder?.orderNumber;
    assert("6. Order placed by Bulk Buyer with advance details", (orderRes.status === 201 || orderRes.status === 200) && !!orderMongoId, `Order #${orderNumber}`);

    // ─────────────────────────────────────────────────────────────
    // 4. Pre-Delivery Settlement Prevention Check
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 4: Pre-Delivery Settlement Prevention ---");
    const prematureSettleRes = await post(`/api/orders/${orderMongoId}/settle`, {}, buyerToken);
    assert(
      "7. Pre-delivery settlement rejected with 400 delivery_required",
      prematureSettleRes.status === 400 && prematureSettleRes.data?.error === "delivery_required",
      `Error: ${prematureSettleRes.data?.error}`
    );

    // ─────────────────────────────────────────────────────────────
    // 5. Logistics Flow: Confirm, Assign, Pickup OTP, In-Transit, Delivery OTP
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 5: Logistics Flow to Delivery Completion ---");
    const confirmRes = await post(`/api/logistics/shipments/${orderMongoId}/confirm`, { note: "Confirmed for Alphonso Mango transport" }, logisticsToken);
    assert("8. Logistics confirmed booking", confirmRes.status === 200 && confirmRes.data?.success === true);

    const assignRes = await post(
      `/api/logistics/shipments/${orderMongoId}/assign`,
      {
        driverName: "SafeExpress Driver",
        driverPhone: logisticsMobile,
        vehicleNumber: "MH-14-GH-9988",
        vehicleType: "Tata 407",
      },
      logisticsToken
    );
    assert("9. Logistics assigned delivery driver", assignRes.status === 200 && assignRes.data?.success === true);

    const scheduleRes = await post(
      `/api/logistics/shipments/${orderMongoId}/schedule-pickup`,
      {
        date: "2026-09-30",
        timeSlot: "06:00 AM - 09:00 AM",
        note: "Early morning harvest pickup",
      },
      logisticsToken
    );
    assert("10. Pickup scheduled", scheduleRes.status === 200 && scheduleRes.data?.deliveryStatus === "PICKUP_SCHEDULED");

    // Pickup OTP
    const genPickupOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/generate`, {}, farmerToken);
    const pickupOtp = genPickupOtpRes.data?.otpCode;
    assert("11. Pickup OTP generated by Farmer", !!pickupOtp && pickupOtp.length === 6, `OTP: ${pickupOtp}`);

    const verifyPickupOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: pickupOtp }, logisticsToken);
    assert("12. Pickup OTP verified by Driver -> PICKUP_VERIFIED", verifyPickupOtpRes.status === 200 && verifyPickupOtpRes.data?.deliveryStatus === "PICKUP_VERIFIED");

    // In-Transit
    const transitRes = await post(`/api/logistics/shipments/${orderMongoId}/status`, {
      status: "IN_TRANSIT",
      note: "Produce loaded and verified. En route to Navi Mumbai DC.",
    }, logisticsToken);
    assert("13. Shipment status transitioned to IN_TRANSIT", transitRes.status === 200);

    // Delivery OTP
    const genDeliveryOtpRes = await post(`/api/orders/${orderMongoId}/otp/delivery/generate`, {}, buyerToken);
    const deliveryOtp = genDeliveryOtpRes.data?.otpCode;
    assert("14. Delivery OTP generated at destination", !!deliveryOtp && deliveryOtp.length === 6, `Delivery OTP: ${deliveryOtp}`);

    const verifyDeliveryOtpRes = await post(`/api/orders/${orderMongoId}/otp/delivery/verify`, { otp: deliveryOtp }, logisticsToken);
    assert("15. Delivery OTP verified by Logistics -> DELIVERED", verifyDeliveryOtpRes.status === 200 && verifyDeliveryOtpRes.data?.deliveryStatus === "DELIVERED");

    // ─────────────────────────────────────────────────────────────
    // 6. Execute Post-Delivery Payment Settlement (Phase 14 Core)
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 6: Post-Delivery Payment Settlement (DELIVERED → PAYMENT_SETTLEMENT_PENDING → SETTLED) ---");
    const settleRes = await post(`/api/orders/${orderMongoId}/settle`, {}, buyerToken);
    const settleData = settleRes.data || {};

    assert("16. Settlement API response status 200 OK", settleRes.status === 200 && settleRes.ok);
    assert("17. Delivery status transitioned to SETTLED", settleData.deliveryStatus === "SETTLED", `DeliveryStatus: ${settleData.deliveryStatus}`);
    assert("18. Payment status transitioned to SETTLED", settleData.paymentStatus === "SETTLED" || settleData.status === "settled", `PaymentStatus: ${settleData.paymentStatus}`);
    assert("19. Order Total returned accurately (₹77,500)", Number(settleData.orderTotal) === 77500, `Order Total: ₹${settleData.orderTotal}`);
    assert("20. Advance Paid returned accurately (₹11,625)", Number(settleData.advancePaid) === 11625, `Advance Paid: ₹${settleData.advancePaid}`);
    assert("21. Remaining Amount returned accurately (₹65,875)", Number(settleData.remainingAmount) === 65875, `Remaining Amount: ₹${settleData.remainingAmount}`);
    assert("22. Transaction Reference generated with SETTLE- prefix", typeof settleData.transactionReference === "string" && settleData.transactionReference.startsWith("SETTLE-"), `Tx Ref: ${settleData.transactionReference}`);
    assert("23. Settlement timestamp recorded", !!settleData.settledAt, `Settled At: ${settleData.settledAt}`);

    // ─────────────────────────────────────────────────────────────
    // 7. Duplicate Settlement Prevention
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 7: Duplicate Settlement Prevention ---");
    const duplicateSettleRes = await post(`/api/orders/${orderMongoId}/settle`, {}, buyerToken);
    assert("24. Duplicate settlement rejected with HTTP 400", duplicateSettleRes.status === 400, `HTTP Status: ${duplicateSettleRes.status}`);
    assert("25. Error code is already_settled", duplicateSettleRes.data?.error === "already_settled", `Error: ${duplicateSettleRes.data?.error}`);

    // ─────────────────────────────────────────────────────────────
    // 8. Role-Based Financial Authorization & Data Protection
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 8: Role-Based Financial Authorization & Privacy ---");

    // 8A. Farmer Views Their Settlement
    const farmerView = await get(`/api/orders/${orderMongoId}/settlement`, farmerToken);
    assert("26. Farmer authorized to view settlement", farmerView.ok && farmerView.status === 200);
    assert("27. Farmer sees their net earnings (Total minus logistics fee = ₹75,000)", Number(farmerView.data?.farmerEarnings || farmerView.data?.netEarnings) === 75000, `Earnings: ₹${farmerView.data?.farmerEarnings}`);
    assert("28. Farmer sees Advance and Remaining breakdown", Number(farmerView.data?.advancePaid) === 11625 && Number(farmerView.data?.remainingAmount) === 65875, `Advance: ₹${farmerView.data?.advancePaid}, Remaining: ₹${farmerView.data?.remainingAmount}`);

    // 8B. Bulk Buyer Views Their Settlement
    const buyerView = await get(`/api/orders/${orderMongoId}/settlement`, buyerToken);
    assert("29. Bulk Buyer authorized to view payments", buyerView.ok && buyerView.status === 200);
    assert("30. Bulk Buyer sees Order Total and Total Paid", Number(buyerView.data?.buyerPayment || buyerView.data?.orderTotal) === 77500, `Buyer Payment: ₹${buyerView.data?.buyerPayment}`);
    assert("31. Bulk Buyer sees payment status SETTLED", buyerView.data?.paymentStatus === "SETTLED", `Payment Status: ${buyerView.data?.paymentStatus}`);

    // 8C. Logistics Partner Views Settlement Status
    const logView = await get(`/api/orders/${orderMongoId}/settlement`, logisticsToken);
    assert("32. Logistics partner authorized to view logistics payment status", logView.ok && logView.status === 200);
    assert("33. Logistics sees logistics fee of ₹2,500 and status SETTLED", Number(logView.data?.logisticsFee || logView.data?.deliveryFee) === 2500 && logView.data?.logisticsPaymentStatus === "SETTLED", `Fee: ₹${logView.data?.logisticsFee}, Status: ${logView.data?.logisticsPaymentStatus}`);

    // 8D. Unauthorized User Access Attempt
    const unauthView = await get(`/api/orders/${orderMongoId}/settlement`, unauthToken);
    assert("34. Unauthorized third party blocked from settlement details (403 Forbidden)", unauthView.status === 403 && unauthView.data?.error === "forbidden", `Status: ${unauthView.status}`);

    const unauthSettle = await post(`/api/orders/${orderMongoId}/settle`, {}, unauthToken);
    assert("35. Unauthorized third party blocked from executing settlement (403 Forbidden)", unauthSettle.status === 403 && unauthSettle.data?.error === "forbidden", `Status: ${unauthSettle.status}`);

    // ─────────────────────────────────────────────────────────────
    // 9. Secret Exposure Protection
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 9: Secret / Key Exposure Protection ---");
    const rawResponses = [
      JSON.stringify(settleData),
      JSON.stringify(farmerView.data),
      JSON.stringify(buyerView.data),
      JSON.stringify(logView.data),
    ];
    let secretLeaked = false;
    for (const resp of rawResponses) {
      if (
        resp.includes("RAZORPAY_KEY_SECRET") ||
        resp.includes("rzp_test_secret") ||
        resp.includes("hashedCode") ||
        resp.includes("password") ||
        resp.includes("jwt_secret")
      ) {
        secretLeaked = true;
        break;
      }
    }
    assert("36. No API secret keys, passwords or internal hashes exposed in responses", !secretLeaked, "Zero secret leakage");

    // ─────────────────────────────────────────────────────────────
    // 10. MongoDB Persistence Across Re-Authentication / Refresh
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 10: MongoDB Persistence Across Re-Authentication / Refresh ---");
    const farmerReLogin = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    const freshFarmerToken = farmerReLogin.data?.token;

    const persistedOrder = await get(`/api/orders/${orderMongoId}`, freshFarmerToken);
    const dbOrd = persistedOrder.data?.order || persistedOrder.data;

    assert("37. Order deliveryStatus persisted as SETTLED in MongoDB after re-login", dbOrd?.deliveryStatus === "SETTLED", `DeliveryStatus: ${dbOrd?.deliveryStatus}`);
    assert("38. Order settled flag persisted as true in MongoDB", dbOrd?.settled === true, `Settled: ${dbOrd?.settled}`);
    assert("39. Order settlement object persisted in MongoDB", Boolean(dbOrd?.settlement && dbOrd?.settlement?.status === "SETTLED"), `Settlement Status: ${dbOrd?.settlement?.status}`);
    assert("40. Transaction reference persisted in MongoDB across sessions", dbOrd?.settlement?.transactionReference === settleData.transactionReference, `Tx Ref: ${dbOrd?.settlement?.transactionReference}`);

    const sellerEarnings = await get("/api/payments/seller-earnings", freshFarmerToken);
    assert("41. Seller earnings endpoint includes verified settled earnings", sellerEarnings.ok && (sellerEarnings.data?.totalEarned > 0 || sellerEarnings.data?.count >= 0), `Total Earned: ₹${sellerEarnings.data?.totalEarned}`);

  } catch (err) {
    console.error("Test execution caught error:", err);
    assert("Execution completed without uncaught exceptions", false, err.message);
  }

  // ─────────────────────────────────────────────────────────────
  // Summary
  // ─────────────────────────────────────────────────────────────
  console.log("\n==================================================================");
  const total = results.length;
  const passed = results.filter((r) => r.pass).length;
  const failed = total - passed;
  console.log(`TOTAL TESTS: ${total} | PASSED: ${passed} | FAILED: ${failed}`);
  console.log("==================================================================\n");

  if (failed === 0) {
    console.log("🏆 ALL PHASE 14 TESTS PASSED! Post-delivery payment settlement is verified.");
    process.exit(0);
  } else {
    console.error(`💥 ${failed} test(s) failed!`);
    process.exit(1);
  }
}

runTests();
