import { getToken } from "./auth.js";

/**
 * API client for real-time Agmarknet market rates & mandi forecasts (via backend proxy).
 *
 * Backend routes:
 *   GET /api/markets/rates?state=...&district=...&commodity=...&category=...
 *   GET /api/markets/states
 *   POST /api/ai/mandi-forecast
 */

function encodeFilters({ state, district, commodity, crop, category, lat, lng } = {}) {
  const params = new URLSearchParams();
  if (state && state !== "All States") params.set("state", state);
  if (district) params.set("district", district);
  if (commodity || crop) params.set("commodity", commodity || crop);
  if (category && category !== "All") params.set("category", category);
  if (lat != null && !Number.isNaN(Number(lat))) params.set("lat", String(lat));
  if (lng != null && !Number.isNaN(Number(lng))) params.set("lng", String(lng));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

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
    const data = await res.json();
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
 * Fetch modal / min / max market rates for the given filters.
 */
export async function fetchMarketRates({ state, district, commodity, crop, category, lat, lng } = {}) {
  return request(`/markets/rates${encodeFilters({ state, district, commodity, crop, category, lat, lng })}`);
}

/**
 * Fetch supported Indian states list from backend.
 */
export async function fetchMarketStates() {
  return request("/markets/states");
}

/**
 * Ask natural language questions to the AI Mandi Forecast Assistant.
 */
export async function askMandiForecast({ question, crop = "", state = "", language = "en" }) {
  return request("/ai/mandi-forecast", {
    method: "POST",
    body: { question, crop, state, language },
    timeoutMs: 30000,
  });
}

// Aliases for compatibility
export const fetchMandiPrices = fetchMarketRates;
export const fetchMandiStates = fetchMarketStates;

