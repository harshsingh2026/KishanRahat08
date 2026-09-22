/**
 * API client for the Live Crop Inspection Call module.
 *
 * Backend routes (see server/src/routes/inspections.js):
 *   GET   /api/inspections/produce-info/:produceId  -> produce + available slots
 *   POST  /api/inspections/book                     -> buyer books an inspection slot
 *   GET   /api/inspections/mine?role=farmer|buyer   -> my bookings
 *   GET   /api/inspections/:id                      -> single booking detail
 *   PATCH /api/inspections/:id/status               -> confirm / reject / cancel
 *   POST  /api/inspections/:id/join                 -> validate slot window, join room
 *   POST  /api/inspections/:id/signal               -> send WebRTC offer/answer/ICE
 *   GET   /api/inspections/:id/signal               -> poll signaling inbox
 *   POST  /api/inspections/:id/end                  -> mark call completed
 */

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
    return { ok: false, status: 0, data: { error: "network" } };
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, data };
}

/** Produce/slot info shown before booking an inspection. */
export function getInspectionProduceInfo(produceId) {
  return request(`/inspections/produce-info/${encodeURIComponent(produceId)}`);
}

/** Book an inspection slot as a wholesaler/retailer buyer. */
export function bookInspection(payload) {
  return request("/inspections/book", { method: "POST", body: payload });
}

/** List my inspection bookings (pass role="farmer" or role="buyer"). */
export function listMyInspections(role) {
  const qs = role ? `?role=${encodeURIComponent(role)}` : "";
  return request(`/inspections/mine${qs}`);
}

/** Fetch a single inspection booking. */
export function getInspection(id) {
  return request(`/inspections/${encodeURIComponent(id)}`);
}

/** Confirm/reject/cancel: { status: "confirm"|"reject"|"cancel", note? } */
export function updateInspectionStatus(id, status, note) {
  return request(`/inspections/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: { status, note },
  });
}

/** Join the live inspection session (validates slot window server-side). */
export function joinInspection(id) {
  return request(`/inspections/${encodeURIComponent(id)}/join`, { method: "POST" });
}

/** Send a WebRTC signaling message: { type, payload }. */
export function sendSignal(id, type, payload) {
  return request(`/inspections/${encodeURIComponent(id)}/signal`, {
    method: "POST",
    body: { type, payload },
  });
}

/** Poll incoming WebRTC signaling messages. Resolves to { ok, data: { messages } }. */
export function pollSignals(id) {
  return request(`/inspections/${encodeURIComponent(id)}/signal`);
}

/** End the live inspection call and mark it completed. */
export function endInspection(id) {
  return request(`/inspections/${encodeURIComponent(id)}/end`, { method: "POST" });
}