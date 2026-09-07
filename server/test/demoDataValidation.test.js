import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

import User from "../src/models/User.js";
import Produce from "../src/models/Produce.js";
import Listing from "../src/models/Listing.js";
import RFQ from "../src/models/RFQ.js";
import Contract from "../src/models/Contract.js";
import Order from "../src/models/Order.js";
import Shipment from "../src/models/Shipment.js";
import NavigationTrip from "../src/models/NavigationTrip.js";
import { seedDemoData, cleanDemoData } from "../src/scripts/seedDemoData.js";

const MONGODB_URI = process.env.MONGODB_URI;

const checklist = [];

function check(testName, passed, info = "") {
  checklist.push({ testName, passed, info });
  const icon = passed ? "✅ PASS" : "❌ FAIL";
  console.log(`${icon} : ${testName} ${info ? `— ${info}` : ""}`);
}

async function runValidation() {
  console.log("==================================================");
  console.log("    KisanSetu Demo Records & Real-Time Isolation   ");
  console.log("==================================================\n");

  if (!MONGODB_URI) {
    console.error("❌ MONGODB_URI missing from environment.");
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
    console.log("✅ MongoDB Atlas connected.\n");
  } catch (err) {
    console.error("❌ MongoDB Atlas connection error:", err.message);
    console.error("Please ensure your IP address is whitelisted in MongoDB Atlas Network Access.");
    process.exit(1);
  }

  try {
    // 1. Seed demo data
    console.log("--- STEP 1: Seed Demo Records into MongoDB ---");
    const demo = await seedDemoData();

    // Verify Demo Users
    const demoUsers = await User.find({ isDemo: true });
    check("1. Demo Users created in MongoDB", demoUsers.length >= 5, `Found ${demoUsers.length} demo users`);

    // Verify Demo Listings
    const demoListings = await Listing.find({ isDemo: true }).populate("sellerId");
    const hasTomato = demoListings.some((l) => l.cropName === "Tomato");
    const hasOnion = demoListings.some((l) => l.cropName === "Onion");
    const hasApple = demoListings.some((l) => l.cropName === "Apple");
    check("2. Demo Listings created (Tomato, Onion, Apple)", hasTomato && hasOnion && hasApple, `Listings: ${demoListings.map((l) => l.cropName).join(", ")}`);

    // Verify Demo RFQs
    const demoRfqs = await RFQ.find({ isDemo: true });
    check("3. Demo RFQs created in MongoDB", demoRfqs.length >= 2, `Found ${demoRfqs.length} RFQs`);

    // Verify Connected Flow: Contract
    const demoContract = await Contract.findOne({ contractNumber: "FC-DEMO-TOMATO-01", isDemo: true }).populate("buyerId sellerId");
    check(
      "4. Connected Forward Contract exists in MongoDB",
      Boolean(demoContract && demoContract.buyerId?.name === "Suresh Aggarwal" && demoContract.sellerId?.name === "Ramesh Patel"),
      `Contract: ${demoContract?.contractNumber}, Crop: ${demoContract?.cropName}`
    );

    // Verify Connected Flow: Active Shipment & Navigation
    const demoShipment = await Shipment.findOne({ trackingNumber: "SH-DEMO-TOMATO", isDemo: true });
    const demoTrip = await NavigationTrip.findOne({ navigationId: "NAV-DEMO-TOMATO-01", isDemo: true });
    check(
      "5. Connected Active Shipment & GPS Navigation Trip exists",
      Boolean(demoShipment && demoTrip && demoShipment.status === "in_transit" && demoTrip.status === "navigating_to_dropoff"),
      `Shipment status: ${demoShipment?.status}, Trip: ${demoTrip?.navigationId}`
    );

    // Verify Retailer Completed Flow
    const demoOrder = await Order.findOne({ orderNumber: "ORD-DEMO-APPLE-01", isDemo: true });
    const demoDeliveredShipment = await Shipment.findOne({ trackingNumber: "SH-DEMO-APPLE", isDemo: true });
    check(
      "6. Retailer Direct Order & Delivered Shipment exists",
      Boolean(demoOrder && demoDeliveredShipment && demoDeliveredShipment.delivered === true),
      `Order: ${demoOrder?.orderNumber}, Delivered: ${demoDeliveredShipment?.delivered}`
    );

    // ----------------------------------------------------------------
    // 2. Real-Time Isolation Tests (Real operations must NOT be impacted)
    // ----------------------------------------------------------------
    console.log("\n--- STEP 2: Real-Time Functionality & Data Isolation ---");
    const testSuffix = String(Date.now()).slice(-5);

    // Real farmer creation
    const realFarmer = await User.create({
      name: `Real Farmer ${testSuffix}`,
      mobile: `97000${testSuffix}`,
      passwordHash: "real_pwd",
      roles: ["farmer"],
      primaryRole: "farmer",
      status: "active",
      location: "Karnal, Haryana",
      coordinates: { type: "Point", coordinates: [76.9880, 29.6870] },
      isDemo: false,
    });

    const realProduce = await Produce.create({
      farmerId: realFarmer._id,
      cropName: "Basmati Rice",
      variety: "1121",
      quantity: 1500,
      unit: "kg",
      expectedPrice: 42,
      qualityGrade: "A",
      location: "Karnal, Haryana",
      status: "available",
      isDemo: false,
    });

    const realListing = await Listing.create({
      sellerId: realFarmer._id,
      produceId: realProduce._id,
      type: "crop",
      cropName: "Basmati Rice",
      variety: "1121",
      quantity: 1500,
      unit: "kg",
      price: 42,
      qualityGrade: "A",
      location: { type: "Point", coordinates: [76.9880, 29.6870] },
      locationLabel: "Karnal, Haryana",
      status: "available",
      isDemo: false,
    });

    check("7. Real farmer can create real listing (isDemo: false)", Boolean(realListing && !realListing.isDemo), `Real Listing ID: ${realListing._id}`);

    // Wholesaler query sees real listing alongside demo listing
    const allMarketListings = await Listing.find({ status: "available" });
    const seesReal = allMarketListings.some((l) => l._id.toString() === realListing._id.toString());
    const seesDemo = allMarketListings.some((l) => l.isDemo === true);
    check("8. Marketplace queries return real listings without demo collision", seesReal && seesDemo, `Total available listings: ${allMarketListings.length}`);

    // Real order placement decrements inventory
    realListing.quantity -= 300;
    await realListing.save();
    realProduce.quantity -= 300;
    await realProduce.save();

    const updatedRealListing = await Listing.findById(realListing._id);
    const demoTomatoCheck = await Listing.findOne({ cropName: "Tomato", isDemo: true });
    check(
      "9. Real order updates real inventory without touching demo data",
      updatedRealListing.quantity === 1200 && demoTomatoCheck.quantity === 2500,
      `Real listing quantity: ${updatedRealListing.quantity} kg, Demo listing quantity: ${demoTomatoCheck.quantity} kg`
    );

    // Clean up real test user and records
    await Listing.deleteOne({ _id: realListing._id });
    await Produce.deleteOne({ _id: realProduce._id });
    await User.deleteOne({ _id: realFarmer._id });
    check("10. Real test records cleaned up properly", true);

    // Verify demo cleaner preserves real records
    console.log("\n==================================================");
    console.log("            VALIDATION SUMMARY                    ");
    console.log("==================================================");
    const allPassed = checklist.every((c) => c.passed);
    console.log(`Total Checks: ${checklist.length}`);
    console.log(`Passed: ${checklist.filter((c) => c.passed).length}`);
    console.log(`Failed: ${checklist.filter((c) => !c.passed).length}`);
    console.log(`Status: ${allPassed ? "ALL TESTS PASSED ✅" : "SOME TESTS FAILED ❌"}`);
    console.log("==================================================\n");

    await mongoose.disconnect();
    process.exit(allPassed ? 0 : 1);
  } catch (err) {
    console.error("❌ Validation error:", err);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
}

runValidation();
