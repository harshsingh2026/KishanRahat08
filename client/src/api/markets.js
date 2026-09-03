/**
 * API client for real-time Agmarknet market rates (via the backend proxy).
 *
 * Backend route (see server/src/routes/markets.js):
 *   GET /api/markets/rates?state=...&district=...&commodity=...
 *     -> { success, notes[], rates[] }
 *
 * This is a public endpoint (no JWT required) because market rates are public
 * data. The data.gov.in API key stays on the server.
 */

function encodeFilters(state, district, commodity) {
  const params = new URLSearchParams();
  if (state) params.set("state", state);
  if (district) params.set("district", district);
  if (commodity) params.set("commodity", commodity);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

/**
 * Fetch modal / min / max market rates for the given filters.
 *
 * @param {object} [opts]
 * @param {string} [opts.state]   e.g. "Maharashtra"
 * @param {string} [opts.district] e.g. "Pune"
 * @param {string} [opts.commodity] e.g. "Wheat"
 * @returns {Promise<{ok, status, data}>}
 */
export async function fetchMarketRates({ state, district, commodity } = {}) {
  let res;
  try {
    res = await fetch(`/api/markets/rates${encodeFilters(state, district, commodity)}`, {
      headers: { Accept: "application/json" },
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
