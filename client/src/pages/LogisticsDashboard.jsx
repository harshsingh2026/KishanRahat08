import BackhaulMatchingEngine from "../components/BackhaulMatchingEngine.jsx";
import LogisticsFareCalculator from "../components/LogisticsFareCalculator.jsx";
import DeliveryMap from "../components/DeliveryMap.jsx";
import GpsTrackingPanel from "../components/GpsTrackingPanel.jsx";
import { useEffect, useState, useRef, useCallback } from "react";
import { Navigate, Link, useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useVoiceContext } from "../context/VoiceActionContext.jsx";
import { getToken } from "../api/auth.js";
import { getMyPayments, getSellerEarnings } from "../api/payments.js";

const LOGISTICS_FEATURE_DEFS = [
  {
    id: "pricing",
    titleKey: "featLogPricingTitle",
    titleFallback: "Dynamic Fare Calculation",
    descKey: "featLogPricingDesc",
    descFallback: "Calculate fair and transparent freight rates based on distance, cargo weight, and vehicle type.",
    tagKey: "featLogPricingTag",
    tagFallback: "Fare Estimator",
    icon: "\u{1F4B0}",
  },
  {
    id: "backhaul",
    titleKey: "featLogBackhaulTitle",
    titleFallback: "Return Trip Load Matching",
    descKey: "featLogBackhaulDesc",
    descFallback: "Eliminate empty return runs. Match your return routes with farm-to-mandi cargo requests.",
    tagKey: "featLogBackhaulTag",
    tagFallback: "Backhaul Engine",
    icon: "\u{1F504}",
  },
  {
    id: "navigation",
    titleKey: "featLogNavTitle",
    titleFallback: "Turn-by-Turn GPS Navigation",
    descKey: "featLogNavDesc",
    descFallback: "Optimised rural routing connecting remote farm clusters with regional Mandis.",
    tagKey: "featLogNavTag",
    tagFallback: "Driver GPS",
    icon: "\u{1F9ED}",
  },
  {
    id: "payments",
    titleKey: "featLogPaymentsTitle",
    titleFallback: "Freight Earnings & Payouts",
    descKey: "featLogPaymentsDesc",
    descFallback: "Track completed trip payouts, shipment delivery fees & Razorpay receipts.",
    tagKey: "featLogPaymentsTag",
    tagFallback: "Trip Payouts",
    icon: "\u{1F4B3}",
  },
];

const DELIVERY_STATUS_KEY = {
  loaded: "loaded",
  onTheWay: "onTheWay",
};

const VEHICLE_TYPE_KEY = (vt) =>
  vt ? `vehicleType${vt.charAt(0).toUpperCase()}${vt.slice(1)}` : "";

/**
 * Protected Logistics Dashboard.
 *
 * Access is granted only when:
 *  - a JWT token is present, and
 *  - the stored token verifies against the backend (GET /api/auth/me), and
 *  - the authenticated user's role is "logistics".
 *
 * Otherwise the user is redirected to the Logistics Login page. Any invalid or
 * expired token clears the session before redirecting.
 */
export default function LogisticsDashboard() {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const voiceContext = useVoiceContext();
  const navigate = useNavigate();
  const [verifying, setVerifying] = useState(Boolean(getToken()));
  const [navigatingTrip, setNavigatingTrip] = useState(null);
  const [selectedFeature, setSelectedFeature] = useState(null);
  const [realTasks, setRealTasks] = useState([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [payments, setPayments] = useState([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [earningsSummary, setEarningsSummary] = useState(null);
  // Live vehicle position updated by the driver's GPS panel (real-time)
  const [liveVehicleCoords, setLiveVehicleCoords] = useState(null);
  const activeSectionRef = useRef(null);

  const loadLogisticsPayments = useCallback(async () => {
    setPaymentsLoading(true);
    try {
      const [myRes, earnRes] = await Promise.all([
        getMyPayments().catch(() => ({ ok: false })),
        getSellerEarnings().catch(() => ({ ok: false })),
      ]);
      if (myRes.ok && Array.isArray(myRes.data?.payments)) {
        setPayments(myRes.data.payments);
      }
      if (earnRes.ok && earnRes.data) {
        setEarningsSummary(earnRes.data);
      }
    } catch (_) {
    } finally {
      setPaymentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getToken()) {
      loadLogisticsPayments();
    }
  }, [loadLogisticsPayments]);

  // Reset live GPS when switching tasks
  const handleSelectTrip = useCallback((trip) => {
    setLiveVehicleCoords(trip?.vehicleCoordinates ?? null);
    setNavigatingTrip(trip);
  }, []);

  // Register voice controllable actions
  useEffect(() => {
    if (voiceContext?.registerSectionActions) {
      voiceContext.registerSectionActions("logistics", {
        onSelect: async (params) => {
          const idx = params?.selectionIndex ?? 0;
          if (realTasks && realTasks[idx]) {
            handleSelectTrip(realTasks[idx]);
            voiceContext.setCurrentSelection(realTasks[idx]);
            return { ok: true, selected: realTasks[idx] };
          }
          setSelectedFeature("backhaul");
          return { ok: true, feature: "backhaul" };
        },
        onBook: async (params) => {
          setSelectedFeature("backhaul");
          const { executeBookVehicle } = await import("../utils/voiceActions.js");
          const res = await executeBookVehicle(params);
          return res;
        },
        onFilter: async (params) => {
          setSelectedFeature("backhaul");
          return { ok: true, filter: params?.filter || "vehicles" };
        },
        onSearch: async (params) => {
          setSelectedFeature("backhaul");
          return { ok: true, search: params };
        },
        onOpen: async (params) => {
          if (params?.tab === "pricing") setSelectedFeature("pricing");
          else if (params?.tab === "navigation") setSelectedFeature("navigation");
          else setSelectedFeature("backhaul");
          return { ok: true };
        },
      });
    }

    return () => {
      if (voiceContext?.unregisterSectionActions) {
        voiceContext.unregisterSectionActions("logistics");
      }
    };
  }, [voiceContext, realTasks, handleSelectTrip]);

  useEffect(() => {
    if (selectedFeature === "navigation" && getToken()) {
      setLoadingTasks(true);
      fetch("/api/navigation/tasks", {
        headers: { Authorization: `Bearer ${getToken()}` },
      })
        .then((res) => res.json())
        .then((data) => {
          if (data && data.success && Array.isArray(data.tasks)) {
            setRealTasks(data.tasks);
          }
        })
        .catch((err) => console.warn("Failed to load navigation tasks:", err))
        .finally(() => setLoadingTasks(false));
    }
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
          navigate("/logistics/login", { replace: true });
          return;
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

  if (!getToken()) {
    return <Navigate to="/logistics/login" replace />;
  }

  const hasLogisticsRole = user?.role === "logistics" || (Array.isArray(user?.roles) && user.roles.includes("logistics"));
  if (user && !hasLogisticsRole) {
    return <Navigate to="/logistics/login" replace />;
  }

  if (verifying || !user) {
    return (
      <section className="auth-page page-section">
        <div className="auth-card">{t("submitting")}</div>
      </section>
    );
  }

  function handleLogout() {
    logout();
    navigate("/logistics/login", { replace: true });
  }

  const vehicleTypeKey = VEHICLE_TYPE_KEY(user.vehicleType);

  const features = LOGISTICS_FEATURE_DEFS.map((f) => ({
    ...f,
    title: t(f.titleKey) !== f.titleKey ? t(f.titleKey) : (f.titleFallback || f.titleKey),
    desc: t(f.descKey) !== f.descKey ? t(f.descKey) : (f.descFallback || f.descKey),
    tag: t(f.tagKey) !== f.tagKey ? t(f.tagKey) : (f.tagFallback || f.tagKey),
  }));
  const activeFeatureObj = features.find((f) => f.id === selectedFeature);

  return (
    <section className="page-section">
      <div className="dashboard-header">
        <span className="entry-icon" aria-hidden="true">
          {"\u{1F69A}"}
        </span>
        <h1>{t("logisticsDashboardTitle")}</h1>
        <p className="entry-desc">
          {t("loggedInAs")}: <strong>{user.name}</strong> ({t("roleLogistics")})
        </p>
      </div>

      {/* Header and logistics profile */}
      <div className="dashboard-welcome">
        <span className="dashboard-welcome-title">
          {t("logisticsWelcome", { name: user.name })}
        </span>
        <span className="dashboard-welcome-date">
          {vehicleTypeKey ? `${t(vehicleTypeKey)} &middot; ` : ""}
          {user.vehicleNumber || ""}
        </span>
      </div>

      {/* VIEW 1: Main Logistics Page — EXACTLY 3 Feature Cards */}
      {!selectedFeature ? (
        <section className="dash-section logistics-features-section" id="logistics-features-hub">
          <div className="dash-section-head">
            <span className="dash-section-icon" aria-hidden="true">
              {"\u{1F6E0}\u{FE0F}"}
            </span>
            <div>
              <h2>{t("logisticsHubTitle")}</h2>
              <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                {t("logisticsHubSubtitle")}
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
        /* VIEW 2: Selected Feature Dedicated Page/Section */
        <div ref={activeSectionRef} id="logistics-active-view" className="logistics-detail-container" style={{ marginTop: "24px" }}>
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
              id="btn-back-to-logistics-hub"
              className="btn btn-outline logistics-back-btn"
              onClick={() => setSelectedFeature(null)}
            >
              {t("backToLogisticsHub")}
            </button>
          </div>

          <div className="logistics-detail-content">
            {selectedFeature === "pricing" && (
              <LogisticsFareCalculator />
            )}

            {selectedFeature === "backhaul" && (
              <BackhaulMatchingEngine onBackToHub={() => setSelectedFeature(null)} />
            )}

            {selectedFeature === "navigation" && (
              <div className="logistics-navigation-page">
                {!navigatingTrip ? (
                  <section className="dash-section">
                    <div className="dash-section-head">
                      <span className="dash-section-icon" aria-hidden="true">
                        {"\u{1F69A}"}
                      </span>
                      <div>
                        <h3 style={{ margin: 0, fontSize: "1.2rem" }}>Active Delivery Tasks</h3>
                        <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                          Select an assigned delivery task to inspect pickup, drop-off, and vehicle location on the live OpenStreetMap.
                        </p>
                      </div>
                    </div>
                    <div className="dash-list" style={{ marginTop: "16px" }}>
                      {loadingTasks && (
                        <div className="dash-row">
                          <span className="dash-row-sub">Loading live delivery tasks...</span>
                        </div>
                      )}
                      {!loadingTasks && realTasks.length === 0 && (
                        <div className="dash-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: "6px" }}>
                          <strong>No active delivery tasks found in queue.</strong>
                          <span className="dash-row-sub">
                            Delivery tasks appear here when orders or shipments are assigned to your logistics profile.
                          </span>
                        </div>
                      )}
                      {realTasks.map((trip) => (
                        <div className="dash-row" key={trip.id} style={{ alignItems: "center" }}>
                          <div className="dash-row-main" style={{ flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                              <strong>{trip.label}</strong>
                              {trip.trackingNumber && (
                                <span style={{ fontSize: "11px", color: "#64748b", background: "#f1f5f9", padding: "2px 6px", borderRadius: "4px" }}>
                                  #{trip.trackingNumber}
                                </span>
                              )}
                              {trip.pickupCoordinates && trip.dropoffCoordinates ? (
                                <span style={{ fontSize: "11px", color: "#16a34a", background: "#dcfce7", padding: "2px 6px", borderRadius: "4px", fontWeight: "600" }}>
                                  🗺️ GPS Available
                                </span>
                              ) : (
                                <span style={{ fontSize: "11px", color: "#64748b", background: "#f1f5f9", padding: "2px 6px", borderRadius: "4px" }}>
                                  📍 Address Only
                                </span>
                              )}
                            </div>
                            <span className="dash-row-sub" style={{ display: "block", marginTop: "4px" }}>
                              📍 <strong>Pickup:</strong> {trip.pickupAddress}
                            </span>
                            <span className="dash-row-sub" style={{ display: "block", marginTop: "2px" }}>
                              🏁 <strong>Drop-off:</strong> {trip.dropoffAddress}
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <span className={`dash-badge dash-badge-${trip.delivered ? "success" : trip.pickedUp ? "primary" : "active"}`}>
                              {trip.deliveryStatus || trip.status}
                            </span>
                            <button
                              type="button"
                              id={`btn-view-map-${trip.id}`}
                              className="btn btn-primary btn-sm"
                              onClick={() => handleSelectTrip(trip)}
                            >
                              🗺️ View Map
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : (
                  <section className="dash-section" id="active-trip-map-view">
                    <div className="dash-section-head" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                        <span className="dash-section-icon" aria-hidden="true">
                          {"\u{1F5FA}\u{FE0F}"}
                        </span>
                        <div>
                          <h3 style={{ margin: 0, fontSize: "1.25rem" }}>{navigatingTrip.label}</h3>
                          <span className="dash-row-sub">
                            Tracking: {navigatingTrip.trackingNumber || navigatingTrip.shipmentId || navigatingTrip.id}
                          </span>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span className={`dash-badge dash-badge-${navigatingTrip.delivered ? "success" : navigatingTrip.pickedUp ? "primary" : "active"}`}>
                          {navigatingTrip.deliveryStatus || navigatingTrip.status}
                        </span>
                        <button
                          type="button"
                          id="btn-back-to-trip-list"
                          className="btn btn-outline btn-sm"
                          onClick={() => { setNavigatingTrip(null); setLiveVehicleCoords(null); }}
                        >
                          ← Back to Trips List
                        </button>
                      </div>
                    </div>

                    <div style={{ margin: "16px 0" }}>
                      <DeliveryMap
                        pickupCoordinates={navigatingTrip.pickupCoordinates}
                        dropoffCoordinates={navigatingTrip.dropoffCoordinates}
                        vehicleCoordinates={
                          // Prefer live GPS from driver's browser; fall back to last known from server
                          liveVehicleCoords ?? navigatingTrip.vehicleCoordinates
                        }
                        pickupAddress={navigatingTrip.pickupAddress}
                        dropoffAddress={navigatingTrip.dropoffAddress}
                        vehicleLabel={user?.vehicleNumber || navigatingTrip.vehicleLabel || "Driver Vehicle"}
                        height="420px"
                      />
                    </div>

                    {/* GPS tracking panel — driver starts/stops live GPS broadcast */}
                    <GpsTrackingPanel
                      navigationId={navigatingTrip.activeNavigationId ?? null}
                      onVehicleMove={(latLng) => setLiveVehicleCoords(latLng)}
                    />

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                        gap: "12px",
                        marginTop: "16px",
                      }}
                    >
                      <div
                        style={{
                          background: "#f0fdf4",
                          border: "1px solid #bbf7d0",
                          borderRadius: "8px",
                          padding: "12px 14px",
                        }}
                      >
                        <div style={{ fontWeight: "700", color: "#166534", fontSize: "13px", marginBottom: "4px" }}>
                          📍 Pickup Point
                        </div>
                        <div style={{ fontSize: "13px", color: "#1e293b" }}>{navigatingTrip.pickupAddress}</div>
                        <div style={{ fontSize: "11px", color: "#64748b", marginTop: "4px" }}>
                          {navigatingTrip.pickupCoordinates
                            ? `Lat: ${navigatingTrip.pickupCoordinates[0]}, Lng: ${navigatingTrip.pickupCoordinates[1]}`
                            : "GPS coordinates not available"}
                        </div>
                      </div>

                      <div
                        style={{
                          background: "#fef2f2",
                          border: "1px solid #fecaca",
                          borderRadius: "8px",
                          padding: "12px 14px",
                        }}
                      >
                        <div style={{ fontWeight: "700", color: "#991b1b", fontSize: "13px", marginBottom: "4px" }}>
                          🏁 Delivery Destination
                        </div>
                        <div style={{ fontSize: "13px", color: "#1e293b" }}>{navigatingTrip.dropoffAddress}</div>
                        <div style={{ fontSize: "11px", color: "#64748b", marginTop: "4px" }}>
                          {navigatingTrip.dropoffCoordinates
                            ? `Lat: ${navigatingTrip.dropoffCoordinates[0]}, Lng: ${navigatingTrip.dropoffCoordinates[1]}`
                            : "GPS coordinates not available"}
                        </div>
                      </div>

                      {navigatingTrip.vehicleCoordinates && (
                        <div
                          style={{
                            background: "#eff6ff",
                            border: "1px solid #bfdbfe",
                            borderRadius: "8px",
                            padding: "12px 14px",
                          }}
                        >
                          <div style={{ fontWeight: "700", color: "#1e40af", fontSize: "13px", marginBottom: "4px" }}>
                            🚚 Vehicle Location
                          </div>
                          <div style={{ fontSize: "13px", color: "#1e293b" }}>
                            {navigatingTrip.vehicleLabel || user?.vehicleNumber || "Assigned Transport Vehicle"}
                          </div>
                          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "4px" }}>
                            Lat: {navigatingTrip.vehicleCoordinates[0]}, Lng: {navigatingTrip.vehicleCoordinates[1]}
                          </div>
                        </div>
                      )}
                    </div>

                    <div style={{ marginTop: "18px", display: "flex", gap: "10px" }}>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => setNavigatingTrip(null)}
                      >
                        ← Back to Trips List
                      </button>
                    </div>
                  </section>
                )}
              </div>
            )}
            {selectedFeature === "payments" && (
              <div className="logistics-payments-page">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px", marginBottom: "20px" }}>
                  <div className="stat-card" style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "16px", borderRadius: "10px" }}>
                    <div style={{ fontSize: "13px", color: "#166534", fontWeight: "600" }}>Total Freight Earnings</div>
                    <div style={{ fontSize: "24px", fontWeight: "800", color: "#15803d", marginTop: "4px" }}>
                      ₹{earningsSummary?.totalEarnings ? Number(earningsSummary.totalEarnings).toLocaleString("en-IN") : "0"}
                    </div>
                    <div style={{ fontSize: "12px", color: "#475569", marginTop: "2px" }}>Across delivered shipments</div>
                  </div>

                  <div className="stat-card" style={{ background: "#eff6ff", border: "1px solid #bfdbfe", padding: "16px", borderRadius: "10px" }}>
                    <div style={{ fontSize: "13px", color: "#1e40af", fontWeight: "600" }}>Completed Paid Trips</div>
                    <div style={{ fontSize: "24px", fontWeight: "800", color: "#2563eb", marginTop: "4px" }}>
                      {earningsSummary?.paidCount || payments.filter((p) => p.status === "paid").length}
                    </div>
                    <div style={{ fontSize: "12px", color: "#475569", marginTop: "2px" }}>Settled & verified</div>
                  </div>

                  <div className="stat-card" style={{ background: "#fefce8", border: "1px solid #fde047", padding: "16px", borderRadius: "10px" }}>
                    <div style={{ fontSize: "13px", color: "#854d0e", fontWeight: "600" }}>Pending Settlements</div>
                    <div style={{ fontSize: "24px", fontWeight: "800", color: "#ca8a04", marginTop: "4px" }}>
                      {earningsSummary?.pendingCount || payments.filter((p) => p.status === "escrow_held" || p.status === "created").length}
                    </div>
                    <div style={{ fontSize: "12px", color: "#475569", marginTop: "2px" }}>In transit / Escrow held</div>
                  </div>
                </div>

                <section className="dash-section" style={{ padding: "0" }}>
                  <div className="dash-section-head" style={{ padding: "16px 20px 0 20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span className="dash-section-icon" aria-hidden="true">💳</span>
                      <div>
                        <h3 style={{ margin: 0, fontSize: "1.15rem" }}>Freight Trip Payouts & Receipts</h3>
                        <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                          Real-time payment settlements powered by Razorpay for assigned transport runs.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={loadLogisticsPayments}
                      disabled={paymentsLoading}
                    >
                      {paymentsLoading ? "Refreshing..." : "↻ Refresh"}
                    </button>
                  </div>

                  <div className="dash-list" style={{ padding: "16px 20px" }}>
                    {paymentsLoading && (
                      <div className="dash-row">
                        <span className="dash-row-sub">Loading freight payment records...</span>
                      </div>
                    )}
                    {!paymentsLoading && payments.length === 0 && (
                      <div className="dash-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: "6px" }}>
                        <strong>No freight payout transactions recorded yet.</strong>
                        <span className="dash-row-sub">
                          When forward contracts or marketplace shipments assign delivery tasks to your vehicle ({user?.vehicleNumber || "vehicle"}), freight charges (₹500 - ₹2,500) and Razorpay receipts will appear here automatically upon trip checkout.
                        </span>
                      </div>
                    )}
                    {payments.map((p) => (
                      <div className="dash-row" key={p._id || p.id} style={{ alignItems: "center", justifyContent: "space-between" }}>
                        <div className="dash-row-main" style={{ flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                            <strong>{p.paymentType?.replace(/_/g, " ") || "FREIGHT FEE"}</strong>
                            {p.razorpayPaymentId && (
                              <span style={{ fontSize: "11px", color: "#0284c7", background: "#e0f2fe", padding: "2px 6px", borderRadius: "4px", fontFamily: "monospace" }}>
                                {p.razorpayPaymentId}
                              </span>
                            )}
                          </div>
                          <span className="dash-row-sub" style={{ display: "block", marginTop: "4px" }}>
                            ₹{Number(p.amount || 0).toLocaleString("en-IN")} &middot; {p.currency || "INR"} &middot; {p.createdAt ? new Date(p.createdAt).toLocaleString("en-IN") : "Recent"}
                          </span>
                        </div>
                        <div>
                          <span className={`dash-badge dash-badge-${p.status === "paid" ? "success" : p.status === "escrow_held" ? "primary" : "active"}`}>
                            {p.status === "paid" ? "✓ PAID" : p.status === "escrow_held" ? "ESCROW HELD" : p.status?.toUpperCase()}
                          </span>
                        </div>
                      </div>
                    ))}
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
              {t("backToLogisticsHub")}
            </button>
          </div>
        </div>
      )}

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
