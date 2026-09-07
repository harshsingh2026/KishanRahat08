/**
 * Re-exports from markets.js for backwards compatibility.
 * All live and reference APMC market rates route through markets.js.
 */
export {
  fetchMarketRates as fetchMandiPrices,
  fetchMarketStates as fetchMandiStates,
  askMandiForecast,
} from "./markets.js";

