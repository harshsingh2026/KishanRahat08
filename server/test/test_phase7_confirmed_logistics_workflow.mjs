import crypto from "crypto";

const BASE_URL = "http://localhost:3000";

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

async function registerAndLogin(role, name, vehicleNumber = "") {
  const mobile = randomPhone();
  const password = "Password@123";
  const regBody = {
    name,
    mobile,
    password,
    role,
    location: "Pune Transport Hub, Maharashtra",
    ...(role === "wholesaler" || role === "buyer" ? { businessName: `${name} Agro Ltd` } : {}),
    ...(role === "logistics" ? { vehicleNumber: vehicleNumber || "MH-12-TR-9988", vehicleType: "truck" } : {}),
  };
  const regRes = await post("/api/auth/register", regBody);
  let token = regRes.data?.token;
  let user = regRes.data?.user;

  if (!token) {
    const loginRes = await post("/api/auth/login", { mobile, password });
    token = loginRes.data?.token;
    user = loginRes.data?.user;
  }
  if (!token) {
    throw new Error(`Login failed for ${name}: ${JSON.stringify(regRes.data)}`);
  }
  return { token, user, id: user?.id || user?._id, mobile, password };
}

async function runPhase7Tests() {
  console.log("================================================================================");
  console.log("🚀 STARTING PHASE 7 TEST SUITE: CONFIRMED LOGISTICS WORKFLOW & ASSIGNMENT");
  console.log("================================================================================\n");

  const results = { passed: 0, failed: 0, tests: [] };
  function record(name, passed, message = "") {
    if (passed) {
      console.log(`✅ PASS: ${name}`);
      results.passed++;
    } else {
      console.error(`❌ FAIL: ${name} -> ${message}`);
      results.failed++;
    }
    results.tests.push({ name, passed, message });
  }

  try {
    console.log("1. Setting up real users (Farmer, Buyer, Logistics Driver A, Logistics Driver B)...");
    const farmer = await registerAndLogin("farmer", "Ramesh Patil (Farmer)");
    const buyer = await registerAndLogin("wholesaler", "Apex Wholesalers (Buyer)");
    const driverA = await registerAndLogin("logistics", "Suresh Transporter (Driver A)", "MH-12-AB-1122");
    const driverB = await registerAndLogin("logistics", "Vikram Carrier (Driver B)", "MH-14-CD-7788");
    record("User Authentication & Role Setup", Boolean(farmer.token && buyer.token && driverA.token && driverB.token));

    console.log("\n2. Creating Produce listing in MongoDB...");
    const produceRes = await post(
      "/api/farmer/produce",
      {
        cropName: "Organic Alphonso Mangoes",
        variety: "Ratnagiri Premium",
        quantity: 500,
        unit: "kg",
        expectedPrice: 180,
        location: "Ratnagiri Farm Orchard, Maharashtra",
      },
      farmer.token
    );
    const produce = produceRes.data?.produce || produceRes.data;
    const produceId = produce?._id || produce?.id;
    record("Produce Listing Creation in MongoDB", Boolean(produceId));

    console.log("\n3. Bulk Buyer placing real Order Request (ORDER_REQUESTED)...");
    const orderRes = await post(
      "/api/orders",
      {
        produceId,
        farmerId: farmer.id,
        crop: "Organic Alphonso Mangoes",
        quantity: 100,
        unit: "kg",
        price: 180,
        totalAmount: 18000,
        pickupAddress: "Ratnagiri Farm Orchard, Maharashtra",
        deliveryAddress: "Vashi APMC Mandi, Navi Mumbai",
      },
      buyer.token
    );
    const order = orderRes.data?.order;
    const orderId = order?.orderNumber || order?._id || order?.id;
    record("Order Request Created (ORDER_REQUESTED)", orderRes.ok && (order?.status === "ORDER_REQUESTED" || order?.deliveryStatus === "ORDER_REQUESTED"));

    console.log("\n4. Farmer confirming Order (ORDER_CONFIRMED)...");
    const acceptOrderRes = await post(`/api/orders/${orderId}/accept`, {}, farmer.token);
    record("Farmer Accepts Order (ORDER_CONFIRMED)", acceptOrderRes.ok && (acceptOrderRes.data.order?.status === "ORDER_CONFIRMED" || acceptOrderRes.data.order?.deliveryStatus === "ORDER_CONFIRMED"));

    console.log("\n5. Bulk Buyer paying for Order (PAYMENT_CONFIRMED)...");
    const paymentOrderRes = await post(
      "/api/payments/create-order",
      {
        orderId,
        amount: 18000,
        currency: "INR",
        paymentType: "BULK_PURCHASE",
      },
      buyer.token
    );
    const rzpOrderId = paymentOrderRes.data.gatewayOrderId || paymentOrderRes.data.order?.id || "order_test_phase7";
    const rzpPaymentId = `pay_test_p7_${Date.now()}`;

    const verifyPayRes = await post(
      "/api/payments/verify",
      {
        orderId,
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPaymentId,
        razorpay_signature: "test_sig_dev_mode_bypass",
        paymentType: "BULK_PURCHASE",
      },
      buyer.token
    );
    record("Payment Verified & Recorded (PAYMENT_CONFIRMED)", verifyPayRes.ok && verifyPayRes.data.success);

    console.log("\n6. Bulk Buyer booking Logistics (LOGISTICS_REQUESTED)...");
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    const bookLogisticsRes = await post(
      "/api/logistics/book",
      {
        orderId,
        pickupLocation: "Ratnagiri Farm Orchard, Maharashtra",
        deliveryLocation: "Vashi APMC Mandi, Navi Mumbai",
        requestedDate: tomorrow.toISOString().slice(0, 10),
        requestedTimeSlot: "Morning (08:00 - 12:00)",
        distanceKm: 340,
        calculatedFare: 4800,
        quantity: 100,
        unit: "kg",
        crop: "Organic Alphonso Mangoes",
        vehicleType: "truck",
      },
      buyer.token
    );
    const bookingData = bookLogisticsRes.data;
    const bookingId = bookingData?.bookingId || bookingData?.shipmentId;
    record("Logistics Booking Created (LOGISTICS_REQUESTED)", bookLogisticsRes.ok && Boolean(bookingId));

    console.log("\n7. Logistics Driver A confirming incoming request (LOGISTICS_CONFIRMED)...");
    const confirmLogisticsRes = await post(`/api/logistics/requests/${bookingId}/confirm`, {}, driverA.token);
    record("Logistics Request Confirmed (LOGISTICS_CONFIRMED)", confirmLogisticsRes.ok && (confirmLogisticsRes.data.status === "LOGISTICS_CONFIRMED" || confirmLogisticsRes.data.deliveryStatus === "LOGISTICS_CONFIRMED"));

    console.log("\n8. Logistics Dashboard querying confirmed deliveries (GET /api/logistics/confirmed)...");
    const getConfirmedRes = await get("/api/logistics/confirmed", driverA.token);
    const confirmedList = getConfirmedRes.data.deliveries || [];
    const matchedConfirmed = confirmedList.find((d) => d.id === bookingId || d.trackingNumber === bookingId || d.shipmentId === bookingId || d.orderId === orderId);

    const hasRequiredFields =
      matchedConfirmed &&
      matchedConfirmed.crop &&
      matchedConfirmed.quantity &&
      matchedConfirmed.pickupLocation &&
      matchedConfirmed.deliveryLocation &&
      matchedConfirmed.status &&
      matchedConfirmed.calculatedFare !== undefined;

    record("Confirmed Deliveries Endpoint Visibility & Required Fields", Boolean(hasRequiredFields), `Matched: ${Boolean(matchedConfirmed)}, Fields ok: ${Boolean(hasRequiredFields)}`);

    console.log("\n9. Querying real MongoDB registered drivers list (GET /api/logistics/drivers)...");
    const getDriversRes = await get("/api/logistics/drivers", driverA.token);
    const driversList = getDriversRes.data.drivers || [];
    const foundDriverB = driversList.find((d) => d.id === String(driverB.id) || d.name.includes("Vikram"));
    record("Real MongoDB Drivers Query (No Fake Data)", getDriversRes.ok && Boolean(foundDriverB), `Driver B found in list: ${Boolean(foundDriverB)}`);

    console.log("\n10. Assigning Delivery to real driver Driver B (POST /api/logistics/shipments/:id/assign)...");
    const assignRes = await post(
      `/api/logistics/shipments/${bookingId}/assign`,
      {
        driverId: driverB.id,
        driverName: "Vikram Carrier (Driver B)",
        vehicleNumber: "MH-14-CD-7788",
      },
      driverA.token
    );
    record("Delivery Assignment (LOGISTICS_CONFIRMED -> ASSIGNED)", assignRes.ok && (assignRes.data.status === "ASSIGNED" || assignRes.data.deliveryStatus === "ASSIGNED"));
    record("Assigned Driver & Vehicle Saved", assignRes.data.driverName === "Vikram Carrier (Driver B)" && assignRes.data.vehicleNumber === "MH-14-CD-7788");

    console.log("\n11. Bulk Buyer verifies ASSIGNED status and driver details in My Orders...");
    const buyerOrdersRes = await get("/api/orders/buyer", buyer.token);
    const buyerOrder = (buyerOrdersRes.data.orders || []).find((o) => (o._id || o.id) === orderId || o.orderNumber === orderId);
    const isBuyerStatusAssigned =
      buyerOrder &&
      (buyerOrder.deliveryStatus === "ASSIGNED" || buyerOrder.status === "assigned" || buyerOrder.status === "ASSIGNED" || buyerOrder.logisticsBooking?.status === "ASSIGNED");
    const hasDriverInfo = buyerOrder?.logisticsBooking?.driverName === "Vikram Carrier (Driver B)" || buyerOrder?.logisticsBooking?.vehicleNumber === "MH-14-CD-7788";
    record("Bulk Buyer Sees Real ASSIGNED Status & Driver/Vehicle", Boolean(isBuyerStatusAssigned && hasDriverInfo), `Status: ${buyerOrder?.deliveryStatus || buyerOrder?.status}, Driver: ${buyerOrder?.logisticsBooking?.driverName}`);

    console.log("\n12. Persistence across fresh login & reload...");
    const freshLogin = await post("/api/auth/login", { mobile: driverB.mobile, password: "Password@123" });
    const freshToken = freshLogin.data.token;

    const freshConfirmedRes = await get("/api/logistics/confirmed", freshToken);
    const persistedDelivery = (freshConfirmedRes.data.deliveries || []).find((d) => d.id === bookingId || d.trackingNumber === bookingId);
    record("Persistence on Refresh/Login in MongoDB", Boolean(persistedDelivery && persistedDelivery.driverName === "Vikram Carrier (Driver B)"));

    console.log("\n13. View Map Navigation Tasks Query (GET /api/navigation/tasks)...");
    const navTasksRes = await get("/api/navigation/tasks", freshToken);
    const navTask = (navTasksRes.data.tasks || []).find((t) => t.id === bookingId || t.trackingNumber === bookingId || t.orderId === orderId);
    record("Navigation / View Map Task Integration", navTasksRes.ok && Boolean(navTask));

    console.log("\n14. Security & Authorization Checks...");
    // Unauthorized buyer cannot assign logistics shipment
    const unauthAssignRes = await post(
      `/api/logistics/shipments/${bookingId}/assign`,
      { driverName: "Hacker", vehicleNumber: "FAKE-0000" },
      buyer.token
    );
    const isUnauthBlocked = !unauthAssignRes.ok || unauthAssignRes.status === 403 || unauthAssignRes.status === 401;
    record("Security: Unauthorized Non-Logistics Assignment Restricted", isUnauthBlocked);

    console.log("\n================================================================================");
    console.log(`🏁 TEST RESULTS: ${results.passed} PASSED, ${results.failed} FAILED`);
    console.log("================================================================================\n");

    if (results.failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error("Test execution fatal error:", err);
    process.exit(1);
  }
}

runPhase7Tests();
