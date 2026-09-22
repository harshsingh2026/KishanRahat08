import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import app from "../src/app.js";
import jwt from "jsonwebtoken";
import { devNotificationStore } from "../src/models/DevNotificationStore.js";
import { DEV_USERS, createDevUser } from "../src/models/DevUserStore.js";

const JWT_SECRET = process.env.JWT_SECRET || "kishanrahat-dev-secret-key-change-in-prod";

// Helper to generate auth header
function authHeader(user) {
  const uId = (user._id || user.id).toString();
  const token = jwt.sign(
    {
      sub: uId,
      id: uId,
      _id: uId,
      role: user.role,
      roles: user.roles || [user.role],
      primaryRole: user.primaryRole || user.role,
      mobile: user.mobile,
      name: user.name,
    },
    JWT_SECRET,
    { expiresIn: "2h" }
  );
  return { Authorization: `Bearer ${token}` };
}

test("KishanRahat Cross-Module Real Event Farmer Notifications", async (t) => {
  // Setup Test Users
  const farmerA = createDevUser({
    name: "Ramesh Farmer A",
    mobile: "9876500001",
    role: "farmer",
    primaryRole: "farmer",
    roles: ["farmer"],
  });

  const farmerB = createDevUser({
    name: "Suresh Farmer B",
    mobile: "9876500002",
    role: "farmer",
    primaryRole: "farmer",
    roles: ["farmer"],
  });

  const wholesaler = createDevUser({
    name: "Agro Foods Wholesaler",
    mobile: "9876500003",
    role: "wholesaler",
    primaryRole: "wholesaler",
    roles: ["wholesaler"],
    wholesalerProfile: {
      businessName: "Agro Foods Ltd",
      gstin: "27AAAAA0000A1Z5",
      verificationStatus: "VERIFIED",
    },
  });

  const retailer = createDevUser({
    name: "Fresh Kirana Retailer",
    mobile: "9876500004",
    role: "retailer",
    primaryRole: "retailer",
    roles: ["retailer"],
  });

  const logistics = createDevUser({
    name: "FastAgri Logistics Driver",
    mobile: "9876500005",
    role: "logistics",
    primaryRole: "logistics",
    roles: ["logistics"],
  });

  const farmerAToken = authHeader(farmerA);
  const farmerBToken = authHeader(farmerB);
  const wholesalerToken = authHeader(wholesaler);
  const retailerToken = authHeader(retailer);
  const logisticsToken = authHeader(logistics);

  await t.test("1. Wholesaler creates a pre-booking for Farmer A -> Farmer A gets notif, Farmer B does NOT", async () => {
    const res = await request(app)
      .post("/api/contracts")
      .set(wholesalerToken)
      .send({
        sellerId: farmerA.id,
        cropName: "Wheat",
        variety: "Sharbati",
        quantity: 100,
        unit: "quintal",
        unitPrice: 2600,
        expectedDeliveryStart: new Date(Date.now() + 86400000).toISOString(),
        expectedDeliveryEnd: new Date(Date.now() + 86400000 * 7).toISOString(),
      });

    assert.strictEqual(res.status, 201, "Contract creation should succeed");
    const contract = res.body.contract;
    assert.ok(contract, "Contract must be returned");

    // Fetch notifications for Farmer A
    const resNotifA = await request(app).get("/api/notifications").set(farmerAToken);
    assert.strictEqual(resNotifA.status, 200);
    const notifsA = resNotifA.body.data.notifications;
    const contractNotif = notifsA.find(
      (n) => n.type === "contract" && (n.referenceId === contract.contractNumber || n.message.includes("Wheat"))
    );
    assert.ok(contractNotif, "Farmer A must receive the pre-booking notification");
    assert.strictEqual(String(contractNotif.recipientUserId || contractNotif.userId), String(farmerA.id));

    // Fetch notifications for Farmer B
    const resNotifB = await request(app).get("/api/notifications").set(farmerBToken);
    assert.strictEqual(resNotifB.status, 200);
    const notifsB = resNotifB.body.data.notifications;
    const contractNotifB = notifsB.find(
      (n) => n.type === "contract" && (n.referenceId === contract.contractNumber || n.referenceId === contract.id)
    );
    assert.strictEqual(contractNotifB, undefined, "Farmer B must NOT receive Farmer A's pre-booking notification");
  });

  await t.test("2. Wholesaler requests a communication time slot for Farmer A's produce -> Farmer A gets notif", async () => {
    // Create a produce for Farmer A
    const resProd = await request(app)
      .post("/api/farmer/produce")
      .set(farmerAToken)
      .send({
        cropName: "Tomato",
        variety: "Hybrid",
        quantity: 50,
        unit: "quintal",
        price: 1800,
        expectedPrice: 1800,
      });

    const produce = resProd.body.produce || resProd.body.data;
    const produceId = produce._id || produce.id;

    // Wholesaler requests slot
    const resSlot = await request(app)
      .post(`/api/buyers/farmer-produce/${produceId}/request-slot`)
      .set(wholesalerToken)
      .send({
        date: "2026-09-25",
        startTime: "Morning (08:00 - 12:00)",
        notes: "Interested in 50 quintals Tomato",
      });

    assert.strictEqual(resSlot.status, 201, "Slot request should succeed");

    // Fetch notifications for Farmer A
    const resNotifA = await request(app).get("/api/notifications").set(farmerAToken);
    const notifsA = resNotifA.body.data.notifications;
    const slotNotif = notifsA.find((n) => n.type === "inspection" && n.title.includes("Inspection Slot Requested"));
    assert.ok(slotNotif, "Farmer A must receive slot request notification");
    assert.strictEqual(String(slotNotif.recipientUserId || slotNotif.userId), String(farmerA.id));
  });

  await t.test("3. Order placed for Farmer A -> Farmer A gets Order + Logistics notifications", async () => {
    const resOrder = await request(app)
      .post("/api/orders")
      .set(wholesalerToken)
      .send({
        sellerId: farmerA.id,
        items: [
          {
            cropName: "Potato",
            quantity: 20,
            unitPrice: 1500,
            price: 1500,
            unit: "quintal",
          },
        ],
        pickupAddress: "Farm Gate A, Nashik",
        deliveryAddress: "Agro Hub, Mumbai",
      });

    assert.strictEqual(resOrder.status, 201, "Order placement should succeed");
    const order = resOrder.body.order;
    assert.ok(order, "Order object returned");

    // Check Farmer A notifications
    const resNotifA = await request(app).get("/api/notifications").set(farmerAToken);
    const notifsA = resNotifA.body.data.notifications;
    const orderNotif = notifsA.find(
      (n) => n.type === "order" && (n.referenceId === order.orderNumber || n.message.includes("Potato"))
    );
    assert.ok(orderNotif, "Farmer A must receive new order notification");

    const logNotif = notifsA.find(
      (n) => n.type === "pickup" && (n.title.includes("Logistics Partner Assigned") || n.message.includes(order.orderNumber))
    );
    assert.ok(logNotif, "Farmer A must receive logistics assigned notification");
  });

  await t.test("4. Payment verified for Farmer A's order -> Farmer A gets Payment Received notification", async () => {
    // Create an order first
    const resOrd = await request(app)
      .post("/api/orders")
      .set(wholesalerToken)
      .send({
        sellerId: farmerA.id,
        items: [
          {
            cropName: "Mustard",
            quantity: 5,
            unitPrice: 6000,
            price: 6000,
            unit: "quintal",
          },
        ],
      });
    const ord = resOrd.body.order;
    const ordRef = ord.orderNumber || ord._id || ord.id;

    // Create payment order for this order
    const createPayRes = await request(app)
      .post("/api/payments/create-order")
      .set(wholesalerToken)
      .send({
        orderId: ordRef,
      });

    assert.strictEqual(createPayRes.status, 201);
    const paymentId = createPayRes.body.paymentId;
    const gatewayOrderId = createPayRes.body.gatewayOrderId;

    // Verify payment
    const verifyRes = await request(app)
      .post("/api/payments/verify")
      .set(wholesalerToken)
      .send({
        paymentId,
        razorpay_order_id: gatewayOrderId,
        razorpay_payment_id: "pay_test_998877",
        razorpay_signature: "test_sig_valid_123",
      });

    assert.strictEqual(verifyRes.status, 200, "Payment verification should succeed");

    // Check Farmer A notifications
    const resNotifA = await request(app).get("/api/notifications").set(farmerAToken);
    const notifsA = resNotifA.body.data.notifications;
    const payNotif = notifsA.find(
      (n) => n.type === "payment" && (n.title.includes("30,000") || n.message.includes("30,000"))
    );
    assert.ok(payNotif, "Farmer A must receive payment received notification");
    assert.strictEqual(String(payNotif.recipientUserId || payNotif.userId), String(farmerA.id));
  });

  await t.test("5. Logistics Driver transitions status to PICKED_UP & DELIVERED -> Farmer A notified", async () => {
    // Create an order first
    const resOrder = await request(app)
      .post("/api/orders")
      .set(wholesalerToken)
      .send({
        sellerId: farmerA.id,
        items: [
          {
            cropName: "Soybean",
            quantity: 10,
            unitPrice: 4200,
            unit: "quintal",
          },
        ],
      });

    const order = resOrder.body.order;
    const orderId = order.orderNumber || order._id || order.id;

    // Transition to EN_ROUTE_TO_PICKUP -> ARRIVED_PICKUP -> PICKED_UP
    await request(app)
      .post(`/api/orders/${orderId}/transition`)
      .set(logisticsToken)
      .send({ targetStatus: "CONFIRMED" });

    await request(app)
      .post(`/api/orders/${orderId}/transition`)
      .set(logisticsToken)
      .send({ targetStatus: "ASSIGNED" });

    await request(app)
      .post(`/api/orders/${orderId}/transition`)
      .set(logisticsToken)
      .send({ targetStatus: "EN_ROUTE_TO_PICKUP" });

    await request(app)
      .post(`/api/orders/${orderId}/transition`)
      .set(logisticsToken)
      .send({ targetStatus: "ARRIVED_PICKUP" });

    const resPickedUp = await request(app)
      .post(`/api/orders/${orderId}/transition`)
      .set(logisticsToken)
      .send({ targetStatus: "PICKED_UP" });

    assert.strictEqual(resPickedUp.status, 200, "PICKED_UP transition should succeed");

    // Check Farmer A notifications for PICKED_UP
    const resNotifA1 = await request(app).get("/api/notifications").set(farmerAToken);
    const notifsA1 = resNotifA1.body.data.notifications;
    const pickedNotif = notifsA1.find(
      (n) => n.type === "pickup" && (n.title.includes("Picked Up") || n.message.includes("loaded"))
    );
    assert.ok(pickedNotif, "Farmer A must receive produce picked up notification");

    // Transition to IN_TRANSIT -> ARRIVED_DELIVERY -> DELIVERED
    await request(app)
      .post(`/api/orders/${orderId}/transition`)
      .set(logisticsToken)
      .send({ targetStatus: "IN_TRANSIT" });

    await request(app)
      .post(`/api/orders/${orderId}/transition`)
      .set(logisticsToken)
      .send({ targetStatus: "ARRIVED_DELIVERY" });

    const resDelivered = await request(app)
      .post(`/api/orders/${orderId}/transition`)
      .set(logisticsToken)
      .send({ targetStatus: "DELIVERED" });

    assert.strictEqual(resDelivered.status, 200, "DELIVERED transition should succeed");

    // Check Farmer A notifications for DELIVERED
    const resNotifA2 = await request(app).get("/api/notifications").set(farmerAToken);
    const notifsA2 = resNotifA2.body.data.notifications;
    const deliveredNotif = notifsA2.find(
      (n) => n.type === "delivery" && n.title.includes("Delivered Successfully")
    );
    assert.ok(deliveredNotif, "Farmer A must receive order delivered notification");
  });

  await t.test("6. Order Cancellation -> Farmer A receives Order Cancelled notification", async () => {
    // Create new order
    const resOrder = await request(app)
      .post("/api/orders")
      .set(wholesalerToken)
      .send({
        sellerId: farmerA.id,
        items: [
          {
            cropName: "Onion",
            quantity: 30,
            unitPrice: 2000,
            unit: "quintal",
          },
        ],
      });

    const order = resOrder.body.order;
    const orderId = order.orderNumber || order._id || order.id;

    // Cancel order
    const cancelRes = await request(app)
      .post(`/api/orders/${orderId}/transition`)
      .set(wholesalerToken)
      .send({
        targetStatus: "CANCELLED",
        reason: "Buyer cancelled requirement.",
      });

    assert.strictEqual(cancelRes.status, 200, "Order cancellation should succeed");

    // Check Farmer A notifications
    const resNotifA = await request(app).get("/api/notifications").set(farmerAToken);
    const notifsA = resNotifA.body.data.notifications;
    const cancelNotif = notifsA.find(
      (n) => n.type === "order" && n.title.includes("Cancelled")
    );
    assert.ok(cancelNotif, "Farmer A must receive order cancelled notification");
    assert.ok(cancelNotif.message.includes("cancelled"), "Notification message should contain cancellation reason");
  });

  await t.test("7. Retailer places Kirana order -> Farmer A receives new order notification", async () => {
    const resRetOrder = await request(app)
      .post("/api/retailer/orders")
      .set(retailerToken)
      .send({
        sourcingMode: "KIRANA",
        items: [
          {
            cropName: "Green Peas",
            quantity: 25,
            unitPrice: 80,
            unit: "kg",
            sellerId: farmerA.id,
          },
        ],
        deliveryAddress: "Shop 4, Market Road",
      });

    assert.strictEqual(resRetOrder.status, 201, "Retailer order creation should succeed");

    // Check Farmer A notifications
    const resNotifA = await request(app).get("/api/notifications").set(farmerAToken);
    const notifsA = resNotifA.body.data.notifications;
    const retOrderNotif = notifsA.find(
      (n) => n.type === "order" && (n.message.includes("Green Peas") || n.message.includes("Retailer"))
    );
    assert.ok(retOrderNotif, "Farmer A must receive retailer order notification");
  });

  await t.test("8. Complaint status update -> Farmer A receives Support Ticket notification", async () => {
    // Farmer submits a complaint
    const cmpRes = await request(app)
      .post("/api/complaints")
      .set(farmerAToken)
      .send({
        category: "Pickup Problem",
        description: "Logistics truck arrived 2 hours late for pickup.",
      });

    assert.strictEqual(cmpRes.status, 201, "Complaint submission should succeed");
    const cmpId = cmpRes.body.complaint.complaintId || cmpRes.body.complaint.id;

    // Update complaint status (e.g. by admin / support)
    const updateRes = await request(app)
      .patch(`/api/complaints/${cmpId}/status`)
      .set(farmerAToken)
      .send({
        status: "In Progress",
        supportResponse: "Our dispatch team has reached out to the logistics partner.",
      });

    assert.strictEqual(updateRes.status, 200, "Complaint status update should succeed");

    // Check Farmer A notifications
    const resNotifA = await request(app).get("/api/notifications").set(farmerAToken);
    const notifsA = resNotifA.body.data.notifications;
    const cmpNotif = notifsA.find(
      (n) => n.type === "complaint" && (n.title.includes(cmpId) || n.message.includes("dispatch team"))
    );
    assert.ok(cmpNotif, "Farmer A must receive complaint update notification");
    assert.strictEqual(String(cmpNotif.recipientUserId || cmpNotif.userId), String(farmerA.id));
  });
});
