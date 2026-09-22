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
  console.log("=== Testing Wholesaler Order Flow ===");
  const rand = Math.floor(1000 + Math.random() * 9000);
  const farmerMobile = `9833${rand}33`;
  const wholesalerMobile = `9844${rand}44`;

  // 1. Farmer
  await post("/api/auth/register", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
    name: `Farmer ${rand}`,
    location: "Nashik",
  });
  const logFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
  const farmerToken = logFarmer.data?.token;
  const farmerUser = logFarmer.data?.user;

  // 2. Wholesaler
  const regWholesaler = await post("/api/auth/register", {
    mobile: wholesalerMobile,
    password: "Password@123",
    role: "wholesaler",
    name: `Wholesaler ${rand}`,
    businessName: `Agro Wholesalers ${rand}`,
    location: "Pune",
  });
  console.log("Wholesaler register response:", regWholesaler.status, regWholesaler.data);
  const logWholesaler = await post("/api/auth/login", { mobile: wholesalerMobile, password: "Password@123", role: "wholesaler" });
  console.log("Wholesaler login response:", logWholesaler.status, logWholesaler.data);
  const wholesalerToken = logWholesaler.data?.token;
  const wholesalerUser = logWholesaler.data?.user;

  // 3. Farmer creates 100 kg Potatoes
  const prodRes = await post("/api/farmer/produce", {
    cropName: `Kufri Potato ${rand}`,
    quantity: 100,
    unit: "kg",
    expectedPrice: 30,
    location: "Nashik",
  }, farmerToken);
  const produceId = prodRes.data?.produce?.id || prodRes.data?.produce?._id;

  // 4. Wholesaler places order for 30 kg
  const orderRes = await post("/api/orders", {
    sellerId: farmerUser.id || farmerUser._id,
    items: [
      {
        produceId,
        cropName: `Kufri Potato ${rand}`,
        quantity: 30,
        unit: "kg",
        unitPrice: 30,
      }
    ],
  }, wholesalerToken);

  console.log("Wholesaler order status:", orderRes.status);
  const order = orderRes.data?.order;
  console.log("Order saved:", {
    orderId: order.orderId,
    buyerId: order.buyerId,
    sellerId: order.sellerId,
    farmerId: order.farmerId,
    wholesalerId: order.wholesalerId,
    retailerId: order.retailerId,
    produceId: order.produceId,
    quantity: order.quantity,
    totalAmount: order.totalAmount,
    status: order.status
  });

  if (order.wholesalerId !== wholesalerUser.id && order.wholesalerId !== wholesalerUser._id) {
    throw new Error("wholesalerId not properly linked on order!");
  }
  if (order.farmerId !== farmerUser.id && order.farmerId !== farmerUser._id) {
    throw new Error("farmerId not properly linked on order!");
  }
  if (order.retailerId) {
    throw new Error("retailerId should be undefined for a wholesaler purchase!");
  }

  // 5. Verify quantity decremented from 100 to 70 kg
  const farmerList = await get("/api/farmer/produce", farmerToken);
  const prod = farmerList.data?.produce?.find(p => String(p.id || p._id) === String(produceId));
  console.log("Farmer updated produce available quantity in DB:", prod?.quantity);
  if (Number(prod?.quantity) !== 70) {
    throw new Error(`Expected 70 kg, got ${prod?.quantity}`);
  }

  console.log("✅ WHOLESALER ORDER FLOW TEST PASSED!");
}

run().catch((e) => {
  console.error("❌ Test error:", e);
  process.exit(1);
});
