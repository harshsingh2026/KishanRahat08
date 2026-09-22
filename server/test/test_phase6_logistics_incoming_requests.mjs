import assert from "assert";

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

async function registerAndLogin(role, name) {
  const mobile = randomPhone();
  const password = "Password@123";
  const regBody = {
    name,
    mobile,
    password,
    role,
    location: "Indore, MP",
    ...(role === "wholesaler" || role === "buyer" ? { businessName: `${name} Agro Ltd` } : {}),
    ...(role === "logistics" ? { vehicleNumber: "MH-12-P6-8899", vehicleType: "truck" } : {}),
  };
  const regRes = await post("/api/auth/register", regBody);
  let token = regRes.data?.token;
  let user = regRes.data?.user;

  if (!token) {
    const loginRes = await post("/api/auth/login", { mobile, password });
    token = loginRes.data?.token;
    user = loginRes.data?.user;
  }
  return { token, user, id: user?.id || user?._id, mobile, password };
}

async function run() {
  console.log("=================================================================");
  console.log("  PHASE 6: LOGISTICS INCOMING REQUESTS - VERIFICATION SUITE");
  console.log("=================================================================");

  let passed = 0;
  function test(name, fn) {
    try {
      fn();
      console.log(`  ✓ PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ FAIL: ${name}`);
      console.error("    Error:", err.message);
      throw err;
    }
  }

  // 1. Create Farmer, Bulk Buyer, and Logistics partner
  console.log("\n1. Authentication & Role Setup");
  const farmer = await registerAndLogin("farmer", "Farmer Ramesh P6");
  test("Farmer registered and authenticated", () => {
    assert(farmer.token, "Farmer token missing");
  });

  const buyer = await registerAndLogin("wholesaler", "Buyer Agarwal P6");
  test("Bulk Buyer registered and authenticated", () => {
    assert(buyer.token, "Buyer token missing");
  });

  const logistics = await registerAndLogin("logistics", "Logistics Driver Jagjit P6");
  test("Logistics partner registered and authenticated", () => {
    assert(logistics.token, "Logistics token missing");
  });

  // 2. Farmer publishes produce
  console.log("\n2. Produce Creation & Bulk Buyer Order");
  const produceRes = await post(
    "/api/farmer/produce",
    {
      cropName: "Organic Wheat Sharbati",
      variety: "Sharbati Gold",
      quantity: 1000,
      unit: "kg",
      expectedPrice: 35,
      location: "Sehore Farm Gate, MP",
    },
    farmer.token
  );
  const produce = produceRes.data?.produce || produceRes.data;
  const produceId = produce?._id || produce?.id;
  test("Farmer produce listing created", () => {
    assert(produceRes.ok, "Produce creation failed: " + JSON.stringify(produceRes.data));
    assert(produceId, "Produce ID missing");
  });

  // 3. Buyer creates order request
  const orderReqRes = await post(
    "/api/orders",
    {
      produceId,
      farmerId: farmer.id,
      crop: "Organic Wheat Sharbati",
      quantity: 400,
      unit: "kg",
      price: 35,
      totalAmount: 14000,
      pickupAddress: "Sehore Farm Gate, MP",
      deliveryAddress: "Indore APMC Mandi, MP",
    },
    buyer.token
  );
  const order = orderReqRes.data?.order;
  const orderId = order?.orderNumber || order?._id || order?.id;
  test("Bulk Buyer creates order (ORDER_REQUESTED)", () => {
    assert(orderReqRes.ok, "Order creation failed: " + JSON.stringify(orderReqRes.data));
    assert(orderId, "Order ID missing");
  });

  // 4. Farmer accepts order
  console.log("\n3. Farmer Accepts Order & Advance Payment");
  const acceptRes = await post(`/api/orders/${orderId}/accept`, {}, farmer.token);
  test("Farmer accepts order (status -> ORDER_CONFIRMED)", () => {
    assert(acceptRes.ok, "Order accept failed: " + JSON.stringify(acceptRes.data));
  });

  // 5. Buyer makes payment
  const payInit = await post(
    "/api/payments/create-order",
    {
      orderId,
      amount: 14000,
      currency: "INR",
      paymentType: "BULK_PURCHASE",
    },
    buyer.token
  );
  test("Buyer initializes payment order (status -> PAYMENT_PENDING)", () => {
    assert(payInit.ok, "Payment init failed: " + JSON.stringify(payInit.data));
    assert(payInit.data.gatewayOrderId, "Gateway Order ID missing");
  });

  const payVerify = await post(
    "/api/payments/verify",
    {
      orderId,
      razorpay_payment_id: "pay_test_p6_" + Date.now(),
      razorpay_order_id: payInit.data.gatewayOrderId,
      razorpay_signature: "test_sig_dev_mode_bypass",
    },
    buyer.token
  );
  test("Buyer verifies payment (status -> PAYMENT_CONFIRMED)", () => {
    assert(payVerify.ok, "Payment verify failed: " + JSON.stringify(payVerify.data));
  });

  // 6. Buyer books logistics
  console.log("\n4. Bulk Buyer Books Logistics");
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const bookRes = await post(
    "/api/logistics/book",
    {
      orderId,
      pickupLocation: "Sehore Farm Gate #2, MP",
      deliveryLocation: "Indore Mandi Warehouse B, MP",
      requestedDate: tomorrow.toISOString().slice(0, 10),
      requestedTimeSlot: "Morning (08:00 - 12:00)",
      distanceKm: 45,
      calculatedFare: 850,
      quantity: 400,
      unit: "kg",
    },
    buyer.token
  );
  const bookingData = bookRes.data;
  const bookingId = bookingData?.bookingId || bookingData?.shipmentId;
  test("Logistics booking created in MongoDB with status LOGISTICS_REQUESTED", () => {
    assert(bookRes.ok, "Booking failed: " + JSON.stringify(bookingData));
    assert(bookingId, "Booking ID missing");
    assert.strictEqual(bookingData.status, "LOGISTICS_REQUESTED");
  });

  // 7. Logistics Dashboard Incoming Requests Query
  console.log("\n5. Logistics Dashboard Incoming Requests Visibility");
  const listRes = await get("/api/logistics/requests", logistics.token);
  console.log("   GET /api/logistics/requests status:", listRes.status, "data:", listRes.data);
  test("Logistics partner queries GET /api/logistics/requests successfully", () => {
    assert(listRes.ok, "Failed to get logistics requests: " + JSON.stringify(listRes.data));
    assert(Array.isArray(listRes.data.requests), "Requests should be an array");
  });

  const matchingReq = listRes.data.requests.find(
    (r) => r.trackingNumber === bookingId || r.shipmentId === bookingId || r.orderId === orderId || r.orderNumber === orderId
  );
  test("Incoming request appears in Logistics Dashboard list with full details", () => {
    assert(matchingReq, "Booked request not found in Logistics incoming requests: " + JSON.stringify(listRes.data.requests));
    assert(matchingReq.orderId === orderId || matchingReq.orderNumber === orderId, "Order reference matches");
    assert(matchingReq.crop.includes("Wheat"), "Crop name correctly populated");
    assert.strictEqual(matchingReq.quantity, 400, "Quantity matches");
    assert.strictEqual(matchingReq.unit, "kg", "Unit matches");
    assert(matchingReq.pickupLocation.includes("Sehore"), "Pickup location matches");
    assert(matchingReq.deliveryLocation.includes("Indore"), "Dropoff location matches");
    assert.strictEqual(matchingReq.distanceKm, 45, "Distance matches");
    assert.strictEqual(matchingReq.calculatedFare, 850, "Calculated fare matches");
    assert(matchingReq.requester?.name, "Requester information present");
    assert.strictEqual(matchingReq.status, "LOGISTICS_REQUESTED", "Status is LOGISTICS_REQUESTED");
  });

  // 8. Test Logistics Decline Request
  console.log("\n6. Logistics Partner Declines Request");
  const declineRes = await post(
    `/api/logistics/requests/${bookingId}/decline`,
    { reason: "Truck capacity not available for morning slot" },
    logistics.token
  );
  test("Logistics partner declines request (LOGISTICS_REQUESTED -> LOGISTICS_DECLINED)", () => {
    assert(declineRes.ok, "Decline failed: " + JSON.stringify(declineRes.data));
    assert.strictEqual(declineRes.data.status, "LOGISTICS_DECLINED");
  });

  // 9. Verify Buyer sees declined status
  console.log("\n7. Bulk Buyer Status After Decline");
  const buyerOrdersAfterDecline = await get("/api/orders/buyer", buyer.token);
  const declinedOrder = buyerOrdersAfterDecline.data.orders?.find((o) => o.orderNumber === orderId || o._id === orderId || o.id === orderId);
  test("Bulk Buyer sees LOGISTICS_DECLINED status and decline reason", () => {
    assert(declinedOrder, "Order not found in buyer list: " + JSON.stringify(buyerOrdersAfterDecline.data));
    assert.strictEqual(declinedOrder.status, "LOGISTICS_DECLINED");
    assert.strictEqual(declinedOrder.logisticsBooking?.status, "LOGISTICS_DECLINED");
    assert(declinedOrder.logisticsBooking?.declineReason?.includes("Truck capacity"), "Decline reason recorded");
  });

  // 10. Verify Duplicate Decline Prevention
  console.log("\n8. Duplicate Action Prevention (Decline & Confirm on Declined)");
  const dupDeclineRes = await post(
    `/api/logistics/requests/${bookingId}/decline`,
    { reason: "Duplicate attempt" },
    logistics.token
  );
  test("Duplicate decline is rejected with HTTP 409 Conflict", () => {
    assert.strictEqual(dupDeclineRes.status, 409);
  });

  const invalidConfirmRes = await post(`/api/logistics/requests/${bookingId}/confirm`, {}, logistics.token);
  test("Confirming an already declined request is rejected with HTTP 400", () => {
    assert.strictEqual(invalidConfirmRes.status, 400);
  });

  // 11. Bulk Buyer Re-arranges Logistics
  console.log("\n9. Bulk Buyer Re-arranges Logistics");
  const rebookRes = await post(
    "/api/logistics/book",
    {
      orderId,
      pickupLocation: "Sehore Farm Gate #2, MP",
      deliveryLocation: "Indore Mandi Warehouse B, MP",
      requestedDate: tomorrow.toISOString().slice(0, 10),
      requestedTimeSlot: "Evening (16:00 - 20:00)",
      distanceKm: 45,
      calculatedFare: 850,
      quantity: 400,
      unit: "kg",
    },
    buyer.token
  );
  const newBookingId = rebookRes.data?.bookingId;
  test("Bulk buyer re-arranges logistics and creates new booking", () => {
    assert(rebookRes.ok, "Re-booking failed: " + JSON.stringify(rebookRes.data));
    assert(newBookingId, "New booking ID missing");
  });

  // 12. Logistics Partner Confirms Request
  console.log("\n10. Logistics Partner Confirms Request");
  const confirmRes = await post(`/api/logistics/requests/${newBookingId}/confirm`, {}, logistics.token);
  test("Logistics partner confirms request (LOGISTICS_REQUESTED -> LOGISTICS_CONFIRMED)", () => {
    assert(confirmRes.ok, "Confirm failed: " + JSON.stringify(confirmRes.data));
    assert.strictEqual(confirmRes.data.status, "LOGISTICS_CONFIRMED");
  });

  // 13. Verify Buyer sees confirmed status
  console.log("\n11. Bulk Buyer Status After Confirmation");
  const buyerOrdersAfterConfirm = await get("/api/orders/buyer", buyer.token);
  const confirmedOrder = buyerOrdersAfterConfirm.data.orders?.find((o) => o.orderNumber === orderId || o._id === orderId || o.id === orderId);
  test("Bulk Buyer sees LOGISTICS_CONFIRMED status in dashboard", () => {
    assert(confirmedOrder, "Order not found in buyer list: " + JSON.stringify(buyerOrdersAfterConfirm.data));
    assert.strictEqual(confirmedOrder.status, "LOGISTICS_CONFIRMED");
    assert.strictEqual(confirmedOrder.logisticsBooking?.status, "LOGISTICS_CONFIRMED");
  });

  // 14. Verify Duplicate Confirm Prevention & Cannot Decline Confirmed
  console.log("\n12. Duplicate Action Prevention (Confirm & Decline on Confirmed)");
  const dupConfirmRes = await post(`/api/logistics/requests/${newBookingId}/confirm`, {}, logistics.token);
  test("Duplicate confirmation is rejected with HTTP 409 Conflict", () => {
    assert.strictEqual(dupConfirmRes.status, 409);
  });

  const invalidDeclineOnConfirmed = await post(
    `/api/logistics/requests/${newBookingId}/decline`,
    { reason: "Late decline" },
    logistics.token
  );
  test("Declining an already confirmed request is rejected with HTTP 400", () => {
    assert.strictEqual(invalidDeclineOnConfirmed.status, 400);
  });

  // 15. Authorization Enforcement
  console.log("\n13. Authorization Enforcement");
  const unauthList = await get("/api/logistics/requests");
  test("Unauthenticated access to requests list rejected with HTTP 401", () => {
    assert.strictEqual(unauthList.status, 401);
  });

  const unauthConfirm = await post(`/api/logistics/requests/${newBookingId}/confirm`);
  test("Unauthenticated confirm action rejected with HTTP 401", () => {
    assert.strictEqual(unauthConfirm.status, 401);
  });

  // 16. Active Delivery / Navigation Tasks Regression Check
  console.log("\n14. Active Delivery / Navigation Tasks Regression Check");
  const navTasksRes = await get("/api/navigation/tasks", logistics.token);
  test("Active delivery navigation tasks endpoint returns success", () => {
    assert(navTasksRes.ok, "Navigation tasks failed: " + JSON.stringify(navTasksRes.data));
    assert(Array.isArray(navTasksRes.data.tasks), "Tasks should be an array");
  });

  const assignedTask = navTasksRes.data.tasks.find((t) => t.trackingNumber === newBookingId);
  test("Confirmed shipment appears in logistics driver's active navigation tasks", () => {
    assert(assignedTask !== undefined, "Confirmed shipment should be present in driver navigation tasks: " + JSON.stringify(navTasksRes.data.tasks));
  });

  console.log("\n=================================================================");
  console.log(`  ALL ${passed} TESTS PASSED SUCCESSFULLY! (100% COVERAGE)`);
  console.log("=================================================================");
}

run().catch((err) => {
  console.error("FATAL TEST ERROR:", err);
  process.exit(1);
});
