/**
 * Test Suite: Data Consistency & Duplicate Prevention across Produce, RFQ, Offer, Contract, Order, Payment, Shipment.
 * Verifies: ONE business action = ONE canonical MongoDB record.
 */

const BASE_URL = "http://localhost:3000";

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

async function patch(path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runTests() {
  console.log("=== STARTING DATA CONSISTENCY TESTS ===");
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`❌ FAIL: ${message}`);
      failed++;
    }
  }

  const rand = Math.floor(1000 + Math.random() * 9000);
  const farmerMobile = `9811${rand}11`;
  const wholesalerMobile = `9822${rand}22`;
  const logisticsMobile = `9833${rand}33`;

  // 0. Register & Login Users
  console.log("\n[0] Registering and logging in test users...");
  await post("/api/auth/register", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
    name: `Farmer ${rand}`,
    location: "Bhubaneswar, Odisha",
  });
  const logFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
  const farmerToken = logFarmer.data?.token;
  const farmerUser = logFarmer.data?.user;
  const farmerId = farmerUser?.id || farmerUser?._id;

  await post("/api/auth/register", {
    mobile: wholesalerMobile,
    password: "Password@123",
    role: "wholesaler",
    name: `Wholesaler ${rand}`,
    businessName: `Wholesaler Corp ${rand}`,
    location: "Cuttack, Odisha",
  });
  const logWholesaler = await post("/api/auth/login", { mobile: wholesalerMobile, password: "Password@123", role: "wholesaler" });
  const wholesalerToken = logWholesaler.data?.token;
  const wholesalerUser = logWholesaler.data?.user;
  const wholesalerId = wholesalerUser?.id || wholesalerUser?._id;

  await post("/api/auth/register", {
    mobile: logisticsMobile,
    password: "Password@123",
    role: "logistics",
    name: `Logistics ${rand}`,
    vehicleNumber: "OD02AB1234",
    vehicleType: "truck",
    location: "Bhubaneswar, Odisha",
  });
  const logLogistics = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
  const logisticsToken = logLogistics.data?.token;

  assert(farmerToken && wholesalerToken && logisticsToken, "All test users registered & authenticated successfully");

  // 1. Produce Deduplication Test
  console.log("\n--- TEST 1: Produce Deduplication on Double-Click ---");
  const producePayload = {
    cropName: "Consistency Tomato " + rand,
    quantity: 100,
    unit: "kg",
    expectedPrice: 40,
    qualityGrade: "A",
  };

  const p1 = await post("/api/farmer/produce", producePayload, farmerToken);
  const p2 = await post("/api/farmer/produce", producePayload, farmerToken);

  assert(p1.status === 201 && p1.data?.produce, "First produce created with 201");
  assert(p2.status === 200 && (p2.data?.isDuplicate || String(p2.data?.produce?._id || p2.data?.produce?.id) === String(p1.data?.produce?._id || p1.data?.produce?.id)), "Double-click produce returned existing canonical produce");

  const canonicalProduceId = p1.data?.produce?._id || p1.data?.produce?.id;

  // 2. Quantity Over-selling Protection
  console.log("\n--- TEST 2: Quantity Over-selling Protection ---");
  const overOrderPayload = {
    sellerId: farmerId,
    buyerRole: "wholesaler",
    items: [{ produceId: canonicalProduceId, cropName: producePayload.cropName, quantity: 200, unitPrice: 40, unit: "kg" }],
  };
  const overRes = await post("/api/orders", overOrderPayload, wholesalerToken);
  assert(overRes.status === 400, "Attempt to order more than available quantity failed with 400");

  // 3. Order Placement & Atomic Stock Decrement & Deduplication
  console.log("\n--- TEST 3: Order Double-Click & Inventory Decrement ---");
  const orderPayload = {
    sellerId: farmerId,
    buyerRole: "wholesaler",
    items: [{ produceId: canonicalProduceId, cropName: producePayload.cropName, quantity: 30, unitPrice: 40, unit: "kg" }],
    deliveryAddress: "Test Wholesaler Mandi",
  };

  const o1 = await post("/api/orders", orderPayload, wholesalerToken);
  const o2 = await post("/api/orders", orderPayload, wholesalerToken);

  assert(o1.status === 201 && o1.data?.order, "First order created with 201");
  assert(o2.status === 200 && o2.data?.isDuplicate, "Rapid second order request recognized as duplicate and returned existing order");

  const createdOrder = o1.data.order;
  const canonicalOrderId = createdOrder._id || createdOrder.id;

  // 4. Single Canonical Shipment Guarantee
  console.log("\n--- TEST 4: Single Shipment Per Order ---");
  assert(o1.data.shipment && (o1.data.shipment.orderId?.toString() === canonicalOrderId?.toString() || o1.data.shipment.orderNumber === createdOrder.orderNumber), "Canonical Shipment created for order");
  assert(!o2.data.shipment || String(o2.data.shipment._id || o2.data.shipment.id || o2.data.shipment.orderId) === String(o1.data.shipment._id || o1.data.shipment.id || o1.data.shipment.orderId), "Duplicate request did not spawn extra shipment");

  // 5. Payment Intent Deduplication & Idempotency
  console.log("\n--- TEST 5: Payment Intent Idempotency ---");
  const pay1 = await post("/api/payments/create-order", { orderId: canonicalOrderId }, wholesalerToken);
  const pay2 = await post("/api/payments/create-order", { orderId: canonicalOrderId }, wholesalerToken);

  assert(pay1.status === 201 && pay1.data?.paymentId, "Payment order created with 201");
  assert(pay2.status === 200 && pay2.data?.paymentId === pay1.data?.paymentId && pay2.data?.gatewayOrderId === pay1.data?.gatewayOrderId, "Repeated payment creation returned existing CREATED payment record and same gatewayOrderId");

  // 6. Forward Contract Deduplication
  console.log("\n--- TEST 6: Forward Contract Deduplication ---");
  const contractPayload = {
    sellerId: farmerId,
    cropName: "Consistency Contract Wheat " + rand,
    quantity: 50,
    unit: "quintal",
    unitPrice: 2200,
    qualityGrade: "A",
    expectedDeliveryStart: new Date(Date.now() + 10 * 86400000).toISOString(),
    expectedDeliveryEnd: new Date(Date.now() + 20 * 86400000).toISOString(),
  };

  const c1 = await post("/api/contracts", contractPayload, wholesalerToken);
  const c2 = await post("/api/contracts", contractPayload, wholesalerToken);

  assert(c1.status === 200 || c1.status === 201, "First contract created successfully");
  assert(c2.status === 200 && (c2.data?.isDuplicate || String(c2.data?.contract?._id || c2.data?.contract?.id) === String(c1.data?.contract?._id || c1.data?.contract?.id)), "Double-click contract creation returned existing canonical contract");

  // 7. RFQ Deduplication & Single Offer Guarantee
  console.log("\n--- TEST 7: RFQ Double-Click & Single Offer Guarantee ---");
  const rfqPayload = {
    cropName: "Consistency Wheat " + rand,
    quantitySlab: "s_100_500",
    targetQuantity: 200,
    unit: "kg",
    maxPricePerUnit: 35,
    qualityGrades: ["A"],
    location: [85.8245, 20.2961],
  };

  const rfq1 = await post("/api/rfqs", rfqPayload, wholesalerToken);
  const rfq2 = await post("/api/rfqs", rfqPayload, wholesalerToken);

  const canonicalRfqId = rfq1.data?.rfq?.id || rfq1.data?.rfq?._id;
  assert(rfq1.status === 201 && canonicalRfqId, "First RFQ created with 201");
  assert(String(rfq2.data?.rfq?.id || rfq2.data?.rfq?._id) === String(canonicalRfqId), "Double-click RFQ returned existing canonical RFQ");

  // Submit Farmer Offer
  const offerPayload = {
    offeredPrice: 34,
    offeredQuantity: 100,
    unit: "kg",
    qualityGrade: "A",
    message: "Top quality wheat",
  };
  const off1 = await post(`/api/rfqs/${canonicalRfqId}/offers`, offerPayload, farmerToken);
  const off2 = await post(`/api/rfqs/${canonicalRfqId}/offers`, offerPayload, farmerToken);

  assert(off1.status === 201 && off1.data?.offer, "Farmer offer created with 201");
  assert(off2.status === 409, "Second offer submission by same farmer on same RFQ rejected with 409 Duplicate");

  const canonicalOfferId = off1.data?.offer?._id || off1.data?.offer?.id;

  // Accept offer twice idempotency
  const acc1 = await patch(`/api/rfqs/${canonicalRfqId}/offers/${canonicalOfferId}`, { status: "accepted" }, wholesalerToken);
  const acc2 = await patch(`/api/rfqs/${canonicalRfqId}/offers/${canonicalOfferId}`, { status: "accepted" }, wholesalerToken);

  assert(acc1.status === 200 && acc1.data?.offer?.status === "accepted", "Offer accepted successfully");
  assert(acc2.status === 200 && (acc2.data?.isDuplicate || acc2.data?.offer?.status === "accepted"), "Second acceptance call is idempotent and does not create duplicate contract");

  // 8. Invalid Delivery Status Transition Protection
  console.log("\n--- TEST 8: Invalid Status Transition Protection ---");
  const invalidStatusRes = await post(`/api/orders/${canonicalOrderId}/transition`, { targetStatus: "DELIVERED" }, wholesalerToken);
  assert(invalidStatusRes.status === 400 || invalidStatusRes.status === 403, "Invalid delivery status jump rejected with 400/403");

  console.log(`\n========================================`);
  console.log(`TOTAL PASSED: ${passed}, TOTAL FAILED: ${failed}`);
  console.log(`========================================`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
