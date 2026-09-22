import { useState, useEffect } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import {
  getProduceCommunicationSlots,
  addProduceCommunicationSlot,
  updateProduceCommunicationSlot,
  deleteProduceCommunicationSlot,
} from "../api/produce.js";

export default function FarmerProduceSlotsModal({ produceItem, onClose, onSlotsUpdated }) {
  const { t } = useLanguage();

  const produceId = String(produceItem?.id || produceItem?._id || produceItem?.produceId || "");
  const cropName = produceItem?.cropName || "Produce";

  const [slots, setSlots] = useState(produceItem?.availableSlots || []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // New slot form state
  const [newDate, setNewDate] = useState(
    new Date(Date.now() + 86400000).toISOString().split("T")[0]
  );
  const [newStartTime, setNewStartTime] = useState("09:00 AM");
  const [newEndTime, setNewEndTime] = useState("10:00 AM");
  const [addingSlot, setAddingSlot] = useState(false);

  useEffect(() => {
    loadSlots();
  }, [produceId]);

  async function loadSlots() {
    setLoading(true);
    setError("");
    try {
      const res = await getProduceCommunicationSlots(produceId);
      setLoading(false);
      if (res.ok && res.data) {
        setSlots(res.data.availableSlots || []);
      }
    } catch {
      setLoading(false);
    }
  }

  async function handleAddSlot(e) {
    e.preventDefault();
    if (!newDate || !newStartTime || !newEndTime) {
      setError("Please specify a valid date, start time, and end time.");
      return;
    }

    setAddingSlot(true);
    setError("");
    try {
      const res = await addProduceCommunicationSlot(produceId, {
        date: newDate,
        startTime: newStartTime.trim(),
        endTime: newEndTime.trim(),
      });
      setAddingSlot(false);
      if (res.ok && res.data?.success) {
        setSuccessMsg("Communication slot added successfully!");
        setTimeout(() => setSuccessMsg(""), 3000);
        setSlots(res.data.availableSlots || []);
        if (onSlotsUpdated) onSlotsUpdated(res.data.availableSlots);
      } else {
        setError(res.data?.message || "Could not add slot.");
      }
    } catch {
      setAddingSlot(false);
      setError("Network error. Please try again.");
    }
  }

  async function handleUpdateSlotStatus(slotId, status) {
    try {
      const res = await updateProduceCommunicationSlot(produceId, slotId, status);
      if (res.ok && res.data?.success) {
        setSuccessMsg(`Slot marked as ${status}.`);
        setTimeout(() => setSuccessMsg(""), 3000);
        setSlots(res.data.availableSlots || []);
        if (onSlotsUpdated) onSlotsUpdated(res.data.availableSlots);
      } else {
        alert(res.data?.message || "Could not update slot status.");
      }
    } catch {
      alert("Network error.");
    }
  }

  async function handleDeleteSlot(slotId) {
    if (!window.confirm("Remove this communication time slot?")) return;
    try {
      const res = await deleteProduceCommunicationSlot(produceId, slotId);
      if (res.ok && res.data?.success) {
        setSuccessMsg("Slot deleted successfully.");
        setTimeout(() => setSuccessMsg(""), 3000);
        setSlots(res.data.availableSlots || []);
        if (onSlotsUpdated) onSlotsUpdated(res.data.availableSlots);
      } else {
        alert(res.data?.message || "Could not delete slot.");
      }
    } catch {
      alert("Network error.");
    }
  }

  return (
    <div
      id="modal-farmer-produce-slots"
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
          maxWidth: "560px",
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
              <span style={{ fontSize: "24px" }}>🕒</span>
              <h3 style={{ margin: 0, fontSize: "19px", fontWeight: 800, color: "#0f172a" }}>
                Communication Time Slots
              </h3>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#64748b" }}>
              Define when buyers can contact you to negotiate or inspect <strong>{cropName}</strong>.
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

        {successMsg && (
          <div className="form-ok" style={{ marginBottom: "14px", padding: "10px 14px" }}>
            ✅ {successMsg}
          </div>
        )}

        {error && (
          <div className="form-error" style={{ marginBottom: "14px", padding: "10px 14px" }}>
            ⚠️ {error}
          </div>
        )}

        {/* Form to Add New Slot */}
        <div
          style={{
            background: "#f8fafc",
            border: "1.5px dashed #cbd5e1",
            borderRadius: "12px",
            padding: "16px",
            marginBottom: "20px",
          }}
        >
          <h4 style={{ margin: "0 0 12px", fontSize: "14px", fontWeight: 700, color: "#1e293b" }}>
            ➕ Add Available Time Slot
          </h4>

          <form onSubmit={handleAddSlot} style={{ display: "grid", gap: "10px" }}>
            <div>
              <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "4px" }}>
                Available Date *
              </label>
              <input
                type="date"
                id="input-farmer-slot-date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                required
                style={{ width: "100%", padding: "6px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "4px" }}>
                  Start Time *
                </label>
                <input
                  type="text"
                  id="input-farmer-slot-start"
                  value={newStartTime}
                  onChange={(e) => setNewStartTime(e.target.value)}
                  placeholder="e.g. 09:00 AM"
                  required
                  style={{ width: "100%", padding: "6px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "4px" }}>
                  End Time *
                </label>
                <input
                  type="text"
                  id="input-farmer-slot-end"
                  value={newEndTime}
                  onChange={(e) => setNewEndTime(e.target.value)}
                  placeholder="e.g. 10:00 AM"
                  required
                  style={{ width: "100%", padding: "6px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "4px" }}>
              <button
                type="submit"
                id="btn-add-produce-slot"
                className="btn btn-primary"
                disabled={addingSlot}
                style={{
                  background: "#16a34a",
                  border: "none",
                  borderRadius: "6px",
                  padding: "6px 16px",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {addingSlot ? "Adding..." : "Add Time Slot"}
              </button>
            </div>
          </form>
        </div>

        {/* Existing Slots List */}
        <div>
          <h4 style={{ margin: "0 0 10px", fontSize: "14px", fontWeight: 700, color: "#1e293b" }}>
            📅 Active Communication Slots ({slots.length})
          </h4>

          {loading ? (
            <div style={{ textAlign: "center", padding: "16px", color: "#64748b", fontSize: "13px" }}>
              Loading slots...
            </div>
          ) : slots.length === 0 ? (
            <p style={{ color: "#64748b", fontSize: "13px", fontStyle: "italic", margin: 0, padding: "12px 0" }}>
              No communication slots added yet. Add a slot above so interested buyers can schedule a discussion.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "10px" }}>
              {slots.map((s) => {
                const sId = s.slotId || s._id;
                const isRequested = s.status === "requested";
                const isConfirmed = s.status === "confirmed";
                const slotDateStr = s.date ? new Date(s.date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "—";

                return (
                  <div
                    key={sId}
                    id={`farmer-slot-item-${sId}`}
                    style={{
                      background: isRequested ? "#fffbeb" : isConfirmed ? "#f0fdf4" : "#f8fafc",
                      border: `1.5px solid ${isRequested ? "#fde68a" : isConfirmed ? "#86efac" : "#e2e8f0"}`,
                      borderRadius: "10px",
                      padding: "12px 14px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "10px",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <strong style={{ fontSize: "14px", color: "#1e293b" }}>📅 {slotDateStr}</strong>
                        <span style={{ fontSize: "13px", color: "#475569" }}>🕒 {s.startTime} - {s.endTime}</span>
                        <span
                          style={{
                            fontSize: "11px",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: "10px",
                            background: s.status === "available" ? "#dcfce7" : isRequested ? "#fef3c7" : "#e0f2fe",
                            color: s.status === "available" ? "#166534" : isRequested ? "#92400e" : "#0369a1",
                          }}
                        >
                          {s.status === "available" ? "🟢 Available" : isRequested ? "🟡 Requested by Buyer" : "🔵 Confirmed"}
                        </span>
                      </div>

                      {isRequested && (
                        <div style={{ marginTop: "6px", fontSize: "12.5px", color: "#92400e", background: "#fef3c7", padding: "6px 10px", borderRadius: "6px" }}>
                          <strong>Wholesaler Request:</strong> {s.requestedByName || "Buyer"} {s.requestedByMobile ? `(📞 ${s.requestedByMobile})` : ""}
                          {s.notes && <div style={{ fontStyle: "italic", marginTop: "2px" }}>"{s.notes}"</div>}
                        </div>
                      )}
                    </div>

                    {/* Slot Actions */}
                    <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                      {isRequested && (
                        <button
                          type="button"
                          id={`btn-confirm-slot-${sId}`}
                          onClick={() => handleUpdateSlotStatus(sId, "confirmed")}
                          style={{
                            background: "#16a34a",
                            color: "#fff",
                            border: "none",
                            borderRadius: "6px",
                            padding: "4px 10px",
                            fontSize: "12px",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          ✓ Confirm
                        </button>
                      )}
                      <button
                        type="button"
                        id={`btn-delete-slot-${sId}`}
                        onClick={() => handleDeleteSlot(sId)}
                        style={{
                          background: "#fee2e2",
                          color: "#991b1b",
                          border: "1px solid #fecaca",
                          borderRadius: "6px",
                          padding: "4px 8px",
                          fontSize: "12px",
                          cursor: "pointer",
                        }}
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "20px" }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            style={{ padding: "8px 18px", borderRadius: "8px" }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
