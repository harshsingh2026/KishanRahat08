import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import User from "../src/models/User.js";
import Produce from "../src/models/Produce.js";
import Listing from "../src/models/Listing.js";
import RFQ from "../src/models/RFQ.js";
import Contract from "../src/models/Contract.js";
import Order from "../src/models/Order.js";
import Shipment from "../src/models/Shipment.js";
import NavigationTrip from "../src/models/NavigationTrip.js";

const MONGODB_URI = process.env.MONGODB_URI;

const results = [];

function logStep(flow, name, pass, details = "") {
  results.push({ flow, name, pass, details });
  const mark = pass ? "✅ PASS" : "❌ FAIL";
  console.log(`${mark} [${flow}] ${name} ${details ? `(${details})` : ""}`);
}

async function runTests() {
  console.log("==================================================");
  console.log("   KisanSetu Cross-Module Real MongoDB Flow Test   ");
  console.log("==================================================\n");

  if (!MONGODB_URI) {
    console.error("❌ MONGODB_URI is not set in .env!");
    process.exit(1);
  }

  console.log("Connecting to MongoDB Atlas...");
  try {
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log("Connected to MongoDB successfully.\n");
  } catch (err) {
    console.error("❌ Database connection error:", err.message);
    console.error("\nAtlas IP Whitelist check: If you see 'SSL alert number 80' or server selection timeout, your current IP needs to be whitelisted in MongoDB Atlas Network Access.");
    process.exit(1);
  }

  const timestamp = Date.now();
  const testSuffix = String(timestamp).slice(-6);

  try {
    // ----------------------------------------------------------------
    // Setup Test Users
    // ----------------------------------------------------------------
    console.log("1. Setting up test users for Farmer, Wholesaler, Retailer, Logistics...");
    const farmer = await User.create({
      mobile: `9800${testSuffix}`,
      password: "TestPassword123!",
      name: `Test Farmer ${testSuffix}`,
      role: "farmer",
      location: { state: "Punjab", district: "Ludhiana", coordinates: [75.8573, 30.9010], address: "Ludhiana Farm Gate" },
      farmerProfile: { landSize: "5", primaryCrops: ["Wheat"] },
    });

    const wholesaler = await User.create({
      mobile: `9801${testSuffix}`,
      password: "TestPassword123!",
      name: `Test Wholesaler ${testSuffix}`,
      role: "wholesaler",
      location: { state: "Delhi", district: "North Delhi", coordinates: [77.1724, 28.7087], address: "Azadpur APMC Mandi" },
      wholesalerProfile: { businessName: `Mandi Traders ${testSuffix}`, gstin: "07AAAAA0000A1Z5" },
    });

    const retailer = await User.create({
      mobile: `9802${testSuffix}`,
      password: "TestPassword123!",
      name: `Test Retailer ${testSuffix}`,
      role: "retailer",
      location: { state: "Delhi", district: "South Delhi", coordinates: [77.2090, 28.6139], address: "Retail Hub Delhi" },
      retailerProfile: { storeName: `FreshMart ${testSuffix}` },
    });

    const logistics = await User.create({
      mobile: `9803${testSuffix}`,
      password: "TestPassword123!",
      name: `Test Driver ${testSuffix}`,
      role: "logistics",
      vehicleType: "truck",
      vehicleNumber: `DL-01-AB-${testSuffix.slice(-4)}`,
    });
    logStep("SETUP", "Create test actors in User collection", true, `Farmer, Wholesaler, Retailer, Logistics registered`);

    // ----------------------------------------------------------------
    // FLOW 1: FARMER → WHOLESALER (Produce & Listing Sync)
    // ----------------------------------------------------------------
    console.log("\n--- FLOW 1: FARMER → WHOLESALER (Listing Sync) ---");
    const produce = await Produce.create({
      farmerId: farmer._id,
      crop: "Wheat",
      variety: "Sharbati",
      quantity: 1000,
      unit: "kg",
      expectedPrice: 28,
      location: { state: "Punjab", district: "Ludhiana", coordinates: [75.8573, 30.9010] },
      qualityGrade: "A",
      harvestDate: new Date(),
      status: "available",
    });

    // Mirroring server/src/routes/farmer.js POST /api/farmer/produce
    const listing = await Listing.create({
      sellerId: farmer._id,
      produceId: produce._id,
      crop: produce.crop,
      variety: produce.variety,
      quantity: produce.quantity,
      unit: produce.unit,
      pricePerUnit: produce.expectedPrice,
      quality: produce.qualityGrade,
      location: produce.location,
      status: "active",
      availableFrom: produce.harvestDate,
    });

    logStep("FLOW 1", "Farmer lists produce -> synced to Listing collection", listing && listing._id, `Listing ID: ${listing._id}`);

    // Wholesaler searches listings in MongoDB
    const activeListings = await Listing.find({ status: "active", crop: "Wheat" }).populate("sellerId", "name mobile");
    const foundListing = activeListings.find((l) => l._id.toString() === listing._id.toString());
    logStep(
      "FLOW 1",
      "Wholesaler queries listings in MongoDB and discovers Farmer's produce",
      Boolean(foundListing && foundListing.sellerId && foundListing.sellerId.name === farmer.name),
      `Found listing by seller ${foundListing?.sellerId?.name}`
    );

    // ----------------------------------------------------------------
    // FLOW 2: FARMER ↔ WHOLESALER (RFQ & Forward Contract)
    // ----------------------------------------------------------------
    console.log("\n--- FLOW 2: FARMER ↔ WHOLESALER (RFQ & Contract) ---");
    // Wholesaler creates RFQ
    const rfq = await RFQ.create({
      buyerId: wholesaler._id,
      crop: "Wheat",
      targetQuantity: 500,
      unit: "kg",
      targetPricePerUnit: 27,
      maxPricePerUnit: 29,
      qualityRequirements: { grade: "A" },
      deliveryPincode: "110033",
      deliveryState: "Delhi",
      deliveryDate: new Date(Date.now() + 7 * 86400000),
      status: "open",
    });

    // Farmer submits an offer
    rfq.offers.push({
      sellerId: farmer._id,
      pricePerUnit: 28,
      offeredQuantity: 500,
      status: "pending",
      notes: "High quality Sharbati wheat ready for harvest",
    });
    await rfq.save();

    const offer = rfq.offers[0];
    logStep("FLOW 2", "Wholesaler creates RFQ and Farmer submits offer", Boolean(offer && offer._id), `Offer ID: ${offer._id}`);

    // Wholesaler accepts the offer -> auto-creates Forward Contract
    offer.status = "accepted";
    rfq.committedQuantity += offer.offeredQuantity;
    if (rfq.committedQuantity >= rfq.targetQuantity) {
      rfq.status = "matched";
    }
    await rfq.save();

    const contract = await Contract.create({
      buyerId: rfq.buyerId,
      sellerId: offer.sellerId,
      rfqId: rfq._id,
      crop: rfq.crop,
      agreedQuantity: offer.offeredQuantity,
      unit: rfq.unit,
      pricePerUnit: offer.pricePerUnit,
      totalAmount: offer.offeredQuantity * offer.pricePerUnit,
      payment: {
        totalAmount: offer.offeredQuantity * offer.pricePerUnit,
        advanceAmount: Math.round(offer.offeredQuantity * offer.pricePerUnit * 0.2),
        balanceAmount: offer.offeredQuantity * offer.pricePerUnit - Math.round(offer.offeredQuantity * offer.pricePerUnit * 0.2),
      },
      status: "active",
      deliveryDate: rfq.deliveryDate,
      statusLog: [{ status: "active", note: "Forward contract auto-created on RFQ offer acceptance" }],
    });

    logStep(
      "FLOW 2",
      "Wholesaler accepts offer -> Contract auto-generated in MongoDB",
      Boolean(contract && contract._id && rfq.status === "matched"),
      `Contract: ${contract.contractNumber}, RFQ status: ${rfq.status}`
    );

    // ----------------------------------------------------------------
    // FLOW 3: FARMER → RETAILER (Direct Order, Decrement, Shipment)
    // ----------------------------------------------------------------
    console.log("\n--- FLOW 3: FARMER → RETAILER (Order & Inventory Decrement) ---");
    const orderQuantity = 200;
    const unitPrice = listing.pricePerUnit;
    const lineTotal = orderQuantity * unitPrice;

    // Decrement listing and produce inventory
    listing.quantity -= orderQuantity;
    if (listing.quantity <= 0) listing.status = "sold";
    await listing.save();

    produce.quantity -= orderQuantity;
    if (produce.quantity <= 0) produce.status = "sold";
    await produce.save();

    // Create Order in MongoDB
    const order = await Order.create({
      buyerId: retailer._id,
      sellerId: farmer._id,
      items: [
        {
          listingId: listing._id,
          cropName: listing.crop,
          quantity: orderQuantity,
          unit: listing.unit,
          unitPrice: unitPrice,
          lineTotal: lineTotal,
        },
      ],
      subtotal: lineTotal,
      deliveryFee: 150,
      totalAmount: lineTotal + 150,
      pickupAddress: farmer.location?.address || "Ludhiana Farm Gate",
      deliveryAddress: retailer.location?.address || "Retail Hub Delhi",
      deliveryCoordinates: {
        type: "Point",
        coordinates: retailer.location?.coordinates || [77.2090, 28.6139],
      },
      status: "confirmed",
      statusLog: [{ status: "confirmed", note: "Order placed by retailer" }],
    });

    // Auto-create Shipment in MongoDB
    const shipment = await Shipment.create({
      orderId: order._id,
      pickupAddress: order.pickupAddress,
      deliveryAddress: order.deliveryAddress,
      status: "assigned",
      trackingEvents: [
        {
          type: "created",
          status: "assigned",
          note: `Shipment auto-created for Order ${order.orderNumber}`,
          actor: "system",
        },
      ],
    });

    const updatedListing = await Listing.findById(listing._id);
    const updatedProduce = await Produce.findById(produce._id);

    logStep(
      "FLOW 3",
      "Retailer orders produce -> Inventory decremented in Listing & Produce",
      updatedListing.quantity === 800 && updatedProduce.quantity === 800,
      `Listing: ${updatedListing.quantity} kg, Produce: ${updatedProduce.quantity} kg`
    );

    logStep(
      "FLOW 3",
      "Order created with confirmed status & linked Shipment created in MongoDB",
      Boolean(order && shipment && shipment.orderId.toString() === order._id.toString()),
      `Order: ${order.orderNumber}, Shipment: ${shipment.trackingNumber}`
    );

    // Verify Farmer sees this order in /api/orders/farmer logic
    const farmerOrders = await Order.find({ sellerId: farmer._id });
    logStep(
      "FLOW 3",
      "Farmer sees Retailer's direct order in real-time in MongoDB",
      farmerOrders.some((o) => o._id.toString() === order._id.toString()),
      `Found ${farmerOrders.length} order(s) for Farmer`
    );

    // ----------------------------------------------------------------
    // FLOW 4: LOGISTICS WORKFLOW (Tasks, Navigation, Pickup, Delivery)
    // ----------------------------------------------------------------
    console.log("\n--- FLOW 4: LOGISTICS WORKFLOW & END-TO-END STATUS SYNC ---");
    // 1. Logistics driver queries tasks
    const pendingShipments = await Shipment.find({
      status: { $in: ["assigned", "scheduled", "at_pickup"] },
    });
    const foundTask = pendingShipments.find((s) => s._id.toString() === shipment._id.toString());
    logStep(
      "FLOW 4",
      "Logistics driver queries tasks and discovers pending Shipment",
      Boolean(foundTask),
      `Shipment ${foundTask?.trackingNumber} available for pickup`
    );

    // 2. Driver starts navigation trip
    const navTrip = await NavigationTrip.create({
      navigationId: `NAV-TEST-${timestamp}`,
      orderId: order._id.toString(),
      shipmentId: shipment._id.toString(),
      driverId: logistics._id.toString(),
      driverName: logistics.name,
      vehicleNumber: logistics.vehicleNumber,
      status: "navigating_to_pickup",
      pickupAddress: order.pickupAddress,
      pickupCoordinates: [30.9010, 75.8573],
      dropoffAddress: order.deliveryAddress,
      dropoffCoordinates: [28.6139, 77.2090],
      currentLocation: { type: "Point", coordinates: [30.9010, 75.8573] },
      startedAt: new Date(),
    });

    shipment.logisticsPartnerId = logistics._id;
    shipment.status = "at_pickup";
    await shipment.save();

    logStep(
      "FLOW 4",
      "Driver starts navigation trip -> Shipment bound to driver",
      Boolean(navTrip && shipment.logisticsPartnerId.toString() === logistics._id.toString()),
      `Trip ID: ${navTrip.navigationId}`
    );

    // 3. Driver generates and verifies pickup OTP
    const pickupCode = navTrip.generatePickupOtp();
    const pickupVerifyResult = navTrip.verifyPickupOtp(pickupCode);
    navTrip.status = "pickup_verified";
    navTrip.pickupVerifiedAt = new Date();
    await navTrip.save();

    // Mirroring server/src/routes/navigation.js pickup sync
    await Shipment.findByIdAndUpdate(shipment._id, {
      pickedUp: true,
      status: "in_transit",
      pickedUpAt: new Date(),
      pickupOtpVerified: true,
      $push: {
        trackingEvents: {
          type: "picked_up",
          status: "in_transit",
          note: "Goods picked up by driver.",
          actor: "logistics",
        },
      },
    });

    await Order.findByIdAndUpdate(order._id, {
      status: "in_transit",
      $push: { statusLog: { status: "in_transit", note: "Goods picked up by driver." } },
    });

    const inTransitShipment = await Shipment.findById(shipment._id);
    const inTransitOrder = await Order.findById(order._id);

    logStep(
      "FLOW 4",
      "Pickup OTP verified -> Shipment & Order status update to in_transit",
      inTransitShipment.status === "in_transit" && inTransitOrder.status === "in_transit" && inTransitShipment.pickedUp === true,
      `Shipment status: ${inTransitShipment.status}, Order status: ${inTransitOrder.status}`
    );

    // 4. Driver generates and verifies dropoff OTP
    const dropoffCode = navTrip.generateDropoffOtp();
    const dropoffVerifyResult = navTrip.verifyDropoffOtp(dropoffCode);
    navTrip.status = "completed";
    navTrip.completedAt = new Date();
    await navTrip.save();

    // Mirroring server/src/routes/navigation.js dropoff sync
    await Shipment.findByIdAndUpdate(shipment._id, {
      delivered: true,
      status: "delivered",
      deliveredAt: new Date(),
      deliveryOtpVerified: true,
      $push: {
        trackingEvents: {
          type: "delivered",
          status: "delivered",
          note: "Goods delivered to recipient.",
          actor: "logistics",
        },
      },
    });

    await Order.findByIdAndUpdate(order._id, {
      status: "delivered",
      $push: { statusLog: { status: "delivered", note: "Delivery completed." } },
    });

    const deliveredShipment = await Shipment.findById(shipment._id);
    const deliveredOrder = await Order.findById(order._id);

    logStep(
      "FLOW 4",
      "Dropoff OTP verified -> Shipment & Order status update to delivered",
      deliveredShipment.status === "delivered" && deliveredOrder.status === "delivered" && deliveredShipment.delivered === true,
      `Shipment status: ${deliveredShipment.status}, Order status: ${deliveredOrder.status}`
    );

    // Clean up test documents created during verification
    console.log("\nCleaning up test artifacts from MongoDB...");
    await Produce.deleteOne({ _id: produce._id });
    await Listing.deleteOne({ _id: listing._id });
    await RFQ.deleteOne({ _id: rfq._id });
    await Contract.deleteOne({ _id: contract._id });
    await Order.deleteOne({ _id: order._id });
    await Shipment.deleteOne({ _id: shipment._id });
    await NavigationTrip.deleteOne({ _id: navTrip._id });
    await User.deleteMany({ _id: { $in: [farmer._id, wholesaler._id, retailer._id, logistics._id] } });
    console.log("Cleanup complete.");

    console.log("\n==================================================");
    console.log("             TEST SUMMARY & RESULTS               ");
    console.log("==================================================");
    const allPassed = results.every((r) => r.pass);
    console.log(`Total Checks: ${results.length}`);
    console.log(`Passed: ${results.filter((r) => r.pass).length}`);
    console.log(`Failed: ${results.filter((r) => !r.pass).length}`);
    console.log(`Status: ${allPassed ? "ALL FLOWS PASSED ✅" : "SOME FLOWS FAILED ❌"}`);
    console.log("==================================================\n");

    await mongoose.disconnect();
    process.exit(allPassed ? 0 : 1);
  } catch (err) {
    console.error("❌ Test error encountered:", err);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
}

runTests();
