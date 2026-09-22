import mongoose from "mongoose";
import { MONGODB_URI } from "../src/config/env.js";
import User from "../src/models/User.js";
import Produce from "../src/models/Produce.js";
import Listing from "../src/models/Listing.js";
import Order from "../src/models/Order.js";
import Shipment from "../src/models/Shipment.js";

const BASE_URL = "http://127.0.0.1:3000";
const MONGO_URI = MONGODB_URI || "mongodb://127.0.0.1:27017/kishanrahat";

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

async function runTests() {
  console.log("==================================================================");
  console.log("PHASE 10 TEST SUITE: REAL PICKUP OTP VERIFICATION");
  console.log("==================================================================\n");

  const results = [];
  function assert(name, condition, details = "") {
    if (condition) {
      console.log(`✅ [PASS] ${name} ${details ? `(${details})` : ""}`);
      results.push({ name, pass: true, details });
    } else {
      console.error(`❌ [FAIL] ${name} ${details ? `— ${details}` : ""}`);
      results.push({ name, pass: false, details });
    }
  }

  try {
    // 0. Connect directly to MongoDB
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB database:", mongoose.connection.name);

    // 1. Create Users
    console.log("Step 1: Setting up participants (Farmer, Buyer, Logistics, Unauthorized)...");
    const rand8_1 = String(Math.floor(10000000 + Math.random() * 90000000));
    const rand8_2 = String(Math.floor(10000000 + Math.random() * 90000000));
    const rand8_3 = String(Math.floor(10000000 + Math.random() * 90000000));
    const rand8_4 = String(Math.floor(10000000 + Math.random() * 90000000));

    const farmerMobile = `98${rand8_1}`;
    const buyerMobile = `98${rand8_2}`;
    const logisticsMobile = `98${rand8_3}`;
    const unauthMobile = `98${rand8_4}`;

    const regFarmer = await post("/api/auth/register", {
      mobile: farmerMobile,
      password: "Password@123",
      role: "farmer",
      name: `Farmer Ramesh`,
      location: "Pune, Maharashtra",
    });
    const logFarmer = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    const farmerToken = logFarmer.data?.token || regFarmer.data?.token;
    const farmerUser = logFarmer.data?.user || regFarmer.data?.user;
    const farmerId = String(farmerUser?.id || farmerUser?._id);

    const regBuyer = await post("/api/auth/register", {
      mobile: buyerMobile,
      password: "Password@123",
      role: "wholesaler",
      name: `Buyer Reliance`,
      businessName: "Reliance Retail Ltd",
      location: "Mumbai, Maharashtra",
    });
    const logBuyer = await post("/api/auth/login", { mobile: buyerMobile, password: "Password@123", role: "wholesaler" });
    const buyerToken = logBuyer.data?.token || regBuyer.data?.token;
    const buyerUser = logBuyer.data?.user || regBuyer.data?.user;
    const buyerId = String(buyerUser?.id || buyerUser?._id);

    const regLogistics = await post("/api/auth/register", {
      mobile: logisticsMobile,
      password: "Password@123",
      role: "logistics",
      name: `Speedy Logistics`,
      vehicleNumber: "MH-12-AB-9876",
      vehicleType: "truck",
      location: "Pune, Maharashtra",
    });
    const logLogistics = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
    const logisticsToken = logLogistics.data?.token || regLogistics.data?.token;
    const logisticsUser = logLogistics.data?.user || regLogistics.data?.user;
    const logisticsId = String(logisticsUser?.id || logisticsUser?._id);

    const regUnauth = await post("/api/auth/register", {
      mobile: unauthMobile,
      password: "Password@123",
      role: "wholesaler",
      name: `Unrelated User`,
      businessName: "Unrelated Agro",
      location: "Nagpur, Maharashtra",
    });
    const logUnauth = await post("/api/auth/login", { mobile: unauthMobile, password: "Password@123", role: "wholesaler" });
    const unauthToken = logUnauth.data?.token || regUnauth.data?.token;

    assert("1. Participants created & authenticated", !!farmerToken && !!buyerToken && !!logisticsToken && !!unauthToken, `Farmer: ${farmerId}, Buyer: ${buyerId}, Logistics: ${logisticsId}`);

    // 2. Farmer creates produce listing
    const prodRes = await post(
      "/api/farmer/produce",
      {
        cropName: "Organic Tomatoes",
        variety: "Hybrid Red",
        quantity: 1000,
        unit: "kg",
        expectedPrice: 25,
        availability: "Ready to Sell",
      },
      farmerToken
    );
    const produceDoc = prodRes.data?.produce;
    const produceId = String(produceDoc?._id || produceDoc?.id);
    const dbListing = await Listing.findOne({ produceId });
    const listingId = dbListing ? String(dbListing._id) : undefined;
    assert("2. Farmer created produce listing", prodRes.status === 201 && !!produceId, `Produce ID: ${produceId}`);

    // 3. Buyer places order
    const orderRes = await post(
      "/api/orders",
      {
        sellerId: farmerId,
        buyerRole: "wholesaler",
        items: [
          {
            produceId,
            listingId,
            cropName: "Organic Tomatoes",
            quantity: 500,
            unitPrice: 25,
            unit: "kg",
          },
        ],
        pickupAddress: "Village Khed, Pune",
        deliveryAddress: "Market Yard Gate 2, Pune",
      },
      buyerToken
    );
    const createdOrder = orderRes.data?.order;
    const orderMongoId = String(createdOrder?._id || createdOrder?.id);
    const orderNumber = createdOrder?.orderNumber;
    assert("3. Order placed by Bulk Buyer", orderRes.status === 201 && !!orderMongoId, `Order Number: ${orderNumber}, ID: ${orderMongoId}`);

    const dbShipmentInit = await Shipment.findOne({ orderId: new mongoose.Types.ObjectId(orderMongoId) });
    const targetShipmentId = dbShipmentInit ? String(dbShipmentInit._id) : orderMongoId;

    // 4. Logistics confirms booking
    const confirmRes = await post(`/api/logistics/shipments/${targetShipmentId}/confirm`, { note: "Confirmed for pickup" }, logisticsToken);
    assert("4. Logistics confirmed booking", confirmRes.status === 200 && confirmRes.data?.success === true, `Status: ${confirmRes.data?.deliveryStatus}`);

    // 5. Logistics assigns driver & vehicle -> ASSIGNED
    const assignRes = await post(
      `/api/logistics/shipments/${targetShipmentId}/assign`,
      {
        driverName: "Suresh Kumar",
        driverPhone: "9876543210",
        vehicleNumber: "MH-12-AB-9876",
        vehicleType: "Tata 407",
      },
      logisticsToken
    );
    assert("5. Logistics assigned delivery driver", assignRes.status === 200 && assignRes.data?.success === true, `Status: ${assignRes.data?.deliveryStatus}`);

    // 6. Schedule pickup -> PICKUP_SCHEDULED
    const scheduleRes = await post(
      `/api/logistics/shipments/${targetShipmentId}/schedule-pickup`,
      {
        date: "2026-09-25",
        timeSlot: "09:00 AM - 12:00 PM",
        note: "Early morning farm pickup",
      },
      logisticsToken
    );
    assert("6. Pickup scheduled -> PICKUP_SCHEDULED", scheduleRes.status === 200 && scheduleRes.data?.deliveryStatus === "PICKUP_SCHEDULED", `Status: ${scheduleRes.data?.deliveryStatus}`);

    // -------------------------------------------------------------
    // TEST: OTP GENERATION
    // -------------------------------------------------------------
    console.log("\n--- Testing Pickup OTP Generation ---");
    const genOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/generate`, {}, farmerToken);
    const correctOtp = genOtpRes.data?.otpCode;
    assert("7. Pickup OTP generated successfully", genOtpRes.status === 200 && genOtpRes.data?.success === true && !!correctOtp && correctOtp.length === 6, `OTP: ${correctOtp}`);

    // -------------------------------------------------------------
    // TEST: WRONG ORDER / BOOKING
    // -------------------------------------------------------------
    console.log("\n--- Testing Wrong Order / Booking ---");
    const wrongOrderRes = await post(`/api/orders/650000000000000000000000/otp/pickup/verify`, { otp: correctOtp }, logisticsToken);
    assert("8. Wrong order rejected (404)", wrongOrderRes.status === 404);

    // -------------------------------------------------------------
    // TEST: AUTHORIZATION / UNRELATED USER
    // -------------------------------------------------------------
    console.log("\n--- Testing Authorization Protection ---");
    const unauthVerifyRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: correctOtp }, unauthToken);
    assert("9. Unauthorized participant blocked (403)", unauthVerifyRes.status === 403);

    // -------------------------------------------------------------
    // TEST: WRONG OTP & ATTEMPT LIMIT & STATUS UNCHANGED
    // -------------------------------------------------------------
    console.log("\n--- Testing Wrong OTP and Attempt Limit ---");
    const wrongOtpRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: "000000", code: "000000" }, logisticsToken);
    assert("10. Wrong OTP rejected (400)", wrongOtpRes.status === 400 && wrongOtpRes.data?.error === "invalid_otp", `Remaining: ${wrongOtpRes.data?.attemptsRemaining}`);

    // Verify status has NOT changed
    const checkStatusRes1 = await get(`/api/orders/${orderMongoId}`, buyerToken);
    const currentDelivStatus1 = checkStatusRes1.data?.order?.deliveryStatus || checkStatusRes1.data?.deliveryStatus;
    assert("11. Status remains PICKUP_SCHEDULED after wrong OTP", currentDelivStatus1 === "PICKUP_SCHEDULED", `Status: ${currentDelivStatus1}`);

    // Exhaust attempts (already did 1 wrong attempt, do 4 more)
    for (let i = 0; i < 4; i++) {
      await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: "111111", code: "111111" }, logisticsToken);
    }

    // Now attempt limit should be exceeded
    const exceededRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: correctOtp, code: correctOtp }, logisticsToken);
    assert("12. Exceeded max attempt limit rejected (400)", exceededRes.status === 400 && exceededRes.data?.error === "max_attempts_exceeded");

    // -------------------------------------------------------------
    // TEST: EXPIRED OTP
    // -------------------------------------------------------------
    console.log("\n--- Testing Expired OTP ---");
    const genOtpRes2 = await post(`/api/orders/${orderMongoId}/otp/pickup/generate`, {}, farmerToken);
    const freshOtp = genOtpRes2.data?.otpCode;
    assert("13. Fresh OTP generated for expiration test", genOtpRes2.status === 200 && !!freshOtp, `New OTP: ${freshOtp}`);

    // Manually expire the OTP in MongoDB
    await Order.updateOne(
      { _id: new mongoose.Types.ObjectId(orderMongoId) },
      { $set: { "pickupOtp.expiresAt": new Date(Date.now() - 60000) } }
    );

    const expiredRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: freshOtp, code: freshOtp }, logisticsToken);
    assert("14. Expired OTP rejected (400)", expiredRes.status === 400 && expiredRes.data?.error === "otp_expired");

    // -------------------------------------------------------------
    // TEST: CORRECT OTP -> REAL VERIFICATION (PICKUP_SCHEDULED -> PICKUP_VERIFIED)
    // -------------------------------------------------------------
    console.log("\n--- Testing Real Correct OTP Verification ---");
    const genOtpRes3 = await post(`/api/orders/${orderMongoId}/otp/pickup/generate`, {}, farmerToken);
    const validOtp = genOtpRes3.data?.otpCode;
    assert("15. Final valid OTP generated", genOtpRes3.status === 200 && !!validOtp, `Valid OTP: ${validOtp}`);

    const verifySuccessRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: validOtp, code: validOtp }, logisticsToken);
    assert(
      "16. Correct OTP verified successfully -> PICKUP_VERIFIED",
      verifySuccessRes.status === 200 &&
        verifySuccessRes.data?.success === true &&
        verifySuccessRes.data?.deliveryStatus === "PICKUP_VERIFIED" &&
        verifySuccessRes.data?.pickupOtp?.status === "verified",
      JSON.stringify(verifySuccessRes.data)
    );

    // -------------------------------------------------------------
    // TEST: PREVENT RE-VERIFICATION
    // -------------------------------------------------------------
    console.log("\n--- Testing Prevent Re-verification ---");
    const reVerifyRes = await post(`/api/orders/${orderMongoId}/otp/pickup/verify`, { otp: validOtp, code: validOtp }, logisticsToken);
    assert("17. Re-verification rejected (400 already_verified)", reVerifyRes.status === 400 && reVerifyRes.data?.error === "already_verified");

    // -------------------------------------------------------------
    // TEST: MONGODB PERSISTENCE
    // -------------------------------------------------------------
    console.log("\n--- Testing MongoDB Direct Persistence ---");
    const dbOrder = await Order.findById(orderMongoId).lean();
    const dbShipment = await Shipment.findOne({ orderId: new mongoose.Types.ObjectId(orderMongoId) }).lean();

    assert(
      "18. MongoDB Order persistence: deliveryStatus=PICKUP_VERIFIED & pickupOtp.status=verified",
      dbOrder &&
        dbOrder.deliveryStatus === "PICKUP_VERIFIED" &&
        dbOrder.pickupOtp?.status === "verified" &&
        dbOrder.pickupOtp?.verified === true &&
        !!dbOrder.pickupOtp?.verifiedAt &&
        dbOrder.pickedUp === true,
      `Order deliveryStatus: ${dbOrder?.deliveryStatus}, verifiedAt: ${dbOrder?.pickupOtp?.verifiedAt}`
    );

    assert(
      "19. MongoDB Shipment persistence: deliveryStatus=PICKUP_VERIFIED & pickupOtpVerified=true",
      dbShipment &&
        dbShipment.deliveryStatus === "PICKUP_VERIFIED" &&
        dbShipment.pickupOtpVerified === true &&
        dbShipment.pickedUp === true &&
        !!dbShipment.pickedUpAt,
      `Shipment deliveryStatus: ${dbShipment?.deliveryStatus}, pickupOtpVerified: ${dbShipment?.pickupOtpVerified}`
    );

    // -------------------------------------------------------------
    // TEST: REFRESH / RE-LOGIN PERSISTENCE
    // -------------------------------------------------------------
    console.log("\n--- Testing Refresh & Re-login Persistence ---");
    const farmerReLogin = await post("/api/auth/login", { mobile: farmerMobile, password: "Password@123", role: "farmer" });
    const farmerOrderRes = await get(`/api/orders/${orderMongoId}`, farmerReLogin.data?.token);
    const farmerDelivStatus = farmerOrderRes.data?.order?.deliveryStatus || farmerOrderRes.data?.deliveryStatus;

    const buyerReLogin = await post("/api/auth/login", { mobile: buyerMobile, password: "Password@123", role: "wholesaler" });
    const buyerOrderRes = await get(`/api/orders/${orderMongoId}`, buyerReLogin.data?.token);
    const buyerDelivStatus = buyerOrderRes.data?.order?.deliveryStatus || buyerOrderRes.data?.deliveryStatus;

    const logisticsReLogin = await post("/api/auth/login", { mobile: logisticsMobile, password: "Password@123", role: "logistics" });
    const logisticsShipmentRes = await get(`/api/logistics/shipments/${dbShipment._id}`, logisticsReLogin.data?.token);
    const logisticsDelivStatus = logisticsShipmentRes.data?.shipment?.deliveryStatus;

    assert(
      "20. Refresh + Re-login persistence across Farmer, Buyer, Logistics",
      farmerDelivStatus === "PICKUP_VERIFIED" &&
        buyerDelivStatus === "PICKUP_VERIFIED" &&
        logisticsDelivStatus === "PICKUP_VERIFIED",
      `Farmer: ${farmerDelivStatus}, Buyer: ${buyerDelivStatus}, Logistics: ${logisticsDelivStatus}`
    );

    // -------------------------------------------------------------
    // SUMMARY
    // -------------------------------------------------------------
    console.log("\n==================================================================");
    console.log("PHASE 10 TEST RESULTS SUMMARY");
    console.log("==================================================================");
    const passedCount = results.filter(r => r.pass).length;
    const totalCount = results.length;
    console.log(`Passed: ${passedCount} / ${totalCount}`);

    if (passedCount === totalCount) {
      console.log("\n>>> PHASE 10 STATUS: PASS <<<");
    } else {
      console.log("\n>>> PHASE 10 STATUS: FAIL <<<");
    }
  } catch (err) {
    console.error("Test execution error:", err);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

runTests();
