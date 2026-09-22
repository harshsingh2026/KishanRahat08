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
  console.log("PHASE 12 TEST SUITE: IN-TRANSIT STATUS + REAL NOTIFICATIONS");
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
      name: "Farmer Rajesh Phase12",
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
      name: "Buyer DMart Phase12",
      businessName: "Avenue Supermarts Ltd",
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
      name: "Mahindra Logistics Phase12",
      vehicleNumber: "MH-15-TR-1234",
      vehicleType: "truck",
      location: "Nashik, Maharashtra",
    });
    const logLogistics = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
    const logisticsToken = logLogistics.data?.token || regLogistics.data?.token;
    const logisticsUser = logLogistics.data?.user || regLogistics.data?.user;
    const logisticsId = String(logisticsUser?.id || logisticsUser?._id);

    const regUnauth = await post("/api/auth/register", {
      mobile: unauthMobile,
      password: "Password@123",
      role: "wholesaler",
      name: "Unrelated User Phase12",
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
        cropName: "Fresh Nashik Onions",
        variety: "Red Onion",
        quantity: 1000,
        unit: "kg",
        expectedPrice: 28,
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
            cropName: "Fresh Nashik Onions",
            quantity: 500,
            unitPrice: 28,
            unit: "kg",
          },
        ],
        pickupAddress: "Farm Gate 1, Dindori, Nashik",
        deliveryAddress: "DMart Central Hub, Thane, Mumbai",
      },
      buyerToken
    );
    const createdOrder = orderRes.data?.order;
    const orderMongoId = String(createdOrder?._id || createdOrder?.id);
    const orderNumber = createdOrder?.orderNumber;
    assert("6. Order placed by Bulk Buyer", (orderRes.status === 201 || orderRes.status === 200) && !!orderMongoId, `Order: ${orderNumber}`);

    // 4. Logistics confirms booking & assigns driver & schedules pickup
    console.log("\n--- Step 4: Confirm logistics & assign driver & schedule pickup ---");
    const confirmRes = await post(`/api/logistics/shipments/${orderMongoId}/confirm`, { note: "Confirmed for onion pickup" }, logisticsToken);
    assert("7. Logistics confirmed booking", confirmRes.status === 200 && confirmRes.data?.success === true);

    const assignRes = await post(
      `/api/logistics/shipments/${orderMongoId}/assign`,
      {
        driverName: "Mahindra Logistics Driver",
        driverPhone: logisticsMobile,
        vehicleNumber: "MH-15-TR-1234",
        vehicleType: "Tata 407",
      },
      logisticsToken
    );
    assert("8. Logistics assigned delivery driver -> ASSIGNED", assignRes.status === 200 && assignRes.data?.success === true);

    const scheduleRes = await post(
      `/api/logistics/shipments/${orderMongoId}/schedule-pickup`,
      {
        date: "2026-09-28",
        timeSlot: "08:00 AM - 11:00 AM",
        note: "Early morning onion pickup",
      },
      logisticsToken
    );
    assert("9. Pickup scheduled -> PICKUP_SCHEDULED", scheduleRes.status === 200 && scheduleRes.data?.deliveryStatus === "PICKUP_SCHEDULED");

    // 5. Generate & Verify Pickup OTP -> PICKUP_VERIFIED
    console.log("\n--- Step 5: Farmer generates OTP & Driver verifies -> PICKUP_VERIFIED ---");
    const genOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/generate`, {}, farmerToken);
    const pickupOtp = genOtpRes.data?.otpCode;
    assert("10. Pickup OTP generated by Farmer", !!pickupOtp && pickupOtp.length === 6, `OTP: ${pickupOtp}`);

    const verifyOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: pickupOtp }, logisticsToken);
    assert("11. Pickup OTP verified by Driver -> Status is PICKUP_VERIFIED", verifyOtpRes.status === 200 && verifyOtpRes.data?.deliveryStatus === "PICKUP_VERIFIED");

    // 6. Transition Status: PICKUP_VERIFIED -> IN_TRANSIT on the SAME order/shipment record
    console.log("\n--- Step 6: Transition delivery status to IN_TRANSIT ---");
    const transitRes = await post(`/api/logistics/shipments/${orderMongoId}/status`, {
      status: "IN_TRANSIT",
      note: "Produce loaded and verified. Truck departing Nashik farm en route to Thane hub.",
    }, logisticsToken);

    assert("12. Driver updated shipment status to IN_TRANSIT", transitRes.status === 200, `Status: ${transitRes.data?.deliveryStatus || transitRes.data?.status}`);

    // Verify SAME order record updated
    const orderCheck = await get(`/api/orders/${orderMongoId}`, buyerToken);
    const currDelivStatus = orderCheck.data?.order?.deliveryStatus || orderCheck.data?.deliveryStatus;
    assert("13. SAME Order record updated to IN_TRANSIT", currDelivStatus === "IN_TRANSIT" || currDelivStatus === "in_transit", `Order Status: ${currDelivStatus}`);

    // 7. Verify Real Notifications for all 3 participants
    console.log("\n--- Step 7: Verify Real Notifications for Farmer, Bulk Buyer, and Logistics ---");
    
    // 7a. Farmer Notifications
    const farmerNotifsRes = await get("/api/notifications", farmerToken);
    const farmerNotifs = farmerNotifsRes.data?.data?.notifications || farmerNotifsRes.data?.notifications || [];
    const farmerInTransitNotif = farmerNotifs.find(
      (n) => n.message?.includes("Your crop has been picked up and is now in transit") ||
             (n.title?.toLowerCase().includes("in transit") && n.referenceId?.includes(orderNumber || ""))
    );
    assert(
      "14. Farmer received real IN_TRANSIT notification ('Your crop has been picked up and is now in transit.')",
      !!farmerInTransitNotif,
      `Farmer message: "${farmerInTransitNotif?.message}"`
    );

    // 7b. Bulk Buyer Notifications
    const buyerNotifsRes = await get("/api/notifications", buyerToken);
    const buyerNotifs = buyerNotifsRes.data?.data?.notifications || buyerNotifsRes.data?.notifications || [];
    const buyerInTransitNotif = buyerNotifs.find(
      (n) => n.message?.includes("Your order is in transit") ||
             (n.title?.toLowerCase().includes("in transit") && n.referenceId?.includes(orderNumber || ""))
    );
    assert(
      "15. Bulk Buyer received real IN_TRANSIT notification ('Your order is in transit.')",
      !!buyerInTransitNotif,
      `Buyer message: "${buyerInTransitNotif?.message}"`
    );

    // 7c. Logistics Notifications
    const logisticsNotifsRes = await get("/api/notifications", logisticsToken);
    const logisticsNotifs = logisticsNotifsRes.data?.data?.notifications || logisticsNotifsRes.data?.notifications || [];
    const logisticsInTransitNotif = logisticsNotifs.find(
      (n) => n.message?.includes("Delivery is active") ||
             n.title?.toLowerCase().includes("delivery active")
    );
    assert(
      "16. Logistics received real IN_TRANSIT notification ('Delivery is active.')",
      !!logisticsInTransitNotif,
      `Logistics message: "${logisticsInTransitNotif?.message}"`
    );

    // 8. Test Notification Persistence after Refresh (re-fetching)
    console.log("\n--- Step 8: Test Notification Persistence on Refresh ---");
    const farmerRefreshNotifs = (await get("/api/notifications", farmerToken)).data?.data?.notifications || [];
    const buyerRefreshNotifs = (await get("/api/notifications", buyerToken)).data?.data?.notifications || [];
    const logisticsRefreshNotifs = (await get("/api/notifications", logisticsToken)).data?.data?.notifications || [];

    assert("17. Farmer notifications persist across refresh", farmerRefreshNotifs.some((n) => n.message?.includes("Your crop has been picked up and is now in transit")));
    assert("18. Buyer notifications persist across refresh", buyerRefreshNotifs.some((n) => n.message?.includes("Your order is in transit")));
    assert("19. Logistics notifications persist across refresh", logisticsRefreshNotifs.some((n) => n.message?.includes("Delivery is active")));

    // 9. Test Notification Persistence after Logout and Re-Login
    console.log("\n--- Step 9: Test Notification Persistence on Re-Login ---");
    const reLogFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    const freshFarmerToken = reLogFarmer.data?.token;
    const reLogFarmerNotifs = (await get("/api/notifications", freshFarmerToken)).data?.data?.notifications || [];
    assert("20. Farmer notifications persist after logout and re-login", reLogFarmerNotifs.some((n) => n.message?.includes("Your crop has been picked up and is now in transit")));

    const reLogBuyer = await post("/api/auth/login", { mobile: buyerMobile, password: "Password@123", role: "wholesaler" });
    const freshBuyerToken = reLogBuyer.data?.token;
    const reLogBuyerNotifs = (await get("/api/notifications", freshBuyerToken)).data?.data?.notifications || [];
    assert("21. Buyer notifications persist after logout and re-login", reLogBuyerNotifs.some((n) => n.message?.includes("Your order is in transit")));

    // 10. Test Multi-User Isolation
    console.log("\n--- Step 10: Test Multi-User Isolation ---");
    const unauthNotifs = (await get("/api/notifications", unauthToken)).data?.data?.notifications || [];
    const unauthHasTransit = unauthNotifs.some((n) => n.referenceId === orderNumber || n.message?.includes("Your crop has been picked up and is now in transit"));
    assert("22. Unauthorized user cannot see other parties' in-transit notifications", !unauthHasTransit);

    // Summary
    const total = results.length;
    const passed = results.filter((r) => r.pass).length;
    const failed = results.filter((r) => !r.pass).length;

    console.log("\n==================================================================");
    console.log(`PHASE 12 SUMMARY: ${passed}/${total} PASS, ${failed} FAIL`);
    console.log("==================================================================");

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Test execution failed with error:", err);
    process.exit(1);
  }
}

runTests();
