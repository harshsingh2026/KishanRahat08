import { useEffect, useState, useRef } from "react";
import { Navigate, Link, useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useVoiceContext } from "../context/VoiceActionContext.jsx";
import { getToken, getDashboard } from "../api/auth.js";
import { fetchNearbyRfqs, submitRfqOffer, listMyRfqOffers, withdrawRfqOffer } from "../api/rfqs.js";
import { listFarmerContracts, updateFarmerContractStatus } from "../api/produce.js";
import { getSellerEarnings } from "../api/payments.js";
import { listMyInspections } from "../api/inspections.js";
import { fetchFarmerOrders } from "../api/tracking.js";
import VoiceAssistant from "../components/VoiceAssistant.jsx";
import LiveDeliveryTracker from "../components/LiveDeliveryTracker.jsx";
import FarmerNotificationsDropdown from "../components/FarmerNotificationsDropdown.jsx";

import MandiForecast from "../components/MandiForecast.jsx";
import FarmerProduceManager from "../components/FarmerProduceManager.jsx";
import AiQualityInspectorPage from "./AiQualityInspectorPage.jsx";
import InspectionBookingsView from "../components/InspectionBookingsView.jsx";
import FarmCostsManager from "../components/FarmCostsManager.jsx";
import PaymentAccountsManager from "../components/PaymentAccountsManager.jsx";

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

const INDIAN_STATES = [
  { name: "Maharashtra", aliases: ["maharashtra", "mh", "mumbai", "pune", "nashik", "nagpur"] },
  { name: "Madhya Pradesh", aliases: ["madhyapradesh", "madhya pradesh", "mp", "indore", "bhopal", "ujjain"] },
  { name: "Punjab", aliases: ["punjab", "pb", "amritsar", "ludhiana", "patiala", "jalandhar"] },
  { name: "Uttar Pradesh", aliases: ["uttarpradesh", "uttar pradesh", "up", "lucknow", "kanpur", "agra", "muzaffarnagar"] },
  { name: "Odisha", aliases: ["odisha", "orissa", "od", "cuttack", "bhubaneswar"] },
  { name: "Rajasthan", aliases: ["rajasthan", "rj", "jaipur", "bikaner", "alwar", "kota"] },
  { name: "Karnataka", aliases: ["karnataka", "ka", "bangalore", "bengaluru", "davangere", "hassan", "kolar"] },
  { name: "Gujarat", aliases: ["gujarat", "gj", "ahmedabad", "rajkot", "surat"] },
  { name: "Telangana", aliases: ["telangana", "ts", "hyderabad", "warangal"] },
  { name: "Tamil Nadu", aliases: ["tamilnadu", "tamil nadu", "tn", "chennai", "coimbatore", "salem"] },
  { name: "West Bengal", aliases: ["west bengal", "westbengal", "wb", "kolkata", "hooghly", "burdwan"] },
  { name: "Bihar", aliases: ["bihar", "br", "patna"] },
  { name: "Haryana", aliases: ["haryana", "hr", "karnal", "panipat", "gurugram"] },
  { name: "Andhra Pradesh", aliases: ["andhrapradesh", "andhra pradesh", "ap", "vijayawada", "guntur"] },
  { name: "Kerala", aliases: ["kerala", "kl", "kochi", "kozhikode"] },
  { name: "Delhi", aliases: ["delhi", "dl", "new delhi", "azadpur"] },
  { name: "Himachal Pradesh", aliases: ["himachalpradesh", "himachal pradesh", "hp", "shimla"] },
  { name: "Uttarakhand", aliases: ["uttarakhand", "uk", "dehradun"] },
  { name: "Chhattisgarh", aliases: ["chhattisgarh", "cg", "raipur"] },
  { name: "Jharkhand", aliases: ["jharkhand", "jh", "ranchi", "jamshedpur"] },
];

function detectFarmerState(locationText) {
  if (!locationText) return "All States";
  const clean = String(locationText).toLowerCase().trim();
  if (!clean || /^\d+\.?\d*\s*,?\s*\d+\.?\d*$/.test(clean)) return "All States";
  for (const st of INDIAN_STATES) {
    if (st.aliases.some((a) => a.length >= 4 && clean.includes(a))) return st.name;
    if (st.name.toLowerCase() && clean.includes(st.name.toLowerCase())) return st.name;
  }
  return "All States";
}

const FARMER_FEATURE_DEFS = [
  {
    id: "produce",
    titleKey: "featFarmerProduceTitle",
    descKey: "featFarmerProduceDesc",
    tagKey: "featFarmerProduceTag",
    icon: "\u{1F33E}",
  },
  {
    id: "market",
    titleKey: "featFarmerMarketTitle",
    descKey: "featFarmerMarketDesc",
    tagKey: "featFarmerMarketTag",
    icon: "\u{1F4B0}",
  },
  {
    id: "requirements",
    titleKey: "featFarmerRequirementsTitle",
    descKey: "featFarmerRequirementsDesc",
    tagKey: "featFarmerRequirementsTag",
    icon: "\u{1F4CB}",
  },
  {
    id: "contracts",
    titleKey: "featFarmerContractsTitle",
    descKey: "featFarmerContractsDesc",
    tagKey: "featFarmerContractsTag",
    icon: "\u{1F91D}",
  },
  {
    id: "delivery",
    titleKey: "featFarmerDeliveryTitle",
    descKey: "featFarmerDeliveryDesc",
    tagKey: "featFarmerDeliveryTag",
    icon: "\u{1F69A}",
  },
  {
    id: "grading",
    titleKey: "featFarmerGradingTitle",
    descKey: "featFarmerGradingDesc",
    tagKey: "featFarmerGradingTag",
    icon: "\u{1F3C5}",
  },
  {
    id: "inspections",
    titleKey: "featFarmerInspectionTitle",
    titleFallback: "Live Crop Inspection",
    descKey: "featFarmerInspectionDesc",
    descFallback: "Confirm buyer-requested live video/audio inspection slots and join at the scheduled time.",
    tagKey: "featFarmerInspectionTag",
    tagFallback: "Live Video Calls",
    icon: "🎥",
  },
  {
    id: "payments",
    titleKey: "featFarmerPaymentsTitle",
    titleFallback: "Payments & Received Earnings",
    descKey: "featFarmerPaymentsDesc",
    descFallback: "Track verified payouts, forward contract advances & direct sales receipts.",
    tagKey: "featFarmerPaymentsTag",
    tagFallback: "Razorpay Payouts",
    icon: "💳",
  },
  {
    id: "costs",
    titleKey: "featFarmerCostsTitle",
    titleFallback: "Farm Costs & Break-Even Tracker",
    descKey: "featFarmerCostsDesc",
    descFallback: "Record crop expenses (seed, fertilizer, labour, transport) and calculate true break-even price per kg.",
    tagKey: "featFarmerCostsTag",
    tagFallback: "Costs & Notes",
    icon: "📊",
  },
];

export default function FarmerDashboard() {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const { registerSectionActions, unregisterSectionActions } = useVoiceContext();
  const navigate = useNavigate();
  
  const [verifying, setVerifying] = useState(Boolean(getToken()));
  const [profile, setProfile] = useState(user);
  const [selectedFeature, setSelectedFeature] = useState(null);
  const activeSectionRef = useRef(null);

  useEffect(() => {
    registerSectionActions("farmer_dashboard", {
      onFilter: (params) => {
        if (params?.filter === "pending" || params?.status === "pending") {
          setSelectedFeature("delivery");
          return { ok: true, feature: "delivery", filter: "pending" };
        }
        return { ok: true };
      },
      onUpdate: async (params) => {
        const el = document.getElementById("farmer-profile-section");
        if (el) el.scrollIntoView({ behavior: "smooth" });
        return { ok: true, action: "update_profile" };
      },
      onOpen: (params) => {
        if (params?.feature) setSelectedFeature(params.feature);
        return { ok: true };
      },
    });

    registerSectionActions("orders", {
      onShow: (params) => {
        setSelectedFeature("delivery");
        return { ok: true, feature: "delivery", filter: params?.filter || "all" };
      },
      onFilter: (params) => {
        setSelectedFeature("delivery");
        return { ok: true, feature: "delivery", filter: params?.filter || "pending" };
      },
    });

    registerSectionActions("profile", {
      onUpdate: async (params) => {
        const el = document.getElementById("farmer-profile-section");
        if (el) el.scrollIntoView({ behavior: "smooth" });
        return { ok: true, action: "update_profile" };
      },
      onShow: () => {
        const el = document.getElementById("farmer-profile-section");
        if (el) el.scrollIntoView({ behavior: "smooth" });
        return { ok: true };
      },
    });

    return () => {
      unregisterSectionActions("farmer_dashboard");
      unregisterSectionActions("orders");
      unregisterSectionActions("profile");
    };
  }, [registerSectionActions, unregisterSectionActions]);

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
  const [contractActionLoading, setContractActionLoading] = useState(null);
  const [contractMsg, setContractMsg] = useState("");
  const [contractError, setContractError] = useState("");
  const [earningsData, setEarningsData] = useState(null);
  const [pendingInspectionsCount, setPendingInspectionsCount] = useState(0);
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);

  useEffect(() => {
    let unmounted = false;
    async function loadBadges() {
      try {
        const [inspRes, ordRes] = await Promise.all([
          listMyInspections("farmer").catch(() => ({ ok: false })),
          fetchFarmerOrders().catch(() => ({ ok: false })),
        ]);
        if (!unmounted && inspRes.ok && Array.isArray(inspRes.data?.bookings)) {
          const pending = inspRes.data.bookings.filter(
            (b) => b.status === "pending" || b.status === "confirmed" || b.status === "scheduled"
          );
          setPendingInspectionsCount(pending.length);
        }
        if (!unmounted && ordRes.ok && Array.isArray(ordRes.data?.orders)) {
          const pendingOrd = ordRes.data.orders.filter(
            (o) => o.status === "ORDER_REQUESTED" || o.orderStatus === "ORDER_REQUESTED" || o.rawStatus === "ORDER_REQUESTED"
          );
          setPendingOrdersCount(pendingOrd.length);
        }
      } catch (_) {}
    }
    loadBadges();
    return () => {
      unmounted = true;
    };
  }, [selectedFeature]);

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
    function handleOpenFeature(e) {
      if (e.detail?.feature) {
        setSelectedFeature(e.detail.feature);
        setTimeout(() => {
          if (activeSectionRef.current) {
            activeSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }, 50);
      }
    }
    window.addEventListener("openFarmerFeature", handleOpenFeature);
    return () => window.removeEventListener("openFarmerFeature", handleOpenFeature);
  }, []);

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
        if (res.status === 401) {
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
    loadEarnings();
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

    if (!getToken()) {
      setOfferError("You must be logged in as a farmer to send an offer.");
      return;
    }

    const price = Number(offerForm.offeredPrice !== undefined && offerForm.offeredPrice !== "" ? offerForm.offeredPrice : offerForm.offeredPricePerUnit);
    const qty = Number(offerForm.offeredQuantity);

    if (!Number.isFinite(price) || price <= 0) {
      setOfferError("Offered price must be a positive number greater than 0.");
      return;
    }

    if (!Number.isFinite(qty) || qty <= 0) {
      setOfferError("Offered quantity must be a positive number greater than 0.");
      return;
    }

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
    loadEarnings();
  }

  async function loadEarnings() {
    try {
      const res = await getSellerEarnings();
      if (res.ok && res.data?.success) {
        setEarningsData(res.data.data);
      }
    } catch {
      // ignore
    }
  }

  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const displayName = profile?.name || user?.name;
  const features = FARMER_FEATURE_DEFS.map((f) => ({
    ...f,
    title: (t(f.titleKey) && t(f.titleKey) !== f.titleKey) ? t(f.titleKey) : (f.titleFallback || f.titleKey),
    desc: (t(f.descKey) && t(f.descKey) !== f.descKey) ? t(f.descKey) : (f.descFallback || f.descKey),
    tag: (t(f.tagKey) && t(f.tagKey) !== f.tagKey) ? t(f.tagKey) : (f.tagFallback || f.tagKey),
  }));
  const activeFeatureObj = features.find((f) => f.id === selectedFeature);

  return (
    <section className="page-section">
      <div className="dashboard-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", position: "relative" }}>
        <div>
          <span className="entry-icon" aria-hidden="true">👨‍🌾</span>
          <h1>{t("dashboardTitle")}</h1>
          <p className="entry-desc">
            {t("loggedInAs")}: <strong>{displayName}</strong> ({t("roleFarmer")})
          </p>
        </div>
        <FarmerNotificationsDropdown onSelectFeature={(feature) => setSelectedFeature(feature)} />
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

      {/* Action-Driven Voice Assistant in Upper Section */}
      <div id="farmer-voice-assistant-section" style={{ marginTop: "16px", marginBottom: "16px" }}>
        <button
          type="button"
          id="btn-farmer-voice-banner"
          onClick={() => window.dispatchEvent(new CustomEvent("openVoiceAssistant"))}
          style={{
            width: "100%",
            padding: "16px 20px",
            borderRadius: "14px",
            background: "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)",
            border: "1.5px solid #86efac",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            cursor: "pointer",
            textAlign: "left",
            boxShadow: "0 2px 8px rgba(22, 163, 74, 0.08)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <span style={{ fontSize: "24px", background: "#16a34a", color: "#fff", width: "44px", height: "44px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center" }}>
              🎤
            </span>
            <div>
              <strong style={{ fontSize: "15px", color: "#166534", display: "block" }}>
                KisanRahat Multilingual Voice Assistant
              </strong>
              <span style={{ fontSize: "12px", color: "#15803d" }}>
                Speak in Hindi, English, Hinglish, Odia, Bengali, Marathi, etc. Tap here to speak.
              </span>
            </div>
          </div>
          <span style={{ fontSize: "13px", fontWeight: "600", color: "#16a34a", background: "#ffffff", padding: "8px 14px", borderRadius: "20px", border: "1px solid #86efac" }}>
            🎙️ Speak Now
          </span>
        </button>
      </div>

      {/* Pending Bulk Buyer Order Requests Banner */}
      {pendingOrdersCount > 0 && !selectedFeature && (
        <div
          id="farmer-pending-orders-banner"
          style={{
            marginBottom: "16px",
            background: "linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)",
            border: "1.5px solid #3b82f6",
            borderRadius: "14px",
            padding: "16px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "14px",
            flexWrap: "wrap",
            boxShadow: "0 2px 8px rgba(37, 99, 235, 0.12)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "28px" }}>🔔</span>
            <div>
              <strong style={{ fontSize: "15px", color: "#1e40af", display: "block" }}>
                You have {pendingOrdersCount} New Bulk Buyer Order Request(s)!
              </strong>
              <span style={{ fontSize: "12.5px", color: "#1d4ed8" }}>
                Bulk buyers placed direct order requests on your produce listings. Review, accept or decline.
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{
              background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
              border: "none",
              padding: "10px 18px",
              fontWeight: 700,
              fontSize: "13px",
              whiteSpace: "nowrap",
            }}
            onClick={() => handleCardClick("delivery")}
          >
            🛒 View Order Requests ({pendingOrdersCount})
          </button>
        </div>
      )}

      {/* Pending Wholesaler Inspection Requests Banner */}
      {pendingInspectionsCount > 0 && !selectedFeature && (
        <div
          id="farmer-pending-inspections-banner"
          style={{
            marginBottom: "16px",
            background: "linear-gradient(135deg, #fef3c7 0%, #fffbeb 100%)",
            border: "1.5px solid #f59e0b",
            borderRadius: "14px",
            padding: "16px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "14px",
            flexWrap: "wrap",
            boxShadow: "0 2px 8px rgba(217, 119, 6, 0.1)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "28px" }}>🎥</span>
            <div>
              <strong style={{ fontSize: "15px", color: "#92400e", display: "block" }}>
                {t("inspPendingFarmerAlert") || `You have ${pendingInspectionsCount} active/pending live crop inspection slot(s) from wholesalers!`}
              </strong>
              <span style={{ fontSize: "12.5px", color: "#b45309" }}>
                Wholesalers have booked live video/audio inspection slots on your crops. Review, confirm slots, and join video calls.
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{
              background: "linear-gradient(135deg, #d97706, #b45309)",
              border: "none",
              padding: "10px 18px",
              fontWeight: 700,
              fontSize: "13px",
              whiteSpace: "nowrap",
            }}
            onClick={() => handleCardClick("inspections")}
          >
            🎥 View Inspection Slots ({pendingInspectionsCount})
          </button>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════
          VIEW 1: Main Page — Feature Cards Grid Only
         ═══════════════════════════════════════════════════ */}
      {!selectedFeature ? (
        <section className="dash-section logistics-features-section" id="farmer-features-hub">
          <div className="dash-section-head">
            <span className="dash-section-icon" aria-hidden="true">
              {"\uD83D\uDEE0\uFE0F"}
            </span>
            <div>
              <h2>{t("farmerHubTitle")}</h2>
              <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                {t("farmerHubSubtitle")}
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
                  <span
                    className="logistics-card-tag"
                    style={
                      feat.id === "delivery" && pendingOrdersCount > 0
                        ? { background: "#dbeafe", color: "#1e40af", fontWeight: 700, border: "1px solid #93c5fd" }
                        : feat.id === "inspections" && pendingInspectionsCount > 0
                        ? { background: "#fef3c7", color: "#92400e", fontWeight: 700, border: "1px solid #f59e0b" }
                        : {}
                    }
                  >
                    {feat.id === "delivery" && pendingOrdersCount > 0
                      ? `🔔 ${pendingOrdersCount} New Orders`
                      : feat.id === "inspections" && pendingInspectionsCount > 0
                      ? `🔔 ${pendingInspectionsCount} New Slots`
                      : feat.tag}
                  </span>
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
        <div ref={activeSectionRef} id="farmer-active-view" className="logistics-detail-container" style={{ marginTop: "24px" }}>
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
              id="btn-back-to-farmer-hub"
              className="btn btn-outline logistics-back-btn"
              onClick={() => setSelectedFeature(null)}
            >
              {t("backToFarmerHub")}
            </button>
          </div>

          <div className="logistics-detail-content">
            {/* ─────────────────────────────────────────────────────────────
                1. My Produce & Listings
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "produce" && (
              <div id="farmer-produce-view">
                <FarmerProduceManager />
              </div>
            )}

            {/* ─────────────────────────────────────────────────────────────
                2. Mandi Prices & Market Forecast
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "market" && (
              <div id="farmer-market-view" style={{ display: "grid", gap: "24px" }}>

                <MandiForecast
                  initialState="All States"
                  farmerLat={profile?.latitude ?? (Array.isArray(profile?.coordinates) ? profile.coordinates[1] : null) ?? user?.latitude ?? (Array.isArray(user?.coordinates) ? user.coordinates[1] : null)}
                  farmerLng={profile?.longitude ?? (Array.isArray(profile?.coordinates) ? profile.coordinates[0] : null) ?? user?.longitude ?? (Array.isArray(user?.coordinates) ? user.coordinates[0] : null)}
                />
              </div>
            )}

            {/* ─────────────────────────────────────────────────────────────
                3. Nearby Requirements (Buyer RFQs)
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "requirements" && (
              <div id="farmer-requirements-view">
                {/* Search & RFQ list */}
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

                {/* My Sent Offers */}
                <section id="farmer-my-offers-section" className="dash-section" style={{ marginTop: "24px" }}>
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
              </div>
            )}

            {/* ─────────────────────────────────────────────────────────────
                4. Forward Contracts & Pre-Booking
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "contracts" && (
              <div className="section-card" id="farmer-contracts-view">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <h2 style={{ margin: 0 }}>{t("frContractsTitle") || "Forward Contracts"}</h2>
                  <button onClick={loadContracts} disabled={contractsLoading} style={{ background: "none", border: "none", color: "#388e3c", cursor: "pointer", fontSize: "1.1rem" }} title={t("refresh")}>🔄</button>
                </div>
                <p style={{ color: "#666", margin: "4px 0 16px" }}>
                  {t("frContractsDesc") || "Pre-booking contracts sent by wholesalers. You can accept, start preparing, or cancel."}
                </p>

                {/* Received Payments & Earnings Summary */}
                {earningsData && (
                  <div style={{ background: "linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%)", border: "1.5px solid #a7f3d0", borderRadius: 12, padding: "16px 20px", marginBottom: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                      <strong style={{ fontSize: "16px", color: "#065f46" }}>💰 Received Payments &amp; Earnings</strong>
                      <span style={{ fontSize: "12px", background: "#d1fae5", color: "#065f46", fontWeight: 700, padding: "2px 8px", borderRadius: 8 }}>
                        Razorpay Verified
                      </span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12, marginBottom: 14 }}>
                      <div style={{ background: "#fff", padding: "10px 14px", borderRadius: 8, border: "1px solid #d1fae5" }}>
                        <span style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", fontWeight: 600 }}>Total Verified Received</span>
                        <div style={{ fontSize: "18px", fontWeight: 800, color: "#16a34a" }}>₹{(earningsData.totalReceived || 0).toLocaleString("en-IN")}</div>
                      </div>
                      <div style={{ background: "#fff", padding: "10px 14px", borderRadius: 8, border: "1px solid #d1fae5" }}>
                        <span style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", fontWeight: 600 }}>Contract Advances (15%)</span>
                        <div style={{ fontSize: "18px", fontWeight: 800, color: "#0284c7" }}>₹{(earningsData.breakdown?.contractAdvanceTotal || 0).toLocaleString("en-IN")}</div>
                      </div>
                      <div style={{ background: "#fff", padding: "10px 14px", borderRadius: 8, border: "1px solid #d1fae5" }}>
                        <span style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", fontWeight: 600 }}>Direct Marketplace Sales</span>
                        <div style={{ fontSize: "18px", fontWeight: 800, color: "#d97706" }}>₹{(earningsData.breakdown?.marketplaceTotal || 0).toLocaleString("en-IN")}</div>
                      </div>
                    </div>

                    {Array.isArray(earningsData.payments) && earningsData.payments.length > 0 && (
                      <div>
                        <div style={{ fontSize: "13px", fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>Payment Transaction History:</div>
                        <div style={{ display: "grid", gap: 6 }}>
                          {earningsData.payments.slice(0, 5).map((p) => (
                            <div key={p.paymentId || p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#fff", padding: "8px 12px", borderRadius: 6, fontSize: "12px", border: "1px solid #e2e8f0" }}>
                              <div>
                                <strong>{p.paymentId}</strong> · <span style={{ color: "#64748b" }}>{p.paymentType?.replace(/_/g, " ")}</span>
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <span style={{ color: "#16a34a", fontWeight: 700 }}>+₹{Number(p.amount).toLocaleString("en-IN")}</span>
                                <span style={{ background: "#dcfce7", color: "#166534", padding: "2px 6px", borderRadius: 4, fontWeight: 700, fontSize: "11px" }}>PAID</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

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
            )}

            {/* ─────────────────────────────────────────────────────────────
                5. Orders & Live Delivery Tracking
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "delivery" && (
              <div id="farmer-delivery-view">
                <LiveDeliveryTracker />
              </div>
            )}

            {/* ─────────────────────────────────────────────────────────────
                6. AI Quality Inspection & Grading
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "grading" && (
              <div id="farmer-grading-view">
                <AiQualityInspectorPage />
              </div>
            )}

            {/* ─────────────────────────────────────────────────────────────
                6b. Live Crop Inspection Bookings (Farmer)
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "inspections" && (
              <div id="farmer-inspections-view">
                <InspectionBookingsView side="farmer" />
              </div>
            )}

            {/* ─────────────────────────────────────────────────────────────
                7. Dedicated Payments & Received Earnings Section
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "payments" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <PaymentAccountsManager userRole="farmer" />

                <div className="section-card" id="farmer-payments-view">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                    <div>
                      <h2 style={{ margin: 0 }}>💳 Received Payments &amp; Financial Ledger</h2>
                      <p style={{ color: "#666", margin: "4px 0 0", fontSize: 13 }}>
                        Live cryptographic receipts verified via Razorpay Test Gateway and recorded in database.
                      </p>
                    </div>
                  <button
                    onClick={loadEarnings}
                    style={{ background: "#f0fdf4", border: "1px solid #86efac", color: "#166534", padding: "6px 12px", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: 13 }}
                  >
                    🔄 Refresh Ledger
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14, marginBottom: 20 }}>
                  <div style={{ background: "#f0fdf4", padding: "16px", borderRadius: 12, border: "1.5px solid #86efac" }}>
                    <span style={{ fontSize: "11px", color: "#166534", textTransform: "uppercase", fontWeight: 700 }}>Total Verified Received</span>
                    <div style={{ fontSize: "22px", fontWeight: 800, color: "#15803d", marginTop: 4 }}>
                      ₹{(earningsData?.totalReceived || 0).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div style={{ background: "#f0f9ff", padding: "16px", borderRadius: 12, border: "1.5px solid #bae6fd" }}>
                    <span style={{ fontSize: "11px", color: "#0369a1", textTransform: "uppercase", fontWeight: 700 }}>Contract 15% Advances</span>
                    <div style={{ fontSize: "22px", fontWeight: 800, color: "#0284c7", marginTop: 4 }}>
                      ₹{(earningsData?.breakdown?.contractAdvanceTotal || 0).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div style={{ background: "#fffbeb", padding: "16px", borderRadius: 12, border: "1.5px solid #fde68a" }}>
                    <span style={{ fontSize: "11px", color: "#b45309", textTransform: "uppercase", fontWeight: 700 }}>Direct Marketplace Sales</span>
                    <div style={{ fontSize: "22px", fontWeight: 800, color: "#d97706", marginTop: 4 }}>
                      ₹{(earningsData?.breakdown?.marketplaceTotal || 0).toLocaleString("en-IN")}
                    </div>
                  </div>
                </div>

                <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "18px" }}>
                  <h3 style={{ fontSize: "15px", fontWeight: 700, marginBottom: 12, color: "#1e293b" }}>
                    📜 Verified Payment Transaction History
                  </h3>
                  {!earningsData?.payments || earningsData.payments.length === 0 ? (
                    <p style={{ color: "#64748b", fontSize: 13, margin: 0, padding: "16px 0", textAlign: "center" }}>
                      No incoming transactions yet. Payments from forward contract advances and direct orders will appear here automatically.
                    </p>
                  ) : (
                    <div style={{ display: "grid", gap: 10 }}>
                      {earningsData.payments.map((p) => (
                        <div
                          key={p.paymentId || p.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            background: "#f8fafc",
                            padding: "12px 16px",
                            borderRadius: 8,
                            border: "1px solid #e2e8f0",
                            flexWrap: "wrap",
                            gap: 8,
                          }}
                        >
                          <div>
                            <strong style={{ fontSize: "14px", color: "#0f172a" }}>{p.paymentId}</strong>
                            <div style={{ fontSize: "12px", color: "#64748b", marginTop: 2 }}>
                              {p.paymentType?.replace(/_/g, " ")} · {p.paidAt ? new Date(p.paidAt).toLocaleString("en-IN") : "Verified"}
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span style={{ fontSize: "16px", fontWeight: 800, color: "#16a34a" }}>
                              +₹{Number(p.amount).toLocaleString("en-IN")}
                            </span>
                            <span style={{ background: "#dcfce7", color: "#166534", padding: "4px 8px", borderRadius: 6, fontWeight: 700, fontSize: "11px" }}>
                              ✓ PAID
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
            )}

            {/* ─────────────────────────────────────────────────────────────
                8. Farm Costs & Break-Even Tracker
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "costs" && (
              <div id="farmer-costs-view">
                <FarmCostsManager
                  farmerLocation={profile?.location || user?.location}
                  farmerLat={profile?.latitude ?? (Array.isArray(profile?.coordinates) ? profile.coordinates[1] : null) ?? user?.latitude ?? (Array.isArray(user?.coordinates) ? user.coordinates[1] : null)}
                  farmerLng={profile?.longitude ?? (Array.isArray(profile?.coordinates) ? profile.coordinates[0] : null) ?? user?.longitude ?? (Array.isArray(user?.coordinates) ? user.coordinates[0] : null)}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer Actions (shown on main dashboard only) */}
      {!selectedFeature && (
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
      )}
    </section>
  );
}
