import assert from "node:assert/strict";

const BASE_URL = "http://127.0.0.1:3000";

async function post(endpoint, body = {}, token = null) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function get(endpoint, token = null) {
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${endpoint}`, { headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

function randomPhone() {
  return "98" + Math.floor(10000000 + Math.random() * 90000000);
}

async function registerAndLogin(role, name, extra = {}) {
  const mobile = randomPhone();
  const password = "Password@123";
  const regBody = {
    name,
    mobile,
    password,
    role,
    location: "Nashik Transport Hub, Maharashtra",
    ...(role === "wholesaler" || role === "buyer" ? { businessName: `${name} Agro Ltd` } : {}),
    ...(role === "logistics" ? { vehicleNumber: "MH-15-TR-8899", vehicleType: "truck" } : {}),
    ...extra,
  };
  const regRes = await post("/api/auth/register", regBody);
  let token = regRes.data?.token;
  let user = regRes.data?.user;

  if (!token) {
    const loginRes = await post("/api/auth/login", { mobile, password });
    token = loginRes.data?.token;
    user = loginRes.data?.user;
  }

  assert.ok(token, `Failed to obtain token for ${role}: ${JSON.stringify(regRes.data)}`);
  return {
    token,
    user,
    id: user.id || user._id,
    mobile,
    password,
  };
}

async function runPhase9Tests() {
  console.log("================================================================================");
  console.log("🧪 RUNNING PHASE 9 AUTOMATED TEST SUITE — PICKUP SCHEDULING");
  console.log("================================================================================\n");

  const results = { passed: 0, failed: 0 };
  function record(name, condition, msg = "") {
    if (condition) {
      console.log(`✅ PASS: ${name}`);
      results.passed++;
    } else {
      console.error(`❌ FAIL: ${name} -> ${msg}`);
      results.failed++;
    }
  }

  const rand = Math.floor(100000 + Math.random() * 900000);

  // Step 1: Real Users Setup
  console.log("1️⃣ Registering Farmer, Bulk Buyer, Logistics Partner, and Unauthorized User...");
  const farmer = await registerAndLogin("farmer", `Farmer Devendra ${rand}`);
  const buyer = await registerAndLogin("wholesaler", `Bulk Buyer BigBasket ${rand}`);
  const logistics = await registerAndLogin("logistics", `Speedy Logistics Hub ${rand}`);
  const outsider = await registerAndLogin("wholesaler", `Intruder Buyer ${rand}`);
  record("User Authentication & Role Setup", Boolean(farmer.token && buyer.token && logistics.token && outsider.token));

  // Step 2: Farmer creates produce listing
  console.log("\n2️⃣ Farmer creates produce listing in MongoDB...");
  const produceRes = await post(
    "/api/farmer/produce",
    {
      cropName: "Organic Pomegranate",
      variety: "Bhagwa Premium",
      quantity: 800,
      unit: "kg",
      expectedPrice: 120,
      location: "Solapur Farm Orchard #4, Maharashtra",
    },
    farmer.token
  );
  const produceId = produceRes.data.produce?._id || produceRes.data.produce?.id;
  record("Produce Listing Creation", produceRes.ok && Boolean(produceId));

  // Step 3: Buyer places order
  console.log("\n3️⃣ Bulk Buyer places direct order...");
  const orderRes = await post(
    "/api/orders",
    {
      produceId,
      farmerId: farmer.id,
      crop: "Organic Pomegranate",
      quantity: 300,
      unit: "kg",
      price: 120,
      totalAmount: 36000,
      pickupAddress: "Solapur Farm Orchard #4, Maharashtra",
      deliveryAddress: "Navi Mumbai APMC Market, Vashi",
    },
    buyer.token
  );
  const order = orderRes.data.order || orderRes.data;
  const orderId = order.orderNumber || order._id || order.id || orderRes.data.orderId;
  record("Order Request Created (ORDER_REQUESTED)", orderRes.ok && Boolean(orderId));

  // Step 4: Farmer accepts order -> ORDER_CONFIRMED
  console.log("\n4️⃣ Farmer accepts order (ORDER_CONFIRMED)...");
  const acceptRes = await post(`/api/orders/${orderId}/accept`, {}, farmer.token);
  record("Farmer Accepts Order (ORDER_CONFIRMED)", acceptRes.ok);

  // Step 5: Buyer books logistics -> LOGISTICS_REQUESTED
  console.log("\n5️⃣ Bulk Buyer books logistics (LOGISTICS_REQUESTED)...");
  const futureDate = new Date();
  futureDate.setDate(futureDate.getDate() + 2);
  const futureDateStr = futureDate.toISOString().slice(0, 10);

  const bookRes = await post(
    `/api/orders/${orderId}/logistics/book`,
    {
      pickupLocation: "Solapur Farm Orchard #4, Maharashtra",
      deliveryLocation: "Navi Mumbai APMC Market, Vashi",
      requestedDate: futureDateStr,
      requestedTimeSlot: "Morning (08:00 - 12:00)",
      distanceKm: 380,
      calculatedFare: 5200,
      quantity: 300,
      unit: "kg",
      crop: "Organic Pomegranate",
      vehicleType: "truck",
    },
    buyer.token
  );
  const bookingId = bookRes.data.bookingId || bookRes.data.booking?.bookingId || bookRes.data.shipment?.trackingNumber;
  record("Logistics Booking Created (LOGISTICS_REQUESTED)", bookRes.ok && Boolean(bookingId));

  // Step 6: Logistics confirms and assigns driver -> ASSIGNED
  console.log("\n6️⃣ Logistics confirms booking and assigns driver (ASSIGNED)...");
  const confirmLogRes = await post(`/api/logistics/requests/${bookingId}/confirm`, {}, logistics.token);
  record("Logistics Request Confirmed (LOGISTICS_CONFIRMED)", confirmLogRes.ok);

  const assignRes = await post(
    `/api/logistics/shipments/${bookingId}/assign`,
    {
      driverId: logistics.id,
      driverName: "Speedy Logistics Driver",
      vehicleNumber: "MH-15-TR-8899",
    },
    logistics.token
  );
  record("Delivery Assignment (ASSIGNED)", assignRes.ok && (assignRes.data.status === "ASSIGNED" || assignRes.data.deliveryStatus === "ASSIGNED"));

  // Step 7: Test Invalid Date / Time Validations
  console.log("\n7️⃣ Testing Invalid Date & Time Slot Validations (400 Bad Request)...");
  // 7a. Missing date
  const noDateRes = await post(
    `/api/logistics/shipments/${bookingId}/schedule-pickup`,
    { timeSlot: "Morning (08:00 - 12:00)" },
    logistics.token
  );
  record("Validation: Missing date rejected (400)", noDateRes.status === 400);

  // 7b. Invalid date format
  const invalidDateRes = await post(
    `/api/logistics/shipments/${bookingId}/schedule-pickup`,
    { date: "invalid-date-xyz", timeSlot: "Morning (08:00 - 12:00)" },
    logistics.token
  );
  record("Validation: Invalid date format rejected (400)", invalidDateRes.status === 400);

  // 7c. Past date
  const pastDateRes = await post(
    `/api/logistics/shipments/${bookingId}/schedule-pickup`,
    { date: "2020-01-01", timeSlot: "Morning (08:00 - 12:00)" },
    logistics.token
  );
  record("Validation: Past date rejected (400)", pastDateRes.status === 400);

  // 7d. Missing time slot
  const noSlotRes = await post(
    `/api/logistics/shipments/${bookingId}/schedule-pickup`,
    { date: futureDateStr, timeSlot: "" },
    logistics.token
  );
  record("Validation: Missing time slot rejected (400)", noSlotRes.status === 400);

  // Step 8: Test Ownership & Authorization Protection
  console.log("\n8️⃣ Testing Ownership & Unauthorized Scheduling Prevention (403 Forbidden)...");
  const unauthScheduleRes = await post(
    `/api/logistics/shipments/${bookingId}/schedule-pickup`,
    {
      date: futureDateStr,
      timeSlot: "Morning (08:00 - 12:00)",
      pickupLocation: "Solapur Farm Orchard #4, Maharashtra",
    },
    outsider.token
  );
  record("Security: Unauthorized non-participant scheduling rejected (403)", unauthScheduleRes.status === 403);

  // Step 9: Schedule Pickup (ASSIGNED -> PICKUP_SCHEDULED)
  console.log("\n9️⃣ Logistics Driver schedules pickup date & time slot (ASSIGNED -> PICKUP_SCHEDULED)...");
  const scheduleRes = await post(
    `/api/logistics/shipments/${bookingId}/schedule-pickup`,
    {
      date: futureDateStr,
      timeSlot: "Morning (08:00 - 12:00)",
      pickupLocation: "Solapur Farm Orchard Gate #4, Maharashtra",
    },
    logistics.token
  );
  record("Pickup Scheduled Successfully (PICKUP_SCHEDULED)", scheduleRes.ok && scheduleRes.data.status === "PICKUP_SCHEDULED");
  record("Scheduled Response Payload Integrity", Boolean(scheduleRes.data.scheduledPickupAt && scheduleRes.data.requestedTimeSlot === "Morning (08:00 - 12:00)"));

  // Step 10: Duplicate Prevention (Prevent Double Scheduling)
  console.log("\n🔟 Testing Duplicate Prevention (409 Conflict on identical double scheduling)...");
  const duplicateScheduleRes = await post(
    `/api/logistics/shipments/${bookingId}/schedule-pickup`,
    {
      date: futureDateStr,
      timeSlot: "Morning (08:00 - 12:00)",
      pickupLocation: "Solapur Farm Orchard Gate #4, Maharashtra",
    },
    logistics.token
  );
  record("Duplicate Prevention: Double scheduling rejected with 409 Conflict", duplicateScheduleRes.status === 409 && duplicateScheduleRes.data.error === "already_scheduled");

  // Step 11: MongoDB Persistence Verification across collections
  console.log("\n1️⃣1️⃣ Verifying MongoDB Persistence for Shipment & Order...");
  const confirmedShipmentsRes = await get("/api/logistics/confirmed", logistics.token);
  const scheduledShipment = (confirmedShipmentsRes.data.deliveries || []).find((d) => d.id === bookingId || d.trackingNumber === bookingId);
  record("Shipment Delivery Status Persisted as PICKUP_SCHEDULED", Boolean(scheduledShipment && (scheduledShipment.deliveryStatus === "PICKUP_SCHEDULED" || scheduledShipment.status === "scheduled" || scheduledShipment.status === "PICKUP_SCHEDULED")));

  const buyerOrdersRes = await get("/api/orders/buyer", buyer.token);
  const scheduledOrder = (buyerOrdersRes.data.orders || []).find((o) => (o._id || o.id) === orderId || o.orderNumber === orderId);
  record("Order Document Updated with PICKUP_SCHEDULED status", Boolean(scheduledOrder && (scheduledOrder.deliveryStatus === "PICKUP_SCHEDULED" || scheduledOrder.logisticsBooking?.status === "PICKUP_SCHEDULED")));

  // Step 12: In-App Notifications Verification (Farmer, Bulk Buyer, Logistics)
  console.log("\n1️⃣2️⃣ Verifying Real In-App Notifications for Farmer, Bulk Buyer, and Logistics...");
  // 12a. Farmer Notifications
  const farmerNotifsRes = await get("/api/notifications", farmer.token);
  const farmerNotifs = farmerNotifsRes.data?.data?.notifications || farmerNotifsRes.data?.notifications || [];
  const farmerPickupNotif = farmerNotifs.find((n) => n.title === "Pickup scheduled." || n.message?.includes("Pickup scheduled"));
  record("Farmer Notification Received: 'Pickup scheduled.'", Boolean(farmerPickupNotif), `Found: ${farmerPickupNotif?.title}`);

  // 12b. Bulk Buyer Notifications
  const buyerNotifsRes = await get("/api/notifications", buyer.token);
  const buyerNotifs = buyerNotifsRes.data?.data?.notifications || buyerNotifsRes.data?.notifications || [];
  const buyerPickupNotif = buyerNotifs.find((n) => n.title === "Pickup scheduled." || n.message?.includes("Pickup scheduled"));
  record("Bulk Buyer Notification Received: 'Pickup scheduled.'", Boolean(buyerPickupNotif), `Found: ${buyerPickupNotif?.title}`);

  // 12c. Logistics Notifications
  const logNotifsRes = await get("/api/notifications", logistics.token);
  const logNotifs = logNotifsRes.data?.data?.notifications || logNotifsRes.data?.notifications || [];
  const logPickupNotif = logNotifs.find((n) => n.title === "Pickup task scheduled." || n.message?.includes("Pickup task scheduled"));
  record("Logistics Notification Received: 'Pickup task scheduled.'", Boolean(logPickupNotif), `Found: ${logPickupNotif?.title}`);

  // Step 13: Refresh / Re-login Persistence
  console.log("\n1️⃣3️⃣ Testing Persistence after Refresh & Re-login...");
  const relogin = await post("/api/auth/login", { mobile: logistics.mobile, password: logistics.password });
  const freshToken = relogin.data.token;
  assert.ok(freshToken, "Re-login failed");

  const freshConfirmedRes = await get("/api/logistics/confirmed", freshToken);
  const persistedDel = (freshConfirmedRes.data.deliveries || []).find((d) => d.id === bookingId || d.trackingNumber === bookingId);
  record("Persistence across Re-login & Session Reload", Boolean(persistedDel && (persistedDel.deliveryStatus === "PICKUP_SCHEDULED" || persistedDel.status === "scheduled" || persistedDel.status === "PICKUP_SCHEDULED")));

  console.log("\n================================================================================");
  console.log(`🏁 TEST RESULTS: ${results.passed} PASSED, ${results.failed} FAILED`);
  console.log("================================================================================\n");

  if (results.failed > 0) {
    process.exit(1);
  }
}

runPhase9Tests().catch((err) => {
  console.error("❌ TEST RUNNER ERROR:", err);
  process.exit(1);
});
