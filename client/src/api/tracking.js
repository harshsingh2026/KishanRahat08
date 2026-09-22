/**
 * Tracking & Order Delivery API client.
 * All calls route to real backend MongoDB endpoints.
 * No hardcoded/mock data.
 */

import { getToken } from "./auth.js";

const BASE_URL = "/api";

async function authFetch(path, options = {}) {
  const token = getToken();
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
    let data = {};
    try {
      data = await res.json();
    } catch (_) {}
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, data: { error: "network", message: "Network error. Could not reach server." } };
  }
}

/**
 * Fetch real tracking data for one order/contract.
 * Returns Shipment + NavigationTrip merged tracking: GPS, ETA, driver, OTP status.
 */
export function fetchTrackingInfo(orderId) {
  return authFetch(`/tracking/${encodeURIComponent(orderId)}`);
}

/**
 * Fetch full tracking from the orders endpoint (includes OTP state).
 */
export function fetchOrderTracking(orderId) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/tracking`);
}

/**
 * Fetch farmer's real orders from MongoDB (contracts where they are the seller).
 */
export function fetchFarmerOrders() {
  return authFetch("/orders/farmer");
}

// ─── Pickup OTP ──────────────────────────────────────────────────────────────

/**
 * Generate a pickup OTP for a specific order.
 * Returns { otpCode, expiresAt, maxAttempts }.
 * OTP is stored securely in backend (hashed); plaintext code returned once.
 */
export function generatePickupOtp(orderId) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/otp/pickup/generate`, { method: "POST" });
}

/**
 * Verify the pickup OTP entered by the farmer/driver.
 * Advances order status to in_transit on success.
 */
export function verifyPickupOtpForOrder(orderId, otp) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/otp/pickup/verify`, {
    method: "POST",
    body: JSON.stringify({ otp }),
  });
}

// ─── Delivery OTP ─────────────────────────────────────────────────────────────

/**
 * Generate a delivery OTP for a specific order.
 * Returns { otpCode, expiresAt, maxAttempts }.
 */
export function generateDeliveryOtp(orderId) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/otp/delivery/generate`, { method: "POST" });
}

/**
 * Verify the delivery OTP.
 * Marks order as delivered on success.
 */
export function verifyDeliveryOtp(orderId, otp) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/otp/delivery/verify`, {
    method: "POST",
    body: JSON.stringify({ otp }),
  });
}

// Keep old name as alias for backward compatibility
export const verifyDeliveryOtpForOrder = verifyDeliveryOtp;

// ─── Farmer Order Accept / Decline ────────────────────────────────────────────

/**
 * Farmer accepts an incoming direct order request.
 * Moves status: ORDER_REQUESTED -> ORDER_CONFIRMED.
 */
export function acceptFarmerOrder(orderId, note) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/accept`, {
    method: "POST",
    body: JSON.stringify({ note: note || "Accepted by farmer" }),
  });
}

/**
 * Farmer declines an incoming direct order request.
 * Moves status: ORDER_REQUESTED -> ORDER_DECLINED and restores listing inventory.
 */
export function declineFarmerOrder(orderId, reason) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/decline`, {
    method: "POST",
    body: JSON.stringify({ reason: reason || "Declined by farmer" }),
  });
}

// ─── Phase 3: Order Contact, Chat & WebRTC Calling ───────────────────────────

export function fetchOrderContactInfo(orderId, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return authFetch(`/orders/${encodeURIComponent(orderId)}/contact-info${qs ? `?${qs}` : ""}`);
}

export function fetchOrderMessages(orderId, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return authFetch(`/orders/${encodeURIComponent(orderId)}/messages${qs ? `?${qs}` : ""}`);
}

export function sendOrderMessage(orderId, message, extra = {}) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/messages`, {
    method: "POST",
    body: JSON.stringify({ message, ...extra }),
  });
}

export function sendOrderSignal(orderId, type, payload, callType = "voice", extra = {}) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/signal`, {
    method: "POST",
    body: JSON.stringify({ type, payload, callType, ...extra }),
  });
}

export function pollOrderSignals(orderId, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return authFetch(`/orders/${encodeURIComponent(orderId)}/signal${qs ? `?${qs}` : ""}`);
}

export function endOrderCall(orderId, extra = {}) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/call/end`, {
    method: "POST",
    body: JSON.stringify(extra),
  });
}

export function scheduleLogisticsPickup(id, scheduleData = {}) {
  return authFetch(`/logistics/shipments/${encodeURIComponent(id)}/schedule-pickup`, {
    method: "POST",
    body: JSON.stringify(scheduleData),
  });
}

// ─── Phase 14: Post-Delivery Payment Settlement ─────────────────────────────

/**
 * Settle payment for an order after delivery OTP verification.
 * Transitions: DELIVERED → PAYMENT_SETTLEMENT_PENDING → SETTLED
 */
export function settleOrderPayment(orderId, payload = {}) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/settle`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Fetch role-authorized financial breakdown for an order:
 * Order Total, Advance Paid, Remaining Amount, Payment Status, Transaction Reference.
 */
export function fetchOrderSettlement(orderId) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/settlement`);
}

// ─── Phase 15: Final Order Completion ───────────────────────────────────────

/**
 * Mark order as COMPLETED after all 6 prerequisites are verified.
 */
export function completeOrder(orderId, payload = {}) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/complete`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Fetch final order completion summary tailored by user role:
 * Farmer (Sale Completed, Earnings, Transaction),
 * Bulk Buyer (Order Completed, Invoice/Order Summary, Transaction),
 * Logistics (Delivery Completed, Delivery History, Applicable Payment Status).
 */
export function fetchOrderCompletion(orderId) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/completion`);
}

// ─── Phase 16: Real History API Clients ─────────────────────────────────────

/**
 * Fetch real Farmer History from MongoDB:
 * - Active Orders
 * - Completed Sales (exactly once deduplicated)
 * - Earnings & Transactions
 */
export function fetchFarmerHistory(params = {}) {
  const qs = new URLSearchParams(params).toString();
  return authFetch(`/orders/farmer/history${qs ? `?${qs}` : ""}`);
}

/**
 * Fetch real Bulk Buyer / Wholesaler History from MongoDB:
 * - Active Purchases
 * - Completed Orders (exactly once deduplicated)
 * - Payments Breakdown
 */
export function fetchBulkBuyerHistory(params = {}) {
  const qs = new URLSearchParams(params).toString();
  return authFetch(`/orders/buyer/history${qs ? `?${qs}` : ""}`);
}

/**
 * Fetch real Logistics Partner History from MongoDB:
 * - Active Deliveries
 * - Completed Deliveries (exactly once deduplicated)
 * - Payment Status
 */
export function fetchLogisticsHistory(params = {}) {
  const qs = new URLSearchParams(params).toString();
  return authFetch(`/logistics/history${qs ? `?${qs}` : ""}`);
}

/**
 * Fetch unified order history according to user role.
 */
export function fetchOrderHistory(params = {}) {
  const qs = new URLSearchParams(params).toString();
  return authFetch(`/orders/history${qs ? `?${qs}` : ""}`);
}

// ─── Phase 17: Post-Completion Feedback API Clients ─────────────────────────

/**
 * Submit feedback for a COMPLETED order.
 * Target types: 'farmer', 'buyer', 'logistics'
 */
export function submitOrderFeedback(orderId, feedbackData = {}) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/feedback`, {
    method: "POST",
    body: JSON.stringify(feedbackData),
  });
}

/**
 * Fetch all feedback submitted for a specific completed order.
 */
export function fetchOrderFeedback(orderId) {
  return authFetch(`/orders/${encodeURIComponent(orderId)}/feedback`);
}

/**
 * Fetch public aggregated feedback and rating summary for a user.
 */
export function fetchUserReputation(userId) {
  return authFetch(`/feedback/user/${encodeURIComponent(userId)}`);
}

/**
 * Fetch feedback given and received by authenticated user.
 */
export function fetchMyFeedback() {
  return authFetch("/feedback/my-feedback");
}



