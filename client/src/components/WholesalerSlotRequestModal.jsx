import { useState, useEffect } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import { getFarmerProduceSlots, requestProduceCommunicationSlot } from "../api/wholesaler.js";

export default function WholesalerSlotRequestModal({ produce, onClose, onSuccess }) {
  const { t } = useLanguage();

  const produceId = String(produce?.produceId || produce?.id || produce?._id || "");
  const cropName = produce?.cropName || "Produce";
  const farmerName = produce?.farmerName || "Verified Farmer";
  const farmerLocation = produce?.location || "India";

  const [loading, setLoading] = useState(true);
  const [slots, setSlots] = useState([]);
  const [selectedSlotId, setSelectedSlotId] = useState(null);
  const [customDate, setCustomDate] = useState(
    new Date(Date.now() + 86400000).toISOString().split("T")[0]
  );
  const [customStartTime, setCustomStartTime] = useState("10:00 AM");
  const [customEndTime, setCustomEndTime] = useState("11:00 AM");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    let unmounted = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await getFarmerProduceSlots(produceId);
        if (!unmounted) {
          setLoading(false);
          if (res.ok && res.data) {
            const available = res.data.availableSlots || [];
            setSlots(available);
            const firstAvailable = available.find((s) => s.status === "available");
            if (firstAvailable) {
              setSelectedSlotId(firstAvailable.slotId || firstAvailable._id);
            }
          }
        }
      } catch (err) {
        if (!unmounted) {
          setLoading(false);
          setError("Could not load communication slots.");
        }
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [produceId]);

  async function handleRequestSlot(e) {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    const payload = {
      notes: notes.trim(),
    };

    if (selectedSlotId && selectedSlotId !== "custom") {
      payload.slotId = selectedSlotId;
    } else {
      if (!customDate || !customStartTime) {
        setError("Please select a valid date and start time.");
        return;
      }
      payload.date = customDate;
      payload.startTime = customStartTime;
      payload.endTime = customEndTime || customStartTime;
    }

    setSubmitting(true);
    try {
      const res = await requestProduceCommunicationSlot(produceId, payload);
      setSubmitting(false);

      if (res.ok && res.data?.success) {
        setSuccessMsg("Communication slot requested successfully! The farmer has been notified.");
        setTimeout(() => {
          if (onSuccess) onSuccess(res.data);
          if (onClose) onClose();
        }, 1200);
      } else if (res.status === 409) {
        setError(res.data?.message || "This slot has already been requested or booked. Please choose another available slot.");
        // Refresh slots
        const refresh = await getFarmerProduceSlots(produceId);
        if (refresh.ok && refresh.data) {
          setSlots(refresh.data.availableSlots || []);
        }
      } else {
        setError(res.data?.message || "Could not request slot. Please try again.");
      }
    } catch (err) {
      setSubmitting(false);
      setError("Network error. Please try again.");
    }
  }

  return (
    <div
      id="modal-wholesaler-slot-request"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1100,
        padding: "16px",
      }}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          padding: "24px",
          maxWidth: "520px",
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.25)",
          border: "1px solid #e2e8f0",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "24px" }}>🤝</span>
              <h3 style={{ margin: 0, fontSize: "19px", fontWeight: 800, color: "#0f172a" }}>
                Interested / Talk to Farmer
              </h3>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#64748b" }}>
              Request an available communication time slot with <strong>{farmerName}</strong> for <strong>{cropName}</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              fontSize: "20px",
              cursor: "pointer",
              color: "#64748b",
            }}
          >
            ✕
          </button>
        </div>

        {/* Produce Overview Strip */}
        <div
          style={{
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: "10px",
            padding: "12px 14px",
            marginBottom: "18px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
          }}
        >
          <div>
            <strong style={{ fontSize: "14px", color: "#1e293b" }}>🌾 {cropName}</strong>
            <div style={{ fontSize: "12px", color: "#64748b" }}>
              👨‍🌾 {farmerName} · 📍 {farmerLocation}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <span style={{ fontSize: "15px", fontWeight: 800, color: "#16a34a" }}>
              {produce?.price ? `₹${produce.price}/${produce.unit || "kg"}` : ""}
            </span>
            <div style={{ fontSize: "11px", color: "#64748b" }}>
              {produce?.quantity ? `${produce.quantity} ${produce.unit || "kg"} available` : ""}
            </div>
          </div>
        </div>

        {successMsg && (
          <div className="form-ok" style={{ marginBottom: "16px", padding: "12px" }}>
            ✅ {successMsg}
          </div>
        )}

        {error && (
          <div className="form-error" style={{ marginBottom: "16px", padding: "12px" }}>
            ⚠️ {error}
          </div>
        )}

        <form onSubmit={handleRequestSlot} style={{ display: "grid", gap: "16px" }}>
          {/* Slot Selection */}
          <div>
            <label style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#334155", marginBottom: "8px" }}>
              📅 Select Farmer's Available Time Slot
            </label>

            {loading ? (
              <div style={{ textAlign: "center", padding: "20px", color: "#64748b", fontSize: "13px" }}>
                Checking available slots...
              </div>
            ) : slots.length === 0 ? (
              <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "8px", padding: "12px", marginBottom: "10px" }}>
                <p style={{ margin: 0, fontSize: "12.5px", color: "#92400e" }}>
                  💡 The farmer has not published predefined slots yet. You can suggest a preferred date and time below:
                </p>
              </div>
            ) : (
              <div style={{ display: "grid", gap: "8px", marginBottom: "12px" }}>
                {slots.map((s) => {
                  const sId = s.slotId || s._id;
                  const isAvailable = s.status === "available";
                  const isSelected = selectedSlotId === sId;
                  const slotDateStr = s.date ? new Date(s.date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "—";

                  return (
                    <div
                      key={sId}
                      id={`slot-option-${sId}`}
                      onClick={() => {
                        if (isAvailable) setSelectedSlotId(sId);
                      }}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 14px",
                        borderRadius: "8px",
                        border: isSelected ? "2px solid #16a34a" : "1px solid #cbd5e1",
                        background: isSelected ? "#f0fdf4" : isAvailable ? "#ffffff" : "#f1f5f9",
                        cursor: isAvailable ? "pointer" : "not-allowed",
                        opacity: isAvailable ? 1 : 0.6,
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <strong style={{ fontSize: "13.5px", color: isAvailable ? "#1e293b" : "#64748b" }}>
                            📅 {slotDateStr}
                          </strong>
                          <span style={{ fontSize: "12px", color: "#475569" }}>
                            🕒 {s.startTime} - {s.endTime}
                          </span>
                        </div>
                        {s.notes && (
                          <span style={{ fontSize: "11.5px", color: "#64748b", fontStyle: "italic" }}>
                            "{s.notes}"
                          </span>
                        )}
                      </div>

                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 700,
                          padding: "3px 8px",
                          borderRadius: "12px",
                          background: isAvailable ? "#dcfce7" : "#fee2e2",
                          color: isAvailable ? "#166534" : "#991b1b",
                          border: isAvailable ? "1px solid #86efac" : "1px solid #fca5a5",
                        }}
                      >
                        {isAvailable ? "🟢 Available" : "🔴 " + (s.status === "requested" ? "Requested" : "Booked")}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Option to propose custom slot */}
            {slots.length > 0 && (
              <div style={{ marginTop: "4px" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12.5px", color: "#475569", cursor: "pointer" }}>
                  <input
                    type="radio"
                    name="slotChoice"
                    checked={selectedSlotId === "custom"}
                    onChange={() => setSelectedSlotId("custom")}
                  />
                  Suggest custom time window instead
                </label>
              </div>
            )}
          </div>

          {/* Custom Date & Time Picker */}
          {(slots.length === 0 || selectedSlotId === "custom") && (
            <div style={{ background: "#f8fafc", padding: "12px", borderRadius: "8px", border: "1px solid #e2e8f0", display: "grid", gap: "10px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "4px" }}>
                    Preferred Date *
                  </label>
                  <input
                    type="date"
                    id="input-custom-slot-date"
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    style={{ width: "100%", padding: "6px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "4px" }}>
                    Start Time *
                  </label>
                  <input
                    type="text"
                    id="input-custom-slot-starttime"
                    value={customStartTime}
                    onChange={(e) => setCustomStartTime(e.target.value)}
                    placeholder="e.g. 10:00 AM"
                    style={{ width: "100%", padding: "6px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Wholesaler Notes / Purchase Intent */}
          <div>
            <label style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#334155", marginBottom: "4px" }}>
              💬 Your Message / Purchase Interest
            </label>
            <textarea
              id="textarea-slot-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Interested in buying 50 quintals of Grade A. Would like to discuss price and logistics."
              style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "13px" }}
            />
          </div>

          {/* Submit Actions */}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "6px" }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              style={{ padding: "8px 16px", borderRadius: "8px" }}
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-confirm-slot-request"
              className="btn btn-primary"
              disabled={submitting}
              style={{
                background: "linear-gradient(135deg, #16a34a 0%, #15803d 100%)",
                border: "none",
                borderRadius: "8px",
                padding: "8px 20px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {submitting ? "Requesting..." : "🤝 Request Time Slot"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
