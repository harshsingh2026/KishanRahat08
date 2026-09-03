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
