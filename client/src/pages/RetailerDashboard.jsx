import WholesalerReputationEngine from "../components/WholesalerReputationEngine.jsx";
import FairPriceAuditor from "../components/FairPriceAuditor.jsx";
import { useEffect, useState, useCallback, useRef } from "react";
import { Navigate, Link, useNavigate, useSearchParams } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getToken } from "../api/auth.js";
import RazorpayPaymentModal from "../components/RazorpayPaymentModal.jsx";
import InspectionBookingModal from "../components/InspectionBookingModal.jsx";
import InspectionBookingsView from "../components/InspectionBookingsView.jsx";
import PaymentAccountsManager from "../components/PaymentAccountsManager.jsx";

const MODES = {
  CONSUMER: {
    key: "CONSUMER", label: "Consumer", emoji: "🛒",
    title: "Consumer Mode", desc: "Fresh produce — 1–10 kg per item",
    minQty: 1, maxQty: 10, defaultQty: 1, defaultTarget: 100, color: "#16a34a",
    bannerClass: "dm-consumer", btnClass: "dm-consumer-btn",
    activeClass: "dm-active-consumer", cardClass: "",
    priceClass: "dm-price", inputClass: "dm-qty-input",
  },
  KIRANA: {
    key: "KIRANA", label: "Kirana", emoji: "🏪",
    title: "Kirana / Bulk Mode", desc: "Sub-wholesale — 10–100 kg per item — Bulk pricing",
    minQty: 10, maxQty: 100, defaultQty: 10, defaultTarget: 500, color: "#d97706",
    bannerClass: "dm-kirana", btnClass: "dm-kirana-btn",
    activeClass: "dm-active-kirana", cardClass: "dm-kirana-card",
    priceClass: "dm-price dm-kirana-price", inputClass: "dm-qty-input dm-kirana-input",
  },
};

/* ──── Feature card definitions ──── */
const RETAILER_FEATURE_DEFS = [
  {
    id: "sourcing",
    titleKey: "featRetSourcingTitle",
    descKey: "featRetSourcingDesc",
    tagKey: "featRetSourcingTag",
    icon: "\u26A1",
  },
  {
    id: "groupbuy",
    titleKey: "featRetGroupbuyTitle",
    descKey: "featRetGroupbuyDesc",
    tagKey: "featRetGroupbuyTag",
    icon: "\uD83D\uDC69\u200D\uD83E\uDD1D\u200D\uD83D\uDC68",
  },
  {
    id: "fairprice",
    titleKey: "featRetFairpriceTitle",
    descKey: "featRetFairpriceDesc",
    tagKey: "featRetFairpriceTag",
    icon: "\uD83D\uDCCA",
  },
  {
    id: "reputation",
    titleKey: "featRetReputationTitle",
    descKey: "featRetReputationDesc",
    tagKey: "featRetReputationTag",
    icon: "\u2B50",
  },
  {
id: "payments",
    titleKey: "featRetPaymentsTitle",
    titleFallback: "Orders & Payments",
    descKey: "featRetPaymentsDesc",
    descFallback: "Direct sourcing marketplace orders and instant Razorpay checkout.",
    tagKey: "featRetPaymentsTag",
    tagFallback: "Instant Settlement",
    icon: "\uD83D\uDCB3",
  },
  {
    id: "inspections",
    titleKey: "featRetInspectionTitle",
    titleFallback: "Live Crop Inspection",
    descKey: "featRetInspectionDesc",
    descFallback: "Book a live video/audio inspection slot on produce listings before placing a bulk order.",
    tagKey: "featRetInspectionTag",
    tagFallback: "Live Video Calls",
    icon: "🎥",
  },
];

async function apiRequest(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    let data = {};
    try { data = await res.json(); } catch { data = {}; }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: "network" } };
  }
}

function fetchListings(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") qs.set(k, v); });
  return apiRequest(`/listings/search?${qs.toString()}`);
}
function placeOrder(payload) { return apiRequest("/retailer/orders", { method: "POST", body: payload }); }
function fetchOrders() { return apiRequest("/retailer/orders"); }
function fetchGroupOrders(mode) { return apiRequest(`/group-orders${mode ? `?mode=${mode}` : ""}`); }
function createGroupOrder(payload) { return apiRequest("/group-orders", { method: "POST", body: payload }); }
function joinGroupOrder(id, payload) { return apiRequest(`/group-orders/${id}/join`, { method: "POST", body: payload }); }

function formatINR(n) { return `\u20b9${Number(n || 0).toLocaleString("en-IN")}`; }
function effectivePrice(listing, mode) {
  const base = listing.price || 0;
  return mode === "KIRANA" ? Math.round(base * 0.95 * 100) / 100 : base;
}

function ProductCard({ listing, mode, onAddToCart, onBookInspection, t }) {
  const cfg = MODES[mode];
  const [qty, setQty] = useState(String(cfg.defaultQty));
  const [err, setErr] = useState("");
  const price = effectivePrice(listing, mode);
  const id = listing.id || listing._id;

  function handleAdd() {
    const q = Number(qty);
    if (!Number.isFinite(q) || q < cfg.minQty || q > cfg.maxQty) {
      setErr(t("rdEnterRange", { min: cfg.minQty, max: cfg.maxQty }));
      return;
    }
    setErr("");
    onAddToCart({ listingId: id, cropName: listing.cropName, variety: listing.variety || "",
      unitPrice: price, unit: "kg", quantity: q, farmerName: listing.farmerName || "Farmer" });
    setQty(String(cfg.defaultQty));
  }

  return (
    <div className={`dm-product-card ${cfg.cardClass}`} id={`product-${id}`}>
      <div>
        <div className="dm-crop-name">
          {"\uD83C\uDF31"} {listing.cropName}
          {listing.variety ? <span style={{ fontWeight: 400, fontSize: 14, color: "#64748b" }}> ({listing.variety})</span> : null}
        </div>
        <div className="dm-crop-meta">
          {listing.farmerName || "Verified Farmer"} &nbsp;&middot;&nbsp;
          {listing.locationName || listing.locationLabel || t("nearby")} &nbsp;&middot;&nbsp;
          {t("rdGradeLabel")} <strong>{listing.qualityGrade || "B"}</strong><br />
          {t("rdAvailableLabel")} <strong>{listing.quantity} {listing.unit || t("unitKg")}</strong>
        </div>
      </div>
      <div className="dm-price-row">
        <span className={cfg.priceClass}>{formatINR(price)}</span>
        <span style={{ fontSize: 12, color: "#94a3b8" }}>{t("rdPerKg")}</span>
        {mode === "KIRANA" && <span className="dm-bulk-badge">{t("rdBulkBadge")}</span>}
      </div>
      <div className="dm-qty-row">
        <input id={`qty-${id}`} type="number" className={cfg.inputClass}
          min={cfg.minQty} max={cfg.maxQty} step={mode === "KIRANA" ? 5 : 1}
          value={qty} onChange={(e) => { setQty(e.target.value); setErr(""); }} />
        <span className="dm-qty-hint">{cfg.minQty}&ndash;{cfg.maxQty} {t("unitKg")}</span>
      </div>
      {err && <div style={{ fontSize: 12, color: "#dc2626" }}>{err}</div>}
      <button id={`add-to-cart-${id}`} type="button" className={`dm-add-btn ${cfg.btnClass}`} onClick={handleAdd}>
        + {t("rdAddToCart")}
      </button>
      {onBookInspection && (
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{ width: "100%", marginTop: 6, fontSize: 12, padding: "7px 10px", border: "1.5px solid #16a34a", color: "#166534", fontWeight: 700, borderRadius: 8 }}
          onClick={() => onBookInspection(listing)}
        >
          🎥 {t("inspBookInspectionShort")}
        </button>
      )}
    </div>
  );
}

function GroupOrderCard({ group, mode, currentUser, onJoinSuccess, t }) {
  const cfg = MODES[mode];
  const [joinQty, setJoinQty] = useState(String(cfg.defaultQty));
  const [joining, setJoining] = useState(false);
  const [joinErr, setJoinErr] = useState("");
  const [joinMsg, setJoinMsg] = useState("");

  const percent = Math.min(100, Math.round((group.currentQuantity / group.targetQuantity) * 100));
  const remaining = Math.max(0, group.targetQuantity - group.currentQuantity);
  const isLocked = group.status === "locked" || group.currentQuantity >= group.targetQuantity;
  const isMember = group.members?.some((m) => String(m.userId) === String(currentUser?._id || currentUser?.id));
  const savingsPerKg = Math.max(0, group.normalPrice - group.groupPrice);

  async function handleJoin(e) {
    e.preventDefault();
    const q = Number(joinQty);
    if (!Number.isFinite(q) || q < cfg.minQty || q > cfg.maxQty) {
      setJoinErr(t("rdSelectRangeForMode", { min: cfg.minQty, max: cfg.maxQty, mode }));
      return;
    }
    setJoinErr(""); setJoinMsg(""); setJoining(true);
    const res = await joinGroupOrder(group.id || group._id, { quantity: q });
    setJoining(false);

    if (res.ok) {
      setJoinMsg(res.data.message || t("rdSuccessfullyJoinedGroup"));
      if (onJoinSuccess) onJoinSuccess(res.data.groupOrder);
    } else {
      setJoinErr(res.data.message || t("rdCouldNotJoinGroup"));
    }
  }

  return (
    <div className={`gb-card ${isLocked ? "gb-locked" : ""}`} id={`group-card-${group.id || group._id}`}>
      <div className="gb-card-head">
        <div>
          <div className="gb-crop-title">
            {"\uD83E\uDD66"} {group.cropName} {group.variety ? `(${group.variety})` : ""}
          </div>
          <span style={{ fontSize: 12, color: "#64748b" }}>
            {t("rdHost")} <strong>{group.creatorName}</strong> &middot; {"\uD83D\uDCCD"} {group.pickupLocation || "Community Hub"}
          </span>
        </div>
        <span className={`gb-status-pill ${isLocked ? "locked" : "active"}`}>
          {isLocked ? `\uD83C\uDFAF ${t("rdLockedWholesale")}` : `\u26A1 ${t("rdActivePool")}`}
        </span>
      </div>

      {/* Price comparison */}
      <div className="gb-price-box">
        <div>
          <span className="gb-price-old">{formatINR(group.normalPrice)}/kg</span>
          <br />
          <span className="gb-price-group">{formatINR(group.groupPrice)}</span>
          <span style={{ fontSize: 12, color: "#64748b" }}>/kg</span>
        </div>
        {savingsPerKg > 0 && (
          <span className="gb-price-savings">
            {t("rdSavePerKg", { amount: formatINR(savingsPerKg), percent: Math.round((savingsPerKg / group.normalPrice) * 100) })}
          </span>
        )}
      </div>

      {/* Progress bar */}
      <div className="gb-progress-container">
        <div className="gb-progress-labels">
          <span>{"\uD83D\uDCE0"} {t("rdPooled")} <strong>{group.currentQuantity} {group.unit || t("unitKg")}</strong></span>
          <span>{t("rdTarget")} <strong>{group.targetQuantity} {group.unit || t("unitKg")}</strong></span>
        </div>
        <div className="gb-progress-bar-bg">
          <div className="gb-progress-bar-fill" style={{ width: `${percent}%` }} />
        </div>
        <div style={{ fontSize: 12, display: "flex", justifyContent: "space-between", color: "#64748b" }}>
          <span>{percent}% {t("rdReached")}</span>
          <span>{isLocked ? t("rdTargetReached") : t("rdRemaining", { remaining, unit: group.unit || t("unitKg") })}</span>
        </div>
      </div>

      {/* Members chips */}
      <div className="gb-members-preview">
        <div style={{ fontWeight: 700, marginBottom: 4 }}>
          {"\uD83D\uDC65"} {t("rdJoinedMembers", { count: group.members?.length || 0 })}
        </div>
        <div>
          {group.members?.map((m, idx) => (
            <span key={idx} className="gb-member-chip">
              {m.userName}: <strong>{m.quantity} {t("unitKg")}</strong>
            </span>
          ))}
        </div>
      </div>

      {/* Delivery date */}
      <div style={{ fontSize: 12, color: "#475569" }}>
        {"\uD83D\uDCC5"} {t("rdTargetDeliveryDate")} <strong>{new Date(group.deliveryDate).toLocaleDateString("en-IN")}</strong>
      </div>

      {/* Feedback messages */}
      {joinErr && <div className="form-error" style={{ fontSize: 12 }}>{joinErr}</div>}
      {joinMsg && <div className="form-ok" style={{ fontSize: 12 }}>{joinMsg}</div>}

      {/* Status lock confirmation or Join Form */}
      {isLocked ? (
        <div style={{ background: "#dcfce7", border: "1.5px solid #16a34a", padding: 12, borderRadius: 10, fontSize: 13, color: "#166534" }}>
          <strong>{"\u2705"} {t("rdGroupOrderLocked")}</strong>
          <br />
          {t("rdWholesalePriceApplied", { price: formatINR(group.groupPrice), count: group.members?.length })}
          {group.orderId && <span style={{ display: "block", marginTop: 4, fontFamily: "monospace" }}>{t("rdOrderRef")} {group.orderId}</span>}
        </div>
      ) : isMember ? (
        <div style={{ background: "#eff6ff", border: "1px solid #93c5fd", padding: 10, borderRadius: 10, fontSize: 13, color: "#1e40af" }}>
          {"\u2713"} {t("rdJoinedWaiting", { remaining })}
        </div>
      ) : (
        <form onSubmit={handleJoin} className="gb-join-form">
          <input
            type="number"
            className={cfg.inputClass}
            style={{ width: 90 }}
            min={cfg.minQty}
            max={cfg.maxQty}
            step={mode === "KIRANA" ? 5 : 1}
            value={joinQty}
            onChange={(e) => setJoinQty(e.target.value)}
            disabled={joining}
          />
          <span style={{ fontSize: 12, color: "#64748b" }}>{t("unitKg")} ({cfg.minQty}&ndash;{cfg.maxQty})</span>
          <button
            type="submit"
            className={`btn ${mode === "CONSUMER" ? "btn-primary" : "btn-secondary"}`}
            style={{ marginLeft: "auto", fontSize: 13, padding: "8px 16px" }}
            disabled={joining}
          >
            {joining ? t("rdJoining") : t("rdJoinGroup", { total: formatINR(Number(joinQty) * group.groupPrice) })}
          </button>
        </form>
      )}
    </div>
  );
}

function CartSection({ cart, mode, onRemove, onCheckout, loading, checkoutMsg, checkoutError, t }) {
  const cfg = MODES[mode];
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const total = cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0);

  if (cart.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "24px 0", color: "#94a3b8", fontSize: 14 }}>
        {"\uD83D\uDED2"} {t("rdCartEmpty")}
      </div>
    );
  }

  return (
    <div className="dm-cart">
      {cart.map((item, idx) => (
        <div key={`${item.listingId}-${idx}`} className="dm-cart-item">
          <div>
            <strong>{item.cropName}</strong>
            {item.variety ? <span style={{ color: "#64748b", marginLeft: 4 }}>({item.variety})</span> : null}
            <br />
            <span style={{ color: "#64748b", fontSize: 12 }}>
              {item.quantity} {t("unitKg")} &times; {formatINR(item.unitPrice)} = <strong>{formatINR(item.quantity * item.unitPrice)}</strong>
            </span>
          </div>
          <button type="button" className="dm-remove-btn" onClick={() => onRemove(idx)} title={t("rdRemove")}>&times;</button>
        </div>
      ))}
      <div className="dm-cart-total">
        <span>{t("rdItemTotal", { count: cart.length, plural: cart.length !== 1 ? "s" : "" })}</span>
        <span style={{ color: cfg.color }}>{formatINR(total)}</span>
      </div>
      <div style={{ marginTop: 12 }}>
        <label className="field" style={{ margin: 0 }}>
          <span className="field-label" style={{ fontSize: 12 }}>{t("rdDeliveryAddressOptional")}</span>
          <input type="text" className="field-input" value={deliveryAddress}
            onChange={(e) => setDeliveryAddress(e.target.value)}
            placeholder={t("rdDeliveryAddressPlaceholder")} style={{ fontSize: 13 }} />
        </label>
      </div>
      {checkoutError && <div className="form-error" style={{ marginTop: 10, fontSize: 13 }}>{checkoutError}</div>}
      {checkoutMsg && <div className="form-ok" style={{ marginTop: 10, fontSize: 13 }}>{checkoutMsg}</div>}
      <button id="checkout-btn" type="button" className={`dm-add-btn ${cfg.btnClass}`}
        style={{ marginTop: 14, fontSize: 15, padding: "12px" }}
        onClick={() => onCheckout(deliveryAddress)} disabled={loading}>
        {loading ? t("submitting") : `\u2713 ${t("rdCheckout", { total: formatINR(total) })}`}
      </button>
    </div>
  );
}

export default function RetailerDashboard() {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [verifying, setVerifying] = useState(Boolean(getToken()));
  const modeParam = searchParams.get("mode")?.toUpperCase();
  const defaultUserMode = (user?.role === "consumer" || user?.consumerMode) ? "CONSUMER" : (modeParam === "CONSUMER" ? "CONSUMER" : "KIRANA");
  const initialMode = modeParam === "KIRANA" ? "KIRANA" : (modeParam === "CONSUMER" ? "CONSUMER" : defaultUserMode);
  const [mode, setMode] = useState(initialMode);
  const [search, setSearch] = useState("");
  const [listings, setListings] = useState([]);
  const [listingsLoading, setListingsLoading] = useState(false);
  const [listingsError, setListingsError] = useState("");
  const [consumerCart, setConsumerCart] = useState([]);
  const [kiranaCart, setKiranaCart] = useState([]);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutMsg, setCheckoutMsg] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [activePaymentDetails, setActivePaymentDetails] = useState(null);

  // Live Inspection State
  const [inspectionModalItem, setInspectionModalItem] = useState(null);
  const [inspectionMsg, setInspectionMsg] = useState("");

  // Group Buying State
  const [groupOrders, setGroupOrders] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createErr, setCreateErr] = useState("");
  const [createMsg, setCreateMsg] = useState("");

  const [formCrop, setFormCrop] = useState("Onion");
  const [formVariety, setFormVariety] = useState("Nasik Red");
  const [formTargetQty, setFormTargetQty] = useState(initialMode === "CONSUMER" ? 100 : 500);
  const [formNormPrice, setFormNormPrice] = useState(30);
  const [formGrpPrice, setFormGrpPrice] = useState(24);
  const [formPickup, setFormPickup] = useState("");
  const [formInitQty, setFormInitQty] = useState(initialMode === "CONSUMER" ? 5 : 20);

  /* ─── Card-based navigation state ─── */
  const [selectedFeature, setSelectedFeature] = useState(null);
  const activeSectionRef = useRef(null);

  const searchTimerRef = useRef(null);

  function handleCardClick(featureId) {
    if (selectedFeature === featureId) {
      setSelectedFeature(null);
    } else {
      setSelectedFeature(featureId);
      setTimeout(() => {
        if (activeSectionRef.current) {
          activeSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 50);
    }
  }

  useEffect(() => {
    if (!getToken()) { setVerifying(false); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${getToken()}` } });
        if (cancelled) return;
        if (res.status === 401) { logout(); navigate("/login?module=retailer", { replace: true }); return; }
        setVerifying(false);
      } catch { if (!cancelled) setVerifying(false); }
    })();
    return () => { cancelled = true; };
  }, [logout, navigate]);

  const loadListings = useCallback(async (cropFilter = "", currentMode = mode) => {
    setListingsLoading(true); setListingsError("");
    const params = { radiusKm: 200, sort: "distance", mode: currentMode, sourcingMode: currentMode };
    if (cropFilter.trim()) params.crop = cropFilter.trim();
    const res = await fetchListings(params);
    setListingsLoading(false);
    if (res.ok) { setListings(res.data.listings || []); }
    else { setListings([]); setListingsError("Could not load produce listings."); }
  }, [mode]);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    const res = await fetchOrders();
    setOrdersLoading(false);
    if (res.ok) setOrders(res.data.orders || []);
  }, []);

  const loadGroupOrders = useCallback(async (selectedMode) => {
    setGroupsLoading(true);
    const res = await fetchGroupOrders(selectedMode);
    setGroupsLoading(false);
    if (res.ok) setGroupOrders(res.data.groupOrders || []);
  }, []);

  useEffect(() => {
    if (!verifying && getToken()) {
      loadListings(search, mode);
      loadOrders();
      loadGroupOrders(mode);
    }
  }, [verifying, mode, loadListings, loadOrders, loadGroupOrders]);

  useEffect(() => {
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => { if (!verifying && getToken()) loadListings(search, mode); }, 400);
    return () => clearTimeout(searchTimerRef.current);
  }, [search, verifying, mode, loadListings]);

  // Sync mode defaults to creation form
  const handleModeChange = (newMode) => {
    setMode(newMode);
    setCheckoutMsg(""); setCheckoutError("");
    const cfg = MODES[newMode];
    setFormTargetQty(cfg.defaultTarget);
    setFormInitQty(cfg.defaultQty);
    loadListings(search, newMode);
    loadGroupOrders(newMode);
  };

  async function handleCreateGroupSubmit(e) {
    e.preventDefault();
    setCreateErr(""); setCreateMsg(""); setCreateLoading(true);
    const res = await createGroupOrder({
      mode,
      cropName: formCrop,
      variety: formVariety,
      targetQuantity: Number(formTargetQty),
      normalPrice: Number(formNormPrice),
      groupPrice: Number(formGrpPrice),
      pickupLocation: formPickup || "Central Community Point",
      initialQuantity: Number(formInitQty),
    });
    setCreateLoading(false);

    if (res.ok) {
      setCreateMsg(res.data.message || "Group order created!");
      setShowCreateGroup(false);
      loadGroupOrders(mode);
    } else {
      setCreateErr(res.data.message || "Failed to create group order.");
    }
  }

  const cart = mode === "CONSUMER" ? consumerCart : kiranaCart;
  const setCart = mode === "CONSUMER" ? setConsumerCart : setKiranaCart;

  function handleAddToCart(item) {
    setCheckoutMsg(""); setCheckoutError("");
    setCart((prev) => {
      const existing = prev.findIndex((c) => c.listingId === item.listingId);
      if (existing !== -1) {
        const updated = [...prev];
        const newQty = Math.min(updated[existing].quantity + item.quantity, MODES[mode].maxQty);
        updated[existing] = { ...updated[existing], quantity: newQty };
        return updated;
      }
      return [...prev, item];
    });
  }

  function handleRemoveFromCart(idx) { setCart((prev) => prev.filter((_, i) => i !== idx)); }

  async function handleCheckout(deliveryAddress) {
    setCheckoutLoading(true); setCheckoutMsg(""); setCheckoutError("");
    const cfg = MODES[mode];
    for (const item of cart) {
      if (item.quantity < cfg.minQty || item.quantity > cfg.maxQty) {
        setCheckoutError(`${item.cropName}: quantity ${item.quantity} kg out of range for ${mode} mode (${cfg.minQty}\u2013${cfg.maxQty} kg).`);
        setCheckoutLoading(false); return;
      }
    }
    const res = await placeOrder({
      sourcingMode: mode,
      items: cart.map((i) => ({ listingId: i.listingId, cropName: i.cropName, quantity: i.quantity, unit: i.unit || "kg", unitPrice: i.unitPrice })),
      deliveryAddress,
      notes: `Placed from ${mode} sourcing mode.`,
    });
    setCheckoutLoading(false);
    if (res.ok) {
      const createdOrder = res.data.order;
      setCheckoutMsg(t("rdCheckoutPlaced", { orderNumber: createdOrder?.orderNumber || createdOrder?.id || "" }));
      setCart([]);
      loadOrders();
      if (createdOrder && Number(createdOrder.totalAmount) > 0) {
        setActivePaymentDetails({
          title: `Marketplace Order Checkout (${createdOrder.orderNumber || "Order"})`,
          description: `${mode} Order · ${createdOrder.items?.length || 1} item(s)`,
          orderId: createdOrder.id || createdOrder._id,
          paymentType: "MARKETPLACE_ORDER",
          amount: createdOrder.totalAmount,
          user: { name: user?.name, email: user?.email, phone: user?.phone },
        });
        setPaymentModalOpen(true);
      }
    } else {
      setCheckoutError(res.data.message || t("rdOrderFailedRetry"));
    }
  }

  const handlePaymentSuccess = () => {
    setPaymentModalOpen(false);
    loadOrders();
    setCheckoutMsg("Payment successfully verified and recorded!");
  };

  const isConsumer = user?.role === "consumer" || user?.consumerMode;
  const hasRetailerRole = user?.role === "retailer" || user?.role === "consumer" || (Array.isArray(user?.roles) && (user.roles.includes("retailer") || user.roles.includes("consumer")));
  if (user && !hasRetailerRole) return <Navigate to="/login?module=retailer" replace />;
  if (verifying || !user) {
    return <section className="auth-page page-section"><div className="auth-card">{t("submitting")}</div></section>;
  }

  function handleLogout() { logout(); navigate(isConsumer ? "/login?module=consumer" : "/login?module=retailer", { replace: true }); }

  const cfg = MODES[mode];
  function getOrderMode(order) {
    if (order.notes?.includes("[CONSUMER]")) return "CONSUMER";
    if (order.notes?.includes("[KIRANA]")) return "KIRANA";
    return null;
  }

  const features = RETAILER_FEATURE_DEFS.map((f) => ({
    ...f,
    title: (t(f.titleKey) && t(f.titleKey) !== f.titleKey) ? t(f.titleKey) : (f.titleFallback || f.titleKey),
    desc: (t(f.descKey) && t(f.descKey) !== f.descKey) ? t(f.descKey) : (f.descFallback || f.descKey),
    tag: (t(f.tagKey) && t(f.tagKey) !== f.tagKey) ? t(f.tagKey) : (f.tagFallback || f.tagKey),
  }));
  const activeFeatureObj = features.find((f) => f.id === selectedFeature);

  return (
    <section className="page-section">
      <div className="dashboard-header">
        <span className="entry-icon" aria-hidden="true">{isConsumer ? "🛒" : "🛒"}</span>
        <h1>{isConsumer ? (t("consumerDashboardTitle") || "Consumer Dashboard") : t("retailerDashboardTitle")}</h1>
        <p className="entry-desc">{t("loggedInAs")}: <strong>{user.name}</strong> ({isConsumer ? (t("roleConsumer") || "Consumer") : t("roleRetailer")})</p>
      </div>

      <div className="dashboard-welcome">
        <span className="dashboard-welcome-title">{isConsumer ? `Welcome, ${user.name}!` : t("retailerWelcome", { name: user.name })}</span>
        <span className="dashboard-welcome-date"><strong>{t("buyerLocationLabel")}:</strong> {user.location || "\u2014"}</span>
      </div>

      {/* ═══════════════════════════════════════════════════
          VIEW 1: Main Page — Feature Cards Grid
         ═══════════════════════════════════════════════════ */}
      {!selectedFeature ? (
        <section className="dash-section logistics-features-section" id="retailer-features-hub">
          <div className="dash-section-head">
            <span className="dash-section-icon" aria-hidden="true">
              {"\uD83D\uDEE0\uFE0F"}
            </span>
            <div>
              <h2>{t("retailerHubTitle")}</h2>
              <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                {t("retailerHubSubtitle")}
              </p>
            </div>
          </div>

          <div className="logistics-features-grid">
            {features.map((feat) => (
              <div
                key={feat.id}
                id={`card-feature-${feat.id}`}
                role="button"
                tabIndex={0}
                className="logistics-feature-card"
                onClick={() => handleCardClick(feat.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleCardClick(feat.id);
                  }
                }}
              >
                <div className="logistics-card-top">
                  <div className="logistics-card-icon-wrap" aria-hidden="true">
                    {feat.icon}
                  </div>
                  <span className="logistics-card-tag">{feat.tag}</span>
                </div>

                <h3 className="logistics-card-title">{feat.title}</h3>
                <p className="logistics-card-desc">{feat.desc}</p>

                <div className="logistics-card-action">
                  <span>{t("openFeature")}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        /* ═══════════════════════════════════════════════════
           VIEW 2: Selected Feature — Dedicated Page/Section
           ═══════════════════════════════════════════════════ */
        <div ref={activeSectionRef} id="retailer-active-view" className="logistics-detail-container" style={{ marginTop: "24px" }}>
          <div className="logistics-detail-header">
            <div className="logistics-detail-title-wrap">
              <span style={{ fontSize: "1.8rem" }} aria-hidden="true">
                {activeFeatureObj?.icon}
              </span>
              <div>
                <h2>{activeFeatureObj?.title}</h2>
                <span className="dash-row-sub">{activeFeatureObj?.desc}</span>
              </div>
            </div>
            <button
              type="button"
              id="btn-back-to-retailer-hub"
              className="btn btn-outline logistics-back-btn"
              onClick={() => setSelectedFeature(null)}
            >
              {t("backToRetailerHub")}
            </button>
          </div>

          <div className="logistics-detail-content">
            {/* ──── Dual-Mode Sourcing ──── */}
            {selectedFeature === "sourcing" && (
              <>
                {/* Dual-Mode Toggle */}
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">{"\u26A1"}</span>
                    <h2>{t("rdSourcingMode")}</h2>
                  </div>
                  <p className="dash-note" style={{ marginBottom: 14 }}>
                    {t("rdSourcingModeDesc")}
                  </p>
                  <div className="dm-toggle" role="group" aria-label={t("rdSourcingModeAria")}>
                    <button id="mode-consumer" type="button"
                      className={`dm-toggle-btn ${mode === "CONSUMER" ? "dm-active-consumer" : ""}`}
                      onClick={() => handleModeChange("CONSUMER")}
                      aria-pressed={mode === "CONSUMER"}>
                      {"\uD83D\uDED2"} {t("rdConsumerMode")}
                    </button>
                    <button id="mode-kirana" type="button"
                      className={`dm-toggle-btn ${mode === "KIRANA" ? "dm-active-kirana" : ""}`}
                      onClick={() => handleModeChange("KIRANA")}
                      aria-pressed={mode === "KIRANA"}>
                      {"\uD83C\uDFEA"} {t("rdKiranaMode")}
                    </button>
                  </div>
                  <div className={`dm-mode-banner ${cfg.bannerClass}`} style={{ marginTop: 12 }}>
                    <span style={{ fontSize: 20 }}>{cfg.emoji}</span>
                    <div>
                      <strong>{mode === "CONSUMER" ? t("rdModeConsumerTitle") : t("rdModeKiranaTitle")}</strong>
                      <span style={{ marginLeft: 8, fontWeight: 400 }}>{mode === "CONSUMER" ? t("rdModeConsumerDesc") : t("rdModeKiranaDesc")}</span>
                    </div>
                  </div>
                </section>

                {/* Product Listings */}
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">{"\uD83C\uDF31"}</span>
                    <h2>{t("rdDirectFarmerProduce")}</h2>
                  </div>
                  <input id="produce-search" type="text" className="field-input dash-search"
                    placeholder={t("rdSearchByCrop")} value={search}
                    onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 8 }} />
                  {listingsLoading && <p style={{ color: "#64748b", fontSize: 13, textAlign: "center", padding: "16px 0" }}>{t("rdLoadingListings")}</p>}
                  {listingsError && <div className="form-error">{listingsError}</div>}
                  {!listingsLoading && listings.length === 0 && !listingsError && (
                    <p className="dash-empty">{t("rdNoProduceFound")}</p>
                  )}
                  <div className="dm-product-grid">
                    {listings.map((listing) => (
                      <ProductCard key={listing.id || listing._id} listing={listing} mode={mode} onAddToCart={handleAddToCart} onBookInspection={setInspectionModalItem} t={t} />
                    ))}
                  </div>
                </section>

                {/* Inspection bookings shortcut + modal */}
                {inspectionMsg && (
                  <div className="form-ok" style={{ margin: "14px 0", padding: "12px 14px", borderRadius: 10, background: "#dcfce7", color: "#166534", fontWeight: 600, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span>🎥 {inspectionMsg}</span>
                    <Link to="/retailer/inspections" className="btn btn-primary btn-sm" style={{ textDecoration: "none", whiteSpace: "nowrap" }}>
                      {t("inspBackToBookings")}
                    </Link>
                  </div>
                )}
                {inspectionModalItem && (
                  <InspectionBookingModal
                    item={inspectionModalItem}
                    buyerRole="retailer"
                    onClose={() => { setInspectionModalItem(null); setInspectionMsg(""); }}
                    onBooked={(booking) => {
                      setInspectionModalItem(null);
                      setInspectionMsg(
                        `Inspection for "${booking.cropName}" booked for ${new Date(booking.bookingDate).toLocaleDateString("en-IN")}. Waiting for farmer confirmation.`
                      );
                    }}
                  />
                )}

                {/* Cart & Checkout */}
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">{"\uD83D\uDED2"}</span>
                    <h2>
                      {t("rdYourIndividualCart")}
                      {cart.length > 0 && (
                        <span style={{ marginLeft: 10, background: cfg.color, color: "#fff", borderRadius: "50%", padding: "2px 8px", fontSize: 13, fontWeight: 800 }}>
                          {cart.length}
                        </span>
                      )}
                    </h2>
                  </div>
                  <CartSection cart={cart} mode={mode} onRemove={handleRemoveFromCart} onCheckout={handleCheckout}
                    loading={checkoutLoading} checkoutMsg={checkoutMsg} checkoutError={checkoutError} t={t} />
                </section>

                {/* Order History */}
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">{"\uD83D\uDCE6"}</span>
                    <h2>{t("rdMyDirectOrders")}</h2>
                  </div>
                  {ordersLoading && <p style={{ color: "#64748b", fontSize: 13 }}>{t("rdLoadingOrders")}</p>}
                  {!ordersLoading && orders.length === 0 && (
                    <p className="dash-empty">{t("rdNoOrdersYet")}</p>
                  )}
                  <div style={{ display: "grid", gap: 8 }}>
                    {orders.map((order, idx) => {
                      const orderMode = getOrderMode(order);
                      const orderItems = order.items || [];
                      return (
                        <div key={order.id || order.orderNumber || idx} className="dm-order-item"
                          id={`order-${order.id || order.orderNumber || idx}`}>
                          <div>
                            <strong>{order.orderNumber || order.id}</strong><br />
                            <span style={{ color: "#64748b", fontSize: 12 }}>
                              {orderItems.length > 0 ? orderItems.map((i) => `${i.cropName} ${i.quantity} ${t("unitKg")}`).join(", ") : "\u2014"}
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            {orderMode && <span className={`dm-order-badge ${orderMode}`}>{orderMode}</span>}
                            <span className={`dash-badge dash-badge-${order.status || "pending"}`}>{order.status || "pending"}</span>
                            <span style={{ fontWeight: 700, fontSize: 13, color: cfg.color }}>{formatINR(order.totalAmount)}</span>
                            {order.paymentStatus === "paid" || order.status === "confirmed" ? (
                              <span className="dash-badge" style={{ background: "#dcfce7", color: "#166534", fontWeight: 700, fontSize: 11 }}>
                                ✓ Paid
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                style={{ fontSize: 11, padding: "3px 8px", background: "#16a34a", borderColor: "#16a34a" }}
                                onClick={() => {
                                  setActivePaymentDetails({
                                    title: `Marketplace Order Payment (${order.orderNumber || "Order"})`,
                                    description: `Direct Sourcing Order · ${orderItems.length} item(s)`,
                                    orderId: order.id || order._id,
                                    paymentType: "MARKETPLACE_ORDER",
                                    amount: order.totalAmount,
                                    user: { name: user?.name, email: user?.email, phone: user?.phone },
                                  });
                                  setPaymentModalOpen(true);
                                }}
                              >
                                💳 Pay Now
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            {/* ──── Community Group Buying ──── */}
            {selectedFeature === "groupbuy" && (
              <section className="dash-section">
                <div className="dash-section-head" style={{ justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="dash-section-icon" aria-hidden="true">{"\uD83D\uDC69\u200D\uD83E\uDD1D\u200D\uD83D\uDC68"}</span>
                    <h2>{t("rdCommunityGroupBuying", { mode })}</h2>
                  </div>
                  <button
                    id="btn-toggle-create-group"
                    type="button"
                    className={`btn ${showCreateGroup ? "btn-outline" : "btn-primary"}`}
                    style={{ fontSize: 13, padding: "6px 14px" }}
                    onClick={() => { setShowCreateGroup(!showCreateGroup); setCreateErr(""); setCreateMsg(""); }}
                  >
                    {showCreateGroup ? t("cancel") : `\u2728 ${t("rdStartNewGroupOrder")}`}
                  </button>
                </div>

                <p className="dash-note" style={{ marginBottom: 14 }}>
                  {t("rdGroupBuyingDesc")}
                </p>

                {createMsg && <div className="form-ok" style={{ marginBottom: 12 }}>{createMsg}</div>}
                {createErr && <div className="form-error" style={{ marginBottom: 12 }}>{createErr}</div>}

                {/* Create Group Form */}
                {showCreateGroup && (
                  <form onSubmit={handleCreateGroupSubmit} className="gb-create-box">
                    <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12, color: cfg.color }}>
                      {"\uD83C\uDFE0"} {t("rdHostGroupOrder", { mode })}
                    </h3>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 12 }}>
                      <label className="field">
                        <span className="field-label">{t("rdCropName")}</span>
                        <input type="text" className="field-input" value={formCrop} onChange={(e) => setFormCrop(e.target.value)} required />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("rdVarietyOptional")}</span>
                        <input type="text" className="field-input" value={formVariety} onChange={(e) => setFormVariety(e.target.value)} placeholder="e.g. Red Hybrid" />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("rdTargetPoolQty")}</span>
                        <input type="number" className="field-input" min="10" value={formTargetQty} onChange={(e) => setFormTargetQty(e.target.value)} required />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("rdNormalPrice")}</span>
                        <input type="number" className="field-input" min="1" value={formNormPrice} onChange={(e) => setFormNormPrice(e.target.value)} required />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("rdGroupDiscountPrice")}</span>
                        <input type="number" className="field-input" min="1" value={formGrpPrice} onChange={(e) => setFormGrpPrice(e.target.value)} required />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("rdYourInitialQty", { min: cfg.minQty, max: cfg.maxQty })}</span>
                        <input type="number" className="field-input" min={cfg.minQty} max={cfg.maxQty} value={formInitQty} onChange={(e) => setFormInitQty(e.target.value)} required />
                      </label>
                      <label className="field" style={{ gridColumn: "1 / -1" }}>
                        <span className="field-label">{t("rdCommunityPickup")}</span>
                        <input type="text" className="field-input" value={formPickup} onChange={(e) => setFormPickup(e.target.value)} placeholder="e.g. Sector 12 Market Hub Gate 3" />
                      </label>
                    </div>
                    <button id="btn-submit-create-group" type="submit" className={`btn ${cfg.btnClass}`} style={{ width: "100%", padding: "10px" }} disabled={createLoading}>
                      {createLoading ? t("rdCreatingGroup") : `\uD83C\uDFE0 ${t("rdCreateHostGroupOrder")}`}
                    </button>
                  </form>
                )}

                {/* Group Orders Cards Grid */}
                {groupsLoading && <p style={{ color: "#64748b", fontSize: 13 }}>{t("rdLoadingGroupOrders")}</p>}

                {!groupsLoading && groupOrders.length === 0 && (
                  <p className="dash-empty">{t("rdNoGroupOrders", { mode })}</p>
                )}

                <div className="gb-grid">
                  {groupOrders.map((group) => (
                    <GroupOrderCard
                      key={group.id || group._id}
                      group={group}
                      mode={mode}
                      currentUser={user}
                      onJoinSuccess={() => loadGroupOrders(mode)}
                      t={t}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* ──── Fair-Price Auditor ──── */}
            {selectedFeature === "fairprice" && (
              <FairPriceAuditor />
            )}

            {/* ──── Wholesaler Reputation ──── */}
            {selectedFeature === "reputation" && (
              <WholesalerReputationEngine orders={orders} />
            )}

            {/* ──── Live Inspection Bookings ──── */}
            {selectedFeature === "inspections" && (
              <div id="retailer-inspections-view">
                <InspectionBookingsView side="buyer" />
              </div>
            )}

            {/* ──── Dedicated Orders & Payments View ──── */}
            {selectedFeature === "payments" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                <PaymentAccountsManager userRole="retailer" />

                <section className="dash-section" id="retailer-payments-view">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">💳</span>
                    <div>
                      <h2>Orders &amp; Payment Settlements</h2>
                      <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                        Direct marketplace order history and instant Razorpay checkout status.
                      </p>
                    </div>
                  </div>

                <div style={{ background: "linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%)", border: "1px solid #a7f3d0", borderRadius: 12, padding: "16px 20px", marginBottom: 20 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <strong style={{ fontSize: "16px", color: "#065f46" }}>Total Orders: {orders.length}</strong>
                      <div style={{ fontSize: "13px", color: "#047857", marginTop: 2 }}>
                        Total Spend: <strong>{formatINR(orders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0))}</strong>
                      </div>
                    </div>
                    <span style={{ fontSize: "12px", background: "#d1fae5", color: "#065f46", fontWeight: 700, padding: "4px 10px", borderRadius: 8 }}>
                      Razorpay Test Mode Active
                    </span>
                  </div>
                </div>

                {ordersLoading && <p style={{ color: "#64748b", fontSize: 13 }}>{t("rdLoadingOrders")}</p>}
                {!ordersLoading && orders.length === 0 && (
                  <p className="dash-empty">{t("rdNoOrdersYet")}</p>
                )}

                <div style={{ display: "grid", gap: 10 }}>
                  {orders.map((order, idx) => {
                    const orderMode = getOrderMode(order);
                    const orderItems = order.items || [];
                    const isPaid = order.paymentStatus === "paid" || order.status === "confirmed";
                    return (
                      <div
                        key={order.id || order.orderNumber || idx}
                        className="dm-order-item"
                        style={{ padding: "16px", background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: "10px" }}
                      >
                        <div>
                          <strong style={{ fontSize: "15px" }}>{order.orderNumber || order.id}</strong><br />
                          <span style={{ color: "#64748b", fontSize: 13 }}>
                            {orderItems.length > 0 ? orderItems.map((i) => `${i.cropName} (${i.quantity} ${t("unitKg")})`).join(", ") : "Direct Produce"}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                          {orderMode && <span className={`dm-order-badge ${orderMode}`}>{orderMode}</span>}
                          <span style={{ fontWeight: 800, fontSize: 15, color: "#16a34a" }}>{formatINR(order.totalAmount)}</span>
                          {isPaid ? (
                            <span className="dash-badge" style={{ background: "#dcfce7", color: "#166534", fontWeight: 700, padding: "6px 12px" }}>
                              ✓ Paid via Razorpay
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ background: "#16a34a", borderColor: "#16a34a", fontWeight: 700 }}
                              onClick={() => {
                                setActivePaymentDetails({
                                  title: `Marketplace Order Payment (${order.orderNumber || "Order"})`,
                                  description: `Direct Sourcing Order · ${orderItems.length} item(s)`,
                                  orderId: order.id || order._id,
                                  paymentType: "MARKETPLACE_ORDER",
                                  amount: order.totalAmount,
                                  user: { name: user?.name, email: user?.email, phone: user?.phone },
                                });
                                setPaymentModalOpen(true);
                              }}
                            >
                              💳 Pay Now ({formatINR(order.totalAmount)})
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
            )}
          </div>

          <div style={{ marginTop: "24px" }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setSelectedFeature(null)}
            >
              ⬅ Back to Retailer Dashboard
            </button>
          </div>
        </div>
      )}

      <div className="entry-actions" style={{ marginTop: "28px" }}>
        <Link to="/" className="btn btn-outline">{t("backToHome")}</Link>
        <button type="button" className="btn btn-secondary" onClick={handleLogout}>{t("logout")}</button>
      </div>

      <RazorpayPaymentModal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        paymentDetails={activePaymentDetails}
        onSuccess={handlePaymentSuccess}
        onFail={(err) => setCheckoutError(err)}
      />
    </section>
  );
}
