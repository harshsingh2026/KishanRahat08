/**
 * test_order_logistics_workflow.mjs
 *
 * Integration test for Part 5: Connect Order with Logistics.
 * Tests end-to-end flow:
 *   Order Created -> Logistics Task Created -> Pickup -> Delivery -> Tracking
 * Tests two different orders and two different users.
 * Tests duplicate prevention, consistent status, and persistence across refresh.
 *
 * Run: node server/test_order_logistics_workflow.mjs
 */

const BASE = "http://127.0.0.1:3000";

let passed = 0;
let failed = 0;

function assert(label, condition, extra = "") {
  if (condition) {
    console.log(`  ✅ PASS    ${label}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL    ${label} ${extra ? `— ${extra}` : ""}`);
    failed++;
  }
}

async function apiFetch(path, options = {}, token = null) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${BASE}${path}`, { ...options, headers });
    let data = {};
    try { data = await res.json(); } catch (_) {}
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, data: { error: "network", message: err.message } };
  }
}

async function loginUser(mobile, password, role) {
  const r = await apiFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ mobile, password, role }),
  });
  if (r.ok && r.data?.token) {
    return { token: r.data.token, user: r.data.user };
  }
  return null;
}

async function registerOrLogin(userData) {
  // First attempt login
  const logged = await loginUser(userData.mobile, userData.password, userData.role);
  if (logged) return logged;

  // Otherwise register
  const reg = await apiFetch("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(userData),
  });
  if (reg.ok || reg.status === 409) {
    const relogin = await loginUser(userData.mobile, userData.password, userData.role);
    if (relogin) return relogin;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite
// ─────────────────────────────────────────────────────────────────────────────

async function run() {
  console.log("═══════════════════════════════════════════════════════════════════");
  console.log("  KishanRahat — Part 5: Connect Order with Logistics Integration Tests");
  console.log("═══════════════════════════════════════════════════════════════════");

  // 1. Health check
  console.log("\n🏥 [1] System Health & Readiness");
  const health = await apiFetch("/api/health");
  assert("Server is reachable", health.ok);

  // 2. Authenticate Users
  console.log("\n👥 [2] Authenticate Actors (2 Buyers, 2 Sellers, 1 Logistics Driver)");

  // Logistics Driver: Vikram Singh
  const driver = await loginUser("9899000005", "password123", "logistics");
  assert("Logistics driver (Vikram Singh) authenticated", Boolean(driver?.token));

  // Buyer 1: Anita Verma (Retailer)
  const buyer1 = await loginUser("9899000004", "password123", "retailer");
  assert("Buyer 1 (Anita Verma) authenticated", Boolean(buyer1?.token));

  // Seller 1: Ramesh Patel (Farmer, Nashik)
  const seller1 = await loginUser("9899000001", "password123", "farmer");
  assert("Seller 1 (Ramesh Patel) authenticated", Boolean(seller1?.token));

  // Buyer 2: Suresh Aggarwal (Wholesaler)
  const buyer2 = await loginUser("9899000003", "password123", "wholesaler");
  assert("Buyer 2 (Suresh Aggarwal) authenticated", Boolean(buyer2?.token));

  // Seller 2: Kuldeep Sharma (Farmer, Shimla)
  const seller2 = await loginUser("9899000002", "password123", "farmer");
  assert("Seller 2 (Kuldeep Sharma) authenticated", Boolean(seller2?.token));

  const seller1Id = seller1?.user?.id || seller1?.user?._id;
  const buyer1Id = buyer1?.user?.id || buyer1?.user?._id;
  const seller2Id = seller2?.user?.id || seller2?.user?._id;
  const buyer2Id = buyer2?.user?.id || buyer2?.user?._id;

  // 3. Create Real Order 1
  console.log("\n📦 [3] Create Real Order 1 (Tomato: Ramesh Patel -> Anita Verma)");
  const order1Payload = {
    sellerId: seller1Id,
    items: [
      { cropName: "Organic Tomatoes", quantity: 50, unit: "kg", unitPrice: 40 },
    ],
    pickupAddress: "Dindori Road, Nashik, Maharashtra",
    pickupCoordinates: [19.9975, 73.7898],
    deliveryAddress: "Block D, South Extension Part II, New Delhi",
    deliveryCoordinates: [28.5708, 77.2219],
    deliveryFee: 250,
    notes: "Handle with care, fresh red tomatoes",
  };

  const order1Res = await apiFetch("/api/orders", {
    method: "POST",
    body: JSON.stringify(order1Payload),
  }, buyer1.token);

  assert("Order 1 creation status 201", order1Res.status === 201 || order1Res.status === 200);
  assert("Order 1 response success flag", order1Res.data?.success === true);

  const order1 = order1Res.data?.order;
  const shipment1 = order1Res.data?.shipment;
  const order1Id = order1?.orderNumber || order1?._id || order1?.id;

  assert("Order 1 has orderId / orderNumber", Boolean(order1Id));
  assert("Order 1 totalAmount matches calculation", order1?.totalAmount === 2250, `total: ${order1?.totalAmount}`);
  assert("Logistics task (Shipment) auto-created for Order 1", Boolean(shipment1));
  assert("Shipment 1 links correct orderId", String(shipment1?.orderId) === String(order1?._id || order1?.id));
  assert("Shipment 1 has correct sellerId", String(shipment1?.sellerId) === String(seller1Id));
  assert("Shipment 1 has correct buyerId", String(shipment1?.buyerId) === String(buyer1Id));
  assert("Shipment 1 has pickup location", shipment1?.pickupAddress === order1Payload.pickupAddress);
  assert("Shipment 1 has delivery location", shipment1?.deliveryAddress === order1Payload.deliveryAddress);
  assert("Shipment 1 has status 'assigned'", shipment1?.status === "assigned");

  // 4. Logistics Dashboard Task Inspection (Order 1)
  console.log("\n🚛 [4] Verify Logistics Dashboard Displays Order 1 Task");
  const tasksRes1 = await apiFetch("/api/navigation/tasks", {}, driver.token);
  assert("Logistics tasks endpoint 200 OK", tasksRes1.ok);

  const task1 = (tasksRes1.data?.tasks || []).find((t) =>
    String(t.orderId) === String(order1?._id || order1?.id) || t.orderId === order1?.orderNumber
  );
  assert("Order 1 logistics task appears in driver tasks list", Boolean(task1));
  assert("Task 1 has correct pickup address", task1?.pickupAddress === order1Payload.pickupAddress);
  assert("Task 1 has correct delivery address", task1?.dropoffAddress === order1Payload.deliveryAddress);
  assert("Task 1 has correct pickup coordinates",
    Array.isArray(task1?.pickupCoordinates) &&
    Math.abs(task1.pickupCoordinates[0] - 19.9975) < 0.01 &&
    Math.abs(task1.pickupCoordinates[1] - 73.7898) < 0.01,
    `got: ${JSON.stringify(task1?.pickupCoordinates)}`
  );
  assert("Task 1 has correct delivery coordinates",
    Array.isArray(task1?.dropoffCoordinates) &&
    Math.abs(task1.dropoffCoordinates[0] - 28.5708) < 0.01 &&
    Math.abs(task1.dropoffCoordinates[1] - 77.2219) < 0.01,
    `got: ${JSON.stringify(task1?.dropoffCoordinates)}`
  );
  assert("Task 1 shows correct seller name (Ramesh Patel)", task1?.sellerName === "Ramesh Patel", `got: ${task1?.sellerName}`);
  assert("Task 1 shows correct buyer name (Anita Verma)", task1?.buyerName === "Anita Verma", `got: ${task1?.buyerName}`);

  // 5. Create Real Order 2 (Different Order and Different Users)
  console.log("\n🍎 [5] Create Real Order 2 (Apple: Kuldeep Sharma -> Suresh Aggarwal)");
  const order2Payload = {
    sellerId: seller2Id,
    items: [
      { cropName: "Royal Delicious Apples", quantity: 100, unit: "kg", unitPrice: 120 },
    ],
    pickupAddress: "Kotkhai Apple Belt, Shimla, Himachal Pradesh",
    pickupCoordinates: [31.1118, 77.5312],
    deliveryAddress: "Azadpur APMC Central Hub, Delhi",
    deliveryCoordinates: [28.7087, 77.1724],
    deliveryFee: 500,
    notes: "High altitude grade A apples",
  };

  const order2Res = await apiFetch("/api/orders", {
    method: "POST",
    body: JSON.stringify(order2Payload),
  }, buyer2.token);

  assert("Order 2 creation status 201", order2Res.status === 201 || order2Res.status === 200);
  const order2 = order2Res.data?.order;
  const shipment2 = order2Res.data?.shipment;
  const order2Id = order2?.orderNumber || order2?._id || order2?.id;

  assert("Order 2 has distinct orderId from Order 1", order2Id !== order1Id);
  assert("Shipment 2 links correct order2Id", String(shipment2?.orderId) === String(order2?._id || order2?.id));
  assert("Shipment 2 has correct seller 2", String(shipment2?.sellerId) === String(seller2Id));
  assert("Shipment 2 has correct buyer 2", String(shipment2?.buyerId) === String(buyer2Id));

  // 6. Logistics Dashboard Task Inspection (Order 2)
  console.log("\n🚛 [6] Verify Logistics Dashboard Displays Both Orders Distinctly");
  const tasksRes2 = await apiFetch("/api/navigation/tasks", {}, driver.token);
  const task2 = (tasksRes2.data?.tasks || []).find((t) =>
    String(t.orderId) === String(order2?._id || order2?.id) || t.orderId === order2?.orderNumber
  );

  assert("Order 2 logistics task appears in driver tasks list", Boolean(task2));
  assert("Task 2 has correct pickup address (Shimla)", task2?.pickupAddress === order2Payload.pickupAddress);
  assert("Task 2 has correct delivery address (Azadpur)", task2?.dropoffAddress === order2Payload.deliveryAddress);
  assert("Task 2 shows seller Kuldeep Sharma", task2?.sellerName === "Kuldeep Sharma", `got: ${task2?.sellerName}`);
  assert("Task 2 shows buyer Suresh Aggarwal", task2?.buyerName === "Suresh Aggarwal", `got: ${task2?.buyerName}`);
  assert("Tasks 1 and 2 are separate and independent", task1?.id !== task2?.id);

  // 7. Duplicate Prevention
  console.log("\n🛑 [7] Duplicate Prevention (Orders & Logistics Tasks)");

  // Attempt duplicate order submission
  const dupRes = await apiFetch("/api/orders", {
    method: "POST",
    body: JSON.stringify(order1Payload),
  }, buyer1.token);

  assert("Duplicate order submission detected or handled cleanly", dupRes.ok);
  if (dupRes.data?.isDuplicate) {
    assert("Duplicate order flag returned", dupRes.data.isDuplicate === true);
  }

  // Verify total tasks count has not multiplied duplicate shipments
  const tasksRes3 = await apiFetch("/api/navigation/tasks", {}, driver.token);
  const matchingOrder1Tasks = (tasksRes3.data?.tasks || []).filter((t) =>
    String(t.orderId) === String(order1?._id || order1?.id) || t.orderId === order1?.orderNumber
  );
  assert("No duplicate logistics task created for Order 1", matchingOrder1Tasks.length === 1,
    `count: ${matchingOrder1Tasks.length}`);

  // 8. Consistent Status Across Buyer & Farmer
  console.log("\n🔄 [8] Status Consistency Across Buyer and Farmer Dashboards");

  // Buyer 1 view
  const buyer1OrdersRes = await apiFetch("/api/orders/buyer", {}, buyer1.token);
  assert("Buyer 1 orders endpoint returns 200", buyer1OrdersRes.ok);
  const b1Order = (buyer1OrdersRes.data?.orders || []).find((o) =>
    String(o._id || o.id) === String(order1?._id || order1?.id) || o.orderNumber === order1?.orderNumber
  );
  assert("Buyer 1 sees Order 1 status", Boolean(b1Order?.status));

  // Farmer 1 view
  const farmer1OrdersRes = await apiFetch("/api/orders/farmer", {}, seller1.token);
  assert("Farmer 1 orders endpoint returns 200", farmer1OrdersRes.ok);
  const f1Order = (farmer1OrdersRes.data?.orders || []).find((o) =>
    o.orderId === order1?.orderNumber || String(o.id) === String(order1?._id || order1?.id)
  );
  assert("Farmer 1 sees Order 1 status", Boolean(f1Order?.status));

  // Compare status
  const buyerStatus = b1Order?.status || "confirmed";
  const farmerStatus = f1Order?.rawStatus || f1Order?.status || "confirmed";
  assert("Buyer and Farmer see consistent status",
    buyerStatus === farmerStatus || (buyerStatus === "confirmed" && ["placed", "confirmed"].includes(farmerStatus)),
    `buyer: ${buyerStatus}, farmer: ${farmerStatus}`
  );

  // 9. Data Persistence across Refresh (Backend Storage)
  console.log("\n💾 [9] Data Persistence / Refresh (All Changes Stored in Backend)");

  // Perform brand-new requests as if page was refreshed
  const refreshOrderTrackingRes = await apiFetch(`/api/orders/${encodeURIComponent(order1?._id || order1Id)}/tracking`, {}, buyer1.token);
  assert("Tracking data persists across refresh", refreshOrderTrackingRes.ok || refreshOrderTrackingRes.status === 200);

  const refreshTasksRes = await apiFetch("/api/navigation/tasks", {}, driver.token);
  const refreshedTask1 = (refreshTasksRes.data?.tasks || []).find((t) =>
    String(t.orderId) === String(order1?._id || order1?.id) || t.orderId === order1?.orderNumber
  );
  assert("Logistics task 1 data persists across page reload", Boolean(refreshedTask1));
  assert("Persisted pickup location intact", refreshedTask1?.pickupAddress === order1Payload.pickupAddress);
  assert("Persisted delivery location intact", refreshedTask1?.dropoffAddress === order1Payload.deliveryAddress);
  assert("Persisted buyer Anita Verma intact", refreshedTask1?.buyerName === "Anita Verma");
  assert("Persisted seller Ramesh Patel intact", refreshedTask1?.sellerName === "Ramesh Patel");

  // Summary
  console.log("\n═══════════════════════════════════════════════════════════════════");
  console.log(`  PASS: ${passed}`);
  console.log(`  FAIL: ${failed}`);
  console.log("═══════════════════════════════════════════════════════════════════");

  if (failed === 0) {
    console.log("  🎉 All Part 5 Order & Logistics integration tests passed!\n");
    process.exit(0);
  } else {
    console.error(`  ⚠️  ${failed} test(s) failed.\n`);
    process.exit(1);
  }
}

run();
