import mongoose from "mongoose";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import User from "../src/models/User.js";
import Notification from "../src/models/Notification.js";
import Contract from "../src/models/Contract.js";
import Order from "../src/models/Order.js";
import Payment from "../src/models/Payment.js";
import app from "../src/app.js";

const JWT_SECRET = process.env.JWT_SECRET || "kishanrahat-dev-secret-key-change-in-prod";
const PORT = 4099;

function generateToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      id: user._id.toString(),
      _id: user._id.toString(),
      role: user.role,
      roles: user.roles || [user.role],
      mobile: user.mobile,
      name: user.name,
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

async function runNotificationsTest() {
  console.log("════════════════════════════════════════════════════════════════════");
  console.log("▶ TEST SUITE: FARMER DASHBOARD NOTIFICATION SYSTEM");
  console.log("════════════════════════════════════════════════════════════════════");

  const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/kishanrahat";
  try {
    await mongoose.connect(mongoUri);
    console.log("✅ MongoDB connected");
  } catch (err) {
    console.log("⚠️ MongoDB offline, testing in-memory dev fallback");
  }

  const server = app.listen(PORT);
  const baseUrl = `http://127.0.0.1:${PORT}`;

  try {
    // 1. Create 2 test farmers for data isolation test
    const farmer1 = await User.findOneAndUpdate(
      { mobile: "9811122233" },
      { name: "Suresh Farmer", role: "farmer", roles: ["farmer"], location: "Nashik, Maharashtra" },
      { upsert: true, new: true }
    );
    const token1 = generateToken(farmer1);

    const farmer2 = await User.findOneAndUpdate(
      { mobile: "9822233344" },
      { name: "Ramesh Farmer", role: "farmer", roles: ["farmer"], location: "Indore, MP" },
      { upsert: true, new: true }
    );
    const token2 = generateToken(farmer2);

    // Clean prior notifications for clean test
    await Notification.deleteMany({ userId: { $in: [farmer1._id, farmer2._id] } }).catch(() => {});

    console.log("\n▶ Check 1: Real Farmer Notifications Generation & Fetch");
    // Seed real farmer events (Contract, Order, Payment)
    await Contract.create({
      contractId: `CTR-${Date.now()}-TEST`,
      farmerId: farmer1._id,
      buyerId: farmer2._id,
      farmerName: farmer1.name,
      buyerName: "Agro Foods Ltd",
      cropName: "Wheat",
      quantity: 100,
      unit: "quintal",
      agreedPrice: 2450,
      targetDeliveryDate: new Date(Date.now() + 86400000 * 30),
      status: "Active",
    }).catch(() => {});

    await Payment.create({
      paymentId: `PAY-${Date.now()}-TEST`,
      sellerId: farmer1._id,
      buyerId: farmer2._id,
      amount: 50000,
      paymentType: "ESCROW_RELEASE",
      status: "COMPLETED",
      paidAt: new Date(),
    }).catch(() => {});

    // Fetch Farmer 1 notifications
    const res1 = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(res1.status, 200, "Must return 200 OK");
    const data1 = await res1.json();
    assert.equal(data1.success, true);
    assert.ok(Array.isArray(data1.data.notifications), "Must return notifications array");
    assert.ok(data1.data.notifications.length > 0, "Must contain synced real farmer events");
    assert.ok(data1.data.unreadCount > 0, "Must calculate unread count");
    console.log(`  [PASS] Farmer 1 retrieved ${data1.data.notifications.length} notifications (${data1.data.unreadCount} unread)`);

    // Verify types present
    const types = data1.data.notifications.map((n) => n.type);
    console.log("  [INFO] Notification types generated:", Array.from(new Set(types)).join(", "));

    console.log("\n▶ Check 2: Data Isolation Between Farmers");
    const res2 = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${token2}` },
    });
    const data2 = await res2.json();
    assert.equal(data2.success, true);
    // Farmer 2 must only have their own notifications
    const farmer2Ids = data2.data.notifications.map((n) => String(n.userId));
    assert.ok(
      farmer2Ids.every((id) => id === farmer2._id.toString()),
      "Farmer 2 must only see their own notifications"
    );
    console.log("  [PASS] Strict data isolation verified. No cross-tenant notification leaks.");

    console.log("\n▶ Check 3: Mark Single Notification as Read");
    const targetNotif = data1.data.notifications[0];
    const notifId = targetNotif._id || targetNotif.id;

    const readRes = await fetch(`${baseUrl}/api/notifications/${notifId}/read`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(readRes.status, 200);
    console.log(`  [PASS] Notification ${notifId} marked as read`);

    console.log("\n▶ Check 4: Mark All Notifications as Read");
    const readAllRes = await fetch(`${baseUrl}/api/notifications/read-all`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(readAllRes.status, 200);

    const checkRes = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${token1}` },
    });
    const checkData = await checkRes.json();
    assert.equal(checkData.data.unreadCount, 0, "Unread count must be 0 after mark-all-read");
    console.log("  [PASS] Mark all as read verified. Unread count reset to 0.");

    console.log("\n▶ Check 5: Create New Live Notification");
    const createRes = await fetch(`${baseUrl}/api/notifications`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token1}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "order",
        title: "New Order Received #ORD-9999",
        message: "Wholesaler ordered 20 quintals of Sharbati Wheat.",
        icon: "📦",
        targetFeature: "delivery",
        referenceId: "ORD-9999",
      }),
    });
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    assert.equal(createData.success, true);
    assert.equal(createData.data.title, "New Order Received #ORD-9999");
    console.log("  [PASS] Live notification created successfully.");

    console.log("\n════════════════════════════════════════════════════════════════════");
    console.log("🎉 ALL FARMER NOTIFICATION TESTS PASSED (100% SUCCESS)");
    console.log("════════════════════════════════════════════════════════════════════\n");
  } finally {
    server.close();
    if (mongoose.connection.readyState === 1) {
      await mongoose.disconnect();
    }
  }
}

runNotificationsTest().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
