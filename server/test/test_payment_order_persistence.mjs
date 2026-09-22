/**
 * Automated Test: Payment -> Order Data Persistence
 * Tests:
 * 1. Razorpay Order Creation linked to MongoDB Order
 * 2. Razorpay Secret Security (backend only)
 * 3. Failed Payment Signature Verification (tampered signature rejected 400)
 * 4. Successful Payment Signature Verification (HMAC SHA256 verified)
 * 5. MongoDB Payment & Order record updates with all required fields
 * 6. Duplicate Payment Prevention (409 Conflict)
 * 7. Refresh / Re-login Cross-Role Data Persistence (Buyer My-Payments, Farmer Seller-Earnings, Orders)
 */

import crypto from "crypto";
import { RAZORPAY_KEY_SECRET } from "../src/config/env.js";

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
  console.log("=== STARTING PAYMENT -> ORDER DATA PERSISTENCE TEST ===\n");
  const rand = Math.floor(1000 + Math.random() * 9000);

  const farmerMobile = `9${Math.floor(100000000 + Math.random() * 900000000)}`;
  const retailerMobile = `9${Math.floor(100000000 + Math.random() * 900000000)}`;

  // 1. Verify Public Config does NOT expose secret
  console.log("[1] Checking Payment Gateway Config Security...");
  const configRes = await get("/api/payments/config");
  console.log("Payment config keyId exposed:", configRes.data?.keyId);
  if (!configRes.data?.keyId) throw new Error("Razorpay Key ID not exposed in /config!");
  if (configRes.data?.keySecret || configRes.data?.secret) {
    throw new Error("CRITICAL SECURITY FLAW: Razorpay Secret is exposed in public endpoint!");
  }

  // 2. Register Farmer & Retailer
  console.log("\n[2] Registering Farmer & Retailer...");
  await post("/api/auth/register", {
    name: `Payment Farmer ${rand}`,
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
    location: "Ratnagiri Mango Orchard",
  });
  const farmerLogin = await post("/api/auth/login", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
  });
  const farmerToken = farmerLogin.data?.token;
  const farmerId = farmerLogin.data?.user?.id || farmerLogin.data?.user?._id;
  console.log("Farmer authenticated:", farmerId);

  await post("/api/auth/register", {
    name: `Payment Retailer ${rand}`,
    mobile: retailerMobile,
    password: "Password@123",
    role: "retailer",
    location: "Crawford Market, Mumbai",
  });
  const retailerLogin = await post("/api/auth/login", {
    mobile: retailerMobile,
    password: "Password@123",
    role: "retailer",
  });
  const retailerToken = retailerLogin.data?.token;
  const retailerId = retailerLogin.data?.user?.id || retailerLogin.data?.user?._id;
  console.log("Retailer authenticated:", retailerId);

  // 3. Farmer creates produce listing (100 kg @ ₹150/kg)
  console.log("\n[3] Farmer creates produce listing (100 kg @ ₹150/kg)...");
  const prodRes = await post(
    "/api/farmer/produce",
    {
      cropName: `Ratnagiri Alphonso ${rand}`,
      quantity: 100,
      unit: "kg",
      expectedPrice: 150,
      location: "Ratnagiri Orchard",
      qualityGrade: "A",
    },
    farmerToken
  );
  const produce = prodRes.data?.produce;
  const listing = prodRes.data?.listing;
  const produceId = produce?.id || produce?._id;
  const listingId = listing?.id || listing?._id;
  console.log("Produce created:", produceId, "Listing:", listingId);

  // 4. Retailer places Order for 30 kg (Total = ₹4,500)
  console.log("\n[4] Retailer places Order for 30 kg (Total ₹4500)...");
  const orderRes = await post(
    "/api/orders",
    {
      sellerId: farmerId,
      items: [
        {
          listingId,
          produceId,
          cropName: `Ratnagiri Alphonso ${rand}`,
          quantity: 30,
          unit: "kg",
          unitPrice: 150,
        },
      ],
      pickupAddress: "Ratnagiri Orchard Gate 1",
      deliveryAddress: "Crawford Market, Mumbai",
    },
    retailerToken
  );
  const order = orderRes.data?.order;
  const orderId = order?.orderId || order?.id || order?._id;
  const orderMongoId = order?._id || order?.id;
  console.log(`Order placed: ${orderId} (MongoDB _id: ${orderMongoId}) Total: ₹${order?.totalAmount}`);
  if (Number(order?.totalAmount) !== 4500) throw new Error(`Expected order total 4500, got ${order?.totalAmount}`);

  // 5. Initiate Razorpay Order for this Order
  console.log("\n[5] Initiating Razorpay Order referencing the Order...");
  const createPayRes = await post(
    "/api/payments/create-order",
    {
      orderId: orderMongoId,
      paymentType: "MARKETPLACE_ORDER",
    },
    retailerToken
  );
  console.log("Create-order response:", createPayRes.status, createPayRes.data);
  if (!createPayRes.ok) throw new Error(`Failed to create payment order: ${createPayRes.data?.message}`);

  const paymentId = createPayRes.data?.paymentId;
  const gatewayOrderId = createPayRes.data?.gatewayOrderId;
  const amount = createPayRes.data?.amount;
  console.log(`Payment record created: ${paymentId} Gateway Order ID: ${gatewayOrderId} Amount: ₹${amount}`);

  // Verify MongoDB Payment initial state
  const payDoc = await get(`/api/payments/${paymentId}`, retailerToken);
  console.log(`MongoDB Payment status: ${payDoc.data?.payment?.status} Order ID linked: ${payDoc.data?.payment?.orderId?._id || payDoc.data?.payment?.orderId}`);
  if (payDoc.data?.payment?.status !== "CREATED") throw new Error("Initial payment status must be CREATED!");

  // 6. Test FAILED Payment (Invalid / Tampered Signature)
  console.log("\n[6] Testing FAILED Payment (Tampered Signature rejection)...");
  const fakePayId = `pay_fake_${Date.now()}`;
  const tamperedSig = "fake_tampered_signature_hex_1234567890abcdef";
  const failVerifyRes = await post(
    "/api/payments/verify",
    {
      paymentId,
      razorpay_order_id: gatewayOrderId,
      razorpay_payment_id: fakePayId,
      razorpay_signature: tamperedSig,
    },
    retailerToken
  );
  console.log(`Tampered signature verify response: ${failVerifyRes.status} (Expected: 400)`);
  if (failVerifyRes.status !== 400) throw new Error("Expected 400 for tampered signature!");

  // Verify MongoDB status after signature failure
  const payAfterFail = await get(`/api/payments/${paymentId}`, retailerToken);
  console.log(`Payment status after signature failure: ${payAfterFail.data?.payment?.status}`);
  if (payAfterFail.data?.payment?.status !== "FAILED") throw new Error("Payment status must be FAILED after invalid signature!");

  // 7. Test SUCCESSFUL Payment (Valid HMAC SHA256 Signature Verification)
  console.log("\n[7] Testing SUCCESSFUL Payment with Valid HMAC Signature...");
  const validPayId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const validSignature = crypto
    .createHmac("sha256", RAZORPAY_KEY_SECRET)
    .update(`${gatewayOrderId}|${validPayId}`)
    .digest("hex");

  const successVerifyRes = await post(
    "/api/payments/verify",
    {
      paymentId,
      razorpay_order_id: gatewayOrderId,
      razorpay_payment_id: validPayId,
      razorpay_signature: validSignature,
    },
    retailerToken
  );
  console.log("Success verify response:", successVerifyRes.status, successVerifyRes.data);
  if (!successVerifyRes.ok) throw new Error(`Valid signature verification failed: ${successVerifyRes.data?.message}`);

  // 8. Verify MongoDB Payment & Order records
  console.log("\n[8] Verifying MongoDB Payment & Order records...");
  const verifiedPayDoc = await get(`/api/payments/${paymentId}`, retailerToken);
  const p = verifiedPayDoc.data?.payment;
  console.log("Verified Payment in MongoDB:");
  console.log(` - Payment ID: ${p?.paymentId}`);
  console.log(` - Status / PaymentStatus: ${p?.status} / ${p?.paymentStatus}`);
  console.log(` - Gateway Payment ID: ${p?.gatewayPaymentId}`);
  console.log(` - Gateway Order ID: ${p?.gatewayOrderId}`);
  console.log(` - Amount: ₹${p?.amount}`);
  console.log(` - Currency: ${p?.currency}`);
  console.log(` - Buyer ID: ${p?.buyerId?._id || p?.buyerId}`);
  console.log(` - Seller ID: ${p?.sellerId?._id || p?.sellerId}`);
  console.log(` - Paid At / Verified At: ${p?.paidAt || p?.verifiedAt}`);

  if (p?.status !== "PAID" || p?.paymentStatus !== "PAID") {
    throw new Error(`Expected payment status PAID, got ${p?.status}`);
  }
  if (!p?.gatewayPaymentId || p?.gatewayPaymentId !== validPayId) {
    throw new Error("Gateway Payment ID mismatch in MongoDB!");
  }
  if (!p?.paidAt && !p?.verifiedAt) {
    throw new Error("Verification timestamp missing in MongoDB!");
  }

  // 9. Verify Order payment status in MongoDB
  console.log("\n[9] Verifying Order payment status in MongoDB...");
  const buyerOrders = await get("/api/orders/buyer", retailerToken);
  const matchedOrder = buyerOrders.data?.orders?.find(
    (o) => String(o._id || o.id) === String(orderMongoId) || o.orderNumber === orderId
  );
  console.log("Buyer Order in MongoDB:");
  console.log(` - Order ID: ${matchedOrder?.orderNumber || matchedOrder?.id}`);
  console.log(` - Order Status: ${matchedOrder?.status}`);
  console.log(` - Payment Status: ${matchedOrder?.paymentStatus || matchedOrder?.payment?.status}`);

  if (matchedOrder?.paymentStatus !== "paid" && matchedOrder?.payment?.status !== "escrow_held") {
    throw new Error(`Order paymentStatus is not 'paid'! Current: ${matchedOrder?.paymentStatus}`);
  }

  // 10. Duplicate payment prevention check
  console.log("\n[10] Testing Duplicate Payment Prevention...");
  const dupAttempt = await post(
    "/api/payments/create-order",
    {
      orderId: orderMongoId,
      paymentType: "MARKETPLACE_ORDER",
    },
    retailerToken
  );
  console.log(`Duplicate create-order response: ${dupAttempt.status} (Expected: 409)`);
  if (dupAttempt.status !== 409) throw new Error(`Expected 409 Conflict for duplicate payment, got ${dupAttempt.status}`);

  // 11. Refresh / Re-login and verify Cross-Role Data Persistence
  console.log("\n[11] Re-logging in both users and checking persistence...");
  const reFarmerLogin = await post("/api/auth/login", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
  });
  const reFarmerToken = reFarmerLogin.data?.token;

  const reRetailerLogin = await post("/api/auth/login", {
    mobile: retailerMobile,
    password: "Password@123",
    role: "retailer",
  });
  const reRetailerToken = reRetailerLogin.data?.token;

  const buyerPayments = await get("/api/payments/my-payments", reRetailerToken);
  console.log(`Buyer my-payments count: ${buyerPayments.data?.count}`);
  const buyerPayFound = buyerPayments.data?.payments?.find((pay) => pay.paymentId === paymentId);
  if (!buyerPayFound) throw new Error("Payment record not found in buyer's /my-payments after re-login!");

  const sellerEarnings = await get("/api/payments/seller-earnings", reFarmerToken);
  console.log(`Farmer total earnings: ₹${sellerEarnings.data?.totalEarned} (Payments count: ${sellerEarnings.data?.count})`);
  if (Number(sellerEarnings.data?.totalEarned) < 4500) {
    throw new Error(`Expected farmer earnings to reflect >= 4500, got ${sellerEarnings.data?.totalEarned}`);
  }

  console.log("\n✅ ALL PAYMENT -> ORDER DATA PERSISTENCE TESTS PASSED SUCCESSFULLY!");
}

run().catch((err) => {
  console.error("❌ Test Failed:", err.message);
  process.exit(1);
});
