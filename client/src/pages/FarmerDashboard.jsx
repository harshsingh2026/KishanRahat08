import { useEffect, useState } from "react";
import { Navigate, Link, useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getToken, getDashboard } from "../api/auth.js";
import { fetchMarketRates } from "../api/markets.js";
import { fetchNearbyRfqs, submitRfqOffer, listMyRfqOffers, withdrawRfqOffer } from "../api/rfqs.js";
import { listFarmerContracts, updateFarmerContractStatus } from "../api/produce.js";
import VoiceAssistant from "../components/VoiceAssistant.jsx";
import LiveDeliveryTracker from "../components/LiveDeliveryTracker.jsx";
import CheckPrices from "../components/CheckPrices.jsx";
import LiveLocationMap from "../components/LiveLocationMap.jsx";
const MOCK_ORDERS = [
  { id: "ORD-1042", crop: "Wheat", status: "placed" },
  { id: "ORD-1038", crop: "Tomato", status: "inTransit" },
  { id: "ORD-1021", crop: "Onion", status: "delivered" },
];

const STATUS_KEY = {
  active: "statusActive",
  listed: "statusListed",
  sold: "statusSold",
  placed: "orderPlaced",
  inTransit: "orderInTransit",
  delivered: "orderDelivered",
};

const CONTRACT_STATUS_KEY = {
  Active: "contractStatusActive",
  "In Progress": "contractStatusInProgress",
  Delivered: "contractStatusDelivered",
  Cancelled: "contractStatusCancelled",
  Completed: "contractStatusCompleted",
  Draft: "contractStatusDraft",
  "Escrow Paid": "contractStatusEscrowPaid",
  Open: "contractStatusOpen",
  Matched: "contractStatusMatched",
  Pending: "contractStatusPending",
  Withdrawn: "contractStatusWithdrawn",
};

const QUICK_ACTIONS = [
  { key: "quickAiQualityGrading", icon: "🏅", titleKey: "quickAiQualityGrading", descKey: "quickAiQualityGradingDesc" },
  { key: "quickAiMandiForecast", icon: "🔮", titleKey: "quickAiMandiForecast", descKey: "quickAiMandiForecastDesc" },
  { key: "quickListProduce", icon: "🌾", titleKey: "quickListProduceFarmer", descKey: "quickListProduceFarmerDesc" },
  { key: "quickCheckPrices", icon: "💰", titleKey: "quickCheckPricesFarmer", descKey: "quickCheckPricesFarmerDesc" },
  { key: "quickViewOrders", icon: "📦", titleKey: "quickViewOrdersFarmer", descKey: "quickViewOrdersFarmerDesc" },
];

export default function FarmerDashboard() {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  
  const [verifying, setVerifying] = useState(Boolean(getToken()));
  const [profile, setProfile] = useState(user);
  const [marketRates, setMarketRates] = useState([]);
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketStatus, setMarketStatus] = useState({ state: "idle" });

  // ── Nearby Requirements (RFQ) state ─────────────────────────────────────
  const [nearbyRfqs, setNearbyRfqs] = useState([]);
  const [rfqSearchLoading, setRfqSearchLoading] = useState(false);
  const [rfqError, setRfqError] = useState("");
  const [rfqFilter, setRfqFilter] = useState("");
  const [rfqRadius, setRfqRadius] = useState(100);
  const [offerFormRfqId, setOfferFormRfqId] = useState(null);
  const [offerForm, setOfferForm] = useState({
    offeredPricePerUnit: "",
    offeredQuantity: "",
    unit: "quintal",
    qualityGrade: "A",
    deliveryDate: "",
    notes: "",
  });
  const [offerLoading, setOfferLoading] = useState(false);
  const [offerMsg, setOfferMsg] = useState("");
  const [offerError, setOfferError] = useState("");
  const [myOffers, setMyOffers] = useState([]);
  const [myOffersLoading, setMyOffersLoading] = useState(false);
  const [myOffersError, setMyOffersError] = useState("");

  // ── Forward Contract state ────────────────────────────────────────────────
  const [contracts, setContracts] = useState([]);
  const [contractsLoading, setContractsLoading] = useState(false);
  const [contractActionLoading, setContractActionLoading] = useState(null); // contract id being acted on
  const [contractMsg, setContractMsg] = useState("");
  const [contractError, setContractError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [dash] = await Promise.all([getDashboard("farmer").catch(() => ({ ok: false }))]);
      if (cancelled) return;
      let me = dash.data?.user || user;
      if (!me?.location) {
        const meRes = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        me = meRes.ok ? (await meRes.json().catch(() => ({})))?.user : user;
      }
      if (cancelled) return;
      if (dash.ok && dash.data?.user) setProfile(dash.data.user);

      const district = (me?.location || "").trim() || undefined;
      setMarketLoading(true);
      const res = await fetchMarketRates({ district }).catch(() => ({
        ok: false,
        status: 0,
        data: { error: "network" },
      }));
      if (cancelled) return;
      setMarketLoading(false);
      if (res.ok && res.data?.rates) {
        setMarketRates(res.data.rates);
        setMarketStatus({ state: "ok" });
      } else if (res.data?.error === "market_service_not_configured") {
        setMarketStatus({ state: "not_configured" });
      } else {
        setMarketStatus({ state: "empty", raw: res.data?.error });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!getToken()) {
      setVerifying(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        if (cancelled) return;
        if (!res.ok) {
          logout();
          navigate("/farmer/login", { replace: true });
          return;
        }
        const meData = await res.json().catch(() => ({}));
        if (cancelled) return;
        const dash = await getDashboard("farmer");
        if (!cancelled) {
          if (dash.ok && dash.data && dash.data.user) {
            setProfile(dash.data.user);
          } else if (meData && meData.user) {
            setProfile(meData.user);
          }
        }
        setVerifying(false);
      } catch {
        if (!cancelled) setVerifying(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [logout, navigate]);

  // Load farmer's incoming contracts, nearby RFQs, and submitted offers
  useEffect(() => {
    if (verifying || !getToken()) return;
    let stale = false;
    (async () => {
      setContractsLoading(true);
      const res = await listFarmerContracts();
      if (!stale) {
        setContractsLoading(false);
        if (res.ok) setContracts(res.data.contracts || []);
      }
    })();
    searchNearbyRfqs();
    loadMyOffers();
    return () => { stale = true; };
  }, [verifying]);

  if (!getToken()) {
    return <Navigate to="/farmer/login" replace />;
  }

  const currentUser = profile || user;
  const hasFarmerRole = currentUser?.role === "farmer" || (Array.isArray(currentUser?.roles) && currentUser.roles.includes("farmer"));

  if (currentUser && !hasFarmerRole) {
    return <Navigate to="/farmer/login" replace />;
  }

  if (verifying && !currentUser) {
    return (
      <section className="auth-page page-section">
        <div className="auth-card">{t("loadingDashboard")}</div>
      </section>
    );
  }

  function handleLogout() {
    logout();
    navigate("/farmer/login", { replace: true });
  }

  // ── RFQ handlers ────────────────────────────────────────────────────────
  async function searchNearbyRfqs() {
    setRfqSearchLoading(true);
    const params = { radiusKm: rfqRadius };
    if (rfqFilter) params.crop = rfqFilter;
    const userCoords = profile?.coordinates || user?.coordinates;
    if (Array.isArray(userCoords) && userCoords.length === 2 && (userCoords[0] !== 0 || userCoords[1] !== 0)) {
      params.lng = userCoords[0];
      params.lat = userCoords[1];
    }
    const res = await fetchNearbyRfqs(params);
    setRfqSearchLoading(false);
    if (res.ok) {
      setRfqError("");
      setNearbyRfqs(res.data.rfqs || []);
    } else {
      setRfqError(res.data?.message || t("frRfqSearchError") || "Could not fetch nearby requirements. Please try again.");
      setNearbyRfqs([]);
    }
  }

  function openOfferForm(rfq) {
    const remaining = rfq.remainingQuantity ?? (rfq.targetQuantity - (rfq.committedQuantity || 0));
    setOfferFormRfqId(rfq.id);
    setOfferForm({
      offeredPrice: rfq.maxPricePerUnit ? String(rfq.maxPricePerUnit) : "",
      offeredPricePerUnit: rfq.maxPricePerUnit ? String(rfq.maxPricePerUnit) : "",
      offeredQuantity: remaining > 0 ? String(remaining) : (rfq.targetQuantity ? String(rfq.targetQuantity) : ""),
      unit: rfq.unit || "quintal",
      qualityGrade: (rfq.qualityGrades && rfq.qualityGrades[0]) || "A",
      deliveryDate: "",
      message: "",
      notes: "",
    });
    setOfferMsg("");
    setOfferError("");
  }

  async function handleSubmitOffer(rfqId) {
    setOfferError("");
    setOfferMsg("");

    // 1. Farmer authentication validation
    if (!getToken()) {
      setOfferError("You must be logged in as a farmer to send an offer.");
      return;
    }

    const price = Number(offerForm.offeredPrice !== undefined && offerForm.offeredPrice !== "" ? offerForm.offeredPrice : offerForm.offeredPricePerUnit);
    const qty = Number(offerForm.offeredQuantity);

    // 2. Price validation: price > 0
    if (!Number.isFinite(price) || price <= 0) {
      setOfferError("Offered price must be a positive number greater than 0.");
      return;
    }

    // 3. Quantity validation: quantity > 0
    if (!Number.isFinite(qty) || qty <= 0) {
      setOfferError("Offered quantity must be a positive number greater than 0.");
      return;
    }

    // 4. Quantity must not exceed RFQ remaining quantity
    const targetRfq = nearbyRfqs.find((r) => r.id === rfqId);
    if (targetRfq) {
      const remaining = targetRfq.remainingQuantity ?? (targetRfq.targetQuantity - (targetRfq.committedQuantity || 0));
      if (qty > remaining) {
        setOfferError(`Offered quantity (${qty} ${targetRfq.unit}) cannot exceed the RFQ remaining quantity (${remaining} ${targetRfq.unit}).`);
        return;
      }
    }

    setOfferLoading(true);
    const messageContent = offerForm.message !== undefined && offerForm.message !== "" ? offerForm.message : offerForm.notes;
    const payload = {
      offeredPrice: price,
      offeredPricePerUnit: price,
      offeredQuantity: qty,
      unit: offerForm.unit || targetRfq?.unit || "quintal",
      qualityGrade: offerForm.qualityGrade || "A",
      message: messageContent ? String(messageContent).trim() : "",
      notes: messageContent ? String(messageContent).trim() : "",
    };
    if (offerForm.deliveryDate) payload.deliveryDate = offerForm.deliveryDate;

    const res = await submitRfqOffer(rfqId, payload);
    setOfferLoading(false);
    if (res.ok) {
      setOfferMsg(t("frRfqOfferSuccess") || "Offer submitted successfully!");
      setOfferFormRfqId(null);
      searchNearbyRfqs();
      loadMyOffers();
    } else {
      setOfferError(res.data.message || t("frRfqOfferError") || "Could not submit offer. Please try again.");
    }
  }

  async function loadMyOffers() {
    setMyOffersLoading(true);
    setMyOffersError("");
    const res = await listMyRfqOffers();
    setMyOffersLoading(false);
    if (res.ok) {
      setMyOffers(res.data.offers || []);
    } else {
      setMyOffers([]);
      setMyOffersError(res.data?.message || t("errorServer") || "Could not load your offers. Please try again.");
    }
  }

  async function handleWithdrawOffer(offer) {
    const res = await withdrawRfqOffer(offer.rfqId?.id || offer.rfqId, offer.id);
    if (res.ok) {
      setMyOffers((prev) =>
        prev.map((o) => (o.id === offer.id ? { ...o, status: "withdrawn" } : o))
      );
      setOfferMsg(t("frRfqOfferWithdrawSuccess"));
    }
  }

  // ── Contract handlers ────────────────────────────────────────────────────
  async function handleContractAction(contractId, newStatus, note) {
    setContractError("");
    setContractMsg("");
    setContractActionLoading(contractId);
    const res = await updateFarmerContractStatus(contractId, newStatus, note || "");
    setContractActionLoading(null);
    if (res.ok) {
      setContracts((prev) =>
        prev.map((c) => (c.id === contractId ? res.data.contract : c))
      );
      setContractMsg(t("frContractActionSuccess") || "Contract updated successfully.");
    } else {
      setContractError(res.data.message || t("frContractActionError") || "Could not update contract.");
    }
  }

  async function loadContracts() {
    setContractsLoading(true);
    const res = await listFarmerContracts();
    setContractsLoading(false);
    if (res.ok) setContracts(res.data.contracts || []);
  }

  function handleQuickActionClick(key) {
    if (key === "quickAiQualityGrading") {
      navigate("/farmer/ai-grading");
    } else if (key === "quickAiMandiForecast") {
      navigate("/farmer/mandi-forecast");
    } else if (key === "quickListProduce") {
      navigate("/farmer/crops");
    } else if (key === "quickCheckPrices") {
      const el = document.getElementById("farmer-market-prices-section");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (key === "quickViewOrders") {
      const el = document.getElementById("farmer-orders-section");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const displayName = profile?.name || user?.name;

  function formatRate(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "—";
    }
    return `₹${Number(value).toLocaleString("en-IN")}`;
  }

  return (
    <section className="page-section">
      <div className="dashboard-header">
        <span className="entry-icon" aria-hidden="true">👨‍🌾</span>
        <h1>{t("dashboardTitle")}</h1>
        <p className="entry-desc">
          {t("loggedInAs")}: <strong>{displayName}</strong> ({t("roleFarmer")})
        </p>
      </div>

      {/* Welcome header */}
      <div id="farmer-profile-section" className="dashboard-welcome">
        <span className="dashboard-welcome-title">
          {t("welcomeBack", { name: displayName })}
        </span>
        <span className="dashboard-welcome-date">
          {t("todayLabel", { date: today })}
        </span>
        <span className="dashboard-welcome-date">
          {t("profileLocationMobile", { loc: profile?.location || "—", mob: profile?.mobile || "—" })}
        </span>
      </div>

      {/* Voice Assistant */}
      <div id="farmer-voice-assistant-section">
        <VoiceAssistant />
      </div>

      {/* Quick Actions Bar with AI Quality Inspection */}
      <section id="farmer-quick-actions-section" className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">⚙️</span>
          <h2>{t("quickActionsTools")}</h2>
        </div>
        <div className="dash-actions" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px" }}>
          {QUICK_ACTIONS.map((action) => (
            <div
              className="dash-action-card"
              key={action.key}
              onClick={() => handleQuickActionClick(action.key)}
              style={{
                cursor: "pointer",
                padding: "16px",
                borderRadius: "12px",
                background: action.key === "quickAiQualityGrading" ? "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)" : undefined,
                border: action.key === "quickAiQualityGrading" ? "2px solid #22c55e" : undefined,
                transition: "transform 0.15s ease, box-shadow 0.15s ease",
              }}
            >
              <span className="dash-action-icon" aria-hidden="true" style={{ fontSize: "28px" }}>
                {action.icon}
              </span>
              <span className="dash-action-title" style={{ fontWeight: "700", display: "block", marginTop: "4px", color: action.key === "quickAiQualityGrading" ? "#15803d" : undefined }}>
                {t(action.titleKey)}
              </span>
              <span className="dash-action-desc" style={{ fontSize: "12px", color: "#666", marginTop: "2px", display: "block" }}>
                {t(action.descKey)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Market price section */}
      <section id="farmer-market-prices-section" className="dash-section" style={{ background: "transparent", border: "none", boxShadow: "none", padding: 0 }}>
        <CheckPrices />
      </section>

      {/* ── Nearby Requirements (Reverse Demand RFQs) ────────────────────── */}
      <section id="farmer-nearby-rfqs-section" className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">📋</span>
          <h2>{t("frRfqSectionTitle") || "Nearby Requirements"}</h2>
        </div>

        {/* Search controls */}
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "flex-end", marginBottom: "14px" }}>
          <label className="field" style={{ flex: "1", minWidth: "160px" }}>
            <span className="field-label">{t("frRfqFilterCrop") || "Filter by crop"}</span>
            <input
              type="text"
              className="field-input"
              value={rfqFilter}
              onChange={(e) => setRfqFilter(e.target.value)}
              placeholder={t("rfqCropPlaceholder")}
            />
          </label>
          <label className="field" style={{ flex: "0 0 120px" }}>
            <span className="field-label">{t("radiusKm")}</span>
            <input
              type="number"
              className="field-input"
              value={rfqRadius}
              min="1"
              max="500"
              onChange={(e) => setRfqRadius(Number(e.target.value))}
            />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            onClick={searchNearbyRfqs}
            disabled={rfqSearchLoading}
            style={{ height: "38px", alignSelf: "flex-end" }}
          >
            {rfqSearchLoading ? (t("frRfqSearching") || "Searching...") : (t("frRfqSearchBtn") || "Search")}
          </button>
        </div>

        {offerMsg && <div className="form-ok">{offerMsg}</div>}
        {offerError && <div className="form-error">{offerError}</div>}

        {/* RFQ list */}
        <div className="dash-list" style={{ display: "grid", gap: "12px" }}>
          {rfqSearchLoading ? (
            <p className="dash-empty">{t("frRfqSearching") || "Searching nearby requirements..."}</p>
          ) : rfqError ? (
            <p className="form-error" style={{ padding: "12px" }}>{rfqError}</p>
          ) : nearbyRfqs.length === 0 ? (
            <p className="dash-empty">{t("frRfqEmpty") || "No open requirements found nearby."}</p>
          ) : (
            nearbyRfqs.map((rfq) => (
              <div
                key={rfq.id}
                style={{
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "16px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <div style={{ flex: 1, minWidth: "240px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "17px", color: "#1e293b" }}>
                        🌾 {rfq.cropName} {rfq.variety ? `(${rfq.variety})` : ""}
                      </strong>
                      <span style={{
                        background: "#eff6ff",
                        color: "#1d4ed8",
                        border: "1px solid #bfdbfe",
                        padding: "2px 8px",
                        borderRadius: "12px",
                        fontSize: "11px",
                        fontWeight: "700",
                      }}>
                        📍 {rfq.distanceKm != null ? t("kmAway", { distance: rfq.distanceKm }) : t("nearby")}
                      </span>
                    </div>
                    <div style={{ fontSize: "13px", color: "#64748b", marginTop: "6px", lineHeight: "1.4" }}>
                      <span>📦 {rfq.targetQuantity} {rfq.unit}</span>
                      <span style={{ marginLeft: "12px" }}>🏷️ {t("gradesLabel", { grades: (rfq.qualityGrades || []).join(", ") })}</span>
                      <span style={{ marginLeft: "12px" }}>📍 {t("withinRadiusKm", { radius: rfq.radiusKm })}</span>
                      {rfq.requiredDate && <span style={{ marginLeft: "12px" }}>📅 {t("byDate", { date: new Date(rfq.requiredDate).toLocaleDateString() })}</span>}
                      {rfq.description && <span style={{ display: "block", marginTop: "4px", fontStyle: "italic" }}>"{rfq.description}"</span>}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <span style={{ fontSize: "20px", fontWeight: "800", color: "#15803d", display: "block" }}>
                      ₹{Number(rfq.maxPricePerUnit || 0).toLocaleString("en-IN")}
                    </span>
                    <span style={{ fontSize: "11px", color: "#64748b", textTransform: "lowercase" }}>
                      {t("perUnitMax", { unit: rfq.unit })}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: "12px", padding: "8px 14px", marginTop: "6px", whiteSpace: "nowrap" }}
                      onClick={() => openOfferForm(rfq)}
                    >
                      {t("frRfqSendOffer") || "Send Offer"}
                    </button>
                  </div>
                </div>

                {/* Inline offer form */}
                {offerFormRfqId === rfq.id && (
                  <div style={{
                    marginTop: "14px",
                    paddingTop: "14px",
                    borderTop: "1px dashed #e2e8f0",
                    display: "grid",
                    gap: "10px",
                  }}>
                    <p style={{ fontWeight: "700", fontSize: "14px", color: "#1e293b", marginBottom: "4px" }}>
                      {t("frRfqOfferTitle") || "Your Offer"}
                    </p>
                    <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                      <label className="field" style={{ flex: "1", minWidth: "140px" }}>
                        <span className="field-label">{t("frRfqOfferPrice") || "Offered Price (₹/unit)"}</span>
                        <input
                          type="number"
                          className="field-input"
                          value={offerForm.offeredPrice !== undefined && offerForm.offeredPrice !== "" ? offerForm.offeredPrice : offerForm.offeredPricePerUnit}
                          onChange={(e) => setOfferForm((f) => ({ ...f, offeredPrice: e.target.value, offeredPricePerUnit: e.target.value }))}
                          min="0.01"
                          step="any"
                          required
                          placeholder="e.g. 2500"
                        />
                      </label>
                      <label className="field" style={{ flex: "1", minWidth: "140px" }}>
                        <span className="field-label">
                          {t("frRfqOfferQty") || "Offered Quantity"}
                          <small style={{ color: "#64748b", marginLeft: 4 }}>
                            (Max: {rfq.remainingQuantity != null ? rfq.remainingQuantity : rfq.targetQuantity} {rfq.unit})
                          </small>
                        </span>
                        <input
                          type="number"
                          className="field-input"
                          value={offerForm.offeredQuantity}
                          onChange={(e) => setOfferForm((f) => ({ ...f, offeredQuantity: e.target.value }))}
                          min="0.01"
                          max={rfq.remainingQuantity != null ? rfq.remainingQuantity : rfq.targetQuantity}
                          step="any"
                          required
                          placeholder={`e.g. ${rfq.remainingQuantity != null ? rfq.remainingQuantity : rfq.targetQuantity}`}
                        />
                      </label>
                      <label className="field" style={{ flex: "0 0 120px" }}>
                        <span className="field-label">{t("wsRfqUnit") || "Unit"}</span>
                        <select
                          className="field-input"
                          value={offerForm.unit}
                          onChange={(e) => setOfferForm((f) => ({ ...f, unit: e.target.value }))}
                        >
                          <option value="kg">{t("unitKg") || "kg"}</option>
                          <option value="quintal">{t("unitQuintal") || "quintal"}</option>
                          <option value="tonne">{t("unitTonne") || "tonne"}</option>
                        </select>
                      </label>
                      <label className="field" style={{ flex: "0 0 100px" }}>
                        <span className="field-label">{t("frRfqOfferGrade") || "Grade"}</span>
                        <select
                          className="field-input"
                          value={offerForm.qualityGrade}
                          onChange={(e) => setOfferForm((f) => ({ ...f, qualityGrade: e.target.value }))}
                        >
                          <option value="A">{t("gradeA") || "Grade A"}</option>
                          <option value="B">{t("gradeB") || "Grade B"}</option>
                          <option value="C">{t("gradeC") || "Grade C"}</option>
                          <option value="premium">{t("gradePremium") || "Premium"}</option>
                        </select>
                      </label>
                    </div>
                    <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                      <label className="field" style={{ flex: "1", minWidth: "160px" }}>
                        <span className="field-label">{t("frRfqOfferDelivery") || "Delivery date"}</span>
                        <input
                          type="date"
                          className="field-input"
                          value={offerForm.deliveryDate}
                          onChange={(e) => setOfferForm((f) => ({ ...f, deliveryDate: e.target.value }))}
                        />
                      </label>
                      <label className="field" style={{ flex: "2", minWidth: "200px" }}>
                        <span className="field-label">{t("frRfqOfferNotes") || "Optional Message"}</span>
                        <input
                          type="text"
                          className="field-input"
                          value={offerForm.message !== undefined && offerForm.message !== "" ? offerForm.message : offerForm.notes}
                          onChange={(e) => setOfferForm((f) => ({ ...f, message: e.target.value, notes: e.target.value }))}
                          placeholder="Special harvest notes or message for the wholesaler..."
                        />
                      </label>
                    </div>
                    <div style={{ display: "flex", gap: "8px", marginTop: "4px" }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => handleSubmitOffer(rfq.id)}
                        disabled={offerLoading}
                      >
                        {offerLoading ? t("submitting") : (t("frRfqOfferSubmit") || "Submit Offer")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => setOfferFormRfqId(null)}
                      >
                        {t("cancel") || "Cancel"}
                      </button>
                    </div>
          </div>
        )}
      </div>
            ))
          )}
        </div>
      </section>

      {/* ── My Sent Offers ─────────────────────────────────────────────── */}
      <section id="farmer-my-offers-section" className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">📬</span>
          <h2>{t("frRfqMyOffersTitle") || "My Sent Offers"}</h2>
        </div>
        <button
          type="button"
          className="btn btn-outline"
          style={{ marginBottom: "12px", fontSize: "12px" }}
          onClick={loadMyOffers}
          disabled={myOffersLoading}
        >
          {myOffersLoading ? t("submitting") : t("refreshOffers")}
        </button>

        {myOffersLoading && (
          <p style={{ color: "#666", padding: "12px", fontSize: "13px" }}>
            {t("submitting") || "Loading offers..."}
          </p>
        )}

        {myOffersError && !myOffersLoading && (
          <p style={{ color: "#d32f2f", fontWeight: 600, padding: "12px", fontSize: "13px" }}>
            {myOffersError}
          </p>
        )}

        {!myOffersLoading && !myOffersError && myOffers.length === 0 && (
          <p className="dash-empty">{t("frRfqMyOffersEmpty") || "You haven't sent any offers yet."}</p>
        )}

        {!myOffersLoading && !myOffersError && myOffers.length > 0 && (
          <div className="dash-list" style={{ display: "grid", gap: "10px" }}>
            {myOffers.map((offer) => (
              <div
                key={offer.id}
                style={{
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "14px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                <div style={{ flex: 1, minWidth: "200px" }}>
                  <strong style={{ color: "#1e293b" }}>
                    {offer.rfqId?.cropName || t("offerRfqLabel")} {offer.rfqId?.rfqNumber ? `(${offer.rfqId.rfqNumber})` : ""}
                  </strong>
                  <div style={{ fontSize: "13px", color: "#64748b", marginTop: "4px" }}>
                    {t("offeredAmount", { price: Number(offer.offeredPricePerUnit).toLocaleString("en-IN"), unit: offer.unit, qty: offer.offeredQuantity, grade: offer.qualityGrade })}
                  </div>
                  <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
                    {t("rfqMaxLabel", { price: Number(offer.rfqId?.maxPricePerUnit || 0).toLocaleString("en-IN"), unit: offer.rfqId?.unit || offer.unit, status: offer.rfqId?.status || "open" })}
                  </div>
                  {offer.wholesalerId?.name && (
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                      {t("wholesalerLabel") || "Wholesaler"}: {offer.wholesalerId.name}{offer.wholesalerId.location ? ` (${offer.wholesalerId.location})` : ""}
                    </div>
                  )}
                  {offer.deliveryDate && (
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                      {t("byDateShort", { date: new Date(offer.deliveryDate).toLocaleDateString() })}
                    </div>
                  )}
                  {offer.createdAt && (
                    <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>
                      {t("sentOnLabel") || "Sent"}: {new Date(offer.createdAt).toLocaleDateString()}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span className={`dash-badge dash-badge-${offer.status === "pending" ? "open" : offer.status === "accepted" ? "matched" : "cancelled"}`} style={{ fontSize: "11px" }}>
                    {t(`frRfqOfferStatus${offer.status.charAt(0).toUpperCase() + offer.status.slice(1)}`) || offer.status}
                  </span>
                  {offer.status === "pending" && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ fontSize: "11px", padding: "4px 10px" }}
                      onClick={() => handleWithdrawOffer(offer)}
                    >
                      {t("frRfqWithdrawOffer") || "Withdraw"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── Forward Contracts (incoming from wholesalers) ──────────────────────── */}
      <div className="section-card" style={{ marginTop: 32 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>{t("frContractsTitle") || "Forward Contracts"}</h2>
          <button onClick={loadContracts} disabled={contractsLoading} style={{ background: "none", border: "none", color: "#388e3c", cursor: "pointer", fontSize: "1.1rem" }} title={t("refresh")}>🔄</button>
        </div>
        <p style={{ color: "#666", margin: "4px 0 16px" }}>
          {t("frContractsDesc") || "Pre-booking contracts sent by wholesalers. You can accept, start preparing, or cancel."}
        </p>

        {contractsLoading && (
          <p style={{ color: "#666", padding: "12px", fontSize: "13px" }}>
            {t("frLoadingContracts") || "Loading contracts…"}
          </p>
        )}

        {!contractsLoading && contracts.length === 0 && (
          <p style={{ color: "#888", padding: 16 }}>
            {t("frNoContracts") || "No forward contracts yet. Wholesalers will send pre-booking offers here."}
          </p>
        )}

        {contractMsg && <p style={{ color: "#388e3c", fontWeight: 600, margin: "8px 0" }}>{contractMsg}</p>}
        {contractError && <p style={{ color: "#d32f2f", fontWeight: 600, margin: "8px 0" }}>{contractError}</p>}

        {!contractsLoading && contracts.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {contracts.map((c) => {
              const buyerName = c.buyerId?.name || t("unknownBuyer");
              const buyerLoc = c.buyerId?.location || "";
              const totalVal = c.contractValue ?? c.unitPrice * c.quantity;
              const advance = c.escrowAdvance ?? Math.round(totalVal * (c.escrowPercent || 15) / 100);
              const harvestStr = c.harvestDate
                ? new Date(c.harvestDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
                : c.expectedDeliveryStart
                  ? new Date(c.expectedDeliveryStart).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
                  : "—";
              const displayStatus = c.status === "draft" ? "Pending" : c.status.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
              const statusKey = CONTRACT_STATUS_KEY[displayStatus];
              const statusLabel = statusKey ? t(statusKey) : displayStatus;
              return (
                <div key={c.id} style={{
                  border: "1px solid #e0e0e0",
                  borderRadius: 12,
                  padding: 16,
                  background: "#fff",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                    <div>
                      <div style={{ fontSize: "1.15rem", fontWeight: 700 }}>{c.cropName}</div>
                      {c.variety && <span style={{ fontSize: 13, color: "#888" }}>{c.variety}</span>}
                      <div style={{ fontSize: 13, color: "#555", marginTop: 4 }}>
                        {t("fromLabel")}: <strong>{buyerName}</strong>
                        {buyerLoc && <span> — {buyerLoc}</span>}
                      </div>
                    </div>
                    <span style={{
                      padding: "4px 10px",
                      borderRadius: 12,
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#fff",
                      background: c.status === "active" ? "#1976d2"
                        : c.status === "in_progress" ? "#ed6c02"
                          : c.status === "delivered" ? "#388e3c"
                            : c.status === "cancelled" ? "#d32f2f"
                              : c.status === "completed" ? "#4caf50"
                                : c.status === "draft" ? "#9e9e9e"
                                  : c.status === "escrow_paid" ? "#0288d1" : "#9e9e9e",
                    }}>
                      {statusLabel}
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8, margin: "8px 0" }}>
                    <div><span style={{ fontSize: 12, color: "#888" }}>{t("qtyLabel")}</span><br /><strong>{c.quantity} {c.unit}</strong></div>
                    <div><span style={{ fontSize: 12, color: "#888" }}>{t("priceLabel")}</span><br /><strong>₹{c.unitPrice.toLocaleString("en-IN")}/{c.unit}</strong></div>
                    <div><span style={{ fontSize: 12, color: "#888" }}>{t("totalLabel")}</span><br /><strong>₹{totalVal.toLocaleString("en-IN")}</strong></div>
                    <div><span style={{ fontSize: 12, color: "#888" }}>{t("advanceLabel15")}</span><br /><strong>₹{advance.toLocaleString("en-IN")}</strong></div>
                    <div><span style={{ fontSize: 12, color: "#888" }}>{t("harvestLabel")}</span><br /><strong>{harvestStr}</strong></div>
                  </div>

                  {c.notes && (
                    <p style={{ margin: "8px 0", fontSize: 13, color: "#555", fontStyle: "italic" }}>
                      {t("noteLabel")}: {c.notes}
                    </p>
                  )}

                  {/* Action buttons based on contract status */}
                  {(c.status === "draft" || c.status === "escrow_paid") && (
                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                      <button
                        className="btn btn-sm"
                        disabled={contractActionLoading === c.id}
                        onClick={() => handleContractAction(c.id, "active", t("farmerAcceptedNote"))}
                        style={{ background: "#1976d2", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontWeight: 600 }}
                      >
                        {contractActionLoading === c.id ? t("processingEllipsis") : (t("frContractAccept") || "✓ Accept Contract")}
                      </button>
                      <button
                        className="btn btn-sm"
                        disabled={contractActionLoading === c.id}
                        onClick={() => {
                          const reason = prompt(t("rejectReasonPrompt"));
                          handleContractAction(c.id, "cancelled", reason || t("farmerRejectedNote"));
                        }}
                        style={{ background: "#d32f2f", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", cursor: "pointer" }}
                      >
                        {t("frContractReject") || "✕ Reject"}
                      </button>
                    </div>
                  )}

                  {c.status === "active" && (
                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                      <button
                        disabled={contractActionLoading === c.id}
                        onClick={() => handleContractAction(c.id, "in_progress", t("farmerStartedNote"))}
                        style={{ background: "#ed6c02", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontWeight: 600 }}
                      >
                        {contractActionLoading === c.id ? t("processingEllipsis") : (t("frContractStartWork") || "▶ Start Preparing")}
                      </button>
                      <button
                        disabled={contractActionLoading === c.id}
                        onClick={() => {
                          const reason = prompt(t("cancelReasonPrompt"));
                          handleContractAction(c.id, "cancelled", reason || "");
                        }}
                        style={{ background: "#d32f2f", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", cursor: "pointer" }}
                      >
                        {t("frContractCancel") || "✕ Cancel"}
                      </button>
                    </div>
                  )}

                  {c.status === "in_progress" && (
                    <div style={{ marginTop: 12 }}>
                      <button
                        disabled={contractActionLoading === c.id}
                        onClick={() => handleContractAction(c.id, "delivered", t("produceDeliveredNote"))}
                        style={{ background: "#388e3c", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontWeight: 600 }}
                      >
                        {contractActionLoading === c.id ? t("processingEllipsis") : (t("frContractDeliver") || "✔ Mark Delivered")}
                      </button>
                    </div>
                  )}

                  {c.status === "cancelled" && (
                    <p style={{ color: "#d32f2f", fontStyle: "italic", margin: "8px 0 0", fontSize: 13 }}>
                      {t("frContractCancelled") || "This contract has been cancelled."}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Orders & Live Delivery Tracking section */}
      <LiveDeliveryTracker />

      <div className="entry-actions" style={{ marginTop: "28px" }}>
        <Link to="/" className="btn btn-outline">
          {t("backToHome")}
        </Link>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleLogout}
        >
          {t("logout")}
        </button>
      </div>
    </section>
  );
}
