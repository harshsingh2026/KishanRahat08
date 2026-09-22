import mongoose from "mongoose";
import { MONGODB_URI } from "../src/config/env.js";

const BASE_URL = "http://127.0.0.1:3000";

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
  console.log("PHASE 13 TEST SUITE: REAL DELIVERY OTP VERIFICATION");
  console.log("==================================================================\n");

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

  try {
    // 1. Create Users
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
      name: "Farmer Kishor Phase13",
      location: "Pune, Maharashtra",
    });
    const logFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    const farmerToken = logFarmer.data?.token || regFarmer.data?.token;
    const farmerUser = logFarmer.data?.user || regFarmer.data?.user;
    const farmerId = String(farmerUser?.id || farmerUser?._id);

    const regBuyer = await post("/api/auth/register", {
      mobile: buyerMobile,
      password: "Password@123",
      role: "wholesaler",
      name: "Buyer BigBasket Phase13",
      businessName: "Supermarket Grocery Supplies Pvt Ltd",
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
      name: "SafeExpress Logistics Phase13",
      vehicleNumber: "MH-12-DE-5678",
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
      name: "Unrelated User Phase13",
      businessName: "Other Agro",
      location: "Nagpur, Maharashtra",
    });
    const logUnauth = await post("/api/auth/login", { mobile: unauthMobile, password: "Password@123", role: "wholesaler" });
    const unauthToken = logUnauth.data?.token || regUnauth.data?.token;

    assert("1. Farmer user authenticated", !!farmerToken && !!farmerId);
    assert("2. Bulk Buyer user authenticated", !!buyerToken && !!buyerId);
    assert("3. Logistics user authenticated", !!logisticsToken && !!logisticsId);
    assert("4. Unauthorized user authenticated", !!unauthToken);

    // 2. Farmer creates produce listing
    console.log("\n--- Step 2: Farmer creates produce listing ---");
    const prodRes = await post(
      "/api/farmer/produce",
      {
        cropName: "Organic Pomegranate",
        variety: "Bhagwa",
        quantity: 800,
        unit: "kg",
        expectedPrice: 120,
        availability: "Ready to Sell",
      },
      farmerToken
    );
    const produceDoc = prodRes.data?.produce;
    const produceId = String(produceDoc?._id || produceDoc?.id);
    assert("5. Farmer created produce listing", prodRes.status === 201 && !!produceId);

    // 3. Buyer places order
    console.log("\n--- Step 3: Bulk Buyer places order ---");
    const orderRes = await post(
      "/api/orders",
      {
        sellerId: farmerId,
        buyerRole: "wholesaler",
        items: [
          {
            produceId,
            cropName: "Organic Pomegranate",
            quantity: 400,
            unitPrice: 120,
            unit: "kg",
          },
        ],
        pickupAddress: "Farm Gate Haveli, Pune",
        deliveryAddress: "BigBasket Central DC, Bhiwandi, Mumbai",
      },
      buyerToken
    );
    const createdOrder = orderRes.data?.order;
    const orderMongoId = String(createdOrder?._id || createdOrder?.id);
    const orderNumber = createdOrder?.orderNumber;
    assert("6. Order placed by Bulk Buyer", (orderRes.status === 201 || orderRes.status === 200) && !!orderMongoId, `Order: ${orderNumber}`);

    // 4. Logistics confirms booking & assigns driver & schedules pickup
    console.log("\n--- Step 4: Confirm logistics & assign driver & schedule pickup ---");
    const confirmRes = await post(`/api/logistics/shipments/${orderMongoId}/confirm`, { note: "Confirmed for pomegranate transport" }, logisticsToken);
    assert("7. Logistics confirmed booking", confirmRes.status === 200 && confirmRes.data?.success === true);

    const assignRes = await post(
      `/api/logistics/shipments/${orderMongoId}/assign`,
      {
        driverName: "SafeExpress Driver",
        driverPhone: logisticsMobile,
        vehicleNumber: "MH-12-DE-5678",
        vehicleType: "Tata 407",
      },
      logisticsToken
    );
    assert("8. Logistics assigned delivery driver -> ASSIGNED", assignRes.status === 200 && assignRes.data?.success === true);

    const scheduleRes = await post(
      `/api/logistics/shipments/${orderMongoId}/schedule-pickup`,
      {
        date: "2026-09-29",
        timeSlot: "07:00 AM - 10:00 AM",
        note: "Early morning harvest pickup",
      },
      logisticsToken
    );
    assert("9. Pickup scheduled -> PICKUP_SCHEDULED", scheduleRes.status === 200 && scheduleRes.data?.deliveryStatus === "PICKUP_SCHEDULED");

    // 5. Generate & Verify Pickup OTP -> PICKUP_VERIFIED
    console.log("\n--- Step 5: Farmer generates OTP & Driver verifies -> PICKUP_VERIFIED ---");
    const genPickupOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/generate`, {}, farmerToken);
    const pickupOtp = genPickupOtpRes.data?.otpCode;
    assert("10. Pickup OTP generated by Farmer", !!pickupOtp && pickupOtp.length === 6, `OTP: ${pickupOtp}`);

    const verifyPickupOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: pickupOtp }, logisticsToken);
    assert("11. Pickup OTP verified by Driver -> Status is PICKUP_VERIFIED", verifyPickupOtpRes.status === 200 && verifyPickupOtpRes.data?.deliveryStatus === "PICKUP_VERIFIED");

    // 6. Transition Status: PICKUP_VERIFIED -> IN_TRANSIT
    console.log("\n--- Step 6: Transition status to IN_TRANSIT ---");
    const transitRes = await post(`/api/logistics/shipments/${orderMongoId}/status`, {
      status: "IN_TRANSIT",
      note: "Produce loaded and verified. En route to Bhiwandi distribution center.",
    }, logisticsToken);
    assert("12. Shipment status transitioned to IN_TRANSIT", transitRes.status === 200);

    // -----------------------------------------------------------------
    // TEST: DELIVERY OTP GENERATION (Destination arrived)
    // -----------------------------------------------------------------
    console.log("\n--- Step 7: Testing Delivery OTP Generation ---");
    const genDeliveryOtpRes = await post(`/api/orders/${orderMongoId}/otp/delivery/generate`, {}, buyerToken);
    const deliveryOtp = genDeliveryOtpRes.data?.otpCode;
    assert("13. Delivery OTP generated successfully", genDeliveryOtpRes.status === 200 && !!deliveryOtp && deliveryOtp.length === 6, `OTP: ${deliveryOtp}`);

    // -----------------------------------------------------------------
    // TEST: WRONG BOOKING / WRONG ORDER REJECTION
    // -----------------------------------------------------------------
    console.log("\n--- Step 8: Testing Wrong Booking / Order Rejection ---");
    const wrongOrderRes = await post("/api/orders/650000000000000000000000/otp/delivery/verify", { otp: deliveryOtp }, logisticsToken);
    assert("14. Rejects wrong order/booking with 404 Not Found", wrongOrderRes.status === 404);

    // -----------------------------------------------------------------
    // TEST: UNAUTHORIZED USER REJECTION
    // -----------------------------------------------------------------
    console.log("\n--- Step 9: Testing Unauthorized User Access ---");
    const unauthVerifyRes = await post(`/api/orders/${orderMongoId}/otp/delivery/verify`, { otp: deliveryOtp }, unauthToken);
    assert("15. Rejects unauthorized participant verification with 403 Forbidden", unauthVerifyRes.status === 403);

    // -----------------------------------------------------------------
    // TEST: WRONG OTP & ATTEMPT LIMIT & STATUS UNCHANGED
    // -----------------------------------------------------------------
    console.log("\n--- Step 10: Testing Wrong OTP and Attempt Limit ---");
    const wrongOtpRes = await post(`/api/orders/${orderMongoId}/otp/delivery/verify`, { otp: "000000" }, logisticsToken);
    assert("16. Rejects wrong OTP with 400 Bad Request", wrongOtpRes.status === 400 && wrongOtpRes.data?.error === "invalid_otp", `Remaining: ${wrongOtpRes.data?.attemptsRemaining}`);

    // Verify status has NOT changed (remains IN_TRANSIT)
    const checkOrderDuringWrong = await get(`/api/orders/${orderMongoId}`, buyerToken);
    const statusDuringWrong = checkOrderDuringWrong.data?.order?.deliveryStatus || checkOrderDuringWrong.data?.deliveryStatus;
    assert("17. Status remains IN_TRANSIT after wrong OTP", statusDuringWrong === "IN_TRANSIT" || statusDuringWrong === "in_transit", `Status: ${statusDuringWrong}`);

    // Exhaust remaining attempts (already 1 wrong attempt, do 4 more)
    for (let i = 0; i < 4; i++) {
      await post(`/api/orders/${orderMongoId}/otp/delivery/verify`, { otp: "999999" }, logisticsToken);
    }
    const maxAttemptRes = await post(`/api/orders/${orderMongoId}/otp/delivery/verify`, { otp: deliveryOtp }, logisticsToken);
    assert("18. Rejects when maximum attempt limit exceeded", maxAttemptRes.status === 400 && maxAttemptRes.data?.error === "max_attempts_exceeded");

    // -----------------------------------------------------------------
    // TEST: REGENERATE OTP & REAL CORRECT OTP VERIFICATION
    // -----------------------------------------------------------------
    console.log("\n--- Step 11: Testing Regenerated Delivery OTP & Successful Verification ---");
    const validGenRes = await post(`/api/orders/${orderMongoId}/otp/delivery/generate`, {}, buyerToken);
    const validDeliveryOtp = validGenRes.data?.otpCode;
    assert("19. Fresh valid Delivery OTP generated after attempts reset", validGenRes.status === 200 && !!validDeliveryOtp, `Valid OTP: ${validDeliveryOtp}`);

    const verifySuccessRes = await post(`/api/orders/${orderMongoId}/otp/delivery/verify`, { otp: validDeliveryOtp }, logisticsToken);
    assert(
      "20. Correct Delivery OTP verified successfully -> DELIVERED",
      verifySuccessRes.status === 200 &&
        verifySuccessRes.data?.success === true &&
        verifySuccessRes.data?.deliveryStatus === "DELIVERED",
      `Response: ${JSON.stringify(verifySuccessRes.data)}`
    );

    // -----------------------------------------------------------------
    // TEST: DUPLICATE COMPLETION PREVENTION
    // -----------------------------------------------------------------
    console.log("\n--- Step 12: Testing Duplicate Completion Prevention ---");
    const duplicateVerifyRes = await post(`/api/orders/${orderMongoId}/otp/delivery/verify`, { otp: validDeliveryOtp }, logisticsToken);
    assert("21. Rejects duplicate delivery completion with 400 already_verified", duplicateVerifyRes.status === 400 && duplicateVerifyRes.data?.error === "already_verified");

    // -----------------------------------------------------------------
    // TEST: MONGODB PERSISTENCE (SAME ORDER/LOGISTICS RECORD)
    // -----------------------------------------------------------------
    console.log("\n--- Step 13: Testing Persistence on Order & Shipment ---");
    const orderCheck = await get(`/api/orders/${orderMongoId}`, buyerToken);
    const finalDelivStatus = orderCheck.data?.order?.deliveryStatus || orderCheck.data?.deliveryStatus;
    const finalDelivered = orderCheck.data?.order?.delivered;
    assert(
      "22. SAME Order record persisted with DELIVERED status & delivered: true",
      (finalDelivStatus === "DELIVERED" || finalDelivStatus === "delivered") && finalDelivered === true,
      `Order status: ${finalDelivStatus}, delivered: ${finalDelivered}`
    );

    // -----------------------------------------------------------------
    // TEST: REAL NOTIFICATIONS (FARMER, BULK BUYER, LOGISTICS)
    // -----------------------------------------------------------------
    console.log("\n--- Step 14: Testing Real Delivery Notifications ---");
    
    // Farmer notification
    const farmerNotifsRes = await get("/api/notifications", farmerToken);
    const farmerNotifs = farmerNotifsRes.data?.data?.notifications || farmerNotifsRes.data?.notifications || [];
    const farmerDeliveredNotif = farmerNotifs.find(
      (n) => n.title?.toLowerCase().includes("delivered") || n.message?.toLowerCase().includes("delivered")
    );
    assert(
      "23. Farmer received real Delivery Completed notification",
      !!farmerDeliveredNotif,
      `Farmer message: "${farmerDeliveredNotif?.message}"`
    );

    // Bulk Buyer notification
    const buyerNotifsRes = await get("/api/notifications", buyerToken);
    const buyerNotifs = buyerNotifsRes.data?.data?.notifications || buyerNotifsRes.data?.notifications || [];
    const buyerDeliveredNotif = buyerNotifs.find(
      (n) => n.title?.toLowerCase().includes("delivered") || n.message?.toLowerCase().includes("delivered")
    );
    assert(
      "24. Bulk Buyer received real Delivery Completed notification",
      !!buyerDeliveredNotif,
      `Buyer message: "${buyerDeliveredNotif?.message}"`
    );

    // Logistics notification
    const logisticsNotifsRes = await get("/api/notifications", logisticsToken);
    const logisticsNotifs = logisticsNotifsRes.data?.data?.notifications || logisticsNotifsRes.data?.notifications || [];
    const logisticsDeliveredNotif = logisticsNotifs.find(
      (n) => n.title?.toLowerCase().includes("delivered") || n.message?.toLowerCase().includes("delivery completed")
    );
    assert(
      "25. Logistics provider received real Delivery Completed notification",
      !!logisticsDeliveredNotif,
      `Logistics message: "${logisticsDeliveredNotif?.message}"`
    );

    // -----------------------------------------------------------------
    // TEST: REFRESH & RE-LOGIN PERSISTENCE
    // -----------------------------------------------------------------
    console.log("\n--- Step 15: Testing Refresh & Re-login Persistence ---");
    const farmerRefresh = (await get("/api/notifications", farmerToken)).data?.data?.notifications || [];
    assert("26. Notifications persist across page refresh", farmerRefresh.some((n) => n.title?.toLowerCase().includes("delivered")));

    const reLogFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    const freshFarmerToken = reLogFarmer.data?.token;
    const reLogFarmerNotifs = (await get("/api/notifications", freshFarmerToken)).data?.data?.notifications || [];
    assert("27. Notifications persist after logout and re-login", reLogFarmerNotifs.some((n) => n.title?.toLowerCase().includes("delivered")));

    // -----------------------------------------------------------------
    // TEST: MULTI-USER ISOLATION
    // -----------------------------------------------------------------
    console.log("\n--- Step 16: Testing Multi-User Notification Isolation ---");
    const unauthNotifs = (await get("/api/notifications", unauthToken)).data?.data?.notifications || [];
    const unauthHasDelivery = unauthNotifs.some((n) => n.referenceId === orderNumber || (n.title?.toLowerCase().includes("delivered") && n.message?.includes("Pomegranate")));
    assert("28. Unauthorized user cannot access other parties' delivery notifications", !unauthHasDelivery);

    // Summary
    const total = results.length;
    const passed = results.filter((r) => r.pass).length;
    const failed = results.filter((r) => !r.pass).length;

    console.log("\n==================================================================");
    console.log(`PHASE 13 REAL DELIVERY OTP SUMMARY: ${passed}/${total} PASS, ${failed} FAIL`);
    console.log("==================================================================");

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Test execution failed with error:", err);
    process.exit(1);
  }
}

runTests();
