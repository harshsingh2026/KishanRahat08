/**
 * API client for GPS Navigation & OTP verification.
 */

import { getToken } from "./auth.js";

async function request(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api/navigation${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    return { ok: false, status: 0, data: { error: "network", message: "Network error. Could not reach server." } };
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, data };
}

export function startNavigation(payload) {
  return request("/start", { method: "POST", body: payload });
}

export function fetchTrip(navigationId) {
  return request(`/${navigationId}`);
}

export function fetchMyTrips() {
  return request("/");
}

export function updateGps(navigationId, { latitude, longitude, speed = 0, heading = 0 }) {
  return request(`/${navigationId}/gps`, { method: "POST", body: { latitude, longitude, speed, heading } });
}

export function generatePickupOtp(navigationId) {
  return request(`/${navigationId}/pickup/otp`, { method: "POST" });
}

export function verifyPickupOtp(navigationId, otp) {
  return request(`/${navigationId}/pickup/verify`, { method: "POST", body: { otp } });
}

export function generateDropoffOtp(navigationId) {
  return request(`/${navigationId}/dropoff/otp`, { method: "POST" });
}

export function verifyDropoffOtp(navigationId, otp) {
  return request(`/${navigationId}/dropoff/verify`, { method: "POST", body: { otp } });
}

export function fetchDropoffOtpStatus(navigationId) {
  return request(`/${navigationId}/dropoff/otp/status`);
}

export function completeTrip(navigationId) {
  return request(`/${navigationId}/complete`, { method: "POST" });
}

export function setPhase(navigationId, status) {
  return request(`/${navigationId}/phase`, { method: "POST", body: { status } });
}
