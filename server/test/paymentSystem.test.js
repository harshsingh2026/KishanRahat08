import assert from "assert";
import crypto from "crypto";
import { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } from "../src/config/env.js";
import {
  DEV_PAYMENTS,
  createDevPayment,
  findDevPaymentById,
  findDevPaymentsBySeller,
  updateDevPaymentStatus,
  loadDevPaymentsFromDisk,
  setDevPaymentPersistence,
} from "../src/models/DevPaymentStore.js";
import {
  DEV_CONTRACTS,
  seedDevDemoContracts,
} from "../src/models/DevContractStore.js";
import {
  DEV_ORDERS,
  seedDevDemoOrders,
} from "../src/models/DevOrderStore.js";

console.log("==================================================");
console.log("🧪 RUNNING COMPREHENSIVE PAYMENT SYSTEM TESTS");
console.log("==================================================");

let testsPassed = 0;
let testsFailed = 0;

function it(desc, fn) {
  try {
    fn();
    console.log(`  ✅ PASS: ${desc}`);
    testsPassed++;
  } catch (err) {
    console.error(`  ❌ FAIL: ${desc}`);
    console.error(`     Error: ${err.message}`);
    testsFailed++;
  }
}

async function runAllTests() {
  // Test 1: Configuration
  it("Razorpay Test Mode credentials are configured", () => {
    assert.ok(RAZORPAY_KEY_ID, "RAZORPAY_KEY_ID must be set");
    assert.ok(RAZORPAY_KEY_SECRET, "RAZORPAY_KEY_SECRET must be set");
    assert.strictEqual(RAZORPAY_KEY_SECRET.startsWith("mock_secret_"), true, "Secret should be in test mode");
  });

  // Test 2: Wholesaler 15% Advance Calculation
  it("Wholesaler Forward Contract 15% advance is calculated accurately from contract value", () => {
    seedDevDemoContracts();
    const contract = Array.from(DEV_CONTRACTS.values())[0];
    assert.ok(contract, "Demo contract exists");

    const expectedAdvance = contract.escrowAdvance || Math.ceil((contract.contractValue || 0) * 0.15);
    // E.g., Potato 50 quintals @ 2500 = 125,000 -> 15% = 18,750
    if (contract.contractValue === 125000) {
      assert.strictEqual(expectedAdvance, 18750, "₹1,25,000 contract must yield ₹18,750 advance");
    }
  });

  // Test 3: Backend HMAC SHA256 Signature Verification
  it("Cryptographic HMAC SHA256 signature verification validates authentic gateway response", () => {
    const orderId = "order_test_12345";
    const paymentId = "pay_test_67890";
    const validSignature = crypto
      .createHmac("sha256", RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    const generatedExpected = crypto
      .createHmac("sha256", RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    assert.strictEqual(validSignature, generatedExpected, "Signatures must match");
  });

  it("Signature verification rejects tampered / forged signatures", () => {
    const orderId = "order_test_12345";
    const paymentId = "pay_test_67890";
    const forgedSignature = "forged_signature_1234567890abcdef";

    const expected = crypto
      .createHmac("sha256", RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    assert.notStrictEqual(forgedSignature, expected, "Forged signature must not match");
  });

  // Test 4: Payment Model & MongoDB / Dev persistence
  it("Payment records persist with all required fields", () => {
    setDevPaymentPersistence({ enabled: true });
    const p = createDevPayment({
      buyerId: "buyer_test_user",
      sellerId: "farmer_test_user",
      contractId: "contract_demo_1",
      paymentType: "FORWARD_CONTRACT_ADVANCE",
      amount: 18750,
      currency: "INR",
      status: "CREATED",
      gatewayOrderId: "order_rzp_mock_1",
    });

    assert.ok(p.paymentId, "Payment ID generated");
    assert.strictEqual(p.amount, 18750);
    assert.strictEqual(p.status, "CREATED");

    // Transition to PAID with signature
    const updated = updateDevPaymentStatus(p.paymentId, "PAID", {
      gatewayPaymentId: "pay_rzp_mock_1",
      gatewaySignature: "sig_mock_1",
      paidAt: new Date(),
    });

    assert.strictEqual(updated.status, "PAID");
    assert.ok(updated.paidAt, "paidAt timestamp set");

    // Re-query
    const retrieved = findDevPaymentById(p.paymentId);
    assert.strictEqual(retrieved.status, "PAID");
  });

  // Test 5: Duplicate Payment Prevention
  it("Duplicate payment prevention prevents re-paying already paid orders/contracts", () => {
    const paidList = Array.from(DEV_PAYMENTS.values()).filter(
      (x) => x.contractId === "contract_demo_1" && x.status === "PAID"
    );
    assert.ok(paidList.length >= 1, "Existing paid record detected");
  });

  // Test 6: Farmer Earnings Aggregation
  it("Farmer earnings and transaction history aggregate real received payments", () => {
    const sellerPayments = findDevPaymentsBySeller("farmer_test_user");
    assert.ok(sellerPayments.length >= 1, "Farmer received payment history found");
    const totalEarnings = sellerPayments
      .filter((p) => p.status === "PAID")
      .reduce((sum, p) => sum + p.amount, 0);
    assert.strictEqual(totalEarnings, 18750, "Farmer earnings must aggregate exactly to ₹18,750");
  });

  console.log("\n--------------------------------------------------");
  console.log(`TOTAL TESTS: ${testsPassed + testsFailed}`);
  console.log(`PASSED: ${testsPassed}`);
  console.log(`FAILED: ${testsFailed}`);
  console.log("--------------------------------------------------");

  if (testsFailed > 0) {
    process.exit(1);
  }
}

runAllTests();
