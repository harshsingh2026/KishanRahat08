/**
 * Live Logistics & Order Delivery Tracking Component
 *
 * Fully connected to real backend + MongoDB data:
 * - Order tabs: real farmer's contracts from MongoDB
 * - Tracking: real Shipment + NavigationTrip GPS, driver, ETA
 * - OTPs: generated/verified via real backend (expirable, one-use, hashed)
 * - WhatsApp/SMS: uses real driver phone from backend; shows error if not available
 */

import { useState, useEffect, useCallback } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useVoiceContext } from "../context/VoiceActionContext.jsx";
import LiveTrackingMap from "./LiveTrackingMap.jsx";
import {
  fetchFarmerOrders,
  fetchOrderTracking,
  generatePickupOtp,
  verifyPickupOtpForOrder,
  generateDeliveryOtp,
  verifyDeliveryOtp,
} from "../api/tracking.js";

// ─── Status label helper ──────────────────────────────────────────────────────

const STATUS_LABELS = {
  placed: { label: "Placed", color: "#1565c0", bg: "#e3f2fd" },
  assigned: { label: "Assigned", color: "#6a1b9a", bg: "#f3e5f5" },
  at_pickup: { label: "At Pickup", color: "#e65100", bg: "#fff3e0" },
  picked_up: { label: "Picked Up", color: "#2e7d32", bg: "#e8f5e9" },
  inTransit: { label: "In Transit", color: "#1565c0", bg: "#e3f2fd" },
  out_for_delivery: { label: "Out for Delivery", color: "#f57f17", bg: "#fffde7" },
  delivered: { label: "Delivered", color: "#2e7d32", bg: "#e8f5e9" },
  cancelled: { label: "Cancelled", color: "#c62828", bg: "#ffebee" },
  pending: { label: "Pending", color: "#555", bg: "#f5f5f5" },
  // Canonical Delivery State Machine Statuses (Part 6)
  CREATED: { label: "Created", color: "#1565c0", bg: "#e3f2fd" },
  ASSIGNED: { label: "Assigned", color: "#6a1b9a", bg: "#f3e5f5" },
  EN_ROUTE_TO_PICKUP: { label: "En Route to Pickup", color: "#0284c7", bg: "#e0f2fe" },
  ARRIVED_PICKUP: { label: "Arrived at Pickup", color: "#e65100", bg: "#fff3e0" },
  PICKED_UP: { label: "Picked Up", color: "#16a34a", bg: "#dcfce7" },
  IN_TRANSIT: { label: "In Transit", color: "#2563eb", bg: "#dbeafe" },
  ARRIVED_DELIVERY: { label: "Arrived at Delivery", color: "#d97706", bg: "#fef3c7" },
  DELIVERED: { label: "Delivered", color: "#15803d", bg: "#dcfce7" },
  COMPLETED: { label: "Completed", color: "#047857", bg: "#d1fae5" },
  CANCELLED: { label: "Cancelled", color: "#b91c1c", bg: "#fee2e2" },
};

function StatusBadge({ status, deliveryStatus }) {
  const key = deliveryStatus || status;
  const s = STATUS_LABELS[key] || STATUS_LABELS[status] || STATUS_LABELS.pending;
  return (
    <span style={{ background: s.bg, color: s.color, border: `1px solid ${s.color}40`, borderRadius: "20px", padding: "2px 10px", fontSize: "11px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
      {s.label}
    </span>
  );
}

// ─── OTP expiry countdown ─────────────────────────────────────────────────────

function OtpExpiry({ expiresAt }) {
  const [secondsLeft, setSecondsLeft] = useState(null);

  useEffect(() => {
    if (!expiresAt) return;
    function update() {
      const diff = Math.floor((new Date(expiresAt) - Date.now()) / 1000);
      setSecondsLeft(diff);
    }
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  if (secondsLeft === null) return null;
  if (secondsLeft <= 0) return <span style={{ color: "#c62828", fontSize: "11px" }}>⚠️ OTP Expired</span>;
  const m = Math.floor(secondsLeft / 60);
  const s = secondsLeft % 60;
  return <span style={{ color: secondsLeft < 60 ? "#e65100" : "#2e7d32", fontSize: "11px" }}>⏱️ Expires in {m}:{String(s).padStart(2, "0")}</span>;
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function LiveDeliveryTracker() {
  const { t } = useLanguage();
  const { registerSectionActions, unregisterSectionActions, setCurrentSelection } = useVoiceContext();

  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [tracking, setTracking] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState("");

  // Pickup OTP state
  const [pickupOtpCode, setPickupOtpCode] = useState("");
  const [pickupOtpExpiresAt, setPickupOtpExpiresAt] = useState(null);
  const [pickupOtpLoading, setPickupOtpLoading] = useState(false);
  const [pickupOtpMsg, setPickupOtpMsg] = useState("");
  const [pickupOtpError, setPickupOtpError] = useState("");
  const [inputPickupOtp, setInputPickupOtp] = useState("");
  const [verifyingPickup, setVerifyingPickup] = useState(false);

  // Delivery OTP state
  const [deliveryOtpCode, setDeliveryOtpCode] = useState("");
  const [deliveryOtpExpiresAt, setDeliveryOtpExpiresAt] = useState(null);
  const [deliveryOtpLoading, setDeliveryOtpLoading] = useState(false);
  const [deliveryOtpMsg, setDeliveryOtpMsg] = useState("");
  const [deliveryOtpError, setDeliveryOtpError] = useState("");
  const [inputDeliveryOtp, setInputDeliveryOtp] = useState("");
  const [verifyingDelivery, setVerifyingDelivery] = useState(false);

  // Load real orders
  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError("");
    const res = await fetchFarmerOrders();
    setOrdersLoading(false);
    if (res.ok && Array.isArray(res.data?.orders)) {
      setOrders(res.data.orders);
      if (!selectedOrderId && res.data.orders.length > 0) {
        setSelectedOrderId(res.data.orders[0].id);
      }
    } else {
      const msg = res.data?.message || "Could not load orders. Database may be unavailable.";
      setOrdersError(msg);
    }
  }, [selectedOrderId]);

  // Register section actions for voice control
  useEffect(() => {
    registerSectionActions("orders", {
      onFilter: (params) => {
        const filterKey = typeof params === "string" ? params : (params?.filter || params?.status || "all");
        setStatusFilter(filterKey.toLowerCase().includes("pending") ? "pending" : "all");
        return { ok: true, filter: filterKey };
      },
      onShow: (params) => {
        const filterKey = typeof params === "string" ? params : (params?.filter || params?.status || "all");
        setStatusFilter(filterKey.toLowerCase().includes("pending") ? "pending" : "all");
        return { ok: true, filter: filterKey };
      },
      onSelect: (itemOrQuery) => {
        const targetId = itemOrQuery?.id || itemOrQuery?._id || itemOrQuery;
        if (targetId) {
          setSelectedOrderId(targetId);
          loadTracking(targetId);
        }
      },
    });

    return () => {
      unregisterSectionActions("orders");
    };
  }, [registerSectionActions, unregisterSectionActions]);

  // Load real tracking for selected order
  const loadTracking = useCallback(async (orderId) => {
    if (!orderId) return;
    setTrackingLoading(true);
    setTrackingError("");
    // Reset OTP display when switching orders
    setPickupOtpCode("");
    setPickupOtpExpiresAt(null);
    setPickupOtpMsg("");
    setPickupOtpError("");
    setDeliveryOtpCode("");
    setDeliveryOtpExpiresAt(null);
    setDeliveryOtpMsg("");
    setDeliveryOtpError("");
    setInputPickupOtp("");
    setInputDeliveryOtp("");

    const res = await fetchOrderTracking(orderId);
    setTrackingLoading(false);
    if (res.ok && res.data?.tracking) {
      setTracking(res.data.tracking);
    } else {
      setTrackingError(res.data?.message || "Could not load tracking. Please try again.");
      setTracking(null);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (selectedOrderId) {
      loadTracking(selectedOrderId);
    }
  }, [selectedOrderId, loadTracking]);

  // Auto-refresh tracking every 30 seconds when in transit
  useEffect(() => {
    const activeStatuses = ["assigned", "at_pickup", "picked_up", "inTransit", "out_for_delivery"];
    if (!selectedOrderId || !tracking || !activeStatuses.includes(tracking.status)) return;
    const interval = setInterval(() => loadTracking(selectedOrderId), 30000);
    return () => clearInterval(interval);
  }, [selectedOrderId, tracking, loadTracking]);

  // ─── Pickup OTP handlers ────────────────────────────────────────────────────

  async function handleGeneratePickupOtp() {
    setPickupOtpLoading(true);
    setPickupOtpMsg("");
    setPickupOtpError("");
    const res = await generatePickupOtp(selectedOrderId);
    setPickupOtpLoading(false);
    if (res.ok && res.data?.otpCode) {
      setPickupOtpCode(res.data.otpCode);
      setPickupOtpExpiresAt(res.data.expiresAt);
      setPickupOtpMsg("Pickup OTP generated. Share this with the driver for handover.");
    } else {
      setPickupOtpError(res.data?.message || "Could not generate pickup OTP.");
    }
  }

  async function handleVerifyPickupOtp(e) {
    e.preventDefault();
    if (!inputPickupOtp.trim()) return;
    setVerifyingPickup(true);
    setPickupOtpMsg("");
    setPickupOtpError("");
    const res = await verifyPickupOtpForOrder(selectedOrderId, inputPickupOtp.trim());
    setVerifyingPickup(false);
    if (res.ok && res.data?.success) {
      setPickupOtpMsg("✅ Pickup OTP verified. Goods picked up!");
      setInputPickupOtp("");
      setPickupOtpCode("");
      loadTracking(selectedOrderId);
      loadOrders();
    } else {
      setPickupOtpError(res.data?.message || "Invalid OTP. Please try again.");
    }
  }

  // ─── Delivery OTP handlers ──────────────────────────────────────────────────

  async function handleGenerateDeliveryOtp() {
    setDeliveryOtpLoading(true);
    setDeliveryOtpMsg("");
    setDeliveryOtpError("");
    const res = await generateDeliveryOtp(selectedOrderId);
    setDeliveryOtpLoading(false);
    if (res.ok && res.data?.otpCode) {
      setDeliveryOtpCode(res.data.otpCode);
      setDeliveryOtpExpiresAt(res.data.expiresAt);
      setDeliveryOtpMsg("Delivery OTP generated. Share this with the driver for final handover.");
    } else {
      setDeliveryOtpError(res.data?.message || "Could not generate delivery OTP.");
    }
  }

  async function handleVerifyDeliveryOtp(e) {
    e.preventDefault();
    if (!inputDeliveryOtp.trim()) return;
    setVerifyingDelivery(true);
    setDeliveryOtpMsg("");
    setDeliveryOtpError("");
    const res = await verifyDeliveryOtp(selectedOrderId, inputDeliveryOtp.trim());
    setVerifyingDelivery(false);
    if (res.ok && res.data?.success) {
      setDeliveryOtpMsg("✅ Delivery OTP verified. Order marked as Delivered!");
      setInputDeliveryOtp("");
      setDeliveryOtpCode("");
      loadTracking(selectedOrderId);
      loadOrders();
    } else {
      setDeliveryOtpError(res.data?.message || "Invalid OTP. Please try again.");
    }
  }

  // ─── WhatsApp / SMS sharing (real phone only) ────────────────────────────────

  function handleWhatsApp(otpCode, otpType) {
    const phone = tracking?.driverPhone;
    if (!phone || phone === "") {
      alert("Driver phone number not available. Cannot send WhatsApp message.");
      return;
    }
    const cleanPhone = phone.replace(/[^0-9]/g, "");
    const orderId = tracking?.orderId || "";
    const text = encodeURIComponent(
      `KishanRahat: Order ${orderId} ${otpType === "pickup" ? "Pickup" : "Delivery"} OTP is ${otpCode}. Please use this to ${otpType === "pickup" ? "collect the goods from the farm." : "complete the delivery."}`
    );
    window.open(`https://wa.me/91${cleanPhone}?text=${text}`, "_blank");
  }

  function handleSms(otpCode, otpType) {
    const phone = tracking?.driverPhone;
    if (!phone || phone === "") {
      alert("Driver phone number not available. Cannot send SMS.");
      return;
    }
    const cleanPhone = phone.replace(/[^0-9]/g, "");
    const orderId = tracking?.orderId || "";
    const text = encodeURIComponent(
      `KishanRahat: Order ${orderId} ${otpType === "pickup" ? "Pickup" : "Delivery"} OTP: ${otpCode}`
    );
    window.location.href = `sms:+91${cleanPhone}?body=${text}`;
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  const isDelivered = tracking?.status === "delivered";
  const pickupDone = Boolean(tracking?.pickupOtpVerified);
  const deliveryDone = Boolean(tracking?.deliveryOtpVerified);
  const canGenerateDelivery = pickupDone && !deliveryDone;

  return (
    <section id="farmer-orders-section" className="dash-section" style={{ background: "#ffffff", border: "1px solid #e0e0e0", borderRadius: "14px", padding: "20px" }}>
      <div className="dash-section-head" style={{ marginBottom: "16px", borderBottom: "1px solid #eee", paddingBottom: "12px" }}>
        <span className="dash-section-icon" aria-hidden="true" style={{ fontSize: "24px" }}>🚚</span>
        <div>
          <h2 style={{ fontSize: "20px", fontWeight: "700", color: "#1b5e20", margin: 0 }}>{t("ldtTitle")}</h2>
          <span style={{ fontSize: "13px", color: "#666" }}>{t("ldtSubtitle")}</span>
        </div>
      </div>

      {/* Filter Tabs: All vs Pending */}
      <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
        <button
          type="button"
          className={`btn ${statusFilter === "all" ? "btn-primary" : "btn-outline"}`}
          onClick={() => setStatusFilter("all")}
          style={{ fontSize: "12px", padding: "4px 12px", borderRadius: "16px" }}
        >
          All Orders ({orders.length})
        </button>
        <button
          type="button"
          className={`btn ${statusFilter === "pending" ? "btn-primary" : "btn-outline"}`}
          onClick={() => setStatusFilter("pending")}
          style={{ fontSize: "12px", padding: "4px 12px", borderRadius: "16px" }}
        >
          Pending Orders ({orders.filter((o) => o.status !== "delivered" && o.status !== "completed" && o.status !== "cancelled").length})
        </button>
      </div>

      {/* Order Selector Tabs */}
      {ordersLoading ? (
        <div style={{ padding: "12px", color: "#666", fontSize: "13px" }}>Loading your orders…</div>
      ) : ordersError ? (
        <div style={{ background: "#ffebee", color: "#c62828", border: "1px solid #ef9a9a", borderRadius: "8px", padding: "12px", fontSize: "13px", marginBottom: "12px" }}>
          ⚠️ {ordersError}
        </div>
      ) : (statusFilter === "pending"
          ? orders.filter((o) => o.status !== "delivered" && o.status !== "completed" && o.status !== "cancelled")
          : orders
        ).length === 0 ? (
        <div style={{ padding: "16px", color: "#666", fontSize: "13px", background: "#f9f9f9", borderRadius: "8px" }}>
          {statusFilter === "pending" ? "No pending orders found." : "No orders yet. Your confirmed contracts will appear here for live tracking."}
        </div>
      ) : (
        <div style={{ display: "flex", gap: "8px", overflowX: "auto", marginBottom: "16px", paddingBottom: "4px" }}>
          {(statusFilter === "pending"
            ? orders.filter((o) => o.status !== "delivered" && o.status !== "completed" && o.status !== "cancelled")
            : orders
          ).map((ord) => (
            <button
              key={ord.id}
              type="button"
              className={`btn ${selectedOrderId === ord.id ? "btn-primary" : "btn-outline"}`}
              onClick={() => setSelectedOrderId(ord.id)}
              style={{ fontSize: "13px", padding: "6px 14px", borderRadius: "20px", whiteSpace: "nowrap" }}
            >
              {ord.id} — {ord.crop}
            </button>
          ))}
        </div>
      )}

      {/* Tracking Content */}
      {trackingLoading ? (
        <div style={{ padding: "20px", textAlign: "center", color: "#666" }}>{t("ldtLoadingTracking")}</div>
      ) : trackingError ? (
        <div style={{ background: "#ffebee", color: "#c62828", border: "1px solid #ef9a9a", borderRadius: "8px", padding: "16px", fontSize: "13px" }}>
          ⚠️ {trackingError}
          <button type="button" onClick={() => loadTracking(selectedOrderId)} style={{ marginLeft: "12px", fontSize: "12px", color: "#1565c0", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}>Retry</button>
        </div>
      ) : tracking ? (
        <>
          {/* Live Map — real pickup/driver/dropoff coordinates from tracking payload */}
          <LiveTrackingMap
            orderId={tracking.orderId}
            pickupCoordinates={tracking.pickupCoordinates}
            dropoffCoordinates={tracking.dropoffCoordinates}
            dropoffAddress={tracking.deliveryAddress}
            height="360px"
          />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "20px" }}>

          {/* Left Column: Live Progress & Driver Info */}
          <div style={{ background: "#f9fbf9", border: "1px solid #c8e6c9", borderRadius: "12px", padding: "16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
              <span style={{ fontWeight: "700", fontSize: "16px", color: "#2e7d32" }}>
                📦 {tracking.crop} ({tracking.quantity})
              </span>
              <StatusBadge status={tracking.status} deliveryStatus={tracking.deliveryStatus} />
            </div>

            {/* Live Progress Bar */}
            <div style={{ margin: "14px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: "600", marginBottom: "6px", color: "#555" }}>
                <span>{t("ldtRouteProgress")}</span>
                <span style={{ color: "#1b5e20" }}>{tracking.progressPercent}%</span>
              </div>
              <div style={{ height: "10px", background: "#e0e0e0", borderRadius: "5px", overflow: "hidden" }}>
                <div style={{ width: `${tracking.progressPercent}%`, height: "100%", background: "linear-gradient(90deg, #4caf50 0%, #2e7d32 100%)", borderRadius: "5px", transition: "width 0.5s ease" }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#777", marginTop: "4px" }}>
                <span>{t("ldtPickup")}</span>
                <span>{t("ldtInTransit")}</span>
                <span>{t("ldtDestination")}</span>
              </div>
            </div>

            {/* Live Tracking Details */}
            <div style={{ background: "#ffffff", border: "1px solid #e0e0e0", borderRadius: "8px", padding: "12px", fontSize: "13px", lineHeight: "1.8" }}>
              <div><strong>📍 {t("ldtLiveLocation")}</strong> {tracking.currentLocation}</div>
              <div><strong>⏱️ {t("ldtEstimatedArrival")}</strong> <span style={{ color: "#d32f2f", fontWeight: "700" }}>{tracking.eta}</span></div>
              {tracking.pickupAddress && <div><strong>🏠 Pickup:</strong> {tracking.pickupAddress}</div>}
              {tracking.deliveryAddress && <div><strong>🏢 Delivery:</strong> {tracking.deliveryAddress}</div>}
              <div style={{ marginTop: "8px", paddingTop: "8px", borderTop: "1px dashed #eee" }}>
                <div><strong>👨‍✈️ {t("ldtLogisticsDriver")}</strong> {tracking.driverName}</div>
                <div><strong>🚛 {t("ldtVehicleNumber")}</strong> {tracking.vehicleNumber}</div>
                {tracking.driverPhone ? (
                  <div><strong>📞 {t("ldtPhone")}</strong> <a href={`tel:${tracking.driverPhone}`} style={{ color: "#1b5e20", fontWeight: "600" }}>{tracking.driverPhone}</a></div>
                ) : (
                  <div><strong>📞 {t("ldtPhone")}</strong> <span style={{ color: "#999" }}>Not assigned</span></div>
                )}
              </div>
            </div>

            {/* Delivery History Timeline */}
            {tracking.history && tracking.history.length > 0 && (
              <div style={{ marginTop: "14px" }}>
                <div style={{ fontSize: "12px", fontWeight: "700", color: "#555", marginBottom: "8px" }}>Delivery Timeline</div>
                {tracking.history.map((h, i) => (
                  <div key={i} style={{ display: "flex", gap: "10px", alignItems: "flex-start", marginBottom: "8px" }}>
                    <span style={{ fontSize: "16px", marginTop: "1px" }}>{h.done ? "✅" : "⏳"}</span>
                    <div>
                      <div style={{ fontSize: "12px", fontWeight: "600", color: h.done ? "#2e7d32" : "#999" }}>{h.step}</div>
                      <div style={{ fontSize: "11px", color: "#aaa" }}>{h.time}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: OTP Verification Gate */}
          <div style={{ background: "#fdfbf7", border: "1px solid #ffe0b2", borderRadius: "12px", padding: "16px", display: "flex", flexDirection: "column", gap: "16px" }}>

            {/* ─── Pickup OTP ─── */}
            <div style={{ background: "#fff8e1", border: "1px solid #ffcc02", borderRadius: "10px", padding: "14px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                <span style={{ fontSize: "18px" }}>🔑</span>
                <h3 style={{ fontSize: "14px", fontWeight: "700", color: "#e65100", margin: 0 }}>Pickup OTP Gate</h3>
                {pickupDone && <span style={{ background: "#e8f5e9", color: "#2e7d32", borderRadius: "12px", padding: "2px 8px", fontSize: "11px", fontWeight: "700" }}>✅ VERIFIED</span>}
              </div>
              <p style={{ fontSize: "11px", color: "#777", marginBottom: "10px" }}>
                {pickupDone ? "Pickup verified. Goods collected from farm." : "Generate a pickup OTP and share it with the driver when they arrive to collect goods."}
              </p>

              {!pickupDone && (
                <>
                  {pickupOtpCode ? (
                    <div>
                      <div style={{ background: "#fff3e0", border: "2px dashed #ff9800", borderRadius: "8px", padding: "10px", textAlign: "center", marginBottom: "8px" }}>
                        <div style={{ fontSize: "11px", color: "#ef6c00", fontWeight: "700", marginBottom: "4px" }}>PICKUP OTP</div>
                        <div style={{ fontSize: "26px", letterSpacing: "8px", fontWeight: "800", color: "#e65100", fontFamily: "monospace" }}>{pickupOtpCode}</div>
                        <OtpExpiry expiresAt={pickupOtpExpiresAt} />
                      </div>
                      <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
                        <button type="button" onClick={() => handleWhatsApp(pickupOtpCode, "pickup")} style={{ flex: 1, background: "#25d366", color: "#fff", border: "none", borderRadius: "6px", padding: "6px", fontSize: "11px", fontWeight: "700", cursor: "pointer" }}>
                          💬 WhatsApp
                        </button>
                        <button type="button" onClick={() => handleSms(pickupOtpCode, "pickup")} style={{ flex: 1, background: "#1565c0", color: "#fff", border: "none", borderRadius: "6px", padding: "6px", fontSize: "11px", fontWeight: "700", cursor: "pointer" }}>
                          📱 SMS
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={handleGeneratePickupOtp} disabled={pickupOtpLoading} style={{ width: "100%", background: "#ff9800", color: "#fff", border: "none", borderRadius: "6px", padding: "8px", fontSize: "12px", fontWeight: "700", cursor: pickupOtpLoading ? "not-allowed" : "pointer", marginBottom: "8px" }}>
                      {pickupOtpLoading ? "Generating…" : "🔑 Generate Pickup OTP"}
                    </button>
                  )}

                  {pickupOtpMsg && <div style={{ color: "#2e7d32", fontSize: "12px", marginBottom: "6px" }}>{pickupOtpMsg}</div>}
                  {pickupOtpError && <div style={{ color: "#c62828", fontSize: "12px", marginBottom: "6px" }}>⚠️ {pickupOtpError}</div>}

                  {/* Verify pickup OTP form */}
                  <div style={{ borderTop: "1px dashed #ffcc02", paddingTop: "10px" }}>
                    <div style={{ fontSize: "11px", fontWeight: "700", color: "#555", marginBottom: "6px" }}>Verify Driver Entered OTP</div>
                    <form onSubmit={handleVerifyPickupOtp} style={{ display: "flex", gap: "6px" }}>
                      <input
                        type="text"
                        maxLength="6"
                        className="field-input"
                        value={inputPickupOtp}
                        onChange={(e) => setInputPickupOtp(e.target.value)}
                        placeholder="Enter OTP"
                        style={{ flex: 1, padding: "7px 10px", fontSize: "14px", fontFamily: "monospace", fontWeight: "700", textAlign: "center" }}
                        disabled={verifyingPickup}
                      />
                      <button type="submit" className="btn btn-primary" disabled={verifyingPickup || !inputPickupOtp.trim()} style={{ padding: "7px 12px", fontSize: "12px" }}>
                        {verifyingPickup ? "Checking…" : "Verify"}
                      </button>
                    </form>
                  </div>
                </>
              )}
            </div>

            {/* ─── Delivery OTP ─── */}
            <div style={{ background: "#fdf3ff", border: "1px solid #ce93d8", borderRadius: "10px", padding: "14px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                <span style={{ fontSize: "18px" }}>🔐</span>
                <h3 style={{ fontSize: "14px", fontWeight: "700", color: "#6a1b9a", margin: 0 }}>Delivery OTP Gate</h3>
                {deliveryDone && <span style={{ background: "#e8f5e9", color: "#2e7d32", borderRadius: "12px", padding: "2px 8px", fontSize: "11px", fontWeight: "700" }}>✅ DELIVERED</span>}
              </div>
              <p style={{ fontSize: "11px", color: "#777", marginBottom: "10px" }}>
                {deliveryDone ? "Delivery verified. Order complete." : pickupDone ? "Generate a delivery OTP for the final handover to the buyer." : "Pickup must be verified before generating delivery OTP."}
              </p>

              {!deliveryDone && canGenerateDelivery && (
                <>
                  {deliveryOtpCode ? (
                    <div>
                      <div style={{ background: "#f3e5f5", border: "2px dashed #9c27b0", borderRadius: "8px", padding: "10px", textAlign: "center", marginBottom: "8px" }}>
                        <div style={{ fontSize: "11px", color: "#6a1b9a", fontWeight: "700", marginBottom: "4px" }}>DELIVERY OTP</div>
                        <div style={{ fontSize: "26px", letterSpacing: "8px", fontWeight: "800", color: "#6a1b9a", fontFamily: "monospace" }}>{deliveryOtpCode}</div>
                        <OtpExpiry expiresAt={deliveryOtpExpiresAt} />
                      </div>
                      <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
                        <button type="button" onClick={() => handleWhatsApp(deliveryOtpCode, "delivery")} style={{ flex: 1, background: "#25d366", color: "#fff", border: "none", borderRadius: "6px", padding: "6px", fontSize: "11px", fontWeight: "700", cursor: "pointer" }}>
                          💬 WhatsApp
                        </button>
                        <button type="button" onClick={() => handleSms(deliveryOtpCode, "delivery")} style={{ flex: 1, background: "#1565c0", color: "#fff", border: "none", borderRadius: "6px", padding: "6px", fontSize: "11px", fontWeight: "700", cursor: "pointer" }}>
                          📱 SMS
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={handleGenerateDeliveryOtp} disabled={deliveryOtpLoading} style={{ width: "100%", background: "#9c27b0", color: "#fff", border: "none", borderRadius: "6px", padding: "8px", fontSize: "12px", fontWeight: "700", cursor: deliveryOtpLoading ? "not-allowed" : "pointer", marginBottom: "8px" }}>
                      {deliveryOtpLoading ? "Generating…" : "🔐 Generate Delivery OTP"}
                    </button>
                  )}

                  {deliveryOtpMsg && <div style={{ color: "#2e7d32", fontSize: "12px", marginBottom: "6px" }}>{deliveryOtpMsg}</div>}
                  {deliveryOtpError && <div style={{ color: "#c62828", fontSize: "12px", marginBottom: "6px" }}>⚠️ {deliveryOtpError}</div>}

                  <div style={{ borderTop: "1px dashed #ce93d8", paddingTop: "10px" }}>
                    <div style={{ fontSize: "11px", fontWeight: "700", color: "#555", marginBottom: "6px" }}>Verify Delivery OTP</div>
                    <form onSubmit={handleVerifyDeliveryOtp} style={{ display: "flex", gap: "6px" }}>
                      <input
                        type="text"
                        maxLength="6"
                        className="field-input"
                        value={inputDeliveryOtp}
                        onChange={(e) => setInputDeliveryOtp(e.target.value)}
                        placeholder="Enter OTP"
                        style={{ flex: 1, padding: "7px 10px", fontSize: "14px", fontFamily: "monospace", fontWeight: "700", textAlign: "center" }}
                        disabled={verifyingDelivery}
                      />
                      <button type="submit" className="btn btn-primary" disabled={verifyingDelivery || !inputDeliveryOtp.trim()} style={{ padding: "7px 12px", fontSize: "12px" }}>
                        {verifyingDelivery ? "Checking…" : "Verify"}
                      </button>
                    </form>
                  </div>
                </>
              )}

              {!deliveryDone && !pickupDone && (
                <div style={{ color: "#999", fontSize: "12px", padding: "8px", background: "#f5f5f5", borderRadius: "6px" }}>
                  ⏳ Complete pickup verification first
                </div>
              )}
            </div>

          </div>
        </div>
        </>
      ) : selectedOrderId ? null : null}
    </section>
  );
}
