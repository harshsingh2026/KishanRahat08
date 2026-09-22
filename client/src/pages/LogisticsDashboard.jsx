import BackhaulMatchingEngine from "../components/BackhaulMatchingEngine.jsx";
import LogisticsFareCalculator from "../components/LogisticsFareCalculator.jsx";
import DeliveryMap from "../components/DeliveryMap.jsx";
import GpsTrackingPanel from "../components/GpsTrackingPanel.jsx";
import OrderContactModal from "../components/OrderContactModal.jsx";
import PaymentAccountsManager from "../components/PaymentAccountsManager.jsx";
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
  // Incoming Logistics Booking Requests (Phase 6)
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  // Confirmed Deliveries & Assignment (Phase 7)
  const [confirmedDeliveries, setConfirmedDeliveries] = useState([]);
  const [loadingConfirmed, setLoadingConfirmed] = useState(false);
  const [availableDrivers, setAvailableDrivers] = useState([]);
  const [assignModalDelivery, setAssignModalDelivery] = useState(null);
  const [assignDriverId, setAssignDriverId] = useState("");
  const [assignVehicleNumber, setAssignVehicleNumber] = useState("");
  const [actionLoading, setActionLoading] = useState({});
  const [actionMessage, setActionMessage] = useState("");
  const [selectedRequestDetail, setSelectedRequestDetail] = useState(null);
  const [declineModalRequest, setDeclineModalRequest] = useState(null);
  const [declineReason, setDeclineReason] = useState("");
  // Phase 8: Contact Modal State
  const [contactModalOrder, setContactModalOrder] = useState(null);
  const [contactModalTab, setContactModalTab] = useState("chat");
  const [contactModalRole, setContactModalRole] = useState(null);

  // Live vehicle position updated by the driver's GPS panel (real-time)
  const [liveVehicleCoords, setLiveVehicleCoords] = useState(null);
  const activeSectionRef = useRef(null);

  const loadLogisticsRequests = useCallback(async () => {
    if (!getToken()) return;
    setLoadingRequests(true);
    try {
      const res = await fetch("/api/logistics/requests", {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.requests)) {
        setIncomingRequests(data.requests);
      }
    } catch (err) {
      console.warn("Failed to load logistics requests:", err);
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  const loadConfirmedDeliveries = useCallback(async () => {
    if (!getToken()) return;
    setLoadingConfirmed(true);
    try {
      const res = await fetch("/api/logistics/confirmed", {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.deliveries)) {
        setConfirmedDeliveries(data.deliveries);
      }
    } catch (err) {
      console.warn("Failed to load confirmed deliveries:", err);
    } finally {
      setLoadingConfirmed(false);
    }
  }, []);

  const loadAvailableDrivers = useCallback(async () => {
    if (!getToken()) return;
    try {
      const res = await fetch("/api/logistics/drivers", {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.drivers)) {
        setAvailableDrivers(data.drivers);
      }
    } catch (err) {
      console.warn("Failed to load drivers:", err);
    }
  }, []);

  const loadNavigationTasks = useCallback(async () => {
    if (!getToken()) return;
    setLoadingTasks(true);
    try {
      const res = await fetch("/api/navigation/tasks", {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const data = await res.json();
      if (data && data.success && Array.isArray(data.tasks)) {
        setRealTasks(data.tasks);
      }
    } catch (err) {
      console.warn("Failed to load navigation tasks:", err);
    } finally {
      setLoadingTasks(false);
    }
  }, []);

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
      loadLogisticsRequests();
      loadConfirmedDeliveries();
      loadAvailableDrivers();
      loadNavigationTasks();
      const interval = setInterval(() => {
        loadLogisticsRequests();
        loadConfirmedDeliveries();
      }, 10000);
      return () => clearInterval(interval);
    }
  }, [loadLogisticsPayments, loadLogisticsRequests, loadConfirmedDeliveries, loadAvailableDrivers, loadNavigationTasks]);

  // Handle Confirm Incoming Request
  async function handleConfirmRequest(reqItem) {
    const id = reqItem.trackingNumber || reqItem.id || reqItem.shipmentId;
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    setActionMessage("");
    try {
      const res = await fetch(`/api/logistics/requests/${id}/confirm`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
      });
      const data = await res.json();
      if (res.ok) {
        setActionMessage(`✅ Logistics request ${id} confirmed successfully!`);
        await loadLogisticsRequests();
        await loadConfirmedDeliveries();
        await loadNavigationTasks();
      } else {
        setActionMessage(`⚠️ ${data.message || data.error || "Failed to confirm request."}`);
      }
    } catch {
      setActionMessage("⚠️ Network error while confirming request.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  }

  // Handle Decline Incoming Request
  async function handleDeclineRequest() {
    if (!declineModalRequest) return;
    const reqItem = declineModalRequest;
    const id = reqItem.trackingNumber || reqItem.id || reqItem.shipmentId;
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    setActionMessage("");
    try {
      const res = await fetch(`/api/logistics/requests/${id}/decline`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({ reason: declineReason || undefined }),
      });
      const data = await res.json();
      if (res.ok) {
        setActionMessage(`❌ Logistics request ${id} declined.`);
        setDeclineModalRequest(null);
        setDeclineReason("");
        await loadLogisticsRequests();
        await loadConfirmedDeliveries();
      } else {
        setActionMessage(`⚠️ ${data.message || data.error || "Failed to decline request."}`);
      }
    } catch {
      setActionMessage("⚠️ Network error while declining request.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  }

  // Handle Assign Delivery (Phase 7)
  async function handleAssignDelivery() {
    if (!assignModalDelivery) return;
    const delivery = assignModalDelivery;
    const id = delivery.trackingNumber || delivery.id || delivery.shipmentId;
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    setActionMessage("");

    try {
      const selectedDriver = availableDrivers.find((d) => d.id === assignDriverId || d._id === assignDriverId);
      const payload = {
        driverId: assignDriverId || user?._id || user?.id,
        driverName: selectedDriver?.name || user?.name || "Logistics Driver",
        vehicleNumber: assignVehicleNumber || selectedDriver?.vehicleNumber || user?.vehicleNumber || "MH-12-TR-9988",
      };

      const res = await fetch(`/api/logistics/shipments/${id}/assign`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        setActionMessage(`🚚 Delivery ${id} successfully assigned to ${payload.driverName} (${payload.vehicleNumber})!`);
        setAssignModalDelivery(null);
        setAssignDriverId("");
        setAssignVehicleNumber("");
        await loadConfirmedDeliveries();
        await loadNavigationTasks();
      } else {
        setActionMessage(`⚠️ ${data.message || data.error || "Failed to assign delivery."}`);
      }
    } catch {
      setActionMessage("⚠️ Network error while assigning delivery.");
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  }

  // Open Map for Delivery
  function handleOpenMapForDelivery(del) {
    const matchingTask = realTasks.find((t) => t.trackingNumber === del.trackingNumber || t.id === del.id || t.shipmentId === del.id || t.orderId === del.orderId);
    const tripToNav = matchingTask || {
      id: del.trackingNumber || del.id,
      shipmentId: del.trackingNumber || del.id,
      trackingNumber: del.trackingNumber,
      label: `${del.crop || del.cropName || "Produce"} Delivery — ${del.quantity} ${del.unit || "kg"}`,
      pickupAddress: del.pickupAddress || del.pickupLocation || "Pickup Point",
      dropoffAddress: del.deliveryAddress || del.deliveryLocation || "Delivery Point",
      pickupCoordinates: del.pickupCoordinates && del.pickupCoordinates[0] !== 0 ? del.pickupCoordinates : null,
      dropoffCoordinates: del.deliveryCoordinates && del.deliveryCoordinates[0] !== 0 ? del.deliveryCoordinates : null,
      vehicleCoordinates: null,
      status: del.status,
      deliveryStatus: del.deliveryStatus,
      delivered: del.deliveryStatus === "DELIVERED" || del.deliveryStatus === "COMPLETED",
      pickedUp: del.deliveryStatus === "PICKED_UP" || del.deliveryStatus === "IN_TRANSIT",
      vehicleLabel: del.vehicleNumber || user?.vehicleNumber || "Vehicle",
    };

    setSelectedFeature("navigation");
    handleSelectTrip(tripToNav);
  }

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

      {/* Action Message Banner */}
      {actionMessage && (
        <div
          id="logistics-action-alert"
          style={{
            marginBottom: "20px",
            padding: "12px 18px",
            borderRadius: "10px",
            background: actionMessage.includes("✅")
              ? "#dcfce7"
              : actionMessage.includes("❌")
              ? "#fee2e2"
              : "#fef3c7",
            border: `1px solid ${
              actionMessage.includes("✅")
                ? "#86efac"
                : actionMessage.includes("❌")
                ? "#fca5a5"
                : "#fde047"
            }`,
            color: actionMessage.includes("✅")
              ? "#166534"
              : actionMessage.includes("❌")
              ? "#991b1b"
              : "#854d0e",
            fontWeight: 600,
            fontSize: "0.92rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            boxShadow: "0 2px 4px rgba(0,0,0,0.05)",
          }}
        >
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage("")}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              fontSize: "16px",
              color: "inherit",
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* PHASE 6: 🚨 NEW LOGISTICS REQUESTS SECTION */}
      <section
        className="dash-section"
        id="incoming-logistics-requests-section"
        style={{
          marginBottom: "28px",
          background: "#ffffff",
          borderRadius: "16px",
          border: incomingRequests.length > 0 ? "2px solid #3b82f6" : "1px solid #e2e8f0",
          boxShadow: incomingRequests.length > 0
            ? "0 4px 14px rgba(59, 130, 246, 0.12)"
            : "0 2px 6px rgba(0,0,0,0.04)",
        }}
      >
        <div
          className="dash-section-head"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "10px",
            padding: "16px 20px",
            borderBottom: "1px solid #f1f5f9",
            background: incomingRequests.length > 0 ? "#eff6ff" : "transparent",
            borderTopLeftRadius: "16px",
            borderTopRightRadius: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "24px" }} aria-hidden="true">
              🚨
            </span>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <h2 style={{ margin: 0, fontSize: "1.25rem", color: "#1e3a8a", fontWeight: 800 }}>
                  NEW LOGISTICS REQUESTS
                </h2>
                {incomingRequests.length > 0 && (
                  <span
                    id="badge-incoming-count"
                    style={{
                      background: "#ef4444",
                      color: "#ffffff",
                      fontWeight: 800,
                      fontSize: "0.75rem",
                      padding: "2px 8px",
                      borderRadius: "12px",
                      boxShadow: "0 2px 4px rgba(239, 68, 68, 0.3)",
                    }}
                  >
                    {incomingRequests.length} PENDING
                  </span>
                )}
              </div>
              <p className="dash-row-sub" style={{ margin: "2px 0 0 0", color: "#475569" }}>
                Incoming transport and delivery requests placed by authenticated bulk buyers.
              </p>
            </div>
          </div>

          <button
            type="button"
            id="btn-refresh-logistics-requests"
            className="btn btn-outline btn-sm"
            onClick={loadLogisticsRequests}
            disabled={loadingRequests}
            style={{ fontSize: "0.82rem" }}
          >
            {loadingRequests ? "Refreshing..." : "↻ Refresh Requests"}
          </button>
        </div>

        <div style={{ padding: "16px 20px" }}>
          {loadingRequests && incomingRequests.length === 0 ? (
            <div style={{ padding: "24px", textAlign: "center", color: "#64748b" }}>
              <span>Loading incoming logistics booking requests...</span>
            </div>
          ) : incomingRequests.length === 0 ? (
            <div
              id="no-logistics-requests-msg"
              style={{
                padding: "24px",
                textAlign: "center",
                color: "#64748b",
                background: "#f8fafc",
                borderRadius: "12px",
                border: "1px dashed #cbd5e1",
              }}
            >
              <span style={{ fontSize: "28px", display: "block", marginBottom: "6px" }}>🚚</span>
              <strong style={{ color: "#334155" }}>No pending incoming logistics requests at this time.</strong>
              <p style={{ margin: "4px 0 0 0", fontSize: "0.85rem", color: "#64748b" }}>
                When bulk buyers book pickup and delivery for their confirmed farm produce orders, requests will appear here instantly.
              </p>
            </div>
          ) : (
            <div className="dash-list" id="incoming-requests-list" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {incomingRequests.map((req) => {
                const reqId = req.trackingNumber || req.id || req.shipmentId;
                const orderRef = req.orderNumber || req.orderId || "ORD-REF";
                const crop = req.crop || req.cropName || "Produce";
                const qtyStr = `${req.quantity || 1} ${req.unit || "kg"}`;
                const pickup = req.pickupLocation || req.pickupAddress || "Farmer Farm Location";
                const dropoff = req.deliveryLocation || req.deliveryAddress || "Buyer Drop-off";
                const reqDate = req.requestedDate ? new Date(req.requestedDate).toLocaleDateString("en-IN") : "Flexible";
                const timeSlot = req.requestedTimeSlot || "Morning (08:00 - 12:00)";
                const fare = req.calculatedFare || 0;
                const distance = req.distanceKm || 0;
                const buyerName = req.requester?.name || req.buyer?.name || "Bulk Buyer";
                const farmerName = req.farmerInfo?.name || req.farmer?.name || "Farmer";
                const isLoading = actionLoading[reqId];

                return (
                  <div
                    key={reqId}
                    id={`logistics-request-card-${reqId}`}
                    style={{
                      background: "#ffffff",
                      border: "1.5px solid #bfdbfe",
                      borderRadius: "14px",
                      padding: "16px 20px",
                      boxShadow: "0 2px 8px rgba(37, 99, 235, 0.08)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "12px",
                    }}
                  >
                    {/* Top Row: Crop, Qty, Booking ID, Fare */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span style={{ fontSize: "1.2rem" }}>🌾</span>
                          <strong style={{ fontSize: "1.1rem", color: "#0f172a" }}>{crop}</strong>
                          <span
                            style={{
                              background: "#e0f2fe",
                              color: "#0369a1",
                              fontWeight: 700,
                              fontSize: "0.8rem",
                              padding: "2px 8px",
                              borderRadius: "6px",
                            }}
                          >
                            📦 {qtyStr}
                          </span>
                          <span
                            style={{
                              background: "#fef3c7",
                              color: "#b45309",
                              fontWeight: 700,
                              fontSize: "0.78rem",
                              padding: "2px 8px",
                              borderRadius: "6px",
                              border: "1px solid #fde68a",
                            }}
                          >
                            ● LOGISTICS_REQUESTED
                          </span>
                        </div>
                        <div style={{ fontSize: "0.82rem", color: "#64748b", marginTop: "4px" }}>
                          <span>Order Ref: <code style={{ background: "#f1f5f9", padding: "1px 6px", borderRadius: "4px", fontWeight: 700 }}>{orderRef}</code></span>
                          <span style={{ marginLeft: "10px" }}>Booking ID: <strong style={{ color: "#334155" }}>{reqId}</strong></span>
                        </div>
                      </div>

                      <div style={{ textAlign: "right" }}>
                        <span style={{ fontSize: "0.78rem", color: "#64748b", display: "block" }}>Offered Fare ({distance} km)</span>
                        <strong style={{ fontSize: "1.25rem", color: "#15803d" }}>
                          ₹{Number(fare).toLocaleString("en-IN")}
                        </strong>
                      </div>
                    </div>

                    {/* Route Details: Pickup & Drop-off */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                        gap: "10px",
                        background: "#f8fafc",
                        padding: "12px 14px",
                        borderRadius: "10px",
                        border: "1px solid #e2e8f0",
                        fontSize: "0.85rem",
                      }}
                    >
                      <div>
                        <span style={{ color: "#166534", fontWeight: 700, display: "block", marginBottom: "2px" }}>
                          📍 Pickup (Farmer: {farmerName})
                        </span>
                        <span style={{ color: "#1e293b" }}>{pickup}</span>
                      </div>
                      <div>
                        <span style={{ color: "#1e40af", fontWeight: 700, display: "block", marginBottom: "2px" }}>
                          🏁 Drop-off (Buyer: {buyerName})
                        </span>
                        <span style={{ color: "#1e293b" }}>{dropoff}</span>
                      </div>
                      <div>
                        <span style={{ color: "#475569", fontWeight: 700, display: "block", marginBottom: "2px" }}>
                          🕒 Requested Schedule
                        </span>
                        <span style={{ color: "#1e293b" }}>
                          {reqDate} &middot; {timeSlot}
                        </span>
                      </div>
                    </div>

                    {/* Actions: View Details, Confirm, Decline */}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "10px",
                        paddingTop: "6px",
                      }}
                    >
                      <div style={{ fontSize: "0.8rem", color: "#64748b" }}>
                        Requester: <strong>{buyerName}</strong> {req.requester?.mobile ? `(${req.requester.mobile})` : ""}
                      </div>

                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          id={`btn-view-details-${reqId}`}
                          className="btn btn-outline btn-sm"
                          onClick={() => setSelectedRequestDetail(req)}
                          style={{ fontSize: "0.82rem", padding: "6px 12px" }}
                        >
                          🔍 View Details
                        </button>

                        <button
                          type="button"
                          id={`btn-decline-request-${reqId}`}
                          className="btn btn-outline btn-sm"
                          onClick={() => setDeclineModalRequest(req)}
                          disabled={isLoading}
                          style={{
                            fontSize: "0.82rem",
                            padding: "6px 14px",
                            color: "#dc2626",
                            borderColor: "#fca5a5",
                            background: "#fff5f5",
                            fontWeight: 700,
                          }}
                        >
                          ✕ Decline
                        </button>

                        <button
                          type="button"
                          id={`btn-confirm-request-${reqId}`}
                          className="btn btn-primary btn-sm"
                          onClick={() => handleConfirmRequest(req)}
                          disabled={isLoading}
                          style={{
                            fontSize: "0.82rem",
                            padding: "6px 16px",
                            background: "linear-gradient(135deg, #16a34a, #15803d)",
                            borderColor: "#16a34a",
                            color: "#ffffff",
                            fontWeight: 700,
                            boxShadow: "0 2px 6px rgba(22, 163, 74, 0.25)",
                          }}
                        >
                          {isLoading ? "Confirming..." : "✓ Confirm"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* PHASE 7: 🚚 CONFIRMED DELIVERY SECTION */}
      <section
        className="dash-section"
        id="confirmed-deliveries-section"
        style={{
          marginBottom: "28px",
          background: "#ffffff",
          borderRadius: "16px",
          border: confirmedDeliveries.length > 0 ? "2px solid #16a34a" : "1px solid #e2e8f0",
          boxShadow: confirmedDeliveries.length > 0
            ? "0 4px 14px rgba(22, 163, 74, 0.12)"
            : "0 2px 6px rgba(0,0,0,0.04)",
        }}
      >
        <div
          className="dash-section-head"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "10px",
            padding: "16px 20px",
            borderBottom: "1px solid #f1f5f9",
            background: confirmedDeliveries.length > 0 ? "#f0fdf4" : "transparent",
            borderTopLeftRadius: "16px",
            borderTopRightRadius: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "24px" }} aria-hidden="true">
              🚚
            </span>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <h2 style={{ margin: 0, fontSize: "1.25rem", color: "#166534", fontWeight: 800 }}>
                  CONFIRMED DELIVERY
                </h2>
                {confirmedDeliveries.length > 0 && (
                  <span
                    id="badge-confirmed-count"
                    style={{
                      background: "#16a34a",
                      color: "#ffffff",
                      fontWeight: 800,
                      fontSize: "0.75rem",
                      padding: "2px 8px",
                      borderRadius: "12px",
                      boxShadow: "0 2px 4px rgba(22, 163, 74, 0.3)",
                    }}
                  >
                    {confirmedDeliveries.length} ACTIVE
                  </span>
                )}
              </div>
              <p className="dash-row-sub" style={{ margin: "2px 0 0 0", color: "#475569" }}>
                Confirmed logistics bookings ready for vehicle assignment and dispatch tracking.
              </p>
            </div>
          </div>

          <button
            type="button"
            id="btn-refresh-confirmed-deliveries"
            className="btn btn-outline btn-sm"
            onClick={loadConfirmedDeliveries}
            disabled={loadingConfirmed}
            style={{ fontSize: "0.82rem" }}
          >
            {loadingConfirmed ? "Refreshing..." : "↻ Refresh Confirmed"}
          </button>
        </div>

        <div style={{ padding: "16px 20px" }}>
          {loadingConfirmed && confirmedDeliveries.length === 0 ? (
            <div style={{ padding: "24px", textAlign: "center", color: "#64748b" }}>
              <span>Loading confirmed delivery bookings...</span>
            </div>
          ) : confirmedDeliveries.length === 0 ? (
            <div
              id="no-confirmed-deliveries-msg"
              style={{
                padding: "24px",
                textAlign: "center",
                color: "#64748b",
                background: "#f8fafc",
                borderRadius: "12px",
                border: "1px dashed #cbd5e1",
              }}
            >
              <span style={{ fontSize: "28px", display: "block", marginBottom: "6px" }}>📦</span>
              <strong style={{ color: "#334155" }}>No confirmed delivery tasks in queue yet.</strong>
              <p style={{ margin: "4px 0 0 0", fontSize: "0.85rem", color: "#64748b" }}>
                When you confirm incoming requests from bulk buyers, they will appear here for driver assignment and navigation.
              </p>
            </div>
          ) : (
            <div className="dash-list" id="confirmed-deliveries-list" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {confirmedDeliveries.map((del) => {
                const delId = del.trackingNumber || del.id || del.shipmentId;
                const orderRef = del.orderNumber || del.orderId || "ORD-REF";
                const crop = del.crop || del.cropName || "Produce";
                const qtyStr = `${del.quantity || 1} ${del.unit || "kg"}`;
                const pickup = del.pickupLocation || del.pickupAddress || "Farmer Farm Location";
                const dropoff = del.deliveryLocation || del.deliveryAddress || "Buyer Destination";
                const reqDate = del.requestedDate ? new Date(del.requestedDate).toLocaleDateString("en-IN") : "Flexible";
                const timeSlot = del.requestedTimeSlot || "Morning (08:00 - 12:00)";
                const fare = del.calculatedFare || 0;
                const distance = del.distanceKm || 0;
                const status = String(del.deliveryStatus || del.status || "LOGISTICS_CONFIRMED").toUpperCase();
                const isAssigned = status === "ASSIGNED" || Boolean(del.driverName && del.driverName !== "Assigned Driver" && del.driverName !== "Logistics Driver");
                const isLoading = actionLoading[delId];

                return (
                  <div
                    key={delId}
                    id={`confirmed-delivery-card-${delId}`}
                    style={{
                      background: "#ffffff",
                      border: isAssigned ? "1.5px solid #86efac" : "1.5px solid #bbf7d0",
                      borderRadius: "14px",
                      padding: "16px 20px",
                      boxShadow: "0 2px 8px rgba(22, 163, 74, 0.08)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "12px",
                    }}
                  >
                    {/* Top Row: Crop, Qty, Booking ID, Fare */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span style={{ fontSize: "1.2rem" }}>🌾</span>
                          <strong style={{ fontSize: "1.1rem", color: "#0f172a" }}>{crop}</strong>
                          <span
                            style={{
                              background: "#dcfce7",
                              color: "#166534",
                              fontWeight: 700,
                              fontSize: "0.8rem",
                              padding: "2px 8px",
                              borderRadius: "6px",
                            }}
                          >
                            📦 {qtyStr}
                          </span>
                          <span
                            id={`badge-status-${delId}`}
                            style={{
                              background: isAssigned ? "#dbeafe" : "#dcfce7",
                              color: isAssigned ? "#1e40af" : "#166534",
                              fontWeight: 700,
                              fontSize: "0.78rem",
                              padding: "2px 8px",
                              borderRadius: "6px",
                              border: isAssigned ? "1px solid #93c5fd" : "1px solid #86efac",
                            }}
                          >
                            ● {isAssigned ? "ASSIGNED" : "LOGISTICS_CONFIRMED"}
                          </span>
                        </div>
                        <div style={{ fontSize: "0.82rem", color: "#64748b", marginTop: "4px" }}>
                          <span>Order: <code style={{ background: "#f1f5f9", padding: "1px 6px", borderRadius: "4px", fontWeight: 700 }}>{orderRef}</code></span>
                          <span style={{ marginLeft: "10px" }}>Booking: <strong style={{ color: "#334155" }}>{delId}</strong></span>
                          {del.driverName && (
                            <span style={{ marginLeft: "10px", color: "#166534" }}>
                              🚚 Driver: <strong>{del.driverName}</strong> ({del.vehicleNumber || "Vehicle"})
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ textAlign: "right" }}>
                        <span style={{ fontSize: "0.78rem", color: "#64748b", display: "block" }}>Confirmed Fare ({distance} km)</span>
                        <strong style={{ fontSize: "1.25rem", color: "#15803d" }}>
                          ₹{Number(fare).toLocaleString("en-IN")}
                        </strong>
                      </div>
                    </div>

                    {/* Route Info */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                        gap: "10px",
                        background: "#f8fafc",
                        padding: "12px 14px",
                        borderRadius: "10px",
                        border: "1px solid #e2e8f0",
                        fontSize: "0.85rem",
                      }}
                    >
                      <div>
                        <span style={{ color: "#166534", fontWeight: 700, display: "block", marginBottom: "2px" }}>
                          📍 Pickup Point (Farmer: {del.farmerInfo?.name || del.farmer?.name || "Farmer"})
                        </span>
                        <span style={{ color: "#1e293b" }}>{pickup}</span>
                      </div>
                      <div>
                        <span style={{ color: "#1e40af", fontWeight: 700, display: "block", marginBottom: "2px" }}>
                          🏁 Drop-off Destination (Buyer: {del.requester?.name || del.buyer?.name || "Buyer"})
                        </span>
                        <span style={{ color: "#1e293b" }}>{dropoff}</span>
                      </div>
                      <div>
                        <span style={{ color: "#475569", fontWeight: 700, display: "block", marginBottom: "2px" }}>
                          🕒 Scheduled Date &amp; Time
                        </span>
                        <span style={{ color: "#1e293b" }}>
                          {reqDate} &middot; {timeSlot}
                        </span>
                      </div>
                    </div>

                    {/* Actions: View Details, Assign Delivery, View Map */}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "10px",
                        paddingTop: "6px",
                      }}
                    >
                      <div style={{ fontSize: "0.8rem", color: "#64748b" }}>
                        Status: <strong style={{ color: isAssigned ? "#1e40af" : "#166534" }}>{isAssigned ? `Assigned to ${del.driverName || "Driver"}` : "Ready for Driver Assignment"}</strong>
                      </div>

                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          id={`btn-confirmed-details-${delId}`}
                          className="btn btn-outline btn-sm"
                          onClick={() => setSelectedRequestDetail(del)}
                          style={{ fontSize: "0.82rem", padding: "6px 12px" }}
                        >
                          🔍 View Details
                        </button>

                        <button
                          type="button"
                          id={`btn-assign-delivery-${delId}`}
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setAssignModalDelivery(del);
                            setAssignDriverId(del.logisticsPartnerId || user?._id || "");
                            setAssignVehicleNumber(del.vehicleNumber || user?.vehicleNumber || "MH-12-TR-9988");
                          }}
                          disabled={isLoading}
                          style={{
                            fontSize: "0.82rem",
                            padding: "6px 14px",
                            background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
                            borderColor: "#2563eb",
                            color: "#ffffff",
                            fontWeight: 700,
                            boxShadow: "0 2px 6px rgba(37, 99, 235, 0.25)",
                          }}
                        >
                          {isAssigned ? "🔄 Re-assign Delivery" : "🚚 Assign Delivery"}
                        </button>

                        <button
                          type="button"
                          id={`btn-confirmed-map-${delId}`}
                          className="btn btn-outline btn-sm"
                          onClick={() => handleOpenMapForDelivery(del)}
                          style={{
                            fontSize: "0.82rem",
                            padding: "6px 14px",
                            color: "#059669",
                            borderColor: "#a7f3d0",
                            background: "#ecfdf5",
                            fontWeight: 700,
                          }}
                        >
                          🗺️ View Map
                        </button>

                        {/* Phase 8: Direct Communication with Buyer & Farmer */}
                        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                          <button
                            type="button"
                            id={`btn-chat-buyer-${delId}`}
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setContactModalOrder(del.orderId || del.orderNumber || delId);
                              setContactModalTab("chat");
                              setContactModalRole("buyer");
                            }}
                            style={{
                              fontSize: "0.8rem",
                              padding: "5px 10px",
                              color: "#1d4ed8",
                              borderColor: "#bfdbfe",
                              background: "#eff6ff",
                              fontWeight: 700,
                            }}
                            title="Chat with Buyer"
                          >
                            💬 Chat Buyer
                          </button>
                          <button
                            type="button"
                            id={`btn-voice-buyer-${delId}`}
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setContactModalOrder(del.orderId || del.orderNumber || delId);
                              setContactModalTab("voice");
                              setContactModalRole("buyer");
                            }}
                            style={{
                              fontSize: "0.8rem",
                              padding: "5px 10px",
                              color: "#1d4ed8",
                              borderColor: "#bfdbfe",
                              background: "#eff6ff",
                              fontWeight: 700,
                            }}
                            title="Voice Call Buyer"
                          >
                            📞 Call Buyer
                          </button>
                          <button
                            type="button"
                            id={`btn-chat-farmer-${delId}`}
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setContactModalOrder(del.orderId || del.orderNumber || delId);
                              setContactModalTab("chat");
                              setContactModalRole("farmer");
                            }}
                            style={{
                              fontSize: "0.8rem",
                              padding: "5px 10px",
                              color: "#15803d",
                              borderColor: "#bbf7d0",
                              background: "#f0fdf4",
                              fontWeight: 700,
                            }}
                            title="Chat with Farmer"
                          >
                            🌾 Chat Farmer
                          </button>
                          <button
                            type="button"
                            id={`btn-voice-farmer-${delId}`}
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setContactModalOrder(del.orderId || del.orderNumber || delId);
                              setContactModalTab("voice");
                              setContactModalRole("farmer");
                            }}
                            style={{
                              fontSize: "0.8rem",
                              padding: "5px 10px",
                              color: "#15803d",
                              borderColor: "#bbf7d0",
                              background: "#f0fdf4",
                              fontWeight: 700,
                            }}
                            title="Voice Call Farmer"
                          >
                            📞 Call Farmer
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* VIEW DETAILS MODAL */}
      {selectedRequestDetail && (
        <div
          id="logistics-request-detail-modal"
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.7)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedRequestDetail(null);
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "580px",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
              border: "1px solid #e2e8f0",
            }}
          >
            <div
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)",
                borderTopLeftRadius: "16px",
                borderTopRightRadius: "16px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "24px" }}>🚚</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700, color: "#1e40af" }}>
                    Logistics Request Details
                  </h3>
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "#2563eb" }}>
                    Booking Ref: {selectedRequestDetail.trackingNumber || selectedRequestDetail.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRequestDetail(null)}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "20px",
                  cursor: "pointer",
                  color: "#64748b",
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", fontSize: "0.88rem" }}>
                <div>
                  <span style={{ color: "#64748b", display: "block" }}>Order Reference:</span>
                  <strong style={{ color: "#0f172a" }}>{selectedRequestDetail.orderNumber || selectedRequestDetail.orderId}</strong>
                </div>
                <div>
                  <span style={{ color: "#64748b", display: "block" }}>Crop &amp; Quantity:</span>
                  <strong style={{ color: "#0f172a" }}>
                    {selectedRequestDetail.crop || selectedRequestDetail.cropName} ({selectedRequestDetail.quantity} {selectedRequestDetail.unit || "kg"})
                  </strong>
                </div>
                <div>
                  <span style={{ color: "#64748b", display: "block" }}>Distance &amp; Fare:</span>
                  <strong style={{ color: "#166534" }}>
                    {selectedRequestDetail.distanceKm} km &middot; ₹{Number(selectedRequestDetail.calculatedFare || 0).toLocaleString("en-IN")}
                  </strong>
                </div>
                <div>
                  <span style={{ color: "#64748b", display: "block" }}>Requested Schedule:</span>
                  <strong style={{ color: "#0f172a" }}>
                    {selectedRequestDetail.requestedDate ? new Date(selectedRequestDetail.requestedDate).toLocaleDateString("en-IN") : "Flexible"} ({selectedRequestDetail.requestedTimeSlot})
                  </strong>
                </div>
              </div>

              <div style={{ background: "#f8fafc", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                <div style={{ fontWeight: 700, color: "#166534", fontSize: "0.85rem", marginBottom: "4px" }}>
                  📍 Farmer / Origin Location:
                </div>
                <div style={{ fontSize: "0.9rem", color: "#1e293b" }}>
                  {selectedRequestDetail.pickupLocation || selectedRequestDetail.pickupAddress}
                </div>
                <div style={{ fontSize: "0.8rem", color: "#64748b", marginTop: "2px" }}>
                  Farmer: {selectedRequestDetail.farmerInfo?.name || selectedRequestDetail.farmer?.name || "Verified Farmer"}
                  {selectedRequestDetail.farmerInfo?.mobile ? ` (${selectedRequestDetail.farmerInfo.mobile})` : ""}
                </div>
              </div>

              <div style={{ background: "#f8fafc", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                <div style={{ fontWeight: 700, color: "#1e40af", fontSize: "0.85rem", marginBottom: "4px" }}>
                  🏁 Bulk Buyer / Drop-off Destination:
                </div>
                <div style={{ fontSize: "0.9rem", color: "#1e293b" }}>
                  {selectedRequestDetail.deliveryLocation || selectedRequestDetail.deliveryAddress}
                </div>
                <div style={{ fontSize: "0.8rem", color: "#64748b", marginTop: "2px" }}>
                  Buyer: {selectedRequestDetail.requester?.name || selectedRequestDetail.buyer?.name || "Bulk Buyer"}
                  {selectedRequestDetail.requester?.businessName ? ` (${selectedRequestDetail.requester.businessName})` : ""}
                  {selectedRequestDetail.requester?.mobile ? ` &middot; ${selectedRequestDetail.requester.mobile}` : ""}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "10px" }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setSelectedRequestDetail(null)}
                >
                  Close
                </button>
                <button
                  type="button"
                  id="btn-detail-modal-decline"
                  className="btn btn-outline"
                  style={{ color: "#dc2626", borderColor: "#fca5a5" }}
                  onClick={() => {
                    const req = selectedRequestDetail;
                    setSelectedRequestDetail(null);
                    setDeclineModalRequest(req);
                  }}
                >
                  ✕ Decline Request
                </button>
                <button
                  type="button"
                  id="btn-detail-modal-confirm"
                  className="btn btn-primary"
                  style={{ background: "linear-gradient(135deg, #16a34a, #15803d)", borderColor: "#16a34a" }}
                  onClick={async () => {
                    const req = selectedRequestDetail;
                    setSelectedRequestDetail(null);
                    await handleConfirmRequest(req);
                  }}
                >
                  ✓ Confirm Request
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DECLINE REQUEST MODAL */}
      {declineModalRequest && (
        <div
          id="logistics-decline-modal"
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.7)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeclineModalRequest(null);
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "500px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
              border: "1px solid #e2e8f0",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid #fee2e2",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "#fef2f2",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "22px" }}>⚠️</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#991b1b" }}>
                    Decline Logistics Request
                  </h3>
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "#dc2626" }}>
                    Booking Ref: {declineModalRequest.trackingNumber || declineModalRequest.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeclineModalRequest(null)}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "20px",
                  cursor: "pointer",
                  color: "#64748b",
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: "20px 24px" }}>
              <p style={{ fontSize: "0.88rem", color: "#475569", margin: "0 0 14px 0" }}>
                Are you sure you want to decline this delivery request? The buyer will be notified and can re-arrange with an alternate date/time or driver.
              </p>

              <div style={{ marginBottom: "14px" }}>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                  Select or Enter Reason (Optional):
                </label>
                <select
                  id="select-decline-preset-reason"
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    fontSize: "0.85rem",
                    marginBottom: "8px",
                  }}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  value={declineReason}
                >
                  <option value="">-- Choose a standard reason --</option>
                  <option value="Vehicle capacity unavailable for requested slot">Vehicle capacity unavailable for requested slot</option>
                  <option value="Pickup location outside current operational zone">Pickup location outside current operational zone</option>
                  <option value="Vehicle under scheduled maintenance">Vehicle under scheduled maintenance</option>
                  <option value="Price/fare adjustment required for terrain">Price/fare adjustment required for terrain</option>
                </select>

                <textarea
                  id="input-decline-custom-reason"
                  rows={3}
                  placeholder="Or enter custom reason for buyer..."
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    fontSize: "0.85rem",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setDeclineModalRequest(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  id="btn-confirm-decline-submit"
                  className="btn btn-secondary"
                  style={{ background: "#dc2626", borderColor: "#dc2626", color: "#ffffff", fontWeight: 700 }}
                  onClick={handleDeclineRequest}
                  disabled={actionLoading[declineModalRequest.trackingNumber || declineModalRequest.id]}
                >
                  {actionLoading[declineModalRequest.trackingNumber || declineModalRequest.id] ? "Declining..." : "Confirm Decline"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
              <div className="logistics-payments-page" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                <PaymentAccountsManager userRole="logistics" />

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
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

      {/* MODAL 1: View Details Modal */}
      {selectedRequestDetail && (
        <div
          id="logistics-details-modal"
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={() => setSelectedRequestDetail(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "18px",
              maxWidth: "600px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.2)",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #e2e8f0", paddingBottom: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "28px" }}>📦</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.2rem", color: "#0f172a", fontWeight: 800 }}>
                    Logistics Booking Details
                  </h3>
                  <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                    ID: <strong>{selectedRequestDetail.trackingNumber || selectedRequestDetail.id || selectedRequestDetail.shipmentId}</strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                id="modal-close-btn"
                onClick={() => setSelectedRequestDetail(null)}
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  borderRadius: "50%",
                  width: "32px",
                  height: "32px",
                  cursor: "pointer",
                  fontSize: "16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "0.88rem" }}>
              {/* Status & Crop */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc", padding: "12px 14px", borderRadius: "10px" }}>
                <div>
                  <strong style={{ fontSize: "1.05rem", color: "#0f172a" }}>
                    🌾 {selectedRequestDetail.crop || selectedRequestDetail.cropName || "Produce"}
                  </strong>
                  <div style={{ fontSize: "0.82rem", color: "#64748b", marginTop: "2px" }}>
                    Quantity: <strong>{selectedRequestDetail.quantity || 1} {selectedRequestDetail.unit || "kg"}</strong>
                  </div>
                </div>
                <div>
                  <span
                    style={{
                      background: "#dcfce7",
                      color: "#166534",
                      fontWeight: 700,
                      fontSize: "0.82rem",
                      padding: "4px 10px",
                      borderRadius: "8px",
                      border: "1px solid #86efac",
                    }}
                  >
                    ● {String(selectedRequestDetail.deliveryStatus || selectedRequestDetail.status || "LOGISTICS_REQUESTED").toUpperCase()}
                  </span>
                </div>
              </div>

              {/* Order Info */}
              <div style={{ background: "#f8fafc", padding: "12px 14px", borderRadius: "10px" }}>
                <span style={{ color: "#475569", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                  📋 Linked Order Information
                </span>
                <div style={{ color: "#1e293b" }}>
                  Order Ref: <strong>{selectedRequestDetail.orderNumber || selectedRequestDetail.orderId || "ORD-REF"}</strong>
                </div>
              </div>

              {/* Locations */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div style={{ background: "#f0fdf4", padding: "12px 14px", borderRadius: "10px", border: "1px solid #bbf7d0" }}>
                  <span style={{ color: "#166534", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                    📍 Pickup (Farm Location)
                  </span>
                  <div style={{ color: "#1e293b", fontWeight: 600 }}>
                    {selectedRequestDetail.farmerInfo?.name || selectedRequestDetail.farmer?.name || "Farmer"}
                  </div>
                  <div style={{ color: "#334155", fontSize: "0.82rem", marginTop: "2px" }}>
                    {selectedRequestDetail.pickupLocation || selectedRequestDetail.pickupAddress || "Pickup Point"}
                  </div>
                  {selectedRequestDetail.farmerInfo?.mobile && (
                    <div style={{ color: "#64748b", fontSize: "0.78rem", marginTop: "4px" }}>
                      Phone: {selectedRequestDetail.farmerInfo.mobile}
                    </div>
                  )}
                </div>

                <div style={{ background: "#eff6ff", padding: "12px 14px", borderRadius: "10px", border: "1px solid #bfdbfe" }}>
                  <span style={{ color: "#1e40af", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                    🏁 Drop-off (Delivery Destination)
                  </span>
                  <div style={{ color: "#1e293b", fontWeight: 600 }}>
                    {selectedRequestDetail.requester?.name || selectedRequestDetail.buyer?.name || "Bulk Buyer"}
                  </div>
                  <div style={{ color: "#334155", fontSize: "0.82rem", marginTop: "2px" }}>
                    {selectedRequestDetail.deliveryLocation || selectedRequestDetail.deliveryAddress || "Buyer Address"}
                  </div>
                  {selectedRequestDetail.requester?.mobile && (
                    <div style={{ color: "#64748b", fontSize: "0.78rem", marginTop: "4px" }}>
                      Phone: {selectedRequestDetail.requester.mobile}
                    </div>
                  )}
                </div>
              </div>

              {/* Schedule & Fare */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div style={{ background: "#f8fafc", padding: "12px 14px", borderRadius: "10px" }}>
                  <span style={{ color: "#475569", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                    🕒 Requested Time Slot
                  </span>
                  <div style={{ color: "#1e293b" }}>
                    {selectedRequestDetail.requestedDate ? new Date(selectedRequestDetail.requestedDate).toLocaleDateString("en-IN") : "Flexible Date"}
                  </div>
                  <div style={{ color: "#64748b", fontSize: "0.82rem" }}>
                    {selectedRequestDetail.requestedTimeSlot || "Morning (08:00 - 12:00)"}
                  </div>
                </div>

                <div style={{ background: "#f8fafc", padding: "12px 14px", borderRadius: "10px" }}>
                  <span style={{ color: "#475569", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                    💰 Freight Fare & Distance
                  </span>
                  <div style={{ color: "#15803d", fontWeight: 800, fontSize: "1.1rem" }}>
                    ₹{Number(selectedRequestDetail.calculatedFare || 0).toLocaleString("en-IN")}
                  </div>
                  <div style={{ color: "#64748b", fontSize: "0.82rem" }}>
                    Estimated Distance: {selectedRequestDetail.distanceKm || 0} km
                  </div>
                </div>
              </div>

              {/* Driver info if assigned */}
              {selectedRequestDetail.driverName && (
                <div style={{ background: "#f0fdf4", padding: "12px 14px", borderRadius: "10px", border: "1px solid #86efac" }}>
                  <span style={{ color: "#166534", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                    🚚 Assigned Transport Driver
                  </span>
                  <div style={{ color: "#1e293b", fontWeight: 700 }}>
                    {selectedRequestDetail.driverName} &middot; {selectedRequestDetail.vehicleNumber || "Vehicle"}
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "8px" }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setSelectedRequestDetail(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Decline Request Modal */}
      {declineModalRequest && (
        <div
          id="decline-request-modal"
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={() => setDeclineModalRequest(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "18px",
              maxWidth: "500px",
              width: "100%",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span style={{ fontSize: "28px" }}>⚠️</span>
              <div>
                <h3 style={{ margin: 0, fontSize: "1.2rem", color: "#991b1b", fontWeight: 800 }}>
                  Decline Logistics Request
                </h3>
                <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                  Booking ID: {declineModalRequest.trackingNumber || declineModalRequest.id}
                </span>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: "0.88rem", color: "#475569" }}>
              Are you sure you want to decline this delivery request? The buyer will be notified so they can arrange alternative transport.
            </p>

            <div>
              <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#334155", marginBottom: "6px" }}>
                Reason for declining (Optional):
              </label>
              <textarea
                id="input-decline-reason"
                className="input"
                rows="3"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                placeholder="e.g. Route not serviceable, vehicle at full capacity, scheduling conflict..."
                style={{ width: "100%", resize: "vertical", fontSize: "0.88rem" }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
              <button
                type="button"
                id="btn-cancel-decline"
                className="btn btn-outline"
                onClick={() => setDeclineModalRequest(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-decline"
                className="btn btn-secondary"
                onClick={handleDeclineRequest}
                disabled={actionLoading[declineModalRequest.trackingNumber || declineModalRequest.id]}
                style={{
                  background: "#dc2626",
                  borderColor: "#dc2626",
                  color: "#ffffff",
                  fontWeight: 700,
                }}
              >
                {actionLoading[declineModalRequest.trackingNumber || declineModalRequest.id] ? "Declining..." : "✕ Confirm Decline"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Assign Delivery Modal (Phase 7) */}
      {assignModalDelivery && (
        <div
          id="assign-delivery-modal"
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={() => setAssignModalDelivery(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "18px",
              maxWidth: "540px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #e2e8f0", paddingBottom: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "28px" }}>🚚</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.2rem", color: "#1e3a8a", fontWeight: 800 }}>
                    Assign Delivery Vehicle &amp; Driver
                  </h3>
                  <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                    Booking: <strong>{assignModalDelivery.trackingNumber || assignModalDelivery.id}</strong> &middot; Crop: <strong>{assignModalDelivery.crop || assignModalDelivery.cropName || "Produce"}</strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalDelivery(null)}
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  borderRadius: "50%",
                  width: "32px",
                  height: "32px",
                  cursor: "pointer",
                  fontSize: "16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ✕
              </button>
            </div>

            {/* Shipment Summary */}
            <div style={{ background: "#f8fafc", padding: "12px 14px", borderRadius: "10px", fontSize: "0.85rem", border: "1px solid #e2e8f0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ color: "#475569" }}>Order Ref:</span>
                <strong>{assignModalDelivery.orderNumber || assignModalDelivery.orderId || "ORD-REF"}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ color: "#475569" }}>Cargo Quantity:</span>
                <strong>{assignModalDelivery.quantity || 1} {assignModalDelivery.unit || "kg"}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ color: "#475569" }}>Pickup:</span>
                <span>{assignModalDelivery.pickupLocation || assignModalDelivery.pickupAddress || "Farm"}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#475569" }}>Drop-off:</span>
                <span>{assignModalDelivery.deliveryLocation || assignModalDelivery.deliveryAddress || "Destination"}</span>
              </div>
            </div>

            {/* Real Drivers / Vehicles Form */}
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#334155", marginBottom: "6px" }}>
                  Select Registered Logistics Driver / Partner:
                </label>
                <select
                  id="select-assign-driver"
                  className="input"
                  value={assignDriverId}
                  onChange={(e) => {
                    const selId = e.target.value;
                    setAssignDriverId(selId);
                    const selDriver = availableDrivers.find((d) => d.id === selId || d._id === selId);
                    if (selDriver?.vehicleNumber) {
                      setAssignVehicleNumber(selDriver.vehicleNumber);
                    }
                  }}
                  style={{ width: "100%", fontSize: "0.88rem", padding: "8px 12px" }}
                >
                  {availableDrivers.length === 0 ? (
                    <option value={user?._id || user?.id || ""}>
                      {user?.name || "Logistics Driver"} ({user?.vehicleNumber || "MH-12-TR-9988"})
                    </option>
                  ) : (
                    availableDrivers.map((d) => (
                      <option key={d.id || d._id} value={d.id || d._id}>
                        {d.name} &middot; {d.vehicleNumber} ({d.vehicleType || "truck"}) &middot; {d.location || "Hub"}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#334155", marginBottom: "6px" }}>
                  Vehicle Plate / Registration Number:
                </label>
                <input
                  type="text"
                  id="input-assign-vehicle"
                  className="input"
                  value={assignVehicleNumber}
                  onChange={(e) => setAssignVehicleNumber(e.target.value)}
                  placeholder="e.g. MH-12-TR-9988"
                  style={{ width: "100%", fontSize: "0.88rem", padding: "8px 12px" }}
                />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
              <button
                type="button"
                id="btn-cancel-assign"
                className="btn btn-outline"
                onClick={() => setAssignModalDelivery(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-submit-assign"
                className="btn btn-primary"
                onClick={handleAssignDelivery}
                disabled={actionLoading[assignModalDelivery.trackingNumber || assignModalDelivery.id]}
                style={{
                  background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
                  borderColor: "#2563eb",
                  color: "#ffffff",
                  fontWeight: 700,
                  boxShadow: "0 2px 6px rgba(37, 99, 235, 0.25)",
                }}
              >
                {actionLoading[assignModalDelivery.trackingNumber || assignModalDelivery.id] ? "Assigning..." : "🚚 Assign Driver & Vehicle"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phase 8: Direct Communication Modal */}
      {contactModalOrder && (
        <OrderContactModal
          orderId={contactModalOrder}
          initialTab={contactModalTab}
          initialTargetRole={contactModalRole}
          onClose={() => {
            setContactModalOrder(null);
            setContactModalRole(null);
          }}
        />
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
