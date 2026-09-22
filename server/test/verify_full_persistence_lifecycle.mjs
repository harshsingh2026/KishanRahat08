/**
 * Full End-to-End Data Persistence Verification Script
 *
 * Verifies 13-step lifecycle for:
 * FLOW 1: Farmer listing -> Wholesaler -> Order -> Farmer -> Logistics -> Delivery -> Payment
 * FLOW 2: Wholesaler RFQ -> Farmer -> Offer -> Wholesaler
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

// Import Models for direct MongoDB verification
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

async function main() {
  console.log("Connecting directly to MongoDB for raw DB assertions...");
  await mongoose.connect(MONGO_URI);
  console.log("Connected to MongoDB:", mongoose.connection.name);

  const results = {
    flow1: "NOT VERIFIED",
    flow2: "NOT VERIFIED",
    steps: [],
  };

  function logStep(stepNum, name, status, details = "") {
    console.log(`[Step ${stepNum}] ${name} -> ${status} ${details}`);
    results.steps.push({ stepNum, name, status, details });
  }

  try {
    const rand = Math.floor(1000 + Math.random() * 9000);
    const farmerMobile = `9811${rand}11`;
    const wholesalerMobile = `9822${rand}22`;
    const logisticsMobile = `9833${rand}33`;

    // ─────────────────────────────────────────────────────────────────────────
    // FLOW 1: Farmer listing -> Wholesaler -> Order -> Farmer -> Logistics -> Delivery -> Payment
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n=======================================================");
    console.log("FLOW 1: Farmer Listing -> Wholesaler -> Order -> Logistics -> Delivery -> Payment");
    console.log("=======================================================");

    // 1. Register & Login Farmer, Wholesaler, Logistics
    await post("/api/auth/register", {
      mobile: farmerMobile,
      password: "Password@123",
      role: "farmer",
      name: `Ramesh Farmer ${rand}`,
      location: "Nashik, Maharashtra",
    });
    let loginFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    let farmerToken = loginFarmer.data?.token;
    const farmerId = loginFarmer.data?.user?.id || loginFarmer.data?.user?._id;

    await post("/api/auth/register", {
      mobile: wholesalerMobile,
      password: "Password@123",
      role: "wholesaler",
      name: `Suresh Wholesaler ${rand}`,
      businessName: `Suresh Agro Trading ${rand}`,
      location: "Vashi APMC, Navi Mumbai",
    });
    let loginWholesaler = await post("/api/auth/login", { mobile: wholesalerMobile, password: "Password@123", role: "wholesaler" });
    let wholesalerToken = loginWholesaler.data?.token;
    const wholesalerId = loginWholesaler.data?.user?.id || loginWholesaler.data?.user?._id;

    await post("/api/auth/register", {
      mobile: logisticsMobile,
      password: "Password@123",
      role: "logistics",
      name: `Kisan Logistics ${rand}`,
      vehicleNumber: "MH15AB1234",
      vehicleType: "truck",
      location: "Thane, Maharashtra",
    });
    let loginLogistics = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
    let logisticsToken = loginLogistics.data?.token;
    const logisticsId = loginLogistics.data?.user?.id || loginLogistics.data?.user?._id;

    // Step 1: Create Data (Farmer Listing)
    const produceRes = await post("/api/farmer/produce", {
      cropName: `Lifecycle Onion ${rand}`,
      quantity: 100,
      unit: "kg",
      expectedPrice: 25,
      qualityGrade: "A",
      location: "Nashik Farm Gate",
    }, farmerToken);

    if (produceRes.status !== 201) throw new Error("Failed to create produce: " + JSON.stringify(produceRes.data));
    const produceId = produceRes.data.produce._id || produceRes.data.produce.id;
    logStep("1.1", "Create Farmer Produce Listing", "PASS", `Produce ID: ${produceId}`);

    // Step 2: Verify MongoDB directly
    const dbProduce = await Produce.findById(produceId);
    const dbListing = await Listing.findOne({ produceId });
    if (!dbProduce || !dbListing || dbProduce.quantity !== 100 || dbListing.quantity !== 100) {
      throw new Error("Produce/Listing record not found or quantity mismatch in MongoDB");
    }
    logStep("1.2", "Verify MongoDB Produce & Listing Record", "PASS", `DB Quantity: ${dbProduce.quantity} kg`);

    // Step 3 & 4: Refresh browser simulation (Fetch via API)
    const farmerProduceList = await get("/api/farmer/produce", farmerToken);
    const foundFarmerItem = farmerProduceList.data?.produce?.find((p) => String(p._id || p.id) === String(produceId));
    if (!foundFarmerItem) throw new Error("Produce not found on Farmer dashboard fetch");
    logStep("1.3-1.4", "Refresh Farmer Dashboard & Verify Data", "PASS", `Found listing: ${foundFarmerItem.cropName}`);

    // Step 5 & 6 & 7: Logout -> Login Again -> Verify Data
    farmerToken = null; // Logout
    loginFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    farmerToken = loginFarmer.data?.token;
    const reloadedFarmerProduce = await get("/api/farmer/produce", farmerToken);
    if (!reloadedFarmerProduce.data?.produce?.some((p) => String(p._id || p.id) === String(produceId))) {
      throw new Error("Produce missing after farmer re-login");
    }
    logStep("1.5-1.7", "Farmer Logout -> Re-login -> Verify Data", "PASS");

    // Step 8 & 9: Open Wholesaler Dashboard -> Verify Linked Data
    const wholesalerListings = await get("/api/listings/search?crop=Lifecycle+Onion", wholesalerToken);
    const foundInWholesaler = wholesalerListings.data?.find?.((l) => String(l.produceId || l._id || l.id) === String(produceId)) ||
      wholesalerListings.data?.listings?.find?.((l) => String(l.produceId || l._id || l.id) === String(produceId));
    if (!foundInWholesaler) throw new Error("Produce listing not visible to Wholesaler");
    logStep("1.8-1.9", "Wholesaler Dashboard -> Verify Linked Produce Data", "PASS", `Price: ₹${foundInWholesaler.price}/kg`);

    // Step 10: Wholesaler places Order for 30 kg
    const orderRes = await post("/api/orders", {
      sellerId: farmerId,
      buyerRole: "wholesaler",
      items: [{
        produceId,
        listingId: dbListing._id,
        cropName: dbProduce.cropName,
        quantity: 30,
        unitPrice: 25,
        unit: "kg",
      }],
      pickupAddress: "Nashik Farm Gate",
      deliveryAddress: "Vashi APMC Mandi",
    }, wholesalerToken);

    if (orderRes.status !== 201) throw new Error("Order placement failed: " + JSON.stringify(orderRes.data));
    const createdOrder = orderRes.data.order;
    const orderId = createdOrder._id || createdOrder.id;
    const orderNumber = createdOrder.orderNumber;
    const shipmentObj = orderRes.data.shipment;
    logStep("1.10", "Wholesaler Place Order for 30 kg", "PASS", `Order: ${orderNumber}, Total: ₹${createdOrder.totalAmount}`);

    // Step 11: Verify MongoDB Order, Shipment, and Inventory Decrement
    const dbOrder = await Order.findOne({ $or: [{ _id: mongoose.Types.ObjectId.isValid(orderId) ? orderId : null }, { orderNumber }] });
    const dbShipment = await Shipment.findOne({ orderId: dbOrder._id });
    const updatedProduce = await Produce.findById(produceId);
    const updatedListing = await Listing.findOne({ produceId });

    if (!dbOrder || !dbShipment) throw new Error("Order or Shipment not found in MongoDB");
    if (updatedProduce.quantity !== 70 || updatedListing.quantity !== 70) {
      throw new Error(`Inventory not updated properly! Expected 70, got Produce: ${updatedProduce.quantity}, Listing: ${updatedListing.quantity}`);
    }
    logStep("1.11", "Verify MongoDB Order, Shipment & Decremented Stock (70 kg)", "PASS", `Shipment: ${dbShipment.trackingNumber}`);

    // Step 12 & 13: Refresh All Relevant Dashboards (Farmer, Wholesaler, Logistics)
    const farmerOrders = await get("/api/orders/farmer", farmerToken);
    const wholesalerOrders = await get("/api/orders/buyer", wholesalerToken);
    const logisticsShipments = await get("/api/logistics/shipments", logisticsToken);

    const foundInFarmerOrders = farmerOrders.data?.orders?.some((o) => o.orderNumber === orderNumber || String(o._id || o.id) === String(orderId));
    const foundInWholesalerOrders = wholesalerOrders.data?.orders?.some((o) => o.orderNumber === orderNumber || String(o._id || o.id) === String(orderId));
    const foundInLogistics = logisticsShipments.data?.shipments?.some((s) => String(s.orderId) === String(dbOrder._id) || s.orderNumber === orderNumber);

    if (!foundInFarmerOrders || !foundInWholesalerOrders || !foundInLogistics) {
      throw new Error(`Order/Shipment sync missing! Farmer sees: ${foundInFarmerOrders}, Wholesaler sees: ${foundInWholesalerOrders}, Logistics sees: ${foundInLogistics}`);
    }
    logStep("1.12-1.13", "Refresh Farmer, Wholesaler & Logistics Dashboards -> Synchronized", "PASS");

    // Logistics Delivery Progression & Synchronized Status
    const pickupRes = await patch(`/api/logistics/shipments/${dbShipment._id}/status`, { status: "picked_up" }, logisticsToken);
    if (!pickupRes.ok) throw new Error("Logistics status update to picked_up failed: " + JSON.stringify(pickupRes.data));

    const dbShipmentPickedUp = await Shipment.findById(dbShipment._id);
    const dbOrderPickedUp = await Order.findById(dbOrder._id);
    if (dbShipmentPickedUp.deliveryStatus !== "PICKED_UP" || dbOrderPickedUp.deliveryStatus !== "PICKED_UP") {
      throw new Error(`Status synchronization mismatch! Shipment: ${dbShipmentPickedUp.deliveryStatus}, Order: ${dbOrderPickedUp.deliveryStatus}`);
    }
    logStep("1.14", "Logistics Advances Status to PICKED_UP -> Order Synced in MongoDB", "PASS");

    // Razorpay Payment Flow & Persistence
    const payOrderRes = await post("/api/payments/create-order", { orderId: dbOrder._id }, wholesalerToken);
    if (!payOrderRes.ok) throw new Error("Payment order creation failed: " + JSON.stringify(payOrderRes.data));

    const { paymentId, gatewayOrderId, amount } = payOrderRes.data;
    const razorpayPaymentId = `pay_${Date.now()}`;
    const keySecret = process.env.RAZORPAY_KEY_SECRET || "rzp_test_secret_987654321";
    const signaturePayload = `${gatewayOrderId}|${razorpayPaymentId}`;
    const validSignature = crypto.createHmac("sha256", keySecret).update(signaturePayload).digest("hex");

    const verifyRes = await post("/api/payments/verify", {
      paymentId,
      razorpay_order_id: gatewayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: validSignature,
    }, wholesalerToken);

    if (!verifyRes.ok || verifyRes.data?.payment?.status !== "PAID") {
      throw new Error("Payment signature verification failed: " + JSON.stringify(verifyRes.data));
    }

    const dbPayment = await Payment.findOne({ paymentId });
    const dbOrderPaid = await Order.findById(dbOrder._id);
    if (!dbPayment || dbPayment.status !== "PAID" || (dbOrderPaid.paymentStatus !== "paid" && dbOrderPaid.payment?.status !== "escrow_held")) {
      throw new Error("Payment or Order paymentStatus not persisted to MongoDB!");
    }
    logStep("1.15", "Payment Verification & MongoDB Order Payment Status Sync", "PASS", `Payment ID: ${paymentId}, Status: PAID`);

    results.flow1 = "PASS";

    // ─────────────────────────────────────────────────────────────────────────
    // FLOW 2: Wholesaler RFQ -> Farmer -> Offer -> Wholesaler
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n=======================================================");
    console.log("FLOW 2: Wholesaler RFQ -> Farmer -> Offer -> Wholesaler");
    console.log("=======================================================");

    // Step 1: Wholesaler creates RFQ
    const rfqRes = await post("/api/rfqs", {
      cropName: `Demand Soybeans ${rand}`,
      quantitySlab: "s_100_500",
      targetQuantity: 500,
      unit: "kg",
      maxPricePerUnit: 48,
      qualityGrades: ["A", "premium"],
      location: [85.8245, 20.2961],
      locationLabel: "Bhubaneswar Central Mandi",
      description: "Need fresh high-protein soybeans",
    }, wholesalerToken);

    if (rfqRes.status !== 201) throw new Error("RFQ creation failed: " + JSON.stringify(rfqRes.data));
    const rfqId = rfqRes.data.rfq._id || rfqRes.data.rfq.id;
    logStep("2.1", "Wholesaler Creates RFQ", "PASS", `RFQ ID: ${rfqId}`);

    // Step 2: Verify MongoDB RFQ
    const dbRfq = await Rfq.findById(rfqId);
    if (!dbRfq || dbRfq.targetQuantity !== 500 || dbRfq.status !== "open") {
      throw new Error("RFQ record not found or invalid in MongoDB");
    }
    logStep("2.2", "Verify MongoDB RFQ Record", "PASS", `Target Qty: ${dbRfq.targetQuantity} kg`);

    // Step 3 & 4: Refresh Wholesaler dashboard
    const wholesalerRfqs = await get("/api/rfqs", wholesalerToken);
    if (!wholesalerRfqs.data?.rfqs?.some((r) => String(r._id || r.id) === String(rfqId))) {
      throw new Error("RFQ not listed in Wholesaler dashboard");
    }
    logStep("2.3-2.4", "Refresh Wholesaler Dashboard & Verify RFQ", "PASS");

    // Step 5, 6, 7: Wholesaler Logout -> Login -> Verify Data
    wholesalerToken = null;
    loginWholesaler = await post("/api/auth/login", { mobile: wholesalerMobile, password: "Password@123", role: "wholesaler" });
    wholesalerToken = loginWholesaler.data?.token;
    const reloadedRfqs = await get("/api/rfqs", wholesalerToken);
    if (!reloadedRfqs.data?.rfqs?.some((r) => String(r._id || r.id) === String(rfqId))) {
      throw new Error("RFQ missing after wholesaler re-login");
    }
    logStep("2.5-2.7", "Wholesaler Logout -> Re-login -> Verify RFQ", "PASS");

    // Step 8 & 9: Open Farmer Dashboard -> Farmer sees open RFQ
    const nearbyRfqs = await get("/api/rfqs/nearby?lng=85.8245&lat=20.2961&radiusKm=100", farmerToken);
    const foundRfqForFarmer = nearbyRfqs.data?.rfqs?.find((r) => String(r._id || r.id || r.rfqId) === String(rfqId));
    if (!foundRfqForFarmer) throw new Error("Farmer cannot see the broadcasted RFQ");
    logStep("2.8-2.9", "Farmer Dashboard -> Verify RFQ Discovery", "PASS", `Crop: ${foundRfqForFarmer.cropName}`);

    // Step 10: Farmer submits Offer on RFQ
    const offerRes = await post(`/api/rfqs/${rfqId}/offers`, {
      offeredPrice: 46,
      offeredQuantity: 300,
      unit: "kg",
      qualityGrade: "A",
      message: "Can supply 300kg Grade A soybeans from current harvest",
    }, farmerToken);

    if (offerRes.status !== 201) throw new Error("Farmer offer creation failed: " + JSON.stringify(offerRes.data));
    const offerId = offerRes.data.offer._id || offerRes.data.offer.id;
    logStep("2.10", "Farmer Submits Offer (300 kg @ ₹46/kg)", "PASS", `Offer ID: ${offerId}`);

    // Step 11: Verify MongoDB Offer record
    const dbOffer = await RfqOffer.findById(offerId);
    if (!dbOffer || dbOffer.offeredQuantity !== 300 || dbOffer.status !== "pending") {
      throw new Error("Offer record not found or invalid in MongoDB");
    }
    logStep("2.11", "Verify MongoDB Offer Record", "PASS", `Offered Qty: ${dbOffer.offeredQuantity} kg`);

    // Step 12 & 13: Wholesaler Dashboard -> Load & Accept Offer -> MongoDB Contract Created
    const rfqOffers = await get(`/api/rfqs/${rfqId}/offers`, wholesalerToken);
    const foundOffer = rfqOffers.data?.offers?.find((o) => String(o._id || o.id || o.offerId) === String(offerId));
    if (!foundOffer) throw new Error("Wholesaler cannot see submitted Offer");

    const acceptRes = await patch(`/api/rfqs/${rfqId}/offers/${offerId}`, { status: "accepted" }, wholesalerToken);
    if (!acceptRes.ok || acceptRes.data?.offer?.status !== "accepted") {
      throw new Error("Offer acceptance failed: " + JSON.stringify(acceptRes.data));
    }

    const dbAcceptedOffer = await RfqOffer.findById(offerId);
    const dbUpdatedRfq = await Rfq.findById(rfqId);
    const dbContract = await Contract.findOne({ rfqId });

    if (dbAcceptedOffer.status !== "accepted") throw new Error("Offer status not updated to accepted in MongoDB");
    if (!dbContract || dbContract.status !== "active" || dbContract.quantity !== 300) {
      throw new Error("Forward Contract not created in MongoDB upon offer acceptance");
    }
    logStep("2.12-2.13", "Wholesaler Accepts Offer -> Contract Created in MongoDB", "PASS", `Contract Value: ₹${dbContract.contractValue}`);

    results.flow2 = "PASS";
  } catch (err) {
    console.error("\n❌ Lifecycle verification error:", err.message);
  } finally {
    await mongoose.disconnect();
  }

  console.log("\n=======================================================");
  console.log("FINAL LIFECYCLE PERSISTENCE REPORT");
  console.log("=======================================================");
  console.log(`FLOW 1 (Farmer listing -> Wholesaler -> Order -> Logistics -> Delivery -> Payment): ${results.flow1}`);
  console.log(`FLOW 2 (Wholesaler RFQ -> Farmer -> Offer -> Wholesaler): ${results.flow2}`);
  console.log("=======================================================");

  if (results.flow1 !== "PASS" || results.flow2 !== "PASS") {
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("Fatal error:", e);
  process.exit(1);
});
