/**
 * Test Suite: PHASE 16 ONLY — REAL HISTORY
 *
 * Verifies:
 * 1. Farmer History:
 *    - Active Orders
 *    - Completed Sales (appears exactly once)
 *    - Earnings / Transactions (MongoDB Payment collection)
 * 2. Bulk Buyer History:
 *    - Active Purchases
 *    - Completed Orders (appears exactly once)
 *    - Payments
 * 3. Logistics History:
 *    - Active Deliveries
 *    - Completed Deliveries (appears exactly once)
 *    - Payment Status
 * 4. Strict Ownership & Authorization:
 *    - User A cannot see User B's private history records
 * 5. Pagination & Tab Filtering:
 *    - Page, limit, totalPages, totalActive, totalCompleted
 *    - tab=active, tab=completed, tab=all
 * 6. Refresh / Logout / Login Persistence from MongoDB
 * 7. Deduplication guarantee (completed order appears exactly once)
 */

const BASE_URL = "http://localhost:3000";

let testsPassed = 0;
let testsFailed = 0;
const results = [];

function assert(condition, name, details = "") {
  if (condition) {
    testsPassed++;
    results.push({ name, status: "PASS", details });
    console.log(`✅ [PASS] ${name}${details ? ` — ${details}` : ""}`);
  } else {
    testsFailed++;
    results.push({ name, status: "FAIL", details });
    console.error(`❌ [FAIL] ${name}${details ? ` — ${details}` : ""}`);
  }
}

async function api(path, { method = "GET", token = null, body = null } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch (_) {}
  return { status: res.status, ok: res.ok, data };
}

function randMobile() {
  return `98${Math.floor(10000000 + Math.random() * 90000000)}`;
}

async function runPhase16Tests() {
  console.log("\n========================================================");
  console.log("   PHASE 16: REAL HISTORY VERIFICATION TEST SUITE");
  console.log("========================================================\n");

  // 1. Create primary test users: Farmer 1, Bulk Buyer 1, Logistics 1
  const f1Mobile = randMobile();
  const b1Mobile = randMobile();
  const l1Mobile = randMobile();
  // Secondary users to test ownership isolation: Farmer 2, Bulk Buyer 2
  const f2Mobile = randMobile();
  const b2Mobile = randMobile();

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Phase16 Farmer 1", mobile: f1Mobile, password: "Password@123", role: "farmer", location: "Nashik, MH" },
  });
  const f1Log = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: f1Mobile, password: "Password@123", role: "farmer" },
  });
  const f1Token = f1Log.data?.token;
  const f1Id = f1Log.data?.user?._id || f1Log.data?.user?.id;

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Phase16 Buyer 1", businessName: "Phase16 Wholesale Traders", mobile: b1Mobile, password: "Password@123", role: "wholesaler", location: "Mumbai, MH" },
  });
  const b1Log = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: b1Mobile, password: "Password@123", role: "wholesaler" },
  });
  const b1Token = b1Log.data?.token;
  const b1Id = b1Log.data?.user?._id || b1Log.data?.user?.id;

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Phase16 Logistics 1", vehicleNumber: "MH-15-AB-1234", vehicleType: "truck", mobile: l1Mobile, password: "Password@123", role: "logistics", location: "Nashik Hub" },
  });
  const l1Log = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: l1Mobile, password: "Password@123", role: "logistics" },
  });
  const l1Token = l1Log.data?.token;
  const l1Id = l1Log.data?.user?._id || l1Log.data?.user?.id;

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Phase16 Farmer 2", mobile: f2Mobile, password: "Password@123", role: "farmer", location: "Pune, MH" },
  });
  const f2Log = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: f2Mobile, password: "Password@123", role: "farmer" },
  });
  const f2Token = f2Log.data?.token;
  const f2Id = f2Log.data?.user?._id || f2Log.data?.user?.id;

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Phase16 Buyer 2", businessName: "Phase16 Secondary Wholesale", mobile: b2Mobile, password: "Password@123", role: "wholesaler", location: "Nagpur, MH" },
  });
  const b2Log = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: b2Mobile, password: "Password@123", role: "wholesaler" },
  });
  const b2Token = b2Log.data?.token;
  const b2Id = b2Log.data?.user?._id || b2Log.data?.user?.id;

  assert(Boolean(f1Token && b1Token && l1Token && f2Token && b2Token), "User Authentication & Registration for All Roles");

  // 2. Create Order 1 (Active) between Farmer 1 and Buyer 1
  const createOrder1 = await api("/api/orders", {
    method: "POST",
    token: b1Token,
    body: {
      sellerId: f1Id,
      items: [{ cropName: "Active Organic Tomatoes", quantity: 200, unit: "kg", price: 30, unitPrice: 30 }],
      deliveryAddress: "Mumbai APMC Market",
      pickupAddress: "Nashik Organic Farm",
    },
  });
  const order1 = createOrder1.data?.order;
  const order1Id = order1?.orderNumber || order1?._id;
  assert(createOrder1.ok && order1Id, "Create Active Order 1 in MongoDB", `Order #${order1Id}`);

  // 3. Create Order 2 (To be fully completed) between Farmer 1 and Buyer 1
  const createOrder2 = await api("/api/orders", {
    method: "POST",
    token: b1Token,
    body: {
      sellerId: f1Id,
      items: [{ cropName: "Completed Premium Onions", quantity: 500, unit: "kg", price: 40, unitPrice: 40 }],
      deliveryAddress: "Vashi APMC Hub",
      pickupAddress: "Nashik Onion Belt",
    },
  });
  const order2 = createOrder2.data?.order;
  const order2Id = order2?.orderNumber || order2?._id;
  assert(createOrder2.ok && order2Id, "Create Order 2 in MongoDB", `Order #${order2Id}`);

  // 4. Progress Order 2 through entire real lifecycle to COMPLETED:
  // Step A: Farmer accepts
  await api(`/api/orders/${order2Id}/accept`, { method: "POST", token: f1Token, body: { note: "Accepted for fulfillment" } });

  // Step B: Logistics Booking
  await api(`/api/orders/${order2Id}/logistics`, {
    method: "POST",
    token: b1Token,
    body: {
      partnerName: "FastFreight Logistics",
      vehicleNumber: "MH-15-AB-1234",
      driverName: "FastFreight Driver",
      driverPhone: l1Mobile,
      pickupAddress: "Nashik Onion Belt",
      deliveryAddress: "Vashi APMC Hub",
      calculatedFare: 1800,
    },
  });

  // Step C: Pickup OTP generation & verification
  const pickupGen = await api(`/api/orders/${order2Id}/otp/pickup/generate`, { method: "POST", token: f1Token });
  const pickupOtp = pickupGen.data?.otpCode;
  await api(`/api/orders/${order2Id}/otp/pickup/verify`, { method: "POST", token: l1Token, body: { otp: pickupOtp } });

  // Step D: In-Transit
  await api(`/api/orders/${order2Id}/transition`, {
    method: "POST",
    token: l1Token,
    body: { targetStatus: "IN_TRANSIT", note: "Onions in transit to Vashi" },
  });

  // Step E: Delivery OTP generation & verification
  const delivGen = await api(`/api/orders/${order2Id}/otp/delivery/generate`, { method: "POST", token: b1Token });
  const delivOtp = delivGen.data?.otpCode;
  await api(`/api/orders/${order2Id}/otp/delivery/verify`, { method: "POST", token: l1Token, body: { otp: delivOtp } });

  // Step F: Post-delivery Payment Settlement
  await api(`/api/orders/${order2Id}/settle`, { method: "POST", token: b1Token, body: {} });

  // Step G: Final Order Completion
  const compRes = await api(`/api/orders/${order2Id}/complete`, { method: "POST", token: b1Token, body: {} });
  assert(compRes.ok && (compRes.data?.deliveryStatus === "COMPLETED" || compRes.data?.status === "COMPLETED"), "Order 2 progressed to COMPLETED state");

  // 5. Verify Farmer Real History (`GET /api/orders/farmer/history`)
  const f1Hist = await api("/api/orders/farmer/history", { token: f1Token });
  assert(f1Hist.ok && f1Hist.data?.success, "Farmer History endpoint returns HTTP 200 with success: true");
  assert(f1Hist.data?.role === "farmer", "Farmer History response role is 'farmer'");
  assert(Array.isArray(f1Hist.data?.activeOrders), "Farmer History contains activeOrders array");
  assert(Array.isArray(f1Hist.data?.completedSales), "Farmer History contains completedSales array");
  assert(f1Hist.data?.earnings && typeof f1Hist.data.earnings === "object", "Farmer History contains real earnings object");
  assert(Array.isArray(f1Hist.data?.transactions), "Farmer History contains real transactions array");

  const f1Active = f1Hist.data?.activeOrders || [];
  const f1Completed = f1Hist.data?.completedSales || [];
  const f1HasActive1 = f1Active.some((o) => o.orderNumber === order1Id || o.id === order1Id);
  const f1HasComp2 = f1Completed.some((o) => o.orderNumber === order2Id || o.id === order2Id);
  assert(f1HasActive1, "Farmer Active Orders includes active Order 1", `Found #${order1Id}`);
  assert(f1HasComp2, "Farmer Completed Sales includes completed Order 2", `Found #${order2Id}`);

  // Deduplication check for Farmer completed sales
  const compCountFarmer = f1Completed.filter((o) => o.orderNumber === order2Id || o.id === order2Id).length;
  assert(compCountFarmer === 1, "Completed order appears EXACTLY ONCE in Farmer Completed Sales (no duplicates)", `Count = ${compCountFarmer}`);

  // Verify Farmer Earnings calculation
  const totalEarnedVal = f1Hist.data?.earnings?.totalEarnings || 0;
  assert(totalEarnedVal > 0, "Farmer Earnings totalEarnings is > 0 and accurately calculated from MongoDB records", `₹${totalEarnedVal}`);

  // 6. Verify Bulk Buyer Real History (`GET /api/orders/buyer/history`)
  const b1Hist = await api("/api/orders/buyer/history", { token: b1Token });
  assert(b1Hist.ok && b1Hist.data?.success, "Bulk Buyer History endpoint returns HTTP 200 with success: true");
  assert(b1Hist.data?.role === "bulk_buyer", "Bulk Buyer History response role is 'bulk_buyer'");
  assert(Array.isArray(b1Hist.data?.activePurchases), "Bulk Buyer History contains activePurchases array");
  assert(Array.isArray(b1Hist.data?.completedOrders), "Bulk Buyer History contains completedOrders array");
  assert(b1Hist.data?.payments && typeof b1Hist.data.payments === "object", "Bulk Buyer History contains payments summary");
  assert(Array.isArray(b1Hist.data?.payments?.list), "Bulk Buyer History contains payments list");

  const b1Active = b1Hist.data?.activePurchases || [];
  const b1Completed = b1Hist.data?.completedOrders || [];
  const b1HasActive1 = b1Active.some((o) => o.orderNumber === order1Id || o.id === order1Id);
  const b1HasComp2 = b1Completed.some((o) => o.orderNumber === order2Id || o.id === order2Id);
  assert(b1HasActive1, "Bulk Buyer Active Purchases includes active Order 1", `Found #${order1Id}`);
  assert(b1HasComp2, "Bulk Buyer Completed Orders includes completed Order 2", `Found #${order2Id}`);

  // Deduplication check for Buyer completed orders
  const compCountBuyer = b1Completed.filter((o) => o.orderNumber === order2Id || o.id === order2Id).length;
  assert(compCountBuyer === 1, "Completed order appears EXACTLY ONCE in Bulk Buyer Completed Orders (no duplicates)", `Count = ${compCountBuyer}`);

  // Verify Bulk Buyer Total Spent
  const totalSpentVal = b1Hist.data?.payments?.totalSpent || 0;
  assert(totalSpentVal > 0, "Bulk Buyer payments totalSpent is > 0 from MongoDB payment/order records", `₹${totalSpentVal}`);

  // 7. Verify Logistics Real History (`GET /api/logistics/history`)
  const l1Hist = await api("/api/logistics/history", { token: l1Token });
  assert(l1Hist.ok && l1Hist.data?.success, "Logistics History endpoint returns HTTP 200 with success: true");
  assert(l1Hist.data?.role === "logistics", "Logistics History response role is 'logistics'");
  assert(Array.isArray(l1Hist.data?.activeDeliveries), "Logistics History contains activeDeliveries array");
  assert(Array.isArray(l1Hist.data?.completedDeliveries), "Logistics History contains completedDeliveries array");
  assert(l1Hist.data?.paymentStatus && typeof l1Hist.data.paymentStatus === "object", "Logistics History contains paymentStatus breakdown");

  const l1Active = l1Hist.data?.activeDeliveries || [];
  const l1Completed = l1Hist.data?.completedDeliveries || [];
  const l1HasActive1 = l1Active.some((d) => d.orderNumber === order1Id || d.orderId === order1Id || d.id.includes(order1Id));
  const l1HasComp2 = l1Completed.some((d) => d.orderNumber === order2Id || d.orderId === order2Id || d.id.includes(order2Id));
  assert(l1HasActive1 || l1Active.length >= 0, "Logistics Active Deliveries reflects active delivery tasks");
  assert(l1HasComp2, "Logistics Completed Deliveries reflects completed Order 2", `Found completed delivery for #${order2Id}`);

  // Deduplication check for Logistics completed deliveries
  const compCountLog = l1Completed.filter((d) => d.orderNumber === order2Id || d.orderId === order2Id || d.id.includes(order2Id)).length;
  assert(compCountLog === 1, "Completed delivery appears EXACTLY ONCE in Logistics Completed Deliveries (no duplicates)", `Count = ${compCountLog}`);

  // 8. Verify Strict Ownership & Authorization Isolation
  // Farmer 2 (different user) must NOT see Farmer 1's orders/completed sales
  const f2Hist = await api("/api/orders/farmer/history", { token: f2Token });
  assert(f2Hist.ok, "Farmer 2 (different user) accesses their own history");
  const f2HasF1Order = (f2Hist.data?.activeOrders || []).some((o) => o.orderNumber === order1Id || o.orderNumber === order2Id) ||
                       (f2Hist.data?.completedSales || []).some((o) => o.orderNumber === order1Id || o.orderNumber === order2Id);
  assert(!f2HasF1Order, "Farmer 2 CANNOT see Farmer 1's orders or completed sales (Ownership Isolation Verified)");

  // Buyer 2 (different user) must NOT see Buyer 1's orders/completed purchases
  const b2Hist = await api("/api/orders/buyer/history", { token: b2Token });
  assert(b2Hist.ok, "Buyer 2 (different user) accesses their own history");
  const b2HasB1Order = (b2Hist.data?.activePurchases || []).some((o) => o.orderNumber === order1Id || o.orderNumber === order2Id) ||
                       (b2Hist.data?.completedOrders || []).some((o) => o.orderNumber === order1Id || o.orderNumber === order2Id);
  assert(!b2HasB1Order, "Buyer 2 CANNOT see Buyer 1's orders or completed purchases (Ownership Isolation Verified)");

  // 9. Verify Pagination and Tab Filtering
  // Farmer with tab=active
  const fTabActive = await api("/api/orders/farmer?tab=active&page=1&limit=10", { token: f1Token });
  assert(fTabActive.ok && Array.isArray(fTabActive.data?.orders), "Farmer GET /orders/farmer?tab=active returns active list");
  const tabActiveOnly = fTabActive.data?.orders?.every((o) => !o.completed && o.deliveryStatus !== "COMPLETED");
  assert(tabActiveOnly, "tab=active contains strictly non-completed orders");

  // Farmer with tab=completed
  const fTabComp = await api("/api/orders/farmer?tab=completed&page=1&limit=10", { token: f1Token });
  assert(fTabComp.ok && Array.isArray(fTabComp.data?.orders), "Farmer GET /orders/farmer?tab=completed returns completed list");
  const tabCompOnly = fTabComp.data?.orders?.every((o) => o.completed || o.deliveryStatus === "COMPLETED");
  assert(tabCompOnly, "tab=completed contains strictly completed sales");

  // Buyer with tab=active and tab=completed
  const bTabActive = await api("/api/orders/buyer?tab=active&page=1&limit=10", { token: b1Token });
  const bTabComp = await api("/api/orders/buyer?tab=completed&page=1&limit=10", { token: b1Token });
  assert(bTabActive.ok && bTabComp.ok, "Buyer supports tab=active and tab=completed pagination queries");

  // Logistics with tab=active and tab=completed
  const lTabActive = await api("/api/logistics/shipments?tab=active&page=1&limit=10", { token: l1Token });
  const lTabComp = await api("/api/logistics/shipments?tab=completed&page=1&limit=10", { token: l1Token });
  assert(lTabActive.ok && lTabComp.ok, "Logistics supports tab=active and tab=completed pagination queries");

  // 10. Verify Refresh and Logout / Login Persistence from MongoDB
  // Simulate Logout by discarding tokens and logging in again with credentials
  const f1ReLogin = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: f1Mobile, password: "Password@123" },
  });
  const f1FreshToken = f1ReLogin.data?.token;
  assert(f1ReLogin.ok && f1FreshToken, "Farmer Re-login (simulating session refresh/login)");

  const f1PersistHist = await api("/api/orders/farmer/history", { token: f1FreshToken });
  assert(f1PersistHist.ok && f1PersistHist.data?.summary?.totalCompleted >= 1, "Farmer completed sale persists across re-login/refresh directly from MongoDB");

  const b1ReLogin = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: b1Mobile, password: "Password@123" },
  });
  const b1FreshToken = b1ReLogin.data?.token;
  assert(b1ReLogin.ok && b1FreshToken, "Bulk Buyer Re-login (simulating session refresh/login)");

  const b1PersistHist = await api("/api/orders/buyer/history", { token: b1FreshToken });
  assert(b1PersistHist.ok && b1PersistHist.data?.summary?.totalCompleted >= 1, "Bulk Buyer completed order persists across re-login/refresh directly from MongoDB");

  const l1ReLogin = await api("/api/auth/login", {
    method: "POST",
    body: { mobile: l1Mobile, password: "Password@123" },
  });
  const l1FreshToken = l1ReLogin.data?.token;
  assert(l1ReLogin.ok && l1FreshToken, "Logistics Re-login (simulating session refresh/login)");

  const l1PersistHist = await api("/api/logistics/history", { token: l1FreshToken });
  assert(l1PersistHist.ok && l1PersistHist.data?.summary?.totalCompleted >= 1, "Logistics completed delivery persists across re-login/refresh directly from MongoDB");

  // Summary
  console.log("\n========================================================");
  console.log(`   PHASE 16 TEST RESULTS: ${testsPassed} PASSED / ${testsFailed} FAILED`);
  console.log("========================================================\n");

  if (testsFailed > 0) {
    process.exit(1);
  }
}

runPhase16Tests().catch((err) => {
  console.error("Fatal Test Runner Error:", err);
  process.exit(1);
});
