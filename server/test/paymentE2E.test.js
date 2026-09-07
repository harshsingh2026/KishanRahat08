import http from "http";
import crypto from "crypto";
import { RAZORPAY_KEY_SECRET } from "../src/config/env.js";

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(`http://localhost:3000/api${path}`, options, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });
    req.on("error", reject);
    if (options.body) {
      req.write(JSON.stringify(options.body));
    }
    req.end();
  });
}

async function runE2ETests() {
  console.log("==================================================");
  console.log("🧪 RUNNING E2E PAYMENT INTEGRATION TESTS");
  console.log("==================================================");

  let passed = 0;
  let failed = 0;

  function test(name, ok, details = "") {
    if (ok) {
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${name} ${details}`);
      failed++;
    }
  }

  // 1. Config endpoint
  const configRes = await request("/payments/config");
  test(
    "GET /api/payments/config returns public keyId and hides secret key",
    configRes.status === 200 && configRes.data?.keyId === "rzp_test_TZ3gBvIi8w9phm" && !configRes.data?.secret
  );

  // 2. Unauthorized attempt
  const unauthRes = await request("/payments/my-payments");
  test("Protected payment route rejects unauthorized requests with 401", unauthRes.status === 401);

  // 3. Login as Wholesaler
  let wsToken = null;
  const wsMobile = "9899000003";
  let wsLogin = await request("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: { mobile: wsMobile, password: "password123", role: "wholesaler" },
  });
  if (wsLogin.status === 200 && wsLogin.data?.token) {
    wsToken = wsLogin.data.token;
  }
  test("Wholesaler login/auth successful & JWT token acquired", Boolean(wsToken));

  // 4. Create a fresh Forward Contract (Value: ₹1,25,000, 15% Advance: ₹18,750)
  const createContractRes = await request("/contracts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${wsToken}`,
      "Content-Type": "application/json",
    },
    body: {
      sellerId: "6a9e2e2b078049490e367723",
      cropName: "Potato",
      quantity: 50,
      unit: "quintal",
      unitPrice: 2500,
      escrowPercent: 15,
      expectedDeliveryStart: new Date().toISOString(),
      expectedDeliveryEnd: new Date(Date.now() + 7 * 86400000).toISOString(),
    },
  });
  const createdContract = createContractRes.data?.contract;
  test("Forward contract pre-booking draft created (₹1,25,000 value)", Boolean(createdContract));

  if (createdContract) {
    const contractId = createdContract.id || createdContract._id;

    // 5. Create Payment Order for 15% advance
    const createOrderRes = await request("/payments/create-order", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${wsToken}`,
        "Content-Type": "application/json",
      },
      body: {
        contractId,
        paymentType: "FORWARD_CONTRACT_ADVANCE",
      },
    });

    const orderAmount = createOrderRes.data?.amount || createOrderRes.data?.data?.amount;
    const paymentId = createOrderRes.data?.paymentId || createOrderRes.data?.data?.paymentId;
    const gatewayOrderId = createOrderRes.data?.gatewayOrderId || createOrderRes.data?.data?.gatewayOrderId;

    test(
      "POST /api/payments/create-order calculates 15% advance (₹18,750 for ₹1,25,000)",
      (createOrderRes.status === 200 || createOrderRes.status === 201) && orderAmount === 18750
    );

    if (gatewayOrderId) {
      // 6. Test Signature Verification with HMAC SHA256
      const validSignature = crypto
        .createHmac("sha256", RAZORPAY_KEY_SECRET)
        .update(`${gatewayOrderId}|pay_test_wholesaler_advance`)
        .digest("hex");

      // Test bad signature
      const badVerify = await request("/payments/verify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${wsToken}`,
          "Content-Type": "application/json",
        },
        body: {
          paymentId,
          contractId,
          paymentType: "FORWARD_CONTRACT_ADVANCE",
          razorpay_order_id: gatewayOrderId,
          razorpay_payment_id: "pay_test_wholesaler_advance",
          razorpay_signature: "tampered_fake_signature_hex",
        },
      });
      test("Backend rejects invalid / tampered signature with 400", badVerify.status === 400);

      // Test good signature
      const goodVerify = await request("/payments/verify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${wsToken}`,
          "Content-Type": "application/json",
        },
        body: {
          paymentId,
          contractId,
          paymentType: "FORWARD_CONTRACT_ADVANCE",
          razorpay_order_id: gatewayOrderId,
          razorpay_payment_id: "pay_test_wholesaler_advance",
          razorpay_signature: validSignature,
        },
      });
      const verifyStatus = goodVerify.data?.payment?.status || goodVerify.data?.data?.payment?.status;
      test(
        "Backend verifies valid Razorpay signature and marks payment status PAID",
        goodVerify.status === 200 && verifyStatus === "PAID"
      );

      // 7. Duplicate Payment Prevention
      const duplicateOrderRes = await request("/payments/create-order", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${wsToken}`,
          "Content-Type": "application/json",
        },
        body: {
          contractId,
          paymentType: "FORWARD_CONTRACT_ADVANCE",
        },
      });
      test(
        "Duplicate payment attempt on already paid contract returns 409 Conflict",
        duplicateOrderRes.status === 409
      );
    }
  }

  // 8. Farmer Earnings
  const farmerMobile = "9899000001";
  let farmerLogin = await request("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: { mobile: farmerMobile, password: "password123", role: "farmer" },
  });
  let farmerToken = farmerLogin.data?.token;
  test("Farmer login/auth successful & JWT token acquired", Boolean(farmerToken));

  const earningsRes = await request("/payments/seller-earnings", {
    headers: { Authorization: `Bearer ${farmerToken}` },
  });
  const totalReceived = earningsRes.data?.totalReceived ?? earningsRes.data?.data?.totalReceived;
  test(
    "Farmer earnings API aggregates real received payments history",
    earningsRes.status === 200 && typeof totalReceived === "number"
  );

  // 9. Consumer / Retailer order placement & payment
  const retMobile = "9899000004";
  let retLogin = await request("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: { mobile: retMobile, password: "password123", role: "retailer" },
  });
  let retToken = retLogin.data?.token;
  if (!retToken) {
    const rReg = await request("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: { name: "Kirana Store", mobile: retMobile, password: "password123", role: "retailer", location: "Delhi" },
    });
    retToken = rReg.data?.token;
  }
  test("Retailer login/auth successful & JWT token acquired", Boolean(retToken));

  const placeOrderRes = await request("/retailer/orders", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${retToken}`,
      "Content-Type": "application/json",
    },
    body: {
      sourcingMode: "KIRANA",
      items: [
        { cropName: "Tomato", quantity: 20, unit: "kg", unitPrice: 40 },
      ],
      deliveryAddress: "Shop 4, Main Market, Delhi",
    },
  });
  const createdOrder = placeOrderRes.data?.order;
  test("Retailer marketplace order created successfully", Boolean(createdOrder));

  if (createdOrder) {
    // Create order payment
    const createRetPay = await request("/payments/create-order", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${retToken}`,
        "Content-Type": "application/json",
      },
      body: {
        orderId: createdOrder.id || createdOrder._id,
        paymentType: "MARKETPLACE_ORDER",
      },
    });
    const retAmount = createRetPay.data?.amount || createRetPay.data?.data?.amount;
    const retPayId = createRetPay.data?.paymentId || createRetPay.data?.data?.paymentId;
    const retGatewayOrderId = createRetPay.data?.gatewayOrderId || createRetPay.data?.data?.gatewayOrderId;

    test(
      "Retailer order payment calculated on backend (20kg @ ₹40 = ₹800)",
      (createRetPay.status === 200 || createRetPay.status === 201) && retAmount === 800
    );

    if (retGatewayOrderId) {
      const retSig = crypto
        .createHmac("sha256", RAZORPAY_KEY_SECRET)
        .update(`${retGatewayOrderId}|pay_test_retailer_order`)
        .digest("hex");

      const verifyRetPay = await request("/payments/verify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${retToken}`,
          "Content-Type": "application/json",
        },
        body: {
          paymentId: retPayId,
          orderId: createdOrder.id || createdOrder._id,
          paymentType: "MARKETPLACE_ORDER",
          razorpay_order_id: retGatewayOrderId,
          razorpay_payment_id: "pay_test_retailer_order",
          razorpay_signature: retSig,
        },
      });
      const retVerifyStatus = verifyRetPay.data?.payment?.status || verifyRetPay.data?.data?.payment?.status;
      test(
        "Retailer order verified and status updated to paid",
        verifyRetPay.status === 200 && retVerifyStatus === "PAID"
      );

      // Verify duplicate prevention on order
      const dupRetPay = await request("/payments/create-order", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${retToken}`,
          "Content-Type": "application/json",
        },
        body: {
          orderId: createdOrder.id || createdOrder._id,
          paymentType: "MARKETPLACE_ORDER",
        },
      });
      test(
        "Duplicate payment attempt on already paid order returns 409 Conflict",
        dupRetPay.status === 409
      );
    }
  }

  console.log("--------------------------------------------------");
  console.log(`TOTAL E2E TESTS: ${passed + failed}`);
  console.log(`PASSED: ${passed}`);
  console.log(`FAILED: ${failed}`);
  console.log("--------------------------------------------------");

  if (failed > 0) process.exit(1);
}

runE2ETests().catch((err) => {
  console.error("E2E Test Execution Error:", err);
  process.exit(1);
});
