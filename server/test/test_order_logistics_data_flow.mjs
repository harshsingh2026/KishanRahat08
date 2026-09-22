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

async function get(path, token) {
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, { headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function run() {
  console.log("=== Testing Order -> Logistics Data Connection ===");
  const rand = Math.floor(1000 + Math.random() * 9000);
  const farmerMobile = `9811${rand}11`;
  const retailerMobile = `9822${rand}22`;
  const logisticsMobile = `9833${rand}33`;

  // 1. Farmer
  console.log("\n[1] Registering and logging in Farmer...");
  await post("/api/auth/register", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
    name: `Farmer ${rand}`,
    location: "Nashik Farm, Maharashtra",
  });
  const logFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
  const farmerToken = logFarmer.data?.token;
  const farmerUser = logFarmer.data?.user;
  console.log("Farmer Logged In:", farmerUser?.id);

  // 2. Retailer (Buyer)
  console.log("\n[2] Registering and logging in Retailer...");
  await post("/api/auth/register", {
    mobile: retailerMobile,
    password: "Password@123",
    role: "retailer",
    name: `Retailer ${rand}`,
    location: "Dadar Market, Mumbai",
  });
  const logRetailer = await post("/api/auth/login", { mobile: retailerMobile, password: "Password@123", role: "retailer" });
  const retailerToken = logRetailer.data?.token;
  const retailerUser = logRetailer.data?.user;
  console.log("Retailer Logged In:", retailerUser?.id);

  // 3. Logistics Partner / Driver
  console.log("\n[3] Registering and logging in Logistics Driver...");
  const regLogistics = await post("/api/auth/register", {
    mobile: logisticsMobile,
    password: "Password@123",
    role: "logistics",
    name: `Driver ${rand}`,
    vehicleNumber: "MH-15-AB-1234",
    vehicleType: "miniTruck",
    location: "Nashik Depot",
  });
  console.log("Logistics Register:", regLogistics.status, regLogistics.data);
  const logLogistics = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
  console.log("Logistics Login:", logLogistics.status, logLogistics.data?.message || "");
  const logisticsToken = logLogistics.data?.token;
  const logisticsUser = logLogistics.data?.user;
  console.log("Logistics Driver Logged In:", logisticsUser?.id);

  // 4. Farmer creates Produce (100 kg)
  console.log("\n[4] Farmer creating 100 kg Produce listing...");
  const createProduce = await post(
    "/api/farmer/produce",
    {
      cropName: `Organic Pomegranate ${rand}`,
      quantity: 100,
      unit: "kg",
      expectedPrice: 120,
      location: "Nashik Farm, Maharashtra",
      qualityGrade: "A",
    },
    farmerToken
  );
  const produceDoc = createProduce.data?.produce;
  const listingDoc = createProduce.data?.listing;
  const produceId = produceDoc?.id || produceDoc?._id;
  const listingId = listingDoc?.id || listingDoc?._id;
  console.log("Produce created:", produceId, "Listing:", listingId);

  // 5. Retailer places Order (25 kg)
  console.log("\n[5] Retailer placing order for 25 kg...");
  const orderRes = await post(
    "/api/orders",
    {
      sellerId: farmerUser.id || farmerUser._id,
      items: [
        {
          listingId: listingId,
          produceId: produceId,
          cropName: `Organic Pomegranate ${rand}`,
          quantity: 25,
          unit: "kg",
          unitPrice: 120,
        },
      ],
      pickupAddress: "Nashik Farm Gate 2",
      deliveryAddress: "Dadar Wholesale Mandi, Mumbai",
      pickupCoordinates: [19.9975, 73.7898],
      deliveryCoordinates: [19.0178, 72.8478],
    },
    retailerToken
  );

  if (!orderRes.ok) {
    throw new Error("Failed to place order: " + JSON.stringify(orderRes.data));
  }

  const order = orderRes.data?.order;
  const shipment = orderRes.data?.shipment;
  console.log("Order placed successfully:");
  console.log(" - Order ID:", order.orderId || order.id);
  console.log(" - Order Number:", order.orderNumber);
  console.log(" - Order MongoDB _id/id:", order.id || order._id);

  console.log("\n[6] Verifying MongoDB Shipment record linked to Order...");
  console.log(" - Shipment ID:", shipment.shipmentId || shipment.id);
  console.log(" - Shipment linked orderId:", shipment.orderId);
  console.log(" - Shipment linked sellerId:", shipment.sellerId);
  console.log(" - Shipment linked buyerId:", shipment.buyerId);
  console.log(" - Shipment linked farmerId:", shipment.farmerId);
  console.log(" - Shipment linked retailerId:", shipment.retailerId);
  console.log(" - Shipment linked produceId:", shipment.produceId);
  console.log(" - Shipment pickupLocation:", shipment.pickupLocation || shipment.pickupAddress);
  console.log(" - Shipment deliveryLocation:", shipment.deliveryLocation || shipment.deliveryAddress);
  console.log(" - Shipment quantity & crop:", shipment.quantity, shipment.crop || shipment.cropName);
  console.log(" - Shipment status:", shipment.status, "deliveryStatus:", shipment.deliveryStatus);

  const rawOrderId = String(order.id || order._id);
  const rawShipmentOrderId = String(shipment.orderId?._id || shipment.orderId);
  if (rawOrderId !== rawShipmentOrderId) {
    throw new Error(`Shipment orderId mismatch! Expected ${rawOrderId}, got ${rawShipmentOrderId}`);
  }

  // 7. Logistics dashboard loads shipment data from MongoDB
  console.log("\n[7] Verifying Logistics dashboard loads shipment from GET /api/logistics/shipments...");
  const logShipments = await get("/api/logistics/shipments", logisticsToken);
  console.log("Total shipments in Logistics API:", logShipments.data?.count);
  const foundShipmentInLogistics = logShipments.data?.shipments?.find(
    (s) =>
      String(s.orderId) === String(order._id || order.id) ||
      String(s.orderNumber) === String(order.orderNumber) ||
      String(s.id) === String(shipment.shipmentId || shipment.id || shipment.trackingNumber) ||
      String(s.shipmentId) === String(shipment.shipmentId || shipment.id || shipment.trackingNumber) ||
      String(s._id) === String(shipment._id || shipment.id)
  );
  if (!foundShipmentInLogistics) {
    throw new Error("Shipment not found in Logistics /api/logistics/shipments!");
  }
  console.log("Logistics sees Shipment:", foundShipmentInLogistics.shipmentId, "Linked Order:", foundShipmentInLogistics.orderId, "Status:", foundShipmentInLogistics.status);

  console.log("\n[8] Verifying Logistics navigation tasks load shipment from GET /api/navigation/tasks...");
  const logTasks = await get("/api/navigation/tasks", logisticsToken);
  console.log("Total navigation tasks in Logistics API:", logTasks.data?.tasks?.length);
  const foundTask = logTasks.data?.tasks?.find(
    (t) => String(t.orderId) === rawOrderId || String(t.shipmentId) === String(shipment.id || shipment._id)
  );
  if (!foundTask) {
    throw new Error("Task not found in Logistics /api/navigation/tasks!");
  }
  console.log("Logistics Task found:", foundTask.label, "Pickup:", foundTask.pickupAddress, "Dropoff:", foundTask.dropoffAddress);

  // 9. Seller sees delivery info
  console.log("\n[9] Verifying Seller (Farmer) sees delivery info from the same saved shipment...");
  const farmerOrders = await get("/api/orders/farmer", farmerToken);
  const sellerOrder = farmerOrders.data?.orders?.find(
    (o) => String(o.orderId || o.id) === String(order.orderId || order.id)
  );
  if (!sellerOrder) throw new Error("Order not found in Farmer's orders list!");
  console.log("Farmer Order delivery status:", sellerOrder.deliveryStatus, "Status:", sellerOrder.status);

  const farmerTracking = await get(`/api/orders/${encodeURIComponent(order.orderNumber || order.id)}/tracking`, farmerToken);
  const fTrack = farmerTracking.data?.tracking || farmerTracking.data;
  console.log("Farmer live tracking data status:", farmerTracking.status, "Shipment linked:", fTrack?.shipmentId);
  if (!farmerTracking.ok || !fTrack?.shipmentId) {
    throw new Error("Farmer unable to load live delivery tracking data!");
  }

  // 10. Buyer sees delivery info
  console.log("\n[10] Verifying Buyer (Retailer) sees delivery info from the same saved shipment...");
  const buyerOrders = await get("/api/orders/buyer", retailerToken);
  const buyerOrder = buyerOrders.data?.orders?.find(
    (o) => String(o.orderId || o.id) === String(order.orderId || order.id)
  );
  if (!buyerOrder) throw new Error("Order not found in Buyer's orders list!");
  console.log("Buyer Order delivery status:", buyerOrder.deliveryStatus);

  const buyerTracking = await get(`/api/orders/${encodeURIComponent(order.orderNumber || order.id)}/tracking`, retailerToken);
  const bTrack = buyerTracking.data?.tracking || buyerTracking.data;
  console.log("Buyer live tracking data status:", buyerTracking.status, "Shipment linked:", bTrack?.shipmentId);
  if (!buyerTracking.ok || !bTrack?.shipmentId) {
    throw new Error("Buyer unable to load live delivery tracking data!");
  }

  // 11. Refresh / re-login for all parties
  console.log("\n[11] Refreshing / re-logging in all 3 users and verifying persistence...");
  const reFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
  const reRetailer = await post("/api/auth/login", { mobile: retailerMobile, password: "Password@123", role: "retailer" });
  const reLogistics = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });

  const reLogList = await get("/api/logistics/shipments", reLogistics.data?.token);
  const reFoundShipment = reLogList.data?.shipments?.find((s) => String(s.orderId) === rawOrderId);
  if (!reFoundShipment) throw new Error("Shipment lost from Logistics after re-login!");

  const reSellerTrack = await get(`/api/orders/${encodeURIComponent(order.orderNumber || order.id)}/tracking`, reFarmer.data?.token);
  const refTrack = reSellerTrack.data?.tracking || reSellerTrack.data;
  if (!refTrack?.shipmentId) throw new Error("Seller tracking lost after re-login!");

  const reBuyerTrack = await get(`/api/orders/${encodeURIComponent(order.orderNumber || order.id)}/tracking`, reRetailer.data?.token);
  const rebTrack = reBuyerTrack.data?.tracking || reBuyerTrack.data;
  if (!rebTrack?.shipmentId) throw new Error("Buyer tracking lost after re-login!");

  console.log("\n✅ ALL ORDER -> LOGISTICS CONNECTION TESTS PASSED SUCCESSFULLY!");
}

run().catch((err) => {
  console.error("❌ TEST FAILED:", err.message);
  process.exit(1);
});
