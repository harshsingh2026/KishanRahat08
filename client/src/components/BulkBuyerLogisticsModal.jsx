import { useState, useEffect } from "react";
import { bookLogistics, calculateLogisticsFare } from "../api/wholesaler.js";

const TIME_SLOTS = [
  "Morning (08:00 - 12:00)",
  "Afternoon (12:00 - 16:00)",
  "Evening (16:00 - 20:00)",
];

export default function BulkBuyerLogisticsModal({ order, onClose, onBookingSuccess }) {
  if (!order) return null;

  const ordId = order.orderNumber || order.orderId || order.id || order._id;
  const cropName = order.crop || order.cropName || order.items?.[0]?.cropName || "Produce";
  const quantity = Number(order.quantity || order.items?.[0]?.quantity || 0);
  const unit = order.unit || order.items?.[0]?.unit || "kg";
  const farmerName = order.farmerName || order.sellerName || "Farmer";

  // Default date to tomorrow
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const defaultDateStr = tomorrow.toISOString().slice(0, 10);

  const [pickupLocation, setPickupLocation] = useState(
    order.pickupAddress || order.pickupLocation || "Farmer Farm Location"
  );
  const [deliveryLocation, setDeliveryLocation] = useState(
    order.deliveryAddress || order.deliveryLocation || "Bulk Buyer Warehouse"
  );
  const [requestedDate, setRequestedDate] = useState(defaultDateStr);
  const [requestedTimeSlot, setRequestedTimeSlot] = useState(TIME_SLOTS[0]);
  const [distanceKm, setDistanceKm] = useState("25");
  const [calculatedFare, setCalculatedFare] = useState(650);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successBooking, setSuccessBooking] = useState(null);

  // Recalculate fare whenever distance changes
  useEffect(() => {
    const dist = Number(distanceKm);
    if (dist > 0 && quantity > 0) {
      calculateLogisticsFare({ distanceKm: dist, weightKg: quantity })
        .then((res) => {
          if (res.ok && res.data?.fare?.standardFare) {
            setCalculatedFare(res.data.fare.standardFare);
          } else {
            const weightTierCharge = quantity <= 100 ? 50 : quantity <= 500 ? 200 : 450;
            setCalculatedFare(Math.round(150 + dist * 12 + weightTierCharge));
          }
        })
        .catch(() => {
          const weightTierCharge = quantity <= 100 ? 50 : quantity <= 500 ? 200 : 450;
          setCalculatedFare(Math.round(150 + dist * 12 + weightTierCharge));
        });
    }
  }, [distanceKm, quantity]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (!pickupLocation.trim()) {
      setError("Please specify a pickup location.");
      return;
    }
    if (!deliveryLocation.trim()) {
      setError("Please specify a drop-off delivery location.");
      return;
    }
    if (!requestedDate) {
      setError("Please select a requested pickup date.");
      return;
    }

    setLoading(true);
    const payload = {
      orderId: ordId,
      pickupLocation: pickupLocation.trim(),
      deliveryLocation: deliveryLocation.trim(),
      requestedDate,
      requestedTimeSlot,
      distanceKm: Number(distanceKm) || 25,
      calculatedFare: Number(calculatedFare) || 650,
      quantity,
      unit,
    };

    const res = await bookLogistics(payload);
    setLoading(false);

    if (res.ok && res.data) {
      setSuccessBooking(res.data);
      if (onBookingSuccess) {
        onBookingSuccess(res.data);
      }
    } else {
      const msg = res.data?.message || res.data?.error || "Failed to book logistics. Please try again.";
      setError(msg);
    }
  }

  return (
    <div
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
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          width: "100%",
          maxWidth: "560px",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1)",
          border: "1px solid #e2e8f0",
          animation: "modalFadeIn 0.2s ease-out",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "18px 24px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)",
            borderTopLeftRadius: "16px",
            borderTopRightRadius: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "24px" }}>🚚</span>
            <div>
              <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700, color: "#166534" }}>
                Arrange Logistics
              </h3>
              <p style={{ margin: 0, fontSize: "0.8rem", color: "#15803d" }}>
                Connect verified logistics partner for order {ordId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              fontSize: "20px",
              cursor: "pointer",
              color: "#64748b",
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div style={{ padding: "20px 24px" }}>
          {successBooking ? (
            <div style={{ textAlign: "center", padding: "16px 0" }}>
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "50%",
                  background: "#dcfce7",
                  color: "#16a34a",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "28px",
                  margin: "0 auto 16px",
                }}
              >
                ✓
              </div>
              <h4 style={{ fontSize: "1.2rem", fontWeight: 700, color: "#166534", marginBottom: "8px" }}>
                Logistics Arranged Successfully!
              </h4>
              <p style={{ color: "#475569", fontSize: "0.9rem", marginBottom: "16px" }}>
                Booking request has been created in MongoDB and dispatched to logistics network.
              </p>

              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                  padding: "16px",
                  textAlign: "left",
                  marginBottom: "20px",
                }}
              >
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "0.85rem" }}>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Booking ID:</span>
                    <strong style={{ color: "#0f172a", fontFamily: "monospace", fontSize: "0.95rem" }}>
                      {successBooking.bookingId || successBooking.shipmentId}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Status:</span>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "2px 8px",
                        borderRadius: "12px",
                        background: "#dbeafe",
                        color: "#1e40af",
                        fontWeight: 700,
                        fontSize: "0.8rem",
                      }}
                    >
                      LOGISTICS_REQUESTED
                    </span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Pickup Location:</span>
                    <span style={{ color: "#0f172a", fontWeight: 600 }}>{pickupLocation}</span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Drop-off Location:</span>
                    <span style={{ color: "#0f172a", fontWeight: 600 }}>{deliveryLocation}</span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Pickup Slot:</span>
                    <span style={{ color: "#0f172a", fontWeight: 600 }}>
                      {requestedDate} • {requestedTimeSlot}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Estimated Fare:</span>
                    <strong style={{ color: "#166534" }}>₹{calculatedFare}</strong>
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                id="btn-close-logistics-success"
                style={{ width: "100%", padding: "10px", fontWeight: 700 }}
                onClick={onClose}
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              {/* Order Summary Pill */}
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "12px 14px",
                  marginBottom: "16px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <strong style={{ color: "#0f172a", fontSize: "0.95rem" }}>{cropName}</strong>
                  <div style={{ fontSize: "0.8rem", color: "#64748b" }}>
                    Order: <code style={{ background: "#e2e8f0", padding: "1px 4px", borderRadius: "4px" }}>{ordId}</code>
                    <span style={{ marginLeft: "8px" }}>👨‍🌾 {farmerName}</span>
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#166534" }}>
                    {quantity} {unit}
                  </span>
                </div>
              </div>

              {error && (
                <div
                  style={{
                    padding: "10px 14px",
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    borderRadius: "8px",
                    color: "#b91c1c",
                    fontSize: "0.85rem",
                    marginBottom: "16px",
                  }}
                >
                  ⚠️ {error}
                </div>
              )}

              {/* Form Fields */}
              <div style={{ display: "grid", gap: "14px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                    📍 Pickup Location (Farm / Collection Gate)
                  </label>
                  <input
                    type="text"
                    id="input-logistics-pickup"
                    className="field-input"
                    value={pickupLocation}
                    onChange={(e) => setPickupLocation(e.target.value)}
                    required
                    placeholder="e.g. Village Farm Gate 1, Khandwa"
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                    🏢 Drop-off Location (Warehouse / Mandi Hub)
                  </label>
                  <input
                    type="text"
                    id="input-logistics-dropoff"
                    className="field-input"
                    value={deliveryLocation}
                    onChange={(e) => setDeliveryLocation(e.target.value)}
                    required
                    placeholder="e.g. Bulk Buyer Hub, Sector 4, Indore"
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      📅 Requested Date
                    </label>
                    <input
                      type="date"
                      id="input-logistics-date"
                      className="field-input"
                      value={requestedDate}
                      min={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setRequestedDate(e.target.value)}
                      required
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                      ⏰ Requested Time Slot
                    </label>
                    <select
                      id="select-logistics-slot"
                      className="field-input"
                      value={requestedTimeSlot}
                      onChange={(e) => setRequestedTimeSlot(e.target.value)}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    >
                      {TIME_SLOTS.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Distance & Fare Estimation */}
                <div
                  style={{
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    borderRadius: "10px",
                    padding: "12px 14px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <div>
                    <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 600, color: "#166534", marginBottom: "2px" }}>
                      Est. Distance (km)
                    </label>
                    <input
                      type="number"
                      id="input-logistics-distance"
                      min="1"
                      max="1000"
                      value={distanceKm}
                      onChange={(e) => setDistanceKm(e.target.value)}
                      style={{
                        width: "80px",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        border: "1px solid #86efac",
                        fontWeight: 700,
                        fontSize: "0.9rem",
                      }}
                    />
                  </div>

                  <div style={{ textAlign: "right" }}>
                    <span style={{ fontSize: "0.78rem", color: "#166534", display: "block" }}>
                      Platform Standard Fare
                    </span>
                    <strong style={{ fontSize: "1.2rem", color: "#15803d" }}>
                      ₹{calculatedFare}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: "flex", gap: "10px", marginTop: "20px" }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={onClose}
                  disabled={loading}
                  style={{ flex: 1, padding: "10px", fontWeight: 600 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-confirm-logistics-booking"
                  className="btn btn-primary"
                  disabled={loading}
                  style={{
                    flex: 2,
                    padding: "10px",
                    fontWeight: 700,
                    background: "linear-gradient(135deg, #16a34a, #15803d)",
                  }}
                >
                  {loading ? "Requesting Logistics..." : "🚚 Confirm Logistics Booking"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
