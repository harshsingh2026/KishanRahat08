import { getToken } from "./auth.js";

const DEFAULT_TIMEOUT_MS = 15000;

async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), options.timeoutMs || DEFAULT_TIMEOUT_MS) : null;

  try {
    const res = await fetch(`/api${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller ? controller.signal : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    const isTimeout = err && err.name === "AbortError";
    return {
      ok: false,
      status: isTimeout ? 504 : 0,
      data: {
        error: isTimeout ? "timeout" : "network",
        message: isTimeout
          ? "Request timed out. Please try again."
          : "Could not reach the server. Check your connection.",
      },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Fetch all expenses and cost summary for the authenticated farmer.
 * @param {Object} [params]
 * @param {string} [params.crop]
 */
export async function fetchFarmExpenses({ crop } = {}) {
  const qs = crop && crop.toLowerCase() !== "all" ? `?crop=${encodeURIComponent(crop)}` : "";
  return request(`/farmer/expenses${qs}`);
}

/**
 * Record a new farm expense.
 * @param {Object} data
 */
export async function createFarmExpense(data) {
  return request("/farmer/expenses", {
    method: "POST",
    body: data,
  });
}

/**
 * Update an existing farm expense.
 * @param {string} id
 * @param {Object} data
 */
export async function updateFarmExpense(id, data) {
  return request(`/farmer/expenses/${id}`, {
    method: "PUT",
    body: data,
  });
}

/**
 * Delete a farm expense.
 * @param {string} id
 */
export async function deleteFarmExpense(id) {
  return request(`/farmer/expenses/${id}`, {
    method: "DELETE",
  });
}

/**
 * Update expected production target (kg) for a crop.
 * @param {string} crop
 * @param {number} expectedProductionKg
 */
export async function updateCropProductionTarget(crop, expectedProductionKg) {
  return request("/farmer/expenses/crop-target", {
    method: "POST",
    body: { crop, expectedProductionKg },
  });
}

/**
 * Look up real Mandi Benchmark price from Agmarknet API (no invented prices).
 * @param {string} crop
 * @param {Object} [coords]
 */
export async function fetchMandiBenchmark(crop, { lat, lng, state } = {}) {
  if (!crop || crop.toLowerCase() === "all" || crop.toLowerCase() === "all crops") {
    return { ok: true, data: null };
  }
  const params = new URLSearchParams();
  params.set("commodity", crop);
  if (state && state !== "All States") params.set("state", state);
  if (lat != null) params.set("lat", String(lat));
  if (lng != null) params.set("lng", String(lng));

  try {
    const res = await request(`/markets/rates?${params.toString()}`);
    if (res.ok && res.data && Array.isArray(res.data.records) && res.data.records.length > 0) {
      // Find matching record with modal_price / pricePerKg
      const records = res.data.records;
      const valid = records.filter((r) => Number(r.modal_price || r.pricePerKg) > 0);
      if (valid.length > 0) {
        // Average or closest modal price per kg
        const avgPricePerKg =
          valid.reduce((acc, r) => acc + Number(r.pricePerKg || (Number(r.modal_price) / 100)), 0) / valid.length;
        const sample = valid[0];
        return {
          ok: true,
          data: {
            pricePerKg: Number(avgPricePerKg.toFixed(2)),
            mandiName: sample.market || sample.mandi || "Nearest APMC Mandi",
            state: sample.state || "",
            arrivalDate: sample.arrival_date || sample.date || "",
            recordCount: valid.length,
          },
        };
      }
    }
    return { ok: true, data: null };
  } catch {
    return { ok: false, data: null };
  }
}
