import { getToken } from "./auth.js";

async function request(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    return {
      ok: false,
      status: 0,
      data: { error: "network", message: "Server is unreachable. Please check your connection." },
    };
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, data };
}

/**
 * Load the Razorpay Checkout JavaScript SDK if not already present.
 */
export function loadRazorpaySDK() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      return resolve(true);
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Get public Razorpay config (keyId, currency, mode)
 */
export function getPaymentConfig() {
  return request("/payments/config");
}

/**
 * Create a backend payment & Razorpay order
 */
export function createPaymentOrder(payload) {
  return request("/payments/create-order", {
    method: "POST",
    body: payload,
  });
}

/**
 * Verify payment signature on backend
 */
export function verifyPayment(payload) {
  return request("/payments/verify", {
    method: "POST",
    body: payload,
  });
}

/**
 * Cancel a payment
 */
export function cancelPayment(payload) {
  return request("/payments/cancel", {
    method: "POST",
    body: payload,
  });
}

/**
 * Fetch payments made by current authenticated user
 */
export function getMyPayments() {
  return request("/payments/my-payments");
}

/**
 * Fetch earnings & received payments for farmer / seller
 */
export function getSellerEarnings() {
  return request("/payments/seller-earnings");
}

/**
 * Fetch a single payment by ID
 */
export function getPaymentById(id) {
  return request(`/payments/${id}`);
}

/**
 * ============================================================================
 * PAYMENT ACCOUNTS / METHODS MANAGEMENT
 * Real MongoDB backed, JWT authenticated, masked data
 * ============================================================================
 */

/**
 * Fetch all saved payment accounts for the logged-in user
 */
export function getPaymentAccounts() {
  return request("/payment-accounts");
}

/**
 * Add a new Bank Account or UPI ID
 * @param {Object} payload - { accountType: 'bank_account'|'upi', accountHolderName, bankName, accountNumber, ifscCode, branchName, upiId }
 */
export function addPaymentAccount(payload) {
  return request("/payment-accounts", {
    method: "POST",
    body: payload,
  });
}

/**
 * Update an existing payment account
 * @param {string} id
 * @param {Object} payload - { accountHolderName, bankName, branchName, isPrimary }
 */
export function updatePaymentAccount(id, payload) {
  return request(`/payment-accounts/${id}`, {
    method: "PUT",
    body: payload,
  });
}

/**
 * Remove / soft-delete a payment account
 * @param {string} id
 */
export function deletePaymentAccount(id) {
  return request(`/payment-accounts/${id}`, {
    method: "DELETE",
  });
}

/**
 * Mark a payment account as Primary
 * @param {string} id
 */
export function setPrimaryPaymentAccount(id) {
  return request(`/payment-accounts/${id}/set-primary`, {
    method: "POST",
  });
}

