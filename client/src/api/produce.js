/**
 * API client for the Farmer Produce module.
 *
 * Backend routes (see server/src/routes/farmer.js):
 *   POST /api/farmer/produce  -> create a listing (JWT + farmer role required)
 *   GET  /api/farmer/produce  -> list the authenticated farmer's listings
 *
 * The client attaches the JWT via the shared `request` helper. It never sends
 * a farmerId: the backend always derives the owner from the authenticated
 * token, so a caller cannot create a listing for another farmer.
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
 * Create a produce listing for the authenticated farmer.
 * @param {object} payload  { cropName, quantity, unit, expectedPrice,
 *                            harvestDate, variety?, qualityGrade?, location?,
 *                            videoUrl?, cropVideoUrl?, images? }
 */
export function createProduce(payload) {
  return request("/farmer/produce", { method: "POST", body: payload });
}

/**
 * Upload a short crop video file or blob (max 30MB, <= 30 seconds).
 * Backend route: POST /api/farmer/upload-video
 * @param {File|Blob} fileOrBlob
 */
export async function uploadCropVideo(fileOrBlob) {
  const formData = new FormData();
  const filename = fileOrBlob.name || `crop_vid_${Date.now()}.webm`;
  formData.append("video", fileOrBlob, filename);

  const headers = {};
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch("/api/farmer/upload-video", {
      method: "POST",
      headers,
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: { error: "network_error", message: err.message || "Failed to upload video." },
    };
  }
}

/**
 * List the authenticated farmer's produce listings.
 * Resolves to { ok, status, data } where data = { success, count, produce[] }.
 */
export function listProduce() {
  return request("/farmer/produce");
}

/**
 * Delete a produce listing by ID for the authenticated farmer.
 */
export function deleteProduce(id) {
  return request(`/farmer/produce/${id}`, { method: "DELETE" });
}

/**
 * Update a produce listing by ID for the authenticated farmer.
 */
export function updateProduce(id, updates) {
  return request(`/farmer/produce/${id}`, { method: "PATCH", body: updates });
}

// ─── Forward Contracts (farmer side) ────────────────────────────────────────

/**
 * List forward contracts where the authenticated farmer is the seller.
 * @param {string} [status] Optional status filter.
 */
export function listFarmerContracts(status) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  return request(`/farmer/contracts${qs}`);
}

/**
 * Fetch a single contract by ID (farmer must be the seller).
 */
export function getFarmerContract(id) {
  return request(`/farmer/contracts/${id}`);
}

/**
 * Update a contract's status from the farmer's side.
 * Allowed: active, in_progress, delivered, cancelled.
 * @param {string} id       Contract ID
 * @param {string} status   New status
 * @param {string} [note]   Optional note
 */
export function updateFarmerContractStatus(id, status, note) {
  return request(`/farmer/contracts/${id}/status`, {
    method: "PATCH",
    body: { status, note },
  });
}

// ─── Produce Communication Slots (Farmer Side) ─────────────────────────────

/**
 * Add communication slot(s) to a produce listing.
 */
export function addProduceCommunicationSlot(produceId, slotData) {
  return request(`/farmer/produce/${produceId}/slots`, {
    method: "POST",
    body: slotData,
  });
}

/**
 * Get communication slots for a produce listing.
 */
export function getProduceCommunicationSlots(produceId) {
  return request(`/farmer/produce/${produceId}/slots`);
}

/**
 * Update slot status (e.g. confirmed or cancelled).
 */
export function updateProduceCommunicationSlot(produceId, slotId, status) {
  return request(`/farmer/produce/${produceId}/slots/${slotId}`, {
    method: "PATCH",
    body: { status },
  });
}

/**
 * Delete a slot from a produce listing.
 */
export function deleteProduceCommunicationSlot(produceId, slotId) {
  return request(`/farmer/produce/${produceId}/slots/${slotId}`, {
    method: "DELETE",
  });
}


