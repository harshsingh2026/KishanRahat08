import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

import User from "../models/User.js";
import Produce from "../models/Produce.js";
import Listing from "../models/Listing.js";
import RFQ from "../models/RFQ.js";
import Contract from "../models/Contract.js";
import Order from "../models/Order.js";
import Shipment from "../models/Shipment.js";
import NavigationTrip from "../models/NavigationTrip.js";

const MONGODB_URI = process.env.MONGODB_URI;

export async function cleanDemoData() {
  console.log("Cleaning up existing demo records (isDemo: true)...");
  await Produce.deleteMany({ isDemo: true });
  await Listing.deleteMany({ isDemo: true });
  await RFQ.deleteMany({ isDemo: true });
  await Contract.deleteMany({ isDemo: true });
  await Order.deleteMany({ isDemo: true });
  await Shipment.deleteMany({ isDemo: true });
  await NavigationTrip.deleteMany({ isDemo: true });
  await User.deleteMany({ isDemo: true });
  console.log("✅ Demo records removed cleanly. All real user records remain intact.\n");
}

export async function seedDemoData() {
  console.log("==================================================");
  console.log("   KisanSetu Seed Prototype Demo Data to MongoDB   ");
  console.log("==================================================\n");

  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI is not set in environment or .env file.");
  }

  if (mongoose.connection.readyState !== 1) {
    console.log("Connecting to MongoDB Atlas...");
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log("✅ Connected to MongoDB Atlas.\n");
  }

  // Clean prior demo entries so seeding is idempotent
  await cleanDemoData();

  console.log("1. Creating Demo Users...");
  // Demo Farmer 1: Ramesh Patel (Nashik, Maharashtra)
  const farmer1 = await User.create({
    name: "Ramesh Patel",
    mobile: "9899000001",
    passwordHash: "password123",
    roles: ["farmer"],
    primaryRole: "farmer",
    status: "active",
    location: "Dindori Road, Nashik, Maharashtra",
    coordinates: { type: "Point", coordinates: [73.7898, 19.9975] },
    farmerProfile: { farmSizeAcres: 8, primaryCrops: ["Tomato", "Onion"] },
    isDemo: true,
  });

  // Demo Farmer 2: Kuldeep Sharma (Shimla, Himachal Pradesh)
  const farmer2 = await User.create({
    name: "Kuldeep Sharma",
    mobile: "9899000002",
    passwordHash: "password123",
    roles: ["farmer"],
    primaryRole: "farmer",
    status: "active",
    location: "Kotkhai Apple Belt, Shimla, Himachal Pradesh",
    coordinates: { type: "Point", coordinates: [77.1734, 31.1048] },
    farmerProfile: { farmSizeAcres: 12, primaryCrops: ["Apple"] },
    isDemo: true,
  });

  // Demo Wholesaler: Suresh Aggarwal (Azadpur APMC Mandi, Delhi)
  const wholesaler = await User.create({
    name: "Suresh Aggarwal",
    mobile: "9899000003",
    passwordHash: "password123",
    roles: ["wholesaler"],
    primaryRole: "wholesaler",
    status: "active",
    location: "Azadpur APMC Central Mandi, North Delhi",
    coordinates: { type: "Point", coordinates: [77.1724, 28.7087] },
    wholesalerProfile: {
      businessName: "Aggarwal Mandi Traders",
      gstin: "07AAAAA1111A1Z1",
      operatingMandis: ["Azadpur APMC Delhi"],
    },
    isDemo: true,
  });

  // Demo Retailer: Anita Verma (South Extension, New Delhi)
  const retailer = await User.create({
    name: "Anita Verma",
    mobile: "9899000004",
    passwordHash: "password123",
    roles: ["retailer"],
    primaryRole: "retailer",
    status: "active",
    location: "Block D, South Extension Part II, New Delhi",
    coordinates: { type: "Point", coordinates: [77.2219, 28.5708] },
    retailerProfile: {
      storeName: "FreshChoice Mart",
      storeType: "kirana",
      dailyTurnover: "50000",
    },
    isDemo: true,
  });

  // Demo Logistics Partner: Vikram Singh (Delhi/NCR)
  const logistics = await User.create({
    name: "Vikram Singh",
    mobile: "9899000005",
    passwordHash: "password123",
    roles: ["logistics"],
    primaryRole: "logistics",
    status: "active",
    location: "Sanjay Gandhi Transport Nagar, Delhi",
    coordinates: { type: "Point", coordinates: [77.1400, 28.7400] },
    logisticsProfile: {
      vehicleType: "truck",
      vehicleNumber: "DL-1LAB-4492",
      capacityTons: 10,
      availableState: "Delhi",
    },
    isDemo: true,
  });

  console.log("   -> Created 5 demo users (2 Farmers, 1 Wholesaler, 1 Retailer, 1 Logistics).");

  // ----------------------------------------------------------------
  // 2. Demo Produces & Listings (Indian Agricultural Data)
  // ----------------------------------------------------------------
  console.log("\n2. Creating Demo Produces and Marketplace Listings...");
  // Crop 1: Hybrid Tomato (Ramesh Patel)
  const tomatoProduce = await Produce.create({
    farmerId: farmer1._id,
    cropName: "Tomato",
    variety: "Hybrid Abhinav",
    quantity: 2500,
    unit: "kg",
    expectedPrice: 18,
    qualityGrade: "A",
    harvestDate: new Date(),
    location: "Dindori Road, Nashik, Maharashtra",
    status: "available",
    isDemo: true,
  });

  const tomatoListing = await Listing.create({
    sellerId: farmer1._id,
    produceId: tomatoProduce._id,
    type: "crop",
    cropName: "Tomato",
    variety: "Hybrid Abhinav",
    quantity: 2500,
    unit: "kg",
    price: 18,
    qualityGrade: "A",
    location: { type: "Point", coordinates: [73.7898, 19.9975] },
    locationLabel: "Dindori Road, Nashik, Maharashtra",
    status: "available",
    description: "Firm, freshly harvested Abhinav hybrid tomatoes suitable for mandi trade and retail storage.",
    isDemo: true,
  });

  // Crop 2: Red Onion (Ramesh Patel)
  const onionProduce = await Produce.create({
    farmerId: farmer1._id,
    cropName: "Onion",
    variety: "Nashik Red",
    quantity: 5000,
    unit: "kg",
    expectedPrice: 24,
    qualityGrade: "A",
    harvestDate: new Date(),
    location: "Dindori Road, Nashik, Maharashtra",
    status: "available",
    isDemo: true,
  });

  const onionListing = await Listing.create({
    sellerId: farmer1._id,
    produceId: onionProduce._id,
    type: "crop",
    cropName: "Onion",
    variety: "Nashik Red",
    quantity: 5000,
    unit: "kg",
    price: 24,
    qualityGrade: "A",
    location: { type: "Point", coordinates: [73.7898, 19.9975] },
    locationLabel: "Dindori Road, Nashik, Maharashtra",
    status: "available",
    description: "Premium cured Nashik red onions with long shelf life and uniform 50mm+ bulb size.",
    isDemo: true,
  });

  // Crop 3: Royal Delicious Apple (Kuldeep Sharma)
  const appleProduce = await Produce.create({
    farmerId: farmer2._id,
    cropName: "Apple",
    variety: "Royal Delicious",
    quantity: 4000,
    unit: "kg",
    expectedPrice: 85,
    qualityGrade: "A",
    harvestDate: new Date(),
    location: "Kotkhai Apple Belt, Shimla, Himachal Pradesh",
    status: "available",
    isDemo: true,
  });

  const appleListing = await Listing.create({
    sellerId: farmer2._id,
    produceId: appleProduce._id,
    type: "crop",
    cropName: "Apple",
    variety: "Royal Delicious",
    quantity: 4000,
    unit: "kg",
    price: 85,
    qualityGrade: "A",
    location: { type: "Point", coordinates: [77.1734, 31.1048] },
    locationLabel: "Kotkhai Apple Belt, Shimla, Himachal Pradesh",
    status: "available",
    description: "Crisp, naturally red Royal Delicious apples handpicked from Shimla high-altitude orchards.",
    isDemo: true,
  });

  console.log("   -> Created 3 produce records and 3 marketplace listings (Tomato, Onion, Apple).");

  // ----------------------------------------------------------------
  // 3. Demo Wholesaler RFQs
  // ----------------------------------------------------------------
  console.log("\n3. Creating Demo Wholesaler Requirements / RFQs...");
  // RFQ 1: Open Onion requirement
  const onionRfq = await RFQ.create({
    rfqNumber: "RFQ-DEMO-ONION-01",
    buyerId: wholesaler._id,
    cropName: "Onion",
    variety: "Nashik Red",
    quantitySlab: "s_10_50",
    targetQuantity: 2000,
    unit: "kg",
    maxPricePerUnit: 26,
    qualityGrades: ["A"],
    location: { type: "Point", coordinates: [77.1724, 28.7087] },
    locationLabel: "Azadpur APMC Central Mandi, Delhi",
    radiusKm: 500,
    status: "open",
    description: "Looking for 2000 kg cured Nashik Red Onion for Delhi wholesale distribution.",
    isDemo: true,
  });

  // RFQ 2: Matched Tomato requirement (Connected to the forward contract flow)
  const tomatoRfq = await RFQ.create({
    rfqNumber: "RFQ-DEMO-TOMATO-01",
    buyerId: wholesaler._id,
    cropName: "Tomato",
    variety: "Hybrid Abhinav",
    quantitySlab: "s_10_50",
    targetQuantity: 1000,
    unit: "kg",
    maxPricePerUnit: 20,
    qualityGrades: ["A"],
    location: { type: "Point", coordinates: [77.1724, 28.7087] },
    locationLabel: "Azadpur APMC Central Mandi, Delhi",
    radiusKm: 500,
    committedQuantity: 1000,
    status: "matched",
    description: "Immediate requirement of 1000 kg Grade-A Hybrid Tomatoes.",
    isDemo: true,
  });

  console.log("   -> Created 2 wholesaler RFQ requirements (Onion [open] and Tomato [matched]).");

  // ----------------------------------------------------------------
  // 4. Connected Flow: 3 Demo Forward Contracts for Wholesaler Flexible Logistics Switch
  // ----------------------------------------------------------------
  // ----------------------------------------------------------------
  // 4. Connected Flow: 3 Demo Forward Contracts for Farmer & Wholesaler Dashboards
  // ----------------------------------------------------------------
  console.log("\n4. Creating 3 Connected Forward Contracts for Farmer Dashboard...");
  
  // 1. Potato (50 Quintals, ₹2,500/Q, Total: ₹1,25,000, Advance: ₹18,750, Status: Active, Harvest: 2026-09-15, Nashik)
  const potatoContract = await Contract.create({
    contractNumber: "FC-20260915-POTATO-50Q",
    buyerId: wholesaler._id,
    sellerId: farmer1._id,
    cropName: "Potato",
    variety: "Kufri Jyoti",
    qualityGrade: "A",
    quantity: 50,
    unit: "quintal",
    unitPrice: 2500,
    contractValue: 125000,
    escrowPercent: 15,
    escrowAdvance: 18750,
    harvestDate: new Date("2026-09-15T00:00:00.000Z"),
    expectedDeliveryStart: new Date("2026-09-15T09:00:00.000Z"),
    expectedDeliveryEnd: new Date("2026-09-20T18:00:00.000Z"),
    status: "active",
    logisticsMode: "PLATFORM",
    notes: "Delivery/Pickup Location: Nashik, Maharashtra",
    payment: {
      advanceStatus: "escrow_held",
      paidAt: new Date("2026-09-06T11:00:00.000Z"),
    },
    statusLog: [
      { status: "draft", note: "Forward contract pre-booking draft created." },
      { status: "active", note: "Contract accepted by farmer. 15% Escrow Advance of ₹18,750 secured." },
    ],
    isDemo: true,
  });

  const potatoShipment = await Shipment.create({
    trackingNumber: "SH-DEMO-POTATO-50Q",
    orderId: potatoContract._id,
    logisticsPartnerId: logistics._id,
    pickupAddress: "Nashik, Maharashtra",
    deliveryAddress: "Bhubaneswar, Odisha",
    status: "assigned",
    pickedUp: false,
    delivered: false,
    trackingEvents: [
      { type: "created", status: "assigned", note: "Platform logistics assigned for Potato dispatch (Nashik → Bhubaneswar).", actor: "system" },
    ],
    isDemo: true,
  });
  potatoContract.shipmentId = potatoShipment._id;
  await potatoContract.save();

  // 2. Onion (30 Quintals, ₹2,200/Q, Total: ₹66,000, Advance: ₹9,900, Status: Pending, Harvest: 2026-09-18, Nashik)
  const onionContract = await Contract.create({
    contractNumber: "FC-20260918-ONION-30Q",
    buyerId: wholesaler._id,
    sellerId: farmer1._id,
    cropName: "Onion",
    variety: "Nashik Red",
    qualityGrade: "A",
    quantity: 30,
    unit: "quintal",
    unitPrice: 2200,
    contractValue: 66000,
    escrowPercent: 15,
    escrowAdvance: 9900,
    harvestDate: new Date("2026-09-18T00:00:00.000Z"),
    expectedDeliveryStart: new Date("2026-09-18T08:00:00.000Z"),
    expectedDeliveryEnd: new Date("2026-09-22T20:00:00.000Z"),
    status: "draft", // Displays as "Pending" in Farmer Dashboard
    logisticsMode: "SELF_PICKUP",
    gatePass: {
      gatePassId: "GP-20260918-OD4587",
      pickupLocation: "Nashik, Maharashtra (Vehicle: OD-02-AB-4587)",
      pickupDateTime: new Date("2026-09-18T10:00:00.000Z"),
      status: "issued",
      generatedAt: new Date("2026-09-07T08:00:00.000Z"),
    },
    notes: "Delivery/Pickup Location: Nashik, Maharashtra",
    payment: {
      advanceStatus: "escrow_held",
      paidAt: new Date("2026-09-06T14:30:00.000Z"),
    },
    statusLog: [
      { status: "draft", note: "Forward contract pre-booking received from wholesaler Suresh Aggarwal (Status: Pending)." },
    ],
    isDemo: true,
  });

  // 3. Tomato (20 Quintals, ₹2,800/Q, Total: ₹56,000, Advance: ₹8,400, Status: Active, Harvest: 2026-09-12, Bengaluru)
  const tomatoContract = await Contract.create({
    contractNumber: "FC-20260912-TOMATO-20Q",
    buyerId: wholesaler._id,
    sellerId: farmer1._id,
    cropName: "Tomato",
    variety: "Hybrid Abhinav",
    qualityGrade: "A",
    quantity: 20,
    unit: "quintal",
    unitPrice: 2800,
    contractValue: 56000,
    escrowPercent: 15,
    escrowAdvance: 8400,
    harvestDate: new Date("2026-09-12T00:00:00.000Z"),
    expectedDeliveryStart: new Date("2026-09-12T06:00:00.000Z"),
    expectedDeliveryEnd: new Date("2026-09-16T18:00:00.000Z"),
    status: "active",
    logisticsMode: "PLATFORM",
    notes: "Delivery/Pickup Location: Bengaluru, Karnataka",
    payment: {
      advanceStatus: "escrow_held",
      paidAt: new Date("2026-09-05T09:15:00.000Z"),
    },
    statusLog: [
      { status: "draft", note: "Forward contract draft created." },
      { status: "active", note: "Contract accepted by farmer. 15% Escrow Advance of ₹8,400 confirmed." },
    ],
    isDemo: true,
  });

  const tomatoShipment = await Shipment.create({
    trackingNumber: "SH-DEMO-TOMATO-20Q",
    orderId: tomatoContract._id,
    logisticsPartnerId: logistics._id,
    pickupAddress: "Bengaluru, Karnataka",
    deliveryAddress: "Bhubaneswar, Odisha",
    status: "in_transit",
    pickedUp: true,
    delivered: false,
    pickedUpAt: new Date(Date.now() - 3600000 * 4),
    pickupOtpVerified: true,
    trackingEvents: [
      { type: "created", status: "assigned", note: "Shipment task assigned to driver Vikram Singh.", actor: "system" },
      { type: "at_pickup", status: "at_pickup", note: "Driver arrived at Bengaluru pickup point.", actor: "logistics" },
      { type: "picked_up", status: "in_transit", note: "20 Quintals Tomato loaded. En route to Bhubaneswar.", actor: "logistics" },
    ],
    isDemo: true,
  });

  tomatoContract.shipmentId = tomatoShipment._id;
  await tomatoContract.save();

  const tomatoTrip = await NavigationTrip.create({
    navigationId: "NAV-DEMO-TOMATO-01",
    orderId: tomatoContract._id.toString(),
    shipmentId: tomatoShipment._id.toString(),
    driverId: logistics._id.toString(),
    driverName: logistics.name,
    vehicleNumber: "OD-02-AB-4587",
    status: "navigating_to_dropoff",
    pickupAddress: tomatoShipment.pickupAddress,
    pickupCoordinates: [12.9716, 77.5946],
    dropoffAddress: tomatoShipment.deliveryAddress,
    dropoffCoordinates: [20.2961, 85.8245],
    currentLocation: { type: "Point", coordinates: [17.6868, 83.2185] },
    startedAt: new Date(Date.now() - 3600000 * 4),
    pickupVerifiedAt: new Date(Date.now() - 3600000 * 4),
    isDemo: true,
  });

  console.log("   -> Created 3 SIH Demo Forward Contracts with Platform and Self-Pickup Logistics.");

  // ----------------------------------------------------------------
  // 6. Wholesaler Direct Order Flow: Suresh Aggarwal orders Red Onion from Ramesh Patel
  // ----------------------------------------------------------------
  console.log("\n6. Creating Wholesaler Direct Order Flow (Wholesaler Suresh → Farmer Ramesh)...");
  const onionOrder = await Order.create({
    orderNumber: "KR-20260906-ONION",
    buyerId: wholesaler._id,
    sellerId: farmer1._id,
    items: [
      {
        listingId: onionListing._id,
        cropName: "Onion",
        variety: "Nashik Red",
        quantity: 2000,
        unit: "kg",
        unitPrice: 24,
        lineTotal: 48000,
      },
    ],
    subtotal: 48000,
    deliveryFee: 2400,
    totalAmount: 50400,
    payment: {
      status: "escrow_held",
      amount: 50400,
      method: "upi",
    },
    status: "confirmed",
    deliveryStatus: "EN_ROUTE_TO_PICKUP",
    pickupAddress: "Lasalgaon APMC Mandi, Nashik, Maharashtra",
    deliveryAddress: "Vashi APMC Central Terminal, Navi Mumbai, Maharashtra",
    pickupCoordinates: [20.1472, 74.2251],
    deliveryCoordinates: { type: "Point", coordinates: [72.9980, 19.0760] },
    pickupOtp: { code: "5824", status: "pending" },
    deliveryOtp: { code: "1947", status: "pending" },
    statusLog: [
      { status: "confirmed", note: "Order placed for 2,000 kg Nashik Red Onion." },
      { status: "assigned", note: "Logistics vehicle dispatched for Lasalgaon mandi collection." },
    ],
    isDemo: true,
  });

  const onionShipment = await Shipment.create({
    trackingNumber: "SH-DEMO-ONION",
    orderId: onionOrder._id,
    logisticsPartnerId: logistics._id,
    pickupAddress: onionOrder.pickupAddress,
    deliveryAddress: onionOrder.deliveryAddress,
    status: "at_pickup",
    deliveryStatus: "EN_ROUTE_TO_PICKUP",
    pickedUp: false,
    delivered: false,
    pickupCoordinates: [20.1472, 74.2251],
    deliveryCoordinates: [19.0760, 72.9980],
    trackingEvents: [
      { type: "created", status: "assigned", note: "Shipment assigned for Lasalgaon mandi pickup.", actor: "system" },
      { type: "at_pickup", status: "at_pickup", note: "Driver en route to Lasalgaon pickup terminal.", actor: "logistics" },
    ],
    isDemo: true,
  });

  console.log("   -> Created connected pickup shipment for Red Onion.");

  // ----------------------------------------------------------------
  // 7. Retailer Direct Order Flow: Anita Verma orders Apples from Kuldeep Sharma
  // ----------------------------------------------------------------
  console.log("\n7. Creating Retailer Direct Order Flow (Retailer Anita → Farmer Kuldeep)...");
  const appleOrder = await Order.create({
    orderNumber: "ORD-DEMO-APPLE-01",
    buyerId: retailer._id,
    sellerId: farmer2._id,
    items: [
      {
        listingId: appleListing._id,
        cropName: "Apple",
        variety: "Royal Delicious",
        quantity: 200,
        unit: "kg",
        unitPrice: 85,
        lineTotal: 17000,
      },
    ],
    subtotal: 17000,
    deliveryFee: 350,
    totalAmount: 17350,
    payment: {
      status: "released",
      amount: 17350,
      method: "upi",
    },
    status: "delivered",
    pickupAddress: "Kotkhai Apple Belt, Shimla, Himachal Pradesh",
    deliveryAddress: "Block D, South Extension Part II, New Delhi",
    pickupCoordinates: [31.1048, 77.1734],
    deliveryCoordinates: { type: "Point", coordinates: [77.2219, 28.5708] },
    statusLog: [
      { status: "confirmed", note: "Order placed by retailer Anita Verma." },
      { status: "in_transit", note: "Dispatched from Shimla orchard." },
      { status: "delivered", note: "Delivered to South Extension store." },
    ],
    isDemo: true,
  });

  const appleShipment = await Shipment.create({
    trackingNumber: "SH-DEMO-APPLE",
    orderId: appleOrder._id,
    logisticsPartnerId: logistics._id,
    pickupAddress: appleOrder.pickupAddress,
    deliveryAddress: appleOrder.deliveryAddress,
    status: "delivered",
    pickedUp: true,
    delivered: true,
    pickupCoordinates: [31.1048, 77.1734],
    deliveryCoordinates: [28.5708, 77.2219],
    pickedUpAt: new Date(Date.now() - 86400000),
    deliveredAt: new Date(Date.now() - 3600000),
    pickupOtpVerified: true,
    deliveryOtpVerified: true,
    trackingEvents: [
      { type: "created", status: "assigned", note: "Shipment assigned for apple delivery.", actor: "system" },
      { type: "picked_up", status: "in_transit", note: "Goods picked up from Shimla.", actor: "logistics" },
      { type: "delivered", status: "delivered", note: "Successfully delivered to FreshChoice Mart Delhi.", actor: "logistics" },
    ],
    isDemo: true,
  });

  console.log("   -> Created retailer order and completed delivery shipment for Apple.");

  console.log("\n==================================================");
  console.log("          DEMO DATA SEEDING COMPLETE ✅           ");
  console.log("==================================================");
  console.log("Connected Demo Flow summary:");
  console.log("1. Farmer Ramesh Patel lists 'Tomato' (2500 kg @ ₹18/kg)");
  console.log("2. Wholesaler Suresh Aggarwal issues matching RFQ requirement");
  console.log("3. Forward Contract FC-DEMO-TOMATO-01 created between Suresh & Ramesh");
  console.log("4. Logistics Shipment SH-DEMO-TOMATO assigned to driver Vikram Singh (In Transit)");
  console.log("5. Logistics Shipment SH-DEMO-ONION assigned to driver Vikram Singh (En Route to Pickup)");
  console.log("6. Logistics Shipment SH-DEMO-APPLE marked DELIVERED to Retailer Anita Verma");
  console.log("==================================================\n");

  return {
    farmer1,
    farmer2,
    wholesaler,
    retailer,
    logistics,
    tomatoListing,
    onionListing,
    potatoContract,
    onionContract,
    tomatoContract,
    tomatoShipment,
    onionOrder,
    onionShipment,
    appleOrder,
    appleShipment,
  };
}

// Allow direct CLI execution: node seedDemoData.js [--clean]
if (process.argv[1] && process.argv[1].endsWith("seedDemoData.js")) {
  const isClean = process.argv.includes("--clean");
  (async () => {
    try {
      if (isClean) {
        if (mongoose.connection.readyState !== 1) {
          await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
        }
        await cleanDemoData();
      } else {
        await seedDemoData();
      }
      await mongoose.disconnect();
      process.exit(0);
    } catch (err) {
      console.error("❌ Seeder script failed:", err.message);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    }
  })();
}
