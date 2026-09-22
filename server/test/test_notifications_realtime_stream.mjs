import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { JWT_SECRET } from "../src/config/env.js";
import { createDevUser } from "../src/models/DevUserStore.js";

function createAuthToken(user) {
  const uId = String(user._id || user.id);
  return jwt.sign(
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
    { expiresIn: "1h" }
  );
}

test("Real-time Notification Stream (SSE) Cross-Module Verification", async (t) => {
  let server;
  let serverPort;

  // Setup ephemeral server for test
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      serverPort = server.address().port;
      resolve();
    });
  });

  t.after(() => {
    if (server) server.close();
  });

  // Setup dev users
  const farmerA = createDevUser({
    name: "Ramesh Realtime Farmer",
    mobile: "9876599001",
    role: "farmer",
    primaryRole: "farmer",
  });

  const farmerB = createDevUser({
    name: "Suresh Isolated Farmer",
    mobile: "9876599002",
    role: "farmer",
    primaryRole: "farmer",
  });

  const wholesaler = createDevUser({
    name: "BigBuy Wholesaler",
    mobile: "9876599003",
    role: "wholesaler",
    primaryRole: "wholesaler",
    wholesalerProfile: {
      businessName: "BigBuy Ltd",
      verificationStatus: "VERIFIED",
    },
  });

  const logistics = createDevUser({
    name: "Speedy Logistics",
    mobile: "9876599004",
    role: "logistics",
    primaryRole: "logistics",
  });

  const tokenA = createAuthToken(farmerA);
  const tokenB = createAuthToken(farmerB);
  const tokenWholesaler = createAuthToken(wholesaler);
  const tokenLogistics = createAuthToken(logistics);

  await t.test("1. Establish SSE Connection for Farmer A and receive connected event", async () => {
    const receivedEvents = [];

    const req = http.request(
      `http://localhost:${serverPort}/api/notifications/stream?token=${encodeURIComponent(tokenA)}`,
      { method: "GET", headers: { Accept: "text/event-stream" } },
      (res) => {
        assert.equal(res.statusCode, 200);
        assert.equal(res.headers["content-type"], "text/event-stream");

        res.on("data", (chunk) => {
          receivedEvents.push(chunk.toString());
        });
      }
    );

    req.end();

    await new Promise((r) => setTimeout(r, 600));
    assert.ok(receivedEvents.some((e) => e.includes("event: connected")));
    req.destroy();
  });

  await t.test("2. Wholesaler creates pre-booking via HTTP -> Farmer A receives live event without refresh", async () => {
    const received = [];

    const sseReq = http.request(
      `http://localhost:${serverPort}/api/notifications/stream?token=${encodeURIComponent(tokenA)}`,
      { method: "GET", headers: { Accept: "text/event-stream" } },
      (res) => {
        res.on("data", (chunk) => {
          received.push(chunk.toString());
        });
      }
    );
    sseReq.end();

    await new Promise((r) => setTimeout(r, 400));

    // Wholesaler makes HTTP POST to create pre-booking contract with Farmer A
    const postData = JSON.stringify({
      sellerId: farmerA.id,
      cropName: "Organic Wheat",
      variety: "Sharbati",
      quantity: 150,
      unit: "quintal",
      unitPrice: 2800,
      expectedDeliveryStart: new Date(Date.now() + 86400000).toISOString(),
      expectedDeliveryEnd: new Date(Date.now() + 86400000 * 15).toISOString(),
    });

    const httpReq = http.request(
      `http://localhost:${serverPort}/api/contracts`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(postData),
          Authorization: `Bearer ${tokenWholesaler}`,
        },
      },
      (res) => {
        assert.ok(res.statusCode >= 200 && res.statusCode < 300, `Contract creation returned ${res.statusCode}`);
      }
    );
    httpReq.write(postData);
    httpReq.end();

    await new Promise((r) => setTimeout(r, 800));
    sseReq.destroy();

    const fullStreamText = received.join("\n");
    assert.ok(fullStreamText.includes("event: notification"), "Must receive notification event");
    assert.ok(fullStreamText.includes("Pre-Booking") || fullStreamText.includes("Organic Wheat"), "Must include pre-booking details");
  });

  await t.test("3. Logistics updates order status -> Farmer A receives live event without refresh", async () => {
    const received = [];

    // Create an order for Farmer A
    const orderData = JSON.stringify({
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

    let orderNumber;
    await new Promise((resolve) => {
      const oReq = http.request(
        `http://localhost:${serverPort}/api/orders`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(orderData),
            Authorization: `Bearer ${tokenWholesaler}`,
          },
        },
        (res) => {
          let b = "";
          res.on("data", (c) => (b += c));
          res.on("end", () => {
            try {
              const d = JSON.parse(b);
              orderNumber = d.order?.orderNumber || d.order?._id || d.order?.id;
            } catch (_) {}
            resolve();
          });
        }
      );
      oReq.write(orderData);
      oReq.end();
    });

    assert.ok(orderNumber, "Order number must exist");

    const sseReq = http.request(
      `http://localhost:${serverPort}/api/notifications/stream?token=${encodeURIComponent(tokenA)}`,
      { method: "GET", headers: { Accept: "text/event-stream" } },
      (res) => {
        res.on("data", (chunk) => {
          received.push(chunk.toString());
        });
      }
    );
    sseReq.end();

    await new Promise((r) => setTimeout(r, 400));

    // Logistics transitions through status steps to PICKED_UP
    const steps = ["CONFIRMED", "ASSIGNED", "EN_ROUTE_TO_PICKUP", "ARRIVED_PICKUP", "PICKED_UP"];
    for (const st of steps) {
      const transData = JSON.stringify({ targetStatus: st });
      await new Promise((resolve) => {
        const transReq = http.request(
          `http://localhost:${serverPort}/api/orders/${orderNumber}/transition`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(transData),
              Authorization: `Bearer ${tokenLogistics}`,
            },
          },
          (res) => resolve()
        );
        transReq.write(transData);
        transReq.end();
      });
    }

    await new Promise((r) => setTimeout(r, 800));
    sseReq.destroy();

    const fullStreamText = received.join("\n");
    assert.ok(fullStreamText.includes("event: notification"), "Must receive notification event");
    assert.ok(fullStreamText.includes("Picked Up") || fullStreamText.includes("Produce Picked Up"), "Must include pickup event");
  });

  await t.test("4. Payment verification occurs -> Farmer A receives live payout event without refresh", async () => {
    const received = [];

    // Create an order for Farmer A
    const orderData = JSON.stringify({
      sellerId: farmerA.id,
      items: [
        {
          cropName: "Mustard",
          quantity: 5,
          unitPrice: 6000,
          unit: "quintal",
        },
      ],
    });

    let ordRef;
    await new Promise((resolve) => {
      const oReq = http.request(
        `http://localhost:${serverPort}/api/orders`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(orderData),
            Authorization: `Bearer ${tokenWholesaler}`,
          },
        },
        (res) => {
          let b = "";
          res.on("data", (c) => (b += c));
          res.on("end", () => {
            try {
              const d = JSON.parse(b);
              ordRef = d.order?.orderNumber || d.order?._id || d.order?.id;
            } catch (_) {}
            resolve();
          });
        }
      );
      oReq.write(orderData);
      oReq.end();
    });

    let paymentId;
    let gatewayOrderId;
    const createPayData = JSON.stringify({ orderId: ordRef });
    await new Promise((resolve) => {
      const cpReq = http.request(
        `http://localhost:${serverPort}/api/payments/create-order`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(createPayData),
            Authorization: `Bearer ${tokenWholesaler}`,
          },
        },
        (res) => {
          let b = "";
          res.on("data", (c) => (b += c));
          res.on("end", () => {
            try {
              const d = JSON.parse(b);
              paymentId = d.paymentId;
              gatewayOrderId = d.gatewayOrderId;
            } catch (_) {}
            resolve();
          });
        }
      );
      cpReq.write(createPayData);
      cpReq.end();
    });

    const sseReq = http.request(
      `http://localhost:${serverPort}/api/notifications/stream?token=${encodeURIComponent(tokenA)}`,
      { method: "GET", headers: { Accept: "text/event-stream" } },
      (res) => {
        res.on("data", (chunk) => {
          received.push(chunk.toString());
        });
      }
    );
    sseReq.end();

    await new Promise((r) => setTimeout(r, 400));

    // Wholesaler verifies payment with valid test signature
    const verifyData = JSON.stringify({
      paymentId,
      razorpay_order_id: gatewayOrderId,
      razorpay_payment_id: "pay_live_test_12345",
      razorpay_signature: "test_sig_valid_123",
    });

    const vReq = http.request(
      `http://localhost:${serverPort}/api/payments/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(verifyData),
          Authorization: `Bearer ${tokenWholesaler}`,
        },
      },
      (res) => {
        assert.ok(res.statusCode >= 200 && res.statusCode < 300);
      }
    );
    vReq.write(verifyData);
    vReq.end();


    await new Promise((r) => setTimeout(r, 800));
    sseReq.destroy();

    const fullStreamText = received.join("\n");
    assert.ok(fullStreamText.includes("event: notification"), "Must receive notification event");
    assert.ok(fullStreamText.includes("Payment Received"), "Must include payment title");
    assert.ok(fullStreamText.includes("30,000"), "Must include formatted amount");
  });


  await t.test("5. Wholesaler requests produce communication time slot -> Farmer A receives live event without refresh", async () => {
    const received = [];

    // Create a produce for Farmer A
    const prodPayload = JSON.stringify({
      cropName: "Fresh Tomato",
      variety: "Hybrid",
      quantity: 80,
      unit: "quintal",
      expectedPrice: 1600,
    });

    let produceId;
    await new Promise((resolve) => {
      const pReq = http.request(
        `http://localhost:${serverPort}/api/farmer/produce`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(prodPayload),
            Authorization: `Bearer ${tokenA}`,
          },
        },
        (res) => {
          let b = "";
          res.on("data", (c) => (b += c));
          res.on("end", () => {
            try {
              const d = JSON.parse(b);
              produceId = d.produce?._id || d.produce?.id || d.data?._id || d.data?.id;
            } catch (_) {}
            resolve();
          });
        }
      );
      pReq.write(prodPayload);
      pReq.end();
    });

    assert.ok(produceId, "Produce ID must be created");

    const sseReq = http.request(
      `http://localhost:${serverPort}/api/notifications/stream?token=${encodeURIComponent(tokenA)}`,
      { method: "GET", headers: { Accept: "text/event-stream" } },
      (res) => {
        res.on("data", (chunk) => {
          received.push(chunk.toString());
        });
      }
    );
    sseReq.end();

    await new Promise((r) => setTimeout(r, 400));

    // Wholesaler requests time slot
    const slotPayload = JSON.stringify({
      date: "2026-09-25",
      startTime: "Morning (08:00 - 12:00)",
      notes: "Interested in bulk Tomato stock",
    });

    const sReq = http.request(
      `http://localhost:${serverPort}/api/buyers/farmer-produce/${produceId}/request-slot`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(slotPayload),
          Authorization: `Bearer ${tokenWholesaler}`,
        },
      },
      (res) => {
        assert.ok(res.statusCode >= 200 && res.statusCode < 300);
      }
    );
    sReq.write(slotPayload);
    sReq.end();

    await new Promise((r) => setTimeout(r, 800));
    sseReq.destroy();

    const fullStreamText = received.join("\n");
    assert.ok(fullStreamText.includes("event: notification"), "Must receive notification event");
    assert.ok(fullStreamText.includes("Inspection") || fullStreamText.includes("Slot"), "Must include slot details");
  });

  await t.test("6. Logistics delivers order -> Farmer A receives live Delivery update without refresh", async () => {
    const received = [];

    // Create an order for Farmer A
    const orderData = JSON.stringify({
      sellerId: farmerA.id,
      items: [
        {
          cropName: "Paddy",
          quantity: 20,
          unitPrice: 2200,
          unit: "quintal",
        },
      ],
    });

    let orderNumber;
    await new Promise((resolve) => {
      const oReq = http.request(
        `http://localhost:${serverPort}/api/orders`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(orderData),
            Authorization: `Bearer ${tokenWholesaler}`,
          },
        },
        (res) => {
          let b = "";
          res.on("data", (c) => (b += c));
          res.on("end", () => {
            try {
              const d = JSON.parse(b);
              orderNumber = d.order?.orderNumber || d.order?._id || d.order?.id;
            } catch (_) {}
            resolve();
          });
        }
      );
      oReq.write(orderData);
      oReq.end();
    });

    const sseReq = http.request(
      `http://localhost:${serverPort}/api/notifications/stream?token=${encodeURIComponent(tokenA)}`,
      { method: "GET", headers: { Accept: "text/event-stream" } },
      (res) => {
        res.on("data", (chunk) => {
          received.push(chunk.toString());
        });
      }
    );
    sseReq.end();

    await new Promise((r) => setTimeout(r, 400));

    // Step through to DELIVERED
    const steps = ["CONFIRMED", "ASSIGNED", "EN_ROUTE_TO_PICKUP", "ARRIVED_PICKUP", "PICKED_UP", "IN_TRANSIT", "ARRIVED_DELIVERY", "DELIVERED"];
    for (const st of steps) {
      const transData = JSON.stringify({ targetStatus: st });
      await new Promise((resolve) => {
        const transReq = http.request(
          `http://localhost:${serverPort}/api/orders/${orderNumber}/transition`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(transData),
              Authorization: `Bearer ${tokenLogistics}`,
            },
          },
          (res) => resolve()
        );
        transReq.write(transData);
        transReq.end();
      });
    }

    await new Promise((r) => setTimeout(r, 800));
    sseReq.destroy();

    const fullStreamText = received.join("\n");
    assert.ok(fullStreamText.includes("event: notification"), "Must receive notification event");
    assert.ok(fullStreamText.includes("Delivered") || fullStreamText.includes("In Transit"), "Must include delivery status");
  });

  await t.test("7. Target isolation: Farmer B does NOT receive notifications dispatched to Farmer A", async () => {
    const receivedB = [];

    const sseReqB = http.request(
      `http://localhost:${serverPort}/api/notifications/stream?token=${encodeURIComponent(tokenB)}`,
      { method: "GET", headers: { Accept: "text/event-stream" } },
      (res) => {
        res.on("data", (chunk) => {
          receivedB.push(chunk.toString());
        });
      }
    );
    sseReqB.end();

    await new Promise((r) => setTimeout(r, 400));

    // Wholesaler creates contract specifically for Farmer A
    const postData = JSON.stringify({
      sellerId: farmerA.id,
      cropName: "Special Mango",
      variety: "Alphonso",
      quantity: 50,
      unit: "quintal",
      unitPrice: 12000,
      expectedDeliveryStart: new Date(Date.now() + 86400000).toISOString(),
      expectedDeliveryEnd: new Date(Date.now() + 86400000 * 10).toISOString(),
    });

    const httpReq = http.request(
      `http://localhost:${serverPort}/api/contracts`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(postData),
          Authorization: `Bearer ${tokenWholesaler}`,
        },
      },
      (res) => {}
    );
    httpReq.write(postData);
    httpReq.end();

    await new Promise((r) => setTimeout(r, 800));
    sseReqB.destroy();

    const streamBText = receivedB.join("\n");
    assert.ok(!streamBText.includes("Special Mango"), "Farmer B must NOT receive Farmer A's notification");
  });
});

