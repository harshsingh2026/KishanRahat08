/**
 * PHASE 15 AUTOMATED VERIFICATION TEST SUITE
 * Final Order Completion
 * 
 * Verifies:
 * 1. Full real end-to-end flow:
 *    Order Confirmation → Required Payment → Logistics Confirmation → Pickup OTP Verification → Delivery OTP Verification → Settlement → Final Completion
 * 2. Prerequisites validation (prerequisites_not_met if stages are incomplete)
 * 3. Marking order as COMPLETED on the exact same MongoDB record (no duplicate completion records)
 * 4. Duplicate completion prevention (400 already_completed)
 * 5. Role-based view presentation:
 *    - Farmer: Sale Completed, Earnings, Transaction
 *    - Bulk Buyer: Order Completed, Invoice/Order Summary, Transaction
 *    - Logistics: Delivery Completed, Delivery History, Applicable Payment Status
 * 6. Authorization & security (403 Forbidden for unauthorized users)
 * 7. MongoDB persistence across session refresh / logout / re-login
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
  console.log("PHASE 15 TEST SUITE: FINAL ORDER COMPLETION");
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
      name: "Farmer Mohan Phase15",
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
      name: "Buyer DMart Phase15",
      businessName: "Avenue Supermarts Ltd",
      location: "Thane, Maharashtra",
    });
    const logBuyer = await post("/api/auth/login", { mobile: buyerMobile, password: "Password@123", role: "wholesaler" });
    const buyerToken = logBuyer.data?.token || regBuyer.data?.token;
    const buyerUser = logBuyer.data?.user || regBuyer.data?.user;
    const buyerId = String(buyerUser?.id || buyerUser?._id);

    const regLogistics = await post("/api/auth/register", {
      mobile: logisticsMobile,
      password: "Password@123",
      role: "logistics",
      name: "FastFreight Cargo Phase15",
      vehicleNumber: "MH-04-FF-7711",
      vehicleType: "truck",
      location: "Thane, Maharashtra",
    });
    const logLogistics = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
    const logisticsToken = logLogistics.data?.token || regLogistics.data?.token;
    const logisticsUser = logLogistics.data?.user || regLogistics.data?.user;
    const logisticsId = String(logisticsUser?.id || logisticsUser?._id);

    const regUnauth = await post("/api/auth/register", {
      mobile: unauthMobile,
      password: "Password@123",
      role: "wholesaler",
      name: "Third Party User Phase15",
      businessName: "Unrelated Agro",
      location: "Nagpur, Maharashtra",
    });
    const logUnauth = await post("/api/auth/login", { mobile: unauthMobile, password: "Password@123", role: "wholesaler" });
    const unauthToken = logUnauth.data?.token || regUnauth.data?.token;

    assert("1. Farmer authenticated", !!farmerToken && !!farmerId, `Farmer ID: ${farmerId}`);
    assert("2. Bulk Buyer authenticated", !!buyerToken && !!buyerId, `Buyer ID: ${buyerId}`);
    assert("3. Logistics partner authenticated", !!logisticsToken && !!logisticsId, `Logistics ID: ${logisticsId}`);
    assert("4. Unauthorized third party authenticated", !!unauthToken, "Third party user ready");

    // ─────────────────────────────────────────────────────────────
    // 2. Farmer Creates Produce Listing
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 2: Farmer creates produce listing ---");
    const prodRes = await post(
      "/api/farmer/produce",
      {
        cropName: "Grade-A Basmati Rice",
        variety: "Traditional 1121",
        quantity: 1200,
        unit: "kg",
        expectedPrice: 85,
        availability: "Ready to Sell",
      },
      farmerToken
    );
    const produceDoc = prodRes.data?.produce;
    const produceId = String(produceDoc?._id || produceDoc?.id);
    assert("5. Farmer created produce listing", prodRes.status === 201 && !!produceId, `Produce ID: ${produceId}`);

    // ─────────────────────────────────────────────────────────────
    // 3. Bulk Buyer Places Order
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
            cropName: "Grade-A Basmati Rice",
            quantity: 600,
            unitPrice: 85,
            unit: "kg",
          },
        ],
        subtotal: 51000,
        deliveryFee: 1800,
        totalAmount: 52800,
        advanceAmount: 7920, // 15% Advance Payment
        pickupAddress: "Rice Mill Gate, Dindori, Nashik",
        deliveryAddress: "DMart Central Hub, Kalwa, Thane",
      },
      buyerToken
    );
    const createdOrder = orderRes.data?.order;
    const orderMongoId = String(createdOrder?._id || createdOrder?.id);
    const orderNumber = createdOrder?.orderNumber;
    assert("6. Order placed by Bulk Buyer with agreed financials", (orderRes.status === 201 || orderRes.status === 200) && !!orderMongoId, `Order #${orderNumber}`);

    // ─────────────────────────────────────────────────────────────
    // 4. Prerequisites Enforcement Test (Cannot complete before stages are done)
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 4: Testing Prerequisites Enforcement for Completion ---");
    const prematureCompleteRes = await post(`/api/orders/${orderMongoId}/complete`, {}, buyerToken);
    assert(
      "7. Premature completion rejected with 400 prerequisites_not_met",
      prematureCompleteRes.status === 400 && prematureCompleteRes.data?.error === "prerequisites_not_met",
      `Missing: ${prematureCompleteRes.data?.missing?.join(", ")}`
    );

    // ─────────────────────────────────────────────────────────────
    // 5. Progress Through Full Real Flow: Confirmation → Logistics → Pickup → Delivery → Settlement
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 5: Progressing through full real lifecycle flow ---");

    // 5A. Farmer confirms order
    const acceptRes = await post(`/api/orders/${orderMongoId}/accept`, { note: "Farmer confirmed rice dispatch" }, farmerToken);
    assert("8. Order confirmed by Farmer (ORDER_CONFIRMED)", acceptRes.ok || acceptRes.status === 200);

    // 5B. Logistics Booking & Driver Assignment
    const bookLogisticsRes = await post(
      `/api/orders/${orderMongoId}/logistics`,
      {
        partnerName: "FastFreight Logistics",
        vehicleNumber: "MH-04-FF-7711",
        driverName: "FastFreight Driver",
        driverPhone: logisticsMobile,
        pickupAddress: "Rice Mill Gate, Dindori, Nashik",
        deliveryAddress: "DMart Central Hub, Kalwa, Thane",
        calculatedFare: 1800,
      },
      buyerToken
    );
    assert("9. Logistics booking confirmed & driver assigned", bookLogisticsRes.ok, `DeliveryStatus: ${bookLogisticsRes.data?.deliveryStatus}`);

    // 5C. Pickup OTP Generated & Verified
    const genPickupOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/generate`, {}, farmerToken);
    const pickupOtp = genPickupOtpRes.data?.otpCode;
    assert("10. Pickup OTP generated by Farmer", !!pickupOtp && pickupOtp.length === 6, `OTP: ${pickupOtp}`);

    const verifyPickupOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: pickupOtp }, logisticsToken);
    assert("11. Pickup OTP verified by Driver -> PICKUP_VERIFIED", verifyPickupOtpRes.ok && verifyPickupOtpRes.data?.deliveryStatus === "PICKUP_VERIFIED");

    // 5D. In-Transit Transition
    const transitRes = await post(
      `/api/orders/${orderMongoId}/transition`,
      {
        targetStatus: "IN_TRANSIT",
        note: "Basmati rice loaded. En route to DMart Kalwa DC.",
      },
      logisticsToken
    );
    assert("12. Shipment status updated to IN_TRANSIT", transitRes.ok);

    // 5E. Delivery OTP Generated & Verified at Destination
    const genDeliveryOtpRes = await post(`/api/orders/${orderMongoId}/otp/delivery/generate`, {}, buyerToken);
    const deliveryOtp = genDeliveryOtpRes.data?.otpCode;
    assert("13. Delivery OTP generated by Buyer at destination", !!deliveryOtp && deliveryOtp.length === 6, `Delivery OTP: ${deliveryOtp}`);

    const verifyDeliveryOtpRes = await post(`/api/orders/${orderMongoId}/otp/delivery/verify`, { otp: deliveryOtp }, logisticsToken);
    assert("14. Delivery OTP verified by Logistics -> DELIVERED", verifyDeliveryOtpRes.ok && verifyDeliveryOtpRes.data?.deliveryStatus === "DELIVERED");

    // 5F. Payment Settlement Executed
    const settleRes = await post(`/api/orders/${orderMongoId}/settle`, {}, buyerToken);
    assert("15. Post-delivery payment settled -> SETTLED", settleRes.ok && settleRes.data?.deliveryStatus === "SETTLED", `Tx Ref: ${settleRes.data?.transactionReference}`);

    // ─────────────────────────────────────────────────────────────
    // 6. Execute Final Order Completion (Phase 15 Core)
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 6: Final Order Completion (Mark order COMPLETED) ---");
    const completeRes = await post(`/api/orders/${orderMongoId}/complete`, {}, buyerToken);
    const completeData = completeRes.data || {};

    assert("16. Final completion API returned HTTP 200 OK", completeRes.status === 200 && completeRes.ok);
    assert("17. Order deliveryStatus marked as COMPLETED", completeData.deliveryStatus === "COMPLETED", `DeliveryStatus: ${completeData.deliveryStatus}`);
    assert("18. Order status marked as completed", completeData.status === "completed", `Status: ${completeData.status}`);
    assert("19. Order completed flag is true", completeData.completed === true, `Completed: ${completeData.completed}`);
    assert("20. Order completedAt timestamp is recorded", !!completeData.completedAt, `Completed At: ${completeData.completedAt}`);
    assert("21. Same order record retained (no duplicate documents)", (completeData.orderId === orderNumber || completeData.orderId === orderMongoId), `Order ID: ${completeData.orderId}`);

    // ─────────────────────────────────────────────────────────────
    // 7. Duplicate Completion Prevention
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 7: Duplicate Completion Prevention ---");
    const duplicateCompleteRes = await post(`/api/orders/${orderMongoId}/complete`, {}, buyerToken);
    assert("22. Duplicate completion rejected with HTTP 400", duplicateCompleteRes.status === 400, `HTTP Status: ${duplicateCompleteRes.status}`);
    assert("23. Error code is already_completed", duplicateCompleteRes.data?.error === "already_completed", `Error: ${duplicateCompleteRes.data?.error}`);

    // ─────────────────────────────────────────────────────────────
    // 8. Role-Based Completion Presentation (Farmer, Buyer, Logistics)
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 8: Verifying Role-Based Completion Data ---");

    // 8A. Farmer View: Sale Completed, Earnings, Transaction
    const farmerView = await get(`/api/orders/${orderMongoId}/completion`, farmerToken);
    assert("24. Farmer authorized to view completion summary", farmerView.ok && farmerView.status === 200);
    assert("25. Farmer sees Sale Completed status", farmerView.data?.saleCompleted === true || farmerView.data?.saleStatus === "Sale Completed", `Sale Status: ${farmerView.data?.saleStatus}`);
    assert("26. Farmer sees net earnings (₹51,000)", Number(farmerView.data?.farmerEarnings || farmerView.data?.earnings?.netEarnings) === 51000, `Earnings: ₹${farmerView.data?.farmerEarnings}`);
    assert("27. Farmer sees transaction details with settlement ref", !!(farmerView.data?.transaction?.transactionReference || farmerView.data?.transactionReference), `Tx Ref: ${farmerView.data?.transaction?.transactionReference || farmerView.data?.transactionReference}`);

    // 8B. Bulk Buyer View: Order Completed, Invoice/Order Summary, Transaction
    const buyerView = await get(`/api/orders/${orderMongoId}/completion`, buyerToken);
    assert("28. Bulk Buyer authorized to view completion summary", buyerView.ok && buyerView.status === 200);
    assert("29. Bulk Buyer sees Order Completed status", buyerView.data?.orderCompleted === true || buyerView.data?.orderStatus === "Order Completed", `Order Status: ${buyerView.data?.orderStatus}`);
    assert("30. Bulk Buyer sees invoice summary with itemized breakdown", Number(buyerView.data?.invoiceSummary?.totalAmount || buyerView.data?.orderTotal) === 52800, `Invoice Total: ₹${buyerView.data?.invoiceSummary?.totalAmount}`);
    assert("31. Bulk Buyer sees Advance Paid (₹7,920) and Remaining Amount (₹44,880)", Number(buyerView.data?.invoiceSummary?.advancePaid) === 7920 && Number(buyerView.data?.invoiceSummary?.remainingAmount) === 44880, `Advance: ₹${buyerView.data?.invoiceSummary?.advancePaid}, Remaining: ₹${buyerView.data?.invoiceSummary?.remainingAmount}`);
    assert("32. Bulk Buyer sees transaction details and settled timestamp", !!(buyerView.data?.transaction?.transactionReference || buyerView.data?.transactionReference), `Tx Ref: ${buyerView.data?.transaction?.transactionReference}`);

    // 8C. Logistics Partner View: Delivery Completed, Delivery History, Applicable Payment Status
    const logView = await get(`/api/orders/${orderMongoId}/completion`, logisticsToken);
    assert("33. Logistics partner authorized to view completion summary", logView.ok && logView.status === 200);
    assert("34. Logistics sees Delivery Completed status", logView.data?.deliveryCompleted === true || logView.data?.deliveryStatus === "Delivery Completed", `Delivery Status: ${logView.data?.deliveryStatus}`);
    assert("35. Logistics sees delivery history with verified milestones", !!(logView.data?.deliveryHistory && Array.isArray(logView.data?.deliveryHistory?.statusLog)), `History timeline entries: ${logView.data?.deliveryHistory?.statusLog?.length}`);
    assert("36. Logistics sees applicable payment status SETTLED and logistics fee of ₹1,800", Number(logView.data?.logisticsFee || logView.data?.deliveryFee) === 1800 && logView.data?.applicablePaymentStatus === "SETTLED", `Fee: ₹${logView.data?.logisticsFee}, Payment Status: ${logView.data?.applicablePaymentStatus}`);

    // 8D. Unauthorized Third Party Access
    const unauthView = await get(`/api/orders/${orderMongoId}/completion`, unauthToken);
    assert("37. Unauthorized user blocked from completion view (403 Forbidden)", unauthView.status === 403 && unauthView.data?.error === "forbidden", `Status: ${unauthView.status}`);

    const unauthComplete = await post(`/api/orders/${orderMongoId}/complete`, {}, unauthToken);
    assert("38. Unauthorized user blocked from completing order (403 Forbidden)", unauthComplete.status === 403 && unauthComplete.data?.error === "forbidden", `Status: ${unauthComplete.status}`);

    // ─────────────────────────────────────────────────────────────
    // 9. MongoDB Persistence Across Re-Authentication / Refresh / Logout / Login
    // ─────────────────────────────────────────────────────────────
    console.log("\n--- Step 9: MongoDB Persistence Across Logout / Login / Refresh ---");

    // Fresh Farmer Login
    const farmerReLogin = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    const freshFarmerToken = farmerReLogin.data?.token;

    // Fresh Buyer Login
    const buyerReLogin = await post("/api/auth/login", { mobile: buyerMobile, password: "Password@123", role: "wholesaler" });
    const freshBuyerToken = buyerReLogin.data?.token;

    // Fresh Logistics Login
    const logReLogin = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
    const freshLogToken = logReLogin.data?.token;

    // Fetch persisted Order directly from MongoDB
    const persistedOrderRes = await get(`/api/orders/${orderMongoId}`, freshFarmerToken);
    const dbOrd = persistedOrderRes.data?.order || persistedOrderRes.data;

    assert("39. Order deliveryStatus persisted as COMPLETED in MongoDB after re-login", dbOrd?.deliveryStatus === "COMPLETED", `DeliveryStatus: ${dbOrd?.deliveryStatus}`);
    assert("40. Order status persisted as completed in MongoDB", dbOrd?.status === "completed", `Status: ${dbOrd?.status}`);
    assert("41. Order completed boolean flag persisted as true in MongoDB", dbOrd?.completed === true, `Completed: ${dbOrd?.completed}`);
    assert("42. Order completedAt timestamp persisted in MongoDB", !!dbOrd?.completedAt, `Completed At: ${dbOrd?.completedAt}`);

    // Check Farmer Completion Endpoint after fresh login
    const freshFarmerView = await get(`/api/orders/${orderMongoId}/completion`, freshFarmerToken);
    assert("43. Farmer completion view persists accurately across sessions", freshFarmerView.data?.completed === true && Number(freshFarmerView.data?.farmerEarnings) === 51000, `Earnings: ₹${freshFarmerView.data?.farmerEarnings}`);

    // Check Buyer Invoice Endpoint after fresh login
    const freshBuyerView = await get(`/api/orders/${orderMongoId}/invoice`, freshBuyerToken);
    assert("44. Bulk Buyer invoice view persists accurately across sessions", freshBuyerView.data?.completed === true && Number(freshBuyerView.data?.invoiceSummary?.totalAmount) === 52800, `Invoice: ₹${freshBuyerView.data?.invoiceSummary?.totalAmount}`);

    // Check Logistics Completion Endpoint after fresh login
    const freshLogView = await get(`/api/orders/${orderMongoId}/completion`, freshLogToken);
    assert("45. Logistics completion view persists accurately across sessions", freshLogView.data?.deliveryCompleted === true && freshLogView.data?.applicablePaymentStatus === "SETTLED", `Payment Status: ${freshLogView.data?.applicablePaymentStatus}`);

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
    console.log("🏆 ALL PHASE 15 TESTS PASSED! Final order completion is fully verified.");
    process.exit(0);
  } else {
    console.error(`💥 ${failed} test(s) failed!`);
    process.exit(1);
  }
}

runTests();
