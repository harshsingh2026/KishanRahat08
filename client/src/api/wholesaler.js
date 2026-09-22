/**
 * API client for Wholesaler marketplace features: produce discovery (geospatial
 * radius search), Reverse Demand RFQs, Forward Contract pre-booking,
 * and Multi-Farm Cluster Aggregation.
 *
 * Backend routes:
 *   GET  /api/listings/search  -> geospatial produce discovery
 *   POST /api/rfqs             -> broadcast a Reverse Demand RFQ
 *   GET  /api/rfqs             -> list my RFQs
 *   GET  /api/rfqs/slabs       -> quantity slab definitions
 *   POST /api/contracts        -> create a forward contract pre-booking
 *   GET  /api/contracts        -> list my contracts
 *   GET  /api/contracts/preview-> compute escrow advance
 *   PATCH /api/contracts/:id/status -> advance contract status
 *   POST /api/clusters         -> create a cluster purchase from multiple farmers
 *   GET  /api/clusters         -> list my cluster purchases
 *   GET  /api/clusters/:id     -> fetch a single cluster
 *   PATCH /api/clusters/:id/status -> advance cluster status
 *
 * All requests attach the JWT; role (wholesaler) is enforced server-side.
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

/**
 * Geospatial produce discovery.
 * @param {object} params { lng, lat, radiusKm?, grade?, minQty?, maxQty?,
 *                          crop?, sort? }
 * Resolves to { ok, status, data: { success, count, listings[] } }.
 */
export function searchListings(params) {
  const qs = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, v);
  });
  return request(`/listings/search?${qs.toString()}`);
}

/**
 * Fetch real-time active farmer produce listings from MongoDB for Wholesaler dashboard.
 * @param {object} [params] { crop, grade, sort }
 */
export function getFarmerProduce(params) {
  const qs = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, v);
  });
  const queryStr = qs.toString() ? `?${qs.toString()}` : "";
  return request(`/buyers/farmer-produce${queryStr}`);
}

/** Broadcast a Reverse Demand RFQ. */
export function createRfq(payload) {
  return request("/rfqs", { method: "POST", body: payload });
}

/** List the authenticated wholesaler's RFQs. */
export function listRfqs() {
  return request("/rfqs");
}

/** Fetch quantity slab definitions. */
export function getSlabs() {
  return request("/rfqs/slabs");
}

/** Compute escrow advance for a contract value. */
export function previewEscrow(value, escrowPercent) {
  const qs = new URLSearchParams({ value });
  if (escrowPercent !== undefined && escrowPercent !== null) qs.set("escrowPercent", escrowPercent);
  return request(`/contracts/preview?${qs.toString()}`);
}

/** Create a forward contract pre-booking. */
export function createContract(payload) {
  return request("/contracts", { method: "POST", body: payload });
}

/** List the authenticated wholesaler's contracts. */
export function listContracts() {
  return request("/contracts");
}

/** Advance a contract status. */
export function updateContractStatus(id, payload) {
  return request(`/contracts/${id}/status`, { method: "PATCH", body: payload });
}

// ─── Multi-Farm Cluster Aggregation ────────────────────────────────────────

/**
 * Create a cluster purchase from multiple farmer listings.
 * @param {object} payload { cropName, items: [{ listingId, quantity, unitPrice }], deliveryAddress?, deliveryCoordinates?, preferredDeliveryDate?, notes? }
 */
export function createCluster(payload) {
  return request("/clusters", { method: "POST", body: payload });
}

/** List the authenticated wholesaler's cluster purchases. */
export function listClusters() {
  return request("/clusters");
}

/** Fetch a single cluster by ID. */
export function getCluster(id) {
  return request(`/clusters/${id}`);
}

/** Advance a cluster status. */
export function updateClusterStatus(id, payload) {
  return request(`/clusters/${id}/status`, { method: "PATCH", body: payload });
}

/**
 * Select logistics mode for a contract.
 * @param {string} id Contract ID
 * @param {{ logisticsMode: "PLATFORM"|"SELF_PICKUP", pickupLocation?: string, pickupDateTime?: string }} payload
 */
export function selectLogistics(id, payload) {
  return request(`/contracts/${id}/logistics`, { method: "POST", body: payload });
}

/** Request verification for authenticated wholesaler. */
export function verifyWholesalerProfile() {
  return request("/buyers/verify", { method: "POST" });
}

/** Fetch verification status for authenticated wholesaler. */
export function getVerificationStatus() {
  return request("/buyers/verification-status", { method: "GET" });
}

// ─── Wholesaler Communication Slot Request ─────────────────────────────────

/**
 * Fetch available communication slots for a produce listing.
 * @param {string} produceId
 */
export function getFarmerProduceSlots(produceId) {
  return request(`/buyers/farmer-produce/${produceId}/slots`, { method: "GET" });
}

/**
 * Wholesaler requests an available communication slot with the farmer.
 * @param {string} produceId
 * @param {{ slotId?: string, date?: string, startTime?: string, endTime?: string, notes?: string }} payload
 */
export function requestProduceCommunicationSlot(produceId, payload) {
  return request(`/buyers/farmer-produce/${produceId}/request-slot`, {
    method: "POST",
    body: payload,
  });
}

// ─── Direct Orders / Purchase Flow ──────────────────────────────────────────

/**
 * Place a real bulk order / purchase request for a produce listing.
 * @param {object} payload
 */
export function placeOrder(payload) {
  return request("/orders", { method: "POST", body: payload });
}

/**
 * List all orders placed by the authenticated bulk buyer / wholesaler.
 */
export function listBuyerOrders() {
  return request("/orders/buyer");
}

/**
 * Arrange / book logistics for a confirmed order.
 * @param {object} payload
 */
export function bookLogistics(payload) {
  return request("/logistics/book", { method: "POST", body: payload });
}

/**
 * Calculate standard fare preview.
 * @param {object} payload
 */
export function calculateLogisticsFare(payload) {
  return request("/logistics/fare/calculate", { method: "POST", body: payload });
}



