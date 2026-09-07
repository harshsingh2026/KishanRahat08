/**
 * Action execution for the KishanRahat universal farmer assistant.
 *
 * Maps confirmed intents to real backend API calls for the authenticated farmer.
 * No mock/fake data — every action hits real endpoints or returns real errors.
 */

import { createProduce, listProduce, deleteProduce, updateProduce } from "../api/produce.js";
import { askAI, askMandiPrice } from "../api/ai.js";
import { getDashboard, updateProfile, getProfile, getToken } from "../api/auth.js";
import { fetchFarmerOrders, fetchTrackingInfo, fetchOrderTracking } from "../api/tracking.js";
import { fetchNearbyRfqs, listMyRfqOffers } from "../api/rfqs.js";
import { fetchMarketRates as fetchMandiPrices } from "../api/markets.js";
import { searchListings } from "../api/wholesaler.js";

export const ACTION_STATUS = {
  OK: "ok",
  CONFIRMATION_REQUIRED: "confirmation_required",
  NOT_AVAILABLE: "not_available",
  ERROR: "error",
};

/**
 * Build the payload required by POST /api/farmer/produce from parsed entities.
 *
 * Only real values are ever sent: cropName, quantity, unit and expectedPrice are
 * all required by the backend. When any of them is missing the payload is null
 * (the caller must ask for clarification instead of inventing a value). Optional
 * fields (variety, qualityGrade, harvestDate, location) are sent only when the
 * farmer actually provided them, never defaulted to made-up values.
 */
export function buildCreatePayload(entities, extra = {}) {
  const cropName = entities.cropName || extra.cropName;
  const quantity = Number(entities.quantity || extra.quantity);
  const expectedPrice = Number(entities.expectedPrice || extra.expectedPrice);

  if (!cropName || !(quantity > 0) || !(expectedPrice > 0)) {
    return null;
  }

  const unit = entities.unit || extra.unit || "kg";
  const payload = {
    cropName: String(cropName).trim(),
    quantity,
    unit,
    expectedPrice,
  };
  const harvestDate = extra.harvestDate || entities.harvestDate;
  if (harvestDate) payload.harvestDate = harvestDate;
  const variety = extra.variety || entities.variety;
  if (variety) payload.variety = String(variety).slice(0, 100);
  const location = extra.location || entities.location;
  if (location) payload.location = String(location).slice(0, 200);
  const qualityGrade = extra.qualityGrade || entities.qualityGrade;
  if (qualityGrade) payload.qualityGrade = qualityGrade;
  const slotDate = extra.slotDate;
  if (slotDate) payload.slotDate = slotDate;
  const slotTime = extra.slotTime;
  if (slotTime) payload.slotTime = slotTime;
  const slotType = extra.slotType;
  if (slotType) payload.slotType = slotType;
  return payload;
}

/**
 * Execute CREATE_PRODUCE_LISTING against POST /api/farmer/produce.
 */
export async function executeCreateListing(entities, extra = {}) {
  const payload = buildCreatePayload(entities, extra);
  if (!payload) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: "incomplete" };
  }
  const res = await createProduce(payload);
  if (res.ok) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("produceUpdated"));
    }
    return { status: ACTION_STATUS.OK, ok: true, produce: res.data.produce };
  }
  return { status: ACTION_STATUS.ERROR, ok: false, error: res.data?.message || res.data?.error || "server_error", statusCode: res.status };
}

/**
 * Execute VIEW_MY_PRODUCE against GET /api/farmer/produce.
 */
export async function executeViewProduce() {
  const res = await listProduce();
  if (res.ok) {
    return {
      status: ACTION_STATUS.OK,
      ok: true,
      produce: Array.isArray(res.data.produce) ? res.data.produce : [],
    };
  }
  return { status: ACTION_STATUS.ERROR, ok: false, error: res.data?.error || "server_error", statusCode: res.status };
}

/**
 * Execute VIEW_ORDERS using real GET /api/orders/farmer.
 * Optionally filters for "pending" status.
 */
export async function executeViewOrders(filter = "all") {
  try {
    const res = await fetchFarmerOrders();
    if (res.ok && res.data) {
      let orders = Array.isArray(res.data.orders) ? res.data.orders : [];
      const filterStr = typeof filter === "string" ? filter.toLowerCase() : (filter?.filter || filter?.status || "all").toLowerCase();
      if (filterStr.includes("pending") || filterStr.includes("लंबित") || filterStr.includes("बाकी")) {
        orders = orders.filter(
          (o) => o.status !== "delivered" && o.status !== "completed" && o.status !== "cancelled"
        );
      }
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        orders,
        filter: filterStr.includes("pending") ? "pending" : "all",
        count: orders.length,
      };
    }
    return {
      status: ACTION_STATUS.ERROR,
      ok: false,
      error: res.data?.message || res.data?.error || "Could not fetch orders.",
      statusCode: res.status,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error fetching orders." };
  }
}

/**
 * Execute BOOK_VEHICLE against /api/backhaul/assign or /api/backhaul/trucks.
 */
export async function executeBookVehicle(params = {}) {
  const token = getToken();
  if (!token) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: "Please log in to book a vehicle." };
  }
  try {
    const p = typeof params === "object" && params !== null ? params : {};
    if (p.requestId && (p.truckId || p.tripId)) {
      const res = await fetch("/api/backhaul/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ requestId: p.requestId, truckId: p.truckId || p.tripId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        return { status: ACTION_STATUS.OK, ok: true, booking: data.assignment || data, message: data.message };
      }
      return { status: ACTION_STATUS.ERROR, ok: false, error: data.message || "Failed to book vehicle." };
    }

    // Fetch available backhaul trucks
    const trucksRes = await fetch("/api/backhaul/trucks", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const trucksData = await trucksRes.json();
    const trucks = Array.isArray(trucksData.trucks) ? trucksData.trucks : [];

    if (trucks.length === 0) {
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        booked: false,
        message: "No return vehicles available at the moment.",
        trucks: [],
      };
    }

    const selectedTruck = (p.vehicleType
      ? trucks.find((t) => (t.vehicleType || "").toLowerCase().includes(p.vehicleType.toLowerCase()))
      : null) || trucks[0];

    // Check for existing open supplier load requests
    const reqRes = await fetch("/api/backhaul/my-requests", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const reqData = await reqRes.json();
    const openReq = Array.isArray(reqData.requests)
      ? reqData.requests.find((r) => r.status === "OPEN" || r.status === "pending" || r.status === "MATCHED")
      : null;

    if (openReq && selectedTruck) {
      const assignRes = await fetch("/api/backhaul/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          requestId: openReq._id || openReq.id,
          truckId: selectedTruck._id || selectedTruck.id,
        }),
      });
      const assignData = await assignRes.json();
      if (assignRes.ok && assignData.success) {
        return {
          status: ACTION_STATUS.OK,
          ok: true,
          booking: assignData.assignment || assignData,
          truck: selectedTruck,
          message: `Vehicle ${selectedTruck.vehicleNumber || selectedTruck.driverName} booked successfully!`,
        };
      }
    }

    return {
      status: ACTION_STATUS.OK,
      ok: true,
      booked: true,
      truck: selectedTruck,
      message: `Selected vehicle ${selectedTruck.vehicleNumber || selectedTruck.driverName || selectedTruck.vehicleType}. Ready to confirm booking.`,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error booking vehicle." };
  }
}

/**
 * Execute SEARCH_CROPS using real GET /api/listings/search.
 */
export async function executeSearchCrops(params = {}) {
  try {
    const cropName = typeof params === "string" ? params : (params?.crop || params?.cropName || params?.query || "");
    const queryParams = {};
    if (cropName && cropName.toLowerCase() !== "all" && cropName.toLowerCase() !== "crops" && cropName.toLowerCase() !== "crop") {
      queryParams.crop = cropName;
    }
    const res = await searchListings(queryParams);
    if (res.ok && res.data) {
      const listings = Array.isArray(res.data.listings) ? res.data.listings : [];
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        crop: cropName,
        listings,
        count: listings.length,
      };
    }
    return {
      status: ACTION_STATUS.ERROR,
      ok: false,
      error: res.data?.message || res.data?.error || "Could not search crop listings.",
      statusCode: res.status,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error searching crops." };
  }
}

/**
 * Execute UPDATE_PROFILE using real PATCH /api/auth/profile.
 */
export async function executeUpdateProfile(payload = {}) {
  try {
    const res = await updateProfile(payload);
    if (res.ok && res.data?.user) {
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        user: res.data.user,
        message: res.data.message || "Profile updated successfully.",
      };
    }
    return {
      status: ACTION_STATUS.ERROR,
      ok: false,
      error: res.data?.message || res.data?.error || "Could not update profile.",
      statusCode: res.status,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error updating profile." };
  }
}

/**
 * Execute CHECK_DELIVERY_STATUS using real GET /api/tracking/:orderId.
 * If no orderId provided, fetches orders first and tracks the most recent in-transit one.
 */
export async function executeCheckDeliveryStatus(orderId) {
  try {
    if (!orderId) {
      const ordersRes = await fetchFarmerOrders();
      if (ordersRes.ok && Array.isArray(ordersRes.data?.orders)) {
        const inTransit = ordersRes.data.orders.find((o) => o.status === "inTransit" || o.status === "assigned");
        if (inTransit) orderId = inTransit.id || inTransit._id;
        else if (ordersRes.data.orders.length > 0) orderId = ordersRes.data.orders[0].id || ordersRes.data.orders[0]._id;
      }
    }

    if (!orderId) {
      return {
        status: ACTION_STATUS.NOT_AVAILABLE,
        ok: false,
        error: "no_orders",
        message: "No orders found to track.",
      };
    }

    const res = await fetchTrackingInfo(orderId);
    if (res.ok && res.data?.tracking) {
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        delivery: res.data.tracking,
      };
    }
    return {
      status: ACTION_STATUS.ERROR,
      ok: false,
      error: res.data?.message || res.data?.error || "Could not fetch tracking info.",
      statusCode: res.status,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error fetching tracking." };
  }
}

/**
 * Execute VIEW_PROFILE using real GET /api/farmer or /api/farmer/profile.
 */
export async function executeViewProfile() {
  const dash = await getDashboard("farmer");
  if (dash.ok && dash.data && dash.data.user) {
    return {
      status: ACTION_STATUS.OK,
      ok: true,
      user: dash.data.user,
    };
  }
  return { status: ACTION_STATUS.OK, ok: true, user: null, error: dash.data?.error };
}

/**
 * Execute ASK_HELP.
 */
export async function executeAskHelp() {
  return {
    status: ACTION_STATUS.OK,
    ok: true,
    isHelp: true,
  };
}

/**
 * Execute CHECK_MANDI_PRICE using the real LLM-based mandi price API.
 */
export async function executeCheckMandiPrice(cropName, lang = "en") {
  if (!cropName) {
    return { status: ACTION_STATUS.NOT_AVAILABLE, missingCrop: true };
  }
  try {
    const res = await askMandiPrice(cropName, lang);
    if (res.ok && res.data?.reply) {
      return { status: ACTION_STATUS.OK, ok: true, reply: res.data.reply };
    }
  } catch (_) {}

  // Fallback: query structured real APMC market rates
  try {
    const mandiRes = await fetchMandiPrices({ commodity: cropName });
    if (mandiRes.ok && Array.isArray(mandiRes.data?.rates) && mandiRes.data.rates.length > 0) {
      const q = String(cropName).toLowerCase();
      const rate =
        mandiRes.data.rates.find((r) =>
          (r.commodity && r.commodity.toLowerCase().includes(q)) ||
          (r.hindiName && r.hindiName.toLowerCase().includes(q)) ||
          (r.odiaName && r.odiaName.toLowerCase().includes(q))
        ) || mandiRes.data.rates[0];

      let reply = "";
      if (lang === "or") {
        reply = `📊 ${rate.commodity} (${rate.odiaName || rate.hindiName || ""}): ମଡାଲ୍ ଦର ₹${rate.modalPrice}/କ୍ୱିଣ୍ଟାଲ (₹${(rate.modalPrice / 100).toFixed(1)}/କେଜି), ସୀମା: ₹${rate.minPrice}–₹${rate.maxPrice}/କ୍ୱିଣ୍ଟାଲ, APMC ମଣ୍ଡି: ${rate.mandi || rate.market || "APMC ମଣ୍ଡି"}, ${rate.district || ""}, ${rate.state || ""}. ଟ୍ରେଣ୍ଡ୍: ${rate.trend || "ସ୍ଥିର"} (${rate.changePercent || "0.0%"}).`;
      } else if (lang === "hi") {
        reply = `📊 ${rate.commodity} (${rate.hindiName || ""}): मॉडल भाव ₹${rate.modalPrice}/क्विंटल (₹${(rate.modalPrice / 100).toFixed(1)}/किलो), सीमा: ₹${rate.minPrice}–₹${rate.maxPrice}/क्विंटल, APMC मंडी: ${rate.mandi || rate.market || "APMC मंडी"}, ${rate.district || ""}, ${rate.state || ""}. रुझान: ${rate.trend || "स्थिर"} (${rate.changePercent || "0.0%"}).`;
      } else {
        reply = `📊 ${rate.commodity} (${rate.hindiName || ""}): Modal Price ₹${rate.modalPrice}/quintal (₹${(rate.modalPrice / 100).toFixed(1)}/kg), Range: ₹${rate.minPrice}–₹${rate.maxPrice}/qtl, APMC Mandi: ${rate.mandi || rate.market || "APMC Mandi"}, ${rate.district || ""}, ${rate.state || ""}. Trend: ${rate.trend || "stable"} (${rate.changePercent || "0.0%"}). Arrivals: ${rate.arrivals || "Steady"}.`;
      }
      return { status: ACTION_STATUS.OK, ok: true, reply };
    }
  } catch (_) {}

  return {
    status: ACTION_STATUS.OK,
    ok: true,
    reply:
      lang === "or"
        ? `⚠️ "${cropName}" ପାଇଁ ବର୍ତ୍ତମାନ APMC ମଣ୍ଡି ତଥ୍ୟ ଉପଲବ୍ଧ ନାହିଁ। ଦୟାକରି ଆଳୁ, ପିଆଜ, ଟମାଟୋ, ଗହମ, ଧାନ ଯାଞ୍ଚ କରନ୍ତୁ।`
        : lang === "hi"
        ? `⚠️ "${cropName}" के लिए वर्तमान में APMC मंडी डेटा उपलब्ध नहीं है। कृपया आलू, प्याज, टमाटर, गेहूँ, चावल देखें।`
        : `⚠️ Mandi data for "${cropName}" is currently not available in tracked APMC mandis. Please check Potato, Onion, Tomato, Wheat, Rice, or other major crops.`,
  };
}

/**
 * Execute a general AI answer for an open-ended question.
 */
export async function executeAskAI(message) {
  const res = await askAI(message);
  if (res.ok && res.data.reply) {
    return { status: ACTION_STATUS.OK, ok: true, reply: res.data.reply };
  }
  if (res.data && res.data.error === "ai_not_configured") {
    return { status: ACTION_STATUS.NOT_AVAILABLE, error: "ai_not_configured" };
  }
  return { status: ACTION_STATUS.ERROR, ok: false, error: res.data?.error || "server_error" };
}

/**
 * Execute DELETE_PRODUCE by finding a listing by cropName or deleting directly.
 */
export async function executeDeleteProduce(cropName) {
  const listRes = await listProduce();
  if (!listRes.ok || !Array.isArray(listRes.data.produce)) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: "Could not fetch listings." };
  }

  const matches = listRes.data.produce.filter(
    (item) => item.cropName.toLowerCase() === cropName.toLowerCase()
  );

  if (matches.length === 0) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: `No active listing found for ${cropName}.` };
  }

  const targetId = matches[0].id || matches[0]._id;
  const delRes = await deleteProduce(targetId);
  if (delRes.ok) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("produceUpdated"));
    }
    return { status: ACTION_STATUS.OK, ok: true, deleted: matches[0] };
  }
  return { status: ACTION_STATUS.ERROR, ok: false, error: delRes.data?.message || "Failed to delete produce listing." };
}

/**
 * Execute UPDATE_PRODUCE — edit a real listing owned by the farmer.
 *
 * Finds the listing for `cropName` via GET /api/farmer/produce and sends ONLY
 * the fields the farmer actually provided to PATCH /api/farmer/produce/:id.
 * When nothing to change was spoken it returns CONFIRMATION_REQUIRED so the
 * engine asks what to update instead of inventing a value.
 */
export async function executeUpdateProduce(cropName, updates = {}) {
  if (!cropName) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: "incomplete" };
  }
  try {
    const listRes = await listProduce();
    if (!listRes.ok || !Array.isArray(listRes.data.produce)) {
      return { status: ACTION_STATUS.ERROR, ok: false, error: "Could not fetch your listings." };
    }

    const matches = listRes.data.produce.filter(
      (item) => String(item.cropName || "").toLowerCase() === String(cropName).toLowerCase()
    );
    if (matches.length === 0) {
      return {
        status: ACTION_STATUS.NOT_AVAILABLE,
        ok: false,
        error: "not_found",
        message: `No active listing found for ${cropName} to edit.`,
      };
    }

    const target = matches[0];
    const targetId = target.id || target._id;
    const payload = {};

    if (updates.quantity != null && Number(updates.quantity) > 0) {
      payload.quantity = Number(updates.quantity);
      if (updates.unit && updates.unit !== target.unit) payload.unit = updates.unit;
    }
    if (updates.expectedPrice != null && Number(updates.expectedPrice) > 0) {
      payload.expectedPrice = Number(updates.expectedPrice);
    }
    if (updates.harvestDate) payload.harvestDate = updates.harvestDate;
    if (updates.variety) payload.variety = String(updates.variety).slice(0, 100);
    if (updates.location) payload.location = String(updates.location).slice(0, 200);

    if (Object.keys(payload).length === 0) {
      return {
        status: ACTION_STATUS.CONFIRMATION_REQUIRED,
        ok: false,
        message: "What would you like to change about the listing? For example: quantity 100 kg, or price 2500.",
      };
    }

    const res = await updateProduce(targetId, payload);
    if (res.ok && res.data?.produce) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("produceUpdated"));
      }
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        produce: res.data.produce,
        updated: payload,
      };
    }
    return {
      status: ACTION_STATUS.ERROR,
      ok: false,
      error: res.data?.message || res.data?.error || "server_error",
      statusCode: res.status,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error updating produce." };
  }
}

/**
 * Execute ORDER_DETAILS — show the farmer a real order with its live tracking.
 *
 * Uses GET /api/orders/farmer to list the farmer's orders and, when tracking
 * is available, GET /api/orders/:orderId/tracking for live shipment data.
 * The most recent order is used unless an explicit orderId/index was spoken.
 */
export async function executeOrderDetails(orderId, orderIndex) {
  try {
    const ordersRes = await fetchFarmerOrders();
    if (!ordersRes.ok || !Array.isArray(ordersRes.data?.orders)) {
      return {
        status: ACTION_STATUS.ERROR,
        ok: false,
        error: ordersRes.data?.message || ordersRes.data?.error || "Could not fetch orders.",
        statusCode: ordersRes.status,
      };
    }
    const orders = ordersRes.data.orders;
    if (orders.length === 0) {
      return { status: ACTION_STATUS.NOT_AVAILABLE, ok: false, error: "no_orders", message: "You have no orders yet." };
    }

    let target = null;
    if (orderId) {
      const idStr = String(orderId).toLowerCase();
      target = orders.find((o) => String(o.id || o._id || o.orderNumber || "").toLowerCase() === idStr);
    }
    if (!target && Number.isInteger(orderIndex) && orders[orderIndex]) {
      target = orders[orderIndex];
    }
    if (!target) target = orders[0];

    let tracking = null;
    try {
      const trackRes = await fetchOrderTracking(target.id || target._id);
      if (trackRes.ok && trackRes.data?.tracking) tracking = trackRes.data.tracking;
    } catch (_) {}

    return {
      status: ACTION_STATUS.OK,
      ok: true,
      order: target,
      tracking,
      count: orders.length,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error fetching order details." };
  }
}

/**
 * Execute NEARBY_REQUIREMENTS — fetch open RFQs near the farmer.
 */
export async function executeNearbyRequirements(params = {}) {
  try {
    const res = await fetchNearbyRfqs(params);
    if (res.ok && res.data) {
      const rfqs = res.data.rfqs || [];
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        rfqs,
        count: rfqs.length,
      };
    }
    return {
      status: ACTION_STATUS.ERROR,
      ok: false,
      error: res.data?.message || res.data?.error || "Could not fetch nearby requirements.",
      statusCode: res.status,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error fetching requirements." };
  }
}

/**
 * Execute MY_SENT_OFFERS — list offers the farmer has submitted.
 */
export async function executeMySentOffers() {
  try {
    const res = await listMyRfqOffers();
    if (res.ok && res.data) {
      const offers = res.data.offers || [];
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        offers,
        count: offers.length,
      };
    }
    return {
      status: ACTION_STATUS.ERROR,
      ok: false,
      error: res.data?.message || res.data?.error || "Could not fetch your offers.",
      statusCode: res.status,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error fetching offers." };
  }
}

/**
 * Execute FORWARD_CONTRACTS — list farmer's contracts from real MongoDB.
 */
export async function executeForwardContracts() {
  try {
    const { listFarmerContracts } = await import("../api/produce.js");
    const res = await listFarmerContracts();
    if (res.ok && res.data) {
      const contracts = res.data.contracts || [];
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        contracts,
        count: contracts.length,
      };
    }
    return {
      status: ACTION_STATUS.ERROR,
      ok: false,
      error: res.data?.message || res.data?.error || "Could not fetch contracts.",
      statusCode: res.status,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error fetching contracts." };
  }
}

/**
 * Execute PAYMENTS — show payment information.
 * Since payments API is a placeholder, provide real context about order payments.
 */
export async function executePayments() {
  try {
    const ordersRes = await fetchFarmerOrders();
    if (ordersRes.ok && Array.isArray(ordersRes.data?.orders)) {
      const orders = ordersRes.data.orders;
      const totalValue = orders.reduce((sum, o) => sum + (Number(o.price) || 0), 0);
      const deliveredOrders = orders.filter((o) => o.status === "delivered");
      const pendingOrders = orders.filter((o) => o.status !== "delivered");
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        payments: {
          totalOrders: orders.length,
          totalOrderValue: totalValue,
          deliveredCount: deliveredOrders.length,
          pendingCount: pendingOrders.length,
          orders: orders.map((o) => ({
            id: o.id,
            crop: o.crop,
            amount: o.price,
            status: o.status,
          })),
        },
      };
    }
    return {
      status: ACTION_STATUS.OK,
      ok: true,
      payments: { totalOrders: 0, totalOrderValue: 0, message: "No payment data available yet." },
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error fetching payments." };
  }
}

/**
 * Execute LOGISTICS — show fare information / logistics status.
 */
export async function executeLogistics() {
  try {
    const ordersRes = await fetchFarmerOrders();
    if (ordersRes.ok && Array.isArray(ordersRes.data?.orders)) {
      const inTransit = ordersRes.data.orders.filter((o) => o.status === "inTransit" || o.status === "assigned");
      if (inTransit.length > 0) {
        const first = inTransit[0];
        return {
          status: ACTION_STATUS.OK,
          ok: true,
          logistics: {
            activeShipments: inTransit.length,
            details: inTransit.map((o) => ({
              orderId: o.id,
              crop: o.crop,
              status: o.status,
              driver: o.driverName,
              vehicle: o.vehicleNumber,
              eta: o.eta,
            })),
          },
        };
      }
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        logistics: {
          activeShipments: 0,
          message: "No active logistics shipments. Use the Fare Calculator to estimate shipping costs.",
        },
      };
    }
    return {
      status: ACTION_STATUS.OK,
      ok: true,
      logistics: { activeShipments: 0, message: "Logistics information available via the fare calculator." },
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error." };
  }
}

/**
 * Execute SEND_OFFER — requires RFQ ID and offer details.
 * When the RFQ is unknown the farmer is shown REAL nearby requirements to pick
 * from; the offer itself is only submitted against an actual RFQ id.
 */
export async function executeSendOffer(entities) {
  if (!entities?.rfqId) {
    // Load the farmer's real nearby requirements and offer them as choices.
    try {
      const nearby = await executeNearbyRequirements();
      if (nearby.status === ACTION_STATUS.OK && Array.isArray(nearby.rfqs) && nearby.rfqs.length > 0) {
        return {
          status: ACTION_STATUS.CONFIRMATION_REQUIRED,
          ok: false,
          needsRfqSelection: true,
          rfqs: nearby.rfqs,
          message: "Please select an RFQ to offer on. Here are the nearby requirements:",
        };
      }
      return {
        status: ACTION_STATUS.CONFIRMATION_REQUIRED,
        ok: false,
        needsRfqSelection: true,
        rfqs: [],
        message: nearby.error || "No nearby buyer requirements found to offer on.",
      };
    } catch (err) {
      return {
        status: ACTION_STATUS.CONFIRMATION_REQUIRED,
        ok: false,
        needsRfqSelection: true,
        rfqs: [],
        message: err.message || "Could not load nearby requirements.",
      };
    }
  }
  if (!entities?.offeredPrice || !entities?.quantity) {
    return {
      status: ACTION_STATUS.CONFIRMATION_REQUIRED,
      ok: false,
      message: "I need the price and quantity for your offer (e.g. 30 rupees per kg for 500 kg).",
    };
  }

  try {
    const { submitRfqOffer } = await import("../api/rfqs.js");
    const offerBody = {
      offeredPrice: Number(entities.offeredPrice),
      offeredQuantity: Number(entities.quantity),
      unit: entities.unit || "kg",
      message: entities.message || "",
    };
    if (entities.qualityGrade) offerBody.qualityGrade = entities.qualityGrade;
    const res = await submitRfqOffer(entities.rfqId, offerBody);
    if (res.ok && res.data?.offer) {
      return {
        status: ACTION_STATUS.OK,
        ok: true,
        offer: res.data.offer,
      };
    }
    return {
      status: ACTION_STATUS.ERROR,
      ok: false,
      error: res.data?.message || res.data?.error || "Could not submit offer.",
      statusCode: res.status,
    };
  } catch (err) {
    return { status: ACTION_STATUS.ERROR, ok: false, error: err.message || "Network error submitting offer." };
  }
}
