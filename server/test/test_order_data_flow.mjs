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
  console.log("=== Testing Order Data Flow ===");
  const rand = Math.floor(1000 + Math.random() * 9000);
  const farmerMobile = `9811${rand}11`;
  const retailerMobile = `9822${rand}22`;

  // 1. Register & Login Farmer
  console.log("\n[1] Registering and logging in Farmer...");
  const regFarmer = await post("/api/auth/register", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
    name: `Farmer ${rand}`,
    location: "Nashik, Maharashtra",
  });
  console.log("Farmer Register response:", regFarmer.status, regFarmer.data?.message || "");

  const logFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
  console.log("Farmer Login status:", logFarmer.status);
  const farmerToken = logFarmer.data?.token;
  const farmerUser = logFarmer.data?.user;
  if (!farmerToken || !farmerUser) {
    throw new Error("Farmer login failed: " + JSON.stringify(logFarmer.data));
  }
  console.log("Farmer ID:", farmerUser.id || farmerUser._id);

  // 2. Register & Login Retailer / Buyer
  console.log("\n[2] Registering and logging in Retailer...");
  const regRetailer = await post("/api/auth/register", {
    mobile: retailerMobile,
    password: "Password@123",
    role: "retailer",
    name: `Retailer ${rand}`,
    location: "Mumbai, Maharashtra",
  });
  console.log("Retailer Register response:", regRetailer.status, regRetailer.data?.message || "");

  const logRetailer = await post("/api/auth/login", { mobile: retailerMobile, password: "Password@123", role: "retailer" });
  console.log("Retailer Login status:", logRetailer.status);
  const retailerToken = logRetailer.data?.token;
  const retailerUser = logRetailer.data?.user;
  if (!retailerToken || !retailerUser) {
    throw new Error("Retailer login failed: " + JSON.stringify(logRetailer.data));
  }
  console.log("Retailer ID:", retailerUser.id || retailerUser._id);

  // 3. Farmer creates Produce with 100 kg
  console.log("\n[3] Farmer creating 100 kg Produce listing...");
  const createProduce = await post(
    "/api/farmer/produce",
    {
      cropName: `Alphonso Mango ${rand}`,
      quantity: 100,
      unit: "kg",
      expectedPrice: 150,
      location: "Nashik, Maharashtra",
      qualityGrade: "A",
    },
    farmerToken
  );
  console.log("Create Produce status:", createProduce.status);
  if (!createProduce.ok) {
    throw new Error("Failed to create produce: " + JSON.stringify(createProduce.data));
  }
  const produceDoc = createProduce.data?.produce;
  const listingDoc = createProduce.data?.listing;
  console.log("Produce ID:", produceDoc?.id || produceDoc?._id, "Quantity:", produceDoc?.quantity);
  console.log("Listing ID:", listingDoc?.id || listingDoc?._id, "Quantity:", listingDoc?.quantity);

  const produceId = produceDoc?.id || produceDoc?._id;
  const listingId = listingDoc?.id || listingDoc?._id;

  // 4. Retailer places order for 20 kg
  console.log("\n[4] Retailer placing order for 20 kg...");
  const orderRes = await post(
    "/api/orders",
    {
      sellerId: farmerUser.id || farmerUser._id,
      items: [
        {
          listingId: listingId,
          produceId: produceId,
          cropName: `Alphonso Mango ${rand}`,
          quantity: 20,
          unit: "kg",
          unitPrice: 150,
        },
      ],
      pickupAddress: "Nashik Farm Gate",
      deliveryAddress: "Mumbai Market",
    },
    retailerToken
  );
  console.log("Place Order status:", orderRes.status);
  if (!orderRes.ok) {
    throw new Error("Failed to place order: " + JSON.stringify(orderRes.data));
  }
  const savedOrder = orderRes.data?.order;
  console.log("MongoDB Order Created:");
  console.log(" - orderId:", savedOrder.orderId || savedOrder.orderNumber || savedOrder.id);
  console.log(" - buyerId:", savedOrder.buyerId);
  console.log(" - sellerId:", savedOrder.sellerId);
  console.log(" - farmerId:", savedOrder.farmerId);
  console.log(" - retailerId:", savedOrder.retailerId);
  console.log(" - produceId:", savedOrder.produceId);
  console.log(" - quantity:", savedOrder.quantity);
  console.log(" - unit:", savedOrder.unit);
  console.log(" - price / totalAmount:", savedOrder.price, "/", savedOrder.totalAmount);
  console.log(" - status:", savedOrder.status);
  console.log(" - createdAt:", savedOrder.createdAt);

  if (Number(savedOrder.quantity) !== 20 || Number(savedOrder.totalAmount) !== 3000) {
    throw new Error(`Order quantity or totalAmount mismatch: expected qty=20, amt=3000, got qty=${savedOrder.quantity}, amt=${savedOrder.totalAmount}`);
  }

  // 5. Verify Produce & Listing available quantity in MongoDB is now 80 kg
  console.log("\n[5] Verifying available quantity on Produce & Listing is updated to 80 kg...");
  const farmerProduceList = await get("/api/farmer/produce", farmerToken);
  const updatedProduce = farmerProduceList.data?.produce?.find(
    (p) => String(p.id || p._id) === String(produceId)
  );
  console.log("Updated Farmer Produce available quantity in DB:", updatedProduce?.quantity);
  if (Number(updatedProduce?.quantity) !== 80) {
    throw new Error(`Expected produce quantity 80, got ${updatedProduce?.quantity}`);
  }

  const publicSearch = await get(`/api/listings/search?crop=${encodeURIComponent(`Alphonso Mango ${rand}`)}`, retailerToken);
  const updatedListing = publicSearch.data?.listings?.find(
    (l) => String(l.produceId) === String(produceId) || l.cropName === `Alphonso Mango ${rand}`
  );
  console.log("Updated Listing available quantity in DB:", updatedListing?.quantity);
  if (Number(updatedListing?.quantity) !== 80) {
    throw new Error(`Expected listing quantity 80, got ${updatedListing?.quantity}`);
  }

  // 6. Prevent ordering more than available quantity (Attempt to order 85 kg when only 80 kg available)
  console.log("\n[6] Testing insufficient quantity protection (attempting to order 85 kg when only 80 kg left)...");
  const overOrderRes = await post(
    "/api/orders",
    {
      sellerId: farmerUser.id || farmerUser._id,
      items: [
        {
          listingId: listingId,
          produceId: produceId,
          cropName: `Alphonso Mango ${rand}`,
          quantity: 85,
          unit: "kg",
          unitPrice: 150,
        },
      ],
    },
    retailerToken
  );
  console.log("Over-order status (expected 400):", overOrderRes.status, "Error msg:", overOrderRes.data?.message);
  if (overOrderRes.status !== 400) {
    throw new Error(`Expected over-order to fail with 400, got ${overOrderRes.status}`);
  }

  // 7. Seller sees the order
  console.log("\n[7] Verifying Farmer (seller) sees the order on GET /api/orders/farmer...");
  const farmerOrders = await get("/api/orders/farmer", farmerToken);
  console.log("Farmer Orders count:", farmerOrders.data?.orders?.length);
  const foundInFarmer = farmerOrders.data?.orders?.find(
    (o) => String(o.id || o.orderId) === String(savedOrder.orderId || savedOrder.id)
  );
  if (!foundInFarmer) {
    throw new Error("Order not found in Farmer's orders list!");
  }
  console.log("Farmer sees order:", foundInFarmer.orderId, "Crop:", foundInFarmer.crop, "Qty:", foundInFarmer.quantity, "Status:", foundInFarmer.status);

  // 8. Buyer sees the order
  console.log("\n[8] Verifying Retailer (buyer) sees the order on GET /api/orders/buyer...");
  const buyerOrders = await get("/api/orders/buyer", retailerToken);
  console.log("Buyer Orders count:", buyerOrders.data?.orders?.length);
  const foundInBuyer = buyerOrders.data?.orders?.find(
    (o) => String(o.id || o.orderId) === String(savedOrder.orderId || savedOrder.id)
  );
  if (!foundInBuyer) {
    throw new Error("Order not found in Buyer's orders list!");
  }
  console.log("Buyer sees order:", foundInBuyer.orderId, "Crop:", foundInBuyer.crop || foundInBuyer.cropName, "Qty:", foundInBuyer.quantity, "Status:", foundInBuyer.status);

  // 9. Re-login / refresh both users and verify persistence
  console.log("\n[9] Simulating refresh / re-login for both Farmer and Buyer...");
  const reLogFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
  const reFarmerOrders = await get("/api/orders/farmer", reLogFarmer.data?.token);
  const reFoundFarmer = reFarmerOrders.data?.orders?.find(
    (o) => String(o.id || o.orderId) === String(savedOrder.orderId || savedOrder.id)
  );
  if (!reFoundFarmer) throw new Error("Order lost after Farmer re-login!");

  const reLogRetailer = await post("/api/auth/login", { mobile: retailerMobile, password: "Password@123", role: "retailer" });
  const reBuyerOrders = await get("/api/orders/buyer", reLogRetailer.data?.token);
  const reFoundBuyer = reBuyerOrders.data?.orders?.find(
    (o) => String(o.id || o.orderId) === String(savedOrder.orderId || savedOrder.id)
  );
  if (!reFoundBuyer) throw new Error("Order lost after Buyer re-login!");

  console.log("\n✅ ALL TESTS PASSED SUCCESSFULLY!");
}

run().catch((err) => {
  console.error("❌ TEST FAILED:", err.message);
  process.exit(1);
});
