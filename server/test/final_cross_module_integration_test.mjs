/**
 * FINAL KISANRAHAT CROSS-MODULE INTEGRATION TEST
 *
 * Full Lifecycle:
 * Farmer Produce Listing -> MongoDB -> Wholesaler Marketplace Discovery ->
 * Order Placement -> MongoDB Order & Stock Decrement ->
 * Shipment Auto-Link -> Payment Gateway Order & HMAC Signature Verification ->
 * Logistics Partner Assignment -> Pickup OTP Generation & Verification ->
 * In Transit GPS Updates -> Delivery OTP Generation & Verification ->
 * Delivered -> Completed -> Multi-Role Visibility & Persistence Check ->
 * Unauthorized Access Security Boundary Verification.
 */

import mongoose from "mongoose";
import crypto from "crypto";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const BASE_URL = "http://localhost:3000";
const MONGO_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/kishanrahat";

// Models
import User from "../src/models/User.js";
import Produce from "../src/models/Produce.js";
import Listing from "../src/models/Listing.js";
import Order from "../src/models/Order.js";
import Shipment from "../src/models/Shipment.js";
import Payment from "../src/models/Payment.js";
import Rfq from "../src/models/Rfq.js";
import RfqOffer from "../src/models/RfqOffer.js";
import Contract from "../src/models/Contract.js";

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

async function runFinalIntegrationTest() {
  console.log("===============================================================================");
  console.log("       STARTING FINAL KISANRAHAT CROSS-MODULE INTEGRATION TEST                ");
  console.log("===============================================================================");

  await mongoose.connect(MONGO_URI);
  console.log("Connected directly to MongoDB instance:", mongoose.connection.name);

  let passedSteps = 0;
  let failedSteps = 0;

  function assert(condition, message, extra = "") {
    if (condition) {
      console.log(`✅ [PASS] ${message} ${extra ? `(${extra})` : ""}`);
      passedSteps++;
    } else {
      console.error(`❌ [FAIL] ${message} ${extra ? `(${extra})` : ""}`);
      failedSteps++;
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  try {
    const rand = Math.floor(1000 + Math.random() * 9000);
    const farmerMobile = `9811${rand}11`;
    const wholesalerMobile = `9822${rand}22`;
    const logisticsMobile = `9833${rand}33`;
    const unauthorizedMobile = `9844${rand}44`;

    // ─────────────────────────────────────────────────────────────────────────
    // 1. Authenticate Actors with Distinct Roles
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n[1] Registering and logging in platform actors...");
    await post("/api/auth/register", {
      mobile: farmerMobile,
      password: "Password@123",
      role: "farmer",
      name: `Balram Farmer ${rand}`,
      location: "Nashik Farm Belt, Maharashtra",
    });
    const logFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    const farmerToken = logFarmer.data?.token;
    const farmerUser = logFarmer.data?.user;
    const farmerId = farmerUser?.id || farmerUser?._id;

    await post("/api/auth/register", {
      mobile: wholesalerMobile,
      password: "Password@123",
      role: "wholesaler",
      name: `Kalyan Wholesaler ${rand}`,
      businessName: `Kalyan Agri Traders ${rand}`,
      location: "APMC Market, Vashi, Navi Mumbai",
    });
    const logWholesaler = await post("/api/auth/login", { mobile: wholesalerMobile, password: "Password@123", role: "wholesaler" });
    const wholesalerToken = logWholesaler.data?.token;
    const wholesalerUser = logWholesaler.data?.user;
    const wholesalerId = wholesalerUser?.id || wholesalerUser?._id;

    await post("/api/auth/register", {
      mobile: logisticsMobile,
      password: "Password@123",
      role: "logistics",
      name: `Gati Logistics Driver ${rand}`,
      vehicleNumber: "MH12AB9876",
      vehicleType: "truck",
      location: "Thane Hub, Maharashtra",
    });
    const logLogistics = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
    const logisticsToken = logLogistics.data?.token;
    const logisticsId = logLogistics.data?.user?.id || logLogistics.data?.user?._id;

    await post("/api/auth/register", {
      mobile: unauthorizedMobile,
      password: "Password@123",
      role: "retailer",
      name: `Random Retailer ${rand}`,
      location: "Pune, Maharashtra",
    });
    const logUnauth = await post("/api/auth/login", { mobile: unauthorizedMobile, password: "Password@123", role: "retailer" });
    const unauthorizedToken = logUnauth.data?.token;

    assert(farmerToken && wholesalerToken && logisticsToken && unauthorizedToken, "All role actors authenticated");

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Farmer Creates Produce Listing
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n[2] Farmer creates produce listing...");
    const producePayload = {
      cropName: `Final Integration Mango ${rand}`,
      variety: "Alphonso Devgad",
      quantity: 100,
      unit: "kg",
      expectedPrice: 120,
      qualityGrade: "A",
      location: "Nashik Farm Belt Gate 1",
      harvestDate: new Date(Date.now() - 86400000).toISOString(),
    };
    const createProdRes = await post("/api/farmer/produce", producePayload, farmerToken);
    assert(createProdRes.status === 201, "Produce listing created via API", `Produce ID: ${createProdRes.data?.produce?._id || createProdRes.data?.produce?.id}`);
    const produceDoc = createProdRes.data.produce;
    const produceId = String(produceDoc._id || produceDoc.id);

    // MongoDB Check for Produce and Listing
    const dbProduce = await Produce.findById(produceId);
    const dbListing = await Listing.findOne({ produceId });
    assert(dbProduce && dbProduce.quantity === 100 && dbListing && dbListing.quantity === 100, "Produce & Listing persisted in MongoDB with 100 kg");

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Wholesaler Marketplace Discovery & Sourcing
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n[3] Wholesaler searches marketplace and views listing...");
    const searchRes = await get(`/api/listings/search?crop=Final+Integration+Mango`, wholesalerToken);
    const foundListing = searchRes.data?.find?.((l) => String(l.produceId || l._id || l.id) === produceId) ||
      searchRes.data?.listings?.find?.((l) => String(l.produceId || l._id || l.id) === produceId);
    assert(foundListing && foundListing.price === 120, "Wholesaler sees exact same listing and price via API");

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Wholesaler Places Order (25 kg)
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n[4] Wholesaler places order for 25 kg...");
    const orderPayload = {
      sellerId: farmerId,
      buyerRole: "wholesaler",
      items: [{
        produceId,
        listingId: dbListing._id,
        cropName: producePayload.cropName,
        quantity: 25,
        unitPrice: 120,
        unit: "kg",
      }],
      pickupAddress: "Nashik Farm Belt Gate 1",
      deliveryAddress: "APMC Market, Vashi, Navi Mumbai",
    };
    const orderRes = await post("/api/orders", orderPayload, wholesalerToken);
    assert(orderRes.status === 201, "Order placed successfully via API", `Order ID: ${orderRes.data?.order?.orderNumber}`);
    const createdOrder = orderRes.data.order;
    const orderMongoId = String(createdOrder._id || createdOrder.id);
    const orderNumber = createdOrder.orderNumber;
    const initialShipment = orderRes.data.shipment;

    // Direct MongoDB verification of Order, Shipment, and Inventory Decrement
    const dbOrder = await Order.findOne({ $or: [{ _id: mongoose.Types.ObjectId.isValid(orderMongoId) ? orderMongoId : null }, { orderNumber }] });
    const dbShipment = await Shipment.findOne({ orderId: dbOrder._id });
    const updatedProduce = await Produce.findById(produceId);
    const updatedListing = await Listing.findOne({ produceId });

    assert(dbOrder && dbOrder.totalAmount === 3000, "Order stored in MongoDB with total ₹3000 (25kg x ₹120)");
    assert(dbShipment && String(dbShipment.orderId) === String(dbOrder._id), "Canonical Shipment linked to same orderId in MongoDB", `Shipment: ${dbShipment.trackingNumber}`);
    assert(updatedProduce.quantity === 75 && updatedListing.quantity === 75, "Inventory atomically decremented to exactly 75 kg in MongoDB");

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Payment Gateway Order & HMAC Signature Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n[5] Wholesaler initiates and verifies Razorpay payment...");
    const createPayRes = await post("/api/payments/create-order", { orderId: dbOrder._id }, wholesalerToken);
    assert(createPayRes.status === 201, "Payment intent created with status 201", `Payment ID: ${createPayRes.data?.paymentId}`);

    const { paymentId, gatewayOrderId } = createPayRes.data;
    const gatewayPaymentId = `pay_${Date.now()}`;
    const keySecret = process.env.RAZORPAY_KEY_SECRET || "rzp_test_secret_987654321";
    const validSignature = crypto.createHmac("sha256", keySecret).update(`${gatewayOrderId}|${gatewayPaymentId}`).digest("hex");

    const verifyPayRes = await post("/api/payments/verify", {
      paymentId,
      razorpay_order_id: gatewayOrderId,
      razorpay_payment_id: gatewayPaymentId,
      razorpay_signature: validSignature,
    }, wholesalerToken);
    assert(verifyPayRes.status === 200 && verifyPayRes.data?.payment?.status === "PAID", "Payment HMAC signature verified and payment marked PAID");

    const dbPayment = await Payment.findOne({ paymentId });
    const dbOrderPaid = await Order.findById(dbOrder._id);
    assert(dbPayment && dbPayment.status === "PAID" && String(dbPayment.orderId) === String(dbOrder._id), "MongoDB Payment record confirmed PAID linked to same orderId");
    assert(dbOrderPaid.paymentStatus === "paid" || dbOrderPaid.payment?.status === "escrow_held", "MongoDB Order payment status updated to escrow_held/paid");

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Logistics Pickup OTP & In-Transit Progression
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n[6] Logistics workflow: Pickup OTP, GPS tracking, Delivery OTP...");

    // Generate Pickup OTP
    const genPickupRes = await post(`/api/orders/${dbOrder._id}/otp/pickup/generate`, {}, farmerToken);
    assert(genPickupRes.status === 200, "Pickup OTP generated for Farmer");
    const pickupOtpCode = genPickupRes.data?.otpCode || genPickupRes.data?.pickupOtp || genPickupRes.data?.otp;

    // Verify Pickup OTP by Logistics
    const verifyPickupRes = await post(`/api/orders/${dbOrder._id}/otp/pickup/verify`, {
      code: pickupOtpCode,
      otp: pickupOtpCode,
    }, logisticsToken);
    assert(verifyPickupRes.status === 200, "Pickup OTP verified by Logistics -> Advanced to IN_TRANSIT / picked_up");

    // Start Navigation Trip
    const startNavRes = await post("/api/navigation/start", {
      orderId: dbOrder._id,
      shipmentId: dbShipment._id,
      pickupAddress: "Nashik Farm Belt Gate 1",
      pickupCoordinates: [19.9975, 73.7898],
      dropoffAddress: "APMC Market, Vashi, Navi Mumbai",
      dropoffCoordinates: [19.076, 72.8777],
    }, logisticsToken);
    assert(startNavRes.status === 201 && startNavRes.data?.trip?.navigationId, "Navigation Trip started for Driver", `Nav ID: ${startNavRes.data?.trip?.navigationId}`);
    const navId = startNavRes.data.trip.navigationId;

    // Live GPS tracking update
    const gpsRes = await post(`/api/navigation/${navId}/gps`, {
      latitude: 19.8968,
      longitude: 73.7898,
      speed: 48,
    }, logisticsToken);
    assert(gpsRes.status === 200, "Live GPS coordinates pushed and recorded for shipment route");

    // Generate Delivery OTP
    const genDelivRes = await post(`/api/orders/${dbOrder._id}/otp/delivery/generate`, {}, wholesalerToken);
    assert(genDelivRes.status === 200, "Delivery OTP generated for Wholesaler");
    const deliveryOtpCode = genDelivRes.data?.otpCode || genDelivRes.data?.deliveryOtp || genDelivRes.data?.otp;

    // Verify Delivery OTP by Logistics -> Advanced to DELIVERED
    const verifyDelivRes = await post(`/api/orders/${dbOrder._id}/otp/delivery/verify`, {
      code: deliveryOtpCode,
      otp: deliveryOtpCode,
    }, logisticsToken);
    assert(verifyDelivRes.status === 200, "Delivery OTP verified by Logistics -> Advanced to DELIVERED");

    // Logistics Completes Order
    const completeRes = await post(`/api/orders/${dbOrder._id}/transition`, { targetStatus: "COMPLETED" }, logisticsToken);
    assert(completeRes.status === 200, "Order transition to COMPLETED finalized");

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Verify Final MongoDB Consistent State
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n[7] Verifying final MongoDB state across collections...");
    const finalOrder = await Order.findById(dbOrder._id);
    const finalShipment = await Shipment.findById(dbShipment._id);
    const finalPayment = await Payment.findOne({ orderId: dbOrder._id });
    const finalProduce = await Produce.findById(produceId);

    assert(finalOrder.deliveryStatus === "COMPLETED", "Final Order deliveryStatus is COMPLETED");
    assert(finalShipment.deliveryStatus === "COMPLETED" || finalShipment.deliveryStatus === "DELIVERED" || finalShipment.status === "completed" || finalShipment.status === "delivered", "Final Shipment deliveryStatus updated in MongoDB");
    assert(finalPayment.status === "PAID", "Final Payment status is PAID");
    assert(finalProduce.quantity === 75, "Produce quantity persists at exact 75 kg");

    // ─────────────────────────────────────────────────────────────────────────
    // 8. Cross-Role Visibility Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n[8] Verifying cross-role visibility across all dashboards...");
    const farmerOrders = await get("/api/orders/farmer", farmerToken);
    const wholesalerOrders = await get("/api/orders/buyer", wholesalerToken);
    const logisticsShipments = await get("/api/logistics/shipments", logisticsToken);

    assert(farmerOrders.data?.orders?.some((o) => o.orderNumber === orderNumber), "Farmer dashboard loads completed order");
    assert(wholesalerOrders.data?.orders?.some((o) => o.orderNumber === orderNumber), "Wholesaler dashboard loads completed order");
    assert(logisticsShipments.data?.shipments?.some((s) => s.orderNumber === orderNumber || String(s.orderId) === String(dbOrder._id)), "Logistics dashboard loads completed shipment");

    // ─────────────────────────────────────────────────────────────────────────
    // 9. Security & Authorization Boundary Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n[9] Verifying security and role authorization protection...");
    const unauthOrderAccess = await get(`/api/orders/${dbOrder._id}/tracking`, unauthorizedToken);
    assert(unauthOrderAccess.status === 403 || unauthOrderAccess.status === 404, "Unauthorized third party rejected from private order tracking");

    const unauthStatusTransition = await post(`/api/orders/${dbOrder._id}/transition`, { targetStatus: "CONFIRMED" }, unauthorizedToken);
    assert(unauthStatusTransition.status === 403 || unauthStatusTransition.status === 400, "Unauthorized third party rejected from modifying order state");

    console.log("\n===============================================================================");
    console.log(`TOTAL CHECKS PASSED: ${passedSteps}, FAILED: ${failedSteps}`);
    console.log("===============================================================================");
  } catch (err) {
    console.error("FATAL INTEGRATION TEST FAILURE:", err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

runFinalIntegrationTest();
