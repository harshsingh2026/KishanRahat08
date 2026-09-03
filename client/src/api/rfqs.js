/**
 * API client for RFQ features used by both farmers and wholesalers.
 *
 * Farmer endpoints:
 *   GET  /api/rfqs/nearby         -> discover open RFQs nearby
 *   POST /api/rfqs/:id/offers     -> submit an offer
 *   GET  /api/rfqs/offers/mine    -> list my submitted offers
 *   DELETE /api/rfqs/:id/offers/:oid -> withdraw an offer
 *
 * Wholesaler endpoints (already in wholesaler.js):
 *   POST /api/rfqs                -> broadcast RFQ
 *   GET  /api/rfqs               -> list my RFQs
 *   GET  /api/rfqs/:id/offers    -> view offers on my RFQ
 *   PATCH /api/rfqs/:id/offers/:oid -> accept/reject offer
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

/** Fetch open RFQs near the farmer's location. */
export function fetchNearbyRfqs(params) {
  const qs = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, v);
  });
  const q = qs.toString();
  return request(`/rfqs/nearby${q ? `?${q}` : ""}`);
}

/** Submit an offer on an RFQ. */
export function submitRfqOffer(rfqId, payload) {
  return request(`/rfqs/${rfqId}/offers`, { method: "POST", body: payload });
}

/** List all offers the authenticated farmer has submitted. */
export function listMyRfqOffers() {
  return request("/rfqs/offers/mine");
}

/** Withdraw a pending offer. */
export function withdrawRfqOffer(rfqId, offerId) {
  return request(`/rfqs/${rfqId}/offers/${offerId}`, { method: "DELETE" });
}

/** Wholesaler: view offers on a specific RFQ. */
export function listRfqOffers(rfqId) {
  return request(`/rfqs/${rfqId}/offers`);
}

/** Wholesaler: accept or reject an offer. */
export function updateRfqOfferStatus(rfqId, offerId, status) {
  return request(`/rfqs/${rfqId}/offers/${offerId}`, {
    method: "PATCH",
    body: { status },
  });
}
