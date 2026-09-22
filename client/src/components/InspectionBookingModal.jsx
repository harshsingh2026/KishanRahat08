import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import {
  getInspectionProduceInfo,
  bookInspection,
} from "../api/inspections.js";

const TIME_SLOTS = [
  { id: "morning", labelKey: "fpmTimeMorning", val: "Morning (08:00 - 12:00)" },
  { id: "afternoon", labelKey: "fpmTimeAfternoon", val: "Afternoon (12:00 - 16:00)" },
  { id: "evening", labelKey: "fpmTimeEvening", val: "Evening (16:00 - 20:00)" },
];

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().split("T")[0];
}

export default function InspectionBookingModal({ item, buyerRole, onClose, onBooked }) {
  const { t } = useLanguage();

  const produceId = String(item?.produceId || item?.id || item?._id || "");

  const [info, setInfo] = useState(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [bookingDate, setBookingDate] = useState(todayISO(1));
  const [startTime, setStartTime] = useState("Morning (08:00 - 12:00)");
  const [callType, setCallType] = useState("video");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let stale = false;
    (async () => {
      setLoadingInfo(true);
      setError("");
      const res = await getInspectionProduceInfo(produceId);
      if (stale) return;
      setLoadingInfo(false);
      if (res.ok) {
        setInfo(res.data.info);
      } else {
        setError(res.data?.message || "Could not load inspection info for this produce.");
      }
    })();
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produceId]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!bookingDate) {
      setError("Please select a date for the inspection.");
      return;
    }
    setSubmitting(true);
    const res = await bookInspection({
      produceId,
      buyerRole: buyerRole || "wholesaler",
      bookingDate,
      startTime,
      callType,
      notes,
    });
    setSubmitting(false);
    if (res.ok) {
      setSuccess(res.data?.message || "Inspection slot booked! Awaiting farmer confirmation.");
      if (res.data?.booking) {
        setTimeout(() => {
          if (onBooked) onBooked(res.data.booking);
        }, 900);
      }
      return;
    }
    if (res.status === 409) {
      setError(res.data?.message || "You already have an active inspection for this produce on the same slot.");
    } else {
      setError(res.data?.message || "Could not book the inspection slot. Please try again.");
    }
  }

  const effectiveBuyerLabel =
    buyerRole === "retailer" ? t("roleRetailer") : t("roleBuyer");

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1100,
        padding: "20px",
      }}
      onClick={onClose}
    >
      <div
        className="dash-card"
        style={{
          background: "#fff",
          borderRadius: "16px",
          maxWidth: "520px",
          width: "100%",
          padding: "24px",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.15)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "14px" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.3rem", color: "#0f172a" }}>
              🎥 {t("inspBookSlotTitle")}
            </h2>
            <p style={{ margin: "4px 0 0 0", color: "#64748b", fontSize: "0.85rem" }}>
              {t("inspBookSlotSubtitle")}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onClose}
            style={{ borderRadius: "50%", width: "32px", height: "32px", padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            ✕
          </button>
        </div>

        {loadingInfo ? (
          <div className="dash-empty" style={{ padding: "30px 10px" }}>
            <div className="loading-spinner" style={{ margin: "0 auto 10px auto" }} />
            <p style={{ fontSize: "0.9rem", color: "#64748b" }}>{t("inspLoadingInfo")}</p>
          </div>
        ) : error && !info ? (
          <div className="form-error">{error}</div>
        ) : info ? (
          <>
            {/* Produce summary */}
            <div style={{ display: "flex", gap: 12, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px", marginBottom: "16px" }}>
              {info.image ? (
                <img src={info.image} alt={info.cropName} style={{ width: 64, height: 64, borderRadius: 8, objectFit: "cover", border: "1px solid #e2e8f0" }} />
              ) : (
                <div style={{ width: 64, height: 64, borderRadius: 8, background: "#dcfce7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28 }}>🌾</div>
              )}
              <div style={{ flex: 1, fontSize: "0.85rem" }}>
                <strong style={{ fontSize: "1rem", color: "#166534" }}>{info.cropName}</strong>
                <div style={{ color: "#475569" }}>
                  👨‍🌾 {info.farmerName} {info.quantity ? `· 📦 ${info.quantity} ${info.unit}` : ""}
                </div>
                <div style={{ color: "#475569" }}>
                  🏅 {t("qualityGradeLabel")}: {info.qualityGrade} {info.price ? `· 💰 ₹${Number(info.price).toLocaleString("en-IN")}/${info.unit}` : ""}
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmit} noValidate>
              <div className="field" style={{ marginBottom: 12 }}>
                <label className="field-label">📅 {t("inspSelectDate")} *</label>
                <input
                  type="date"
                  className="field-input"
                  min={todayISO(0)}
                  value={bookingDate}
                  onChange={(e) => { setBookingDate(e.target.value); setSuccess(""); setError(""); }}
                />
              </div>

              <div className="field" style={{ marginBottom: 12 }}>
                <label className="field-label" style={{ display: "block", marginBottom: 6 }}>
                  ⏰ {t("fpmTimeSlotWindow")} *
                </label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      className={`btn ${startTime === slot.val ? "btn-primary" : "btn-outline"}`}
                      onClick={() => { setStartTime(slot.val); setSuccess(""); }}
                      style={{ padding: "6px 12px", fontSize: "13px" }}
                    >
                      {t(slot.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field" style={{ marginBottom: 12 }}>
                <label className="field-label" style={{ display: "block", marginBottom: 6 }}>
                  📞 {t("inspCallType")} *
                </label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={`btn ${callType === "video" ? "btn-primary" : "btn-outline"}`}
                    onClick={() => setCallType("video")}
                    style={{ flex: 1, minWidth: 180, padding: "10px 12px" }}
                  >
                    🎥 {t("inspVideoInspection")}
                    <span style={{ display: "block", fontSize: 11, opacity: 0.8 }}>{t("inspVideoPrimaryNote")}</span>
                  </button>
                  <button
                    type="button"
                    className={`btn ${callType === "audio" ? "btn-primary" : "btn-outline"}`}
                    onClick={() => setCallType("audio")}
                    style={{ flex: 1, minWidth: 150, padding: "10px 12px" }}
                  >
                    📞 {t("inspAudioInspection")}
                    <span style={{ display: "block", fontSize: 11, opacity: 0.8 }}>{t("inspAudioFallbackNoteShort")}</span>
                  </button>
                </div>
              </div>

              <div className="field" style={{ marginBottom: 14 }}>
                <label className="field-label">{t("inspNotesOptional")}</label>
                <textarea
                  className="field-input"
                  rows={2}
                  placeholder={t("inspNotesPlaceholder")}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                />
              </div>

              {error && <div className="form-error" style={{ marginBottom: 10 }}>{error}</div>}
              {success && (
                <div className="produce-success" style={{ marginBottom: 10 }}>
                  ✅ {success}
                </div>
              )}

              <div style={{ display: "flex", gap: 10 }} className="btn-sm">
                <button type="button" className="btn btn-outline" style={{ flex: 1 }} onClick={onClose} disabled={submitting}>
                  {t("cancel")}
                </button>
                <button type="submit" className="btn btn-primary" style={{ flex: 2 }} disabled={submitting}>
                  {submitting ? t("submitting") : `📅 ${t("inspConfirmBooking")} (${effectiveBuyerLabel})`}
                </button>
              </div>
            </form>
          </>
        ) : null}
      </div>
    </div>
  );
}