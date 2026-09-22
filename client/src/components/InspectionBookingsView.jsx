import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import {
  listMyInspections,
  updateInspectionStatus,
} from "../api/inspections.js";

const STATUS_META = {
  pending: { bg: "#fef3c7", color: "#92400e", labelKey: "inspStatusPending", dot: "🕓" },
  confirmed: { bg: "#dbeafe", color: "#1e40af", labelKey: "inspStatusConfirmed", dot: "📌" },
  scheduled: { bg: "#dbeafe", color: "#1e40af", labelKey: "inspStatusScheduled", dot: "⏰" },
  rejected: { bg: "#fee2e2", color: "#991b1b", labelKey: "inspStatusRejected", dot: "✕" },
  cancelled: { bg: "#e2e8f0", color: "#1f2937", labelKey: "inspStatusCancelled", dot: "🚫" },
  in_progress: { bg: "#dcfce7", color: "#166534", labelKey: "inspStatusInProgress", dot: "●" },
  completed: { bg: "#dcfce7", color: "#166534", labelKey: "inspStatusCompleted", dot: "✓" },
  missed: { bg: "#f1f5f9", color: "#475569", labelKey: "inspStatusMissed", dot: "⏭" },
};

function fmtDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  return isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function callIcon(t, booking) {
  if (booking.callType === "audio") return "📞";
  return "🎥";
}

export default function InspectionBookingsView({ side }) {
  const { t } = useLanguage();
  const isFarmer = side === "farmer";

  const [bookings, setBookings] = useState([]);
  const [loadState, setLoadState] = useState("loading");
  const [error, setError] = useState("");
  const [actingId, setActingId] = useState("");
  const [filter, setFilter] = useState("");

  const fetchBookings = useCallback(async () => {
    setLoadState("loading");
    setError("");
    const res = await listMyInspections(isFarmer ? "farmer" : "buyer");
    if (res.ok) {
      setBookings(Array.isArray(res.data.bookings) ? res.data.bookings : []);
      setLoadState("ready");
    } else {
      setLoadState("error");
      setError(res.data?.message || "Could not load inspection bookings.");
    }
  }, [isFarmer]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  async function doAction(b, action) {
    setActingId(b.id || b._id);
    setError("");
    let note = "";
    if (action === "reject") {
      note = window.prompt(t("inspRejectReason") || "Reason for rejecting this inspection?")?.trim() || "";
    }
    if (action === "cancel") {
      if (!window.confirm(t("inspCancelConfirm"))) {
        setActingId("");
        return;
      }
    }
    const res = await updateInspectionStatus(b.id || b._id, action, note);
    setActingId("");
    if (res.ok) {
      await fetchBookings();
    } else {
      setError(res.data?.message || "Action could not be completed.");
    }
  }

  const joinHref = (b) => `/inspection/call/${b.id || b._id}`;

  const filtered = filter
    ? bookings.filter((b) => b.status === filter)
    : bookings;

  return (
    <section className="dash-section" style={{ maxWidth: "860px", margin: "0 auto" }}>
      <div style={{ marginBottom: 16 }}>
        <Link
          to={isFarmer ? "/farmer/dashboard" : "/buyer/dashboard"}
          className="back-link"
        >
          <span aria-hidden="true">⬅</span> {t("inspBackToDashboard")}
        </Link>
      </div>

      <div className="dash-section-head">
        <span className="dash-section-icon" aria-hidden="true">🔍</span>
        <h2>{isFarmer ? t("inspFarmerTitle") : t("inspBuyerTitle")}</h2>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={fetchBookings}
          disabled={loadState === "loading"}
        >
          🔄 {loadState === "loading" ? t("submitting") : t("inspRefresh")}
        </button>
      </div>

      <p className="dash-note" style={{ margin: "0 0 12px 0" }}>
        {t("inspListNote")}
      </p>

      {/* Filter chips */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <button
          type="button"
          className={`btn ${filter === "" ? "btn-primary" : "btn-outline"} btn-sm`}
          onClick={() => setFilter("")}
        >
          {t("inspAll")}
        </button>
        {["pending", "confirmed", "completed", "missed", "cancelled", "rejected"].map((st) => (
          <button
            key={st}
            type="button"
            className={`btn ${filter === st ? "btn-primary" : "btn-outline"} btn-sm`}
            onClick={() => setFilter(st)}
          >
            {t(STATUS_META[st].labelKey)}
          </button>
        ))}
      </div>

      {error && (
        <div className="form-error" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      {loadState === "loading" && (
        <div className="dash-empty">
          <div className="loading-spinner" style={{ margin: "0 auto 10px auto" }} />
          <p>{t("inspLoading")}</p>
        </div>
      )}

      {loadState === "error" && (
        <div className="produce-error">
          <p>{t("inspLoadError")}</p>
          <button type="button" className="btn btn-outline" onClick={fetchBookings}>
            {t("retry")}
          </button>
        </div>
      )}

      {loadState === "ready" && filtered.length === 0 && (
        <div className="dash-empty" style={{ padding: "36px 16px" }}>
          <span style={{ fontSize: "2rem", display: "block", marginBottom: 8 }}>🔍</span>
          <p style={{ fontWeight: 700, color: "#1e293b" }}>{t("inspEmptyTitle")}</p>
          <p style={{ color: "#64748b", fontSize: "0.9rem", marginTop: 4 }}>
            {isFarmer ? t("inspEmptyFarmer") : t("inspEmptyBuyer")}
          </p>
        </div>
      )}

      {loadState === "ready" && filtered.length > 0 && (
        <div className="dash-list" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {filtered.map((b) => {
            const st = STATUS_META[b.status] || STATUS_META.pending;
            return (
              <div
                key={b.id || b._id}
                className="dash-row"
                style={{
                  border: b.canJoin ? "1.5px solid #4ade80" : "1px solid #e2e8f0",
                  borderRadius: 14,
                  padding: "14px 16px",
                  background: b.canJoin ? "#f0fdf4" : "#fff",
                }}
              >
                <div style={{ display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap" }}>
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 12,
                      background: "#e8f5e9",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 26,
                      flexShrink: 0,
                    }}
                  >
                    {callIcon(t, b)}
                  </div>

                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "1.05rem", color: "#0f172a" }}>🌾 {b.cropName || "Produce"}</strong>
                      <span style={{ background: st.bg, color: st.color, borderRadius: 20, padding: "2px 10px", fontSize: 11.5, fontWeight: 700 }}>
                        {st.dot} {t(st.labelKey)}
                      </span>
                      {b.canJoin && (
                        <span style={{ background: "#dcfce7", color: "#166534", borderRadius: 20, padding: "2px 10px", fontSize: 11.5, fontWeight: 800 }}>
                          ● {t("inspJoinActive")}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: "0.85rem", color: "#475569", marginTop: 6, display: "grid", gap: 4 }}>
                      {isFarmer ? (
                        <span>
                          👤 {t("inspBuyer")}: <strong>{b.buyerName || "Buyer"}</strong>
                          {b.buyerBusiness ? <span style={{ color: "#64748b" }}> ({b.buyerBusiness})</span> : null}
                          <span style={{ color: "#94a3b8" }}> · {t(STATUS_ROLE[b.buyerRole] || "roleBuyer")}</span>
                        </span>
                      ) : (
                        <span>
                          👨‍🌾 {t("inspFarmer")}: <strong>{b.farmerName || "Farmer"}</strong>
                        </span>
                      )}
                      <span>
                        📅 {t("inspDate")}: <strong>{fmtDateTime(b.bookingDate)}</strong> ·{" "}
                        <strong>{b.startTime || "—"}</strong>
                      </span>
                      <span>
                        {callIcon(t, b)} {t("inspCallType")}:{" "}
                        <strong>{b.callType === "audio" ? t("inspAudioInspection") : t("inspVideoInspection")}</strong>
                      </span>
                      {b.phase === "upcoming" && b.status === "confirmed" && (
                        <span style={{ color: "#64748b", fontSize: "0.8rem" }}>
                          ⏰ {t("inspScheduledNote")}
                        </span>
                      )}
                      {b.phase === "past" && b.status === "missed" && (
                        <span style={{ color: "#9ca3af", fontSize: "0.8rem" }}>
                          ⏭ {t("inspMissedNote")}
                        </span>
                      )}
                      {b.rejectedReason && (
                        <span style={{ color: "#b91c1c", fontSize: "0.8rem" }}>
                          📝 {b.rejectedReason}
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, minWidth: 170 }}>
                    {b.canJoin ? (
                      <Link
                        to={joinHref(b)}
                        className="btn btn-primary"
                        style={{
                          textDecoration: "none",
                          width: "100%",
                          textAlign: "center",
                          background: "linear-gradient(135deg, #16a34a, #15803d)",
                          border: "none",
                          animation: "pulse 1.6s infinite",
                        }}
                      >
                        🎥 {t("inspJoinLive")}
                      </Link>
                    ) : b.phase === "past" && b.status !== "completed" ? (
                      <span className="dash-badge dash-badge-expired" style={{ fontWeight: 700 }}>
                        {b.status === "missed" ? t("inspMissed") : t("inspEnded")}
                      </span>
                    ) : (
                      <span className="dash-badge" style={{ background: "#f1f5f9", color: "#475569", fontWeight: 600 }}>
                        ⏳ {t("inspScheduledBadge")}
                      </span>
                    )}

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      {isFarmer && b.status === "pending" && (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={actingId}
                            onClick={() => doAction(b, "confirm")}
                          >
                            ✓ {t("inspConfirm")}
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={actingId}
                            onClick={() => doAction(b, "reject")}
                          >
                            ✕ {t("inspReject")}
                          </button>
                        </>
                      )}
                      {["pending", "confirmed", "scheduled"].includes(b.status) && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={actingId}
                          style={{ color: "#c62828" }}
                          onClick={() => doAction(b, "cancel")}
                        >
                          {t("inspCancel")}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

const STATUS_ROLE = {
  wholesaler: "roleBuyer",
  buyer: "roleBuyer",
  retailer: "roleRetailer",
  consumer: "roleRetailer",
};