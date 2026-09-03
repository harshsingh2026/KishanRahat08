import { getToken } from "./auth.js";

const DEFAULT_TIMEOUT_MS = 15000;

async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json" };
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
 * Fetch Mandi rates with optional filters: state, district, commodity, category.
 */
export async function fetchMandiPrices({ state = "", district = "", commodity = "", category = "" } = {}) {
  const params = new URLSearchParams();
  if (state && state !== "All States") params.set("state", state);
  if (district) params.set("district", district);
  if (commodity) params.set("commodity", commodity);
  if (category && category !== "All") params.set("category", category);

  const queryStr = params.toString();
  return request(`/mandi/prices${queryStr ? `?${queryStr}` : ""}`);
}

/**
 * Fetch list of supported Indian states.
 */
export async function fetchMandiStates() {
  return request("/mandi/states");
}

/**
 * Ask natural language questions to the AI Mandi Forecast Assistant.
 */
export async function askMandiForecast({ question, crop = "", state = "" }) {
  return request("/ai/mandi-forecast", {
    method: "POST",
    body: { question, crop, state },
    timeoutMs: 30000,
  });
}
