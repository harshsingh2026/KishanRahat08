import { useState, useEffect, useCallback } from "react";
import { getToken } from "../api/auth.js";

function formatDuration(minutes) {
  if (minutes === null || minutes === undefined) return "—";
  const absMins = Math.abs(minutes);
  const hrs = Math.floor(absMins / 60);
  const mins = absMins % 60;
  const str = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  return minutes < 0 ? `-${str}` : str;
}

export default function PerishableTransitClock() {
  const [clocks, setClocks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);

  // Form State
  const [productName, setProductName] = useState("Fresh Organic Milk");
  const [shipmentId, setShipmentId] = useState(`SH-${Math.floor(1000 + Math.random() * 9000)}`);
  const [maxHours, setMaxHours] = useState("6");
  const [route, setRoute] = useState("Village Dairy Farm -> City APMC Hub");
  const [vehicleNum, setVehicleNum] = useState("MH12-MK-900");

  const [formErr, setFormErr] = useState("");
  const [formMsg, setFormMsg] = useState("");

  const loadClocks = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch("/api/transit-clock", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.clocks) {
        setClocks(data.clocks);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClocks();
  }, [loadClocks]);

  // Live timer tick every 10 seconds to update live elapsed calculation
  useEffect(() => {
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  // Update default threshold based on typed product name
  useEffect(() => {
    const p = productName.toLowerCase();
    if (["milk", "spinach", "palak", "fish", "paneer", "strawberry", "berries", "leafy"].some((k) => p.includes(k))) {
      setMaxHours("6");
    } else if (["potato", "onion", "garlic", "wheat", "rice", "pulses", "grains"].some((k) => p.includes(k))) {
      setMaxHours("72");
    } else {
      setMaxHours("24");
    }
  }, [productName]);

  async function handleStartClock(e) {
    e.preventDefault();
    setFormErr(""); setFormMsg("");

    if (!productName.trim() || !shipmentId.trim() || !Number(maxHours) || Number(maxHours) <= 0) {
      setFormErr("Please provide a valid product name, shipment ID, and positive threshold hours.");
      return;
    }

    const token = getToken();
    try {
      const res = await fetch("/api/transit-clock/start", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          shipmentId: shipmentId.trim(),
          productName: productName.trim(),
          maxTransitHours: Number(maxHours),
          route: route.trim(),
          vehicleNumber: vehicleNum.trim(),
          pickedUpAt: new Date().toISOString(),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setFormMsg(data.message);
        setShipmentId(`SH-${Math.floor(1000 + Math.random() * 9000)}`);
        loadClocks();
      } else {
        setFormErr(data.message || "Failed to start transit clock.");
      }
    } catch {
      setFormErr("Network error starting transit clock.");
    }
  }

  async function handleCompleteDelivery(sId) {
    setFormErr(""); setFormMsg("");
    const token = getToken();
    try {
      const res = await fetch(`/api/transit-clock/${sId}/deliver`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ deliveredAt: new Date().toISOString() }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setFormMsg(data.message);
        loadClocks();
      } else {
        setFormErr(data.message || "Failed to complete delivery.");
      }
    } catch {
      setFormErr("Network error completing delivery.");
    }
  }

  return (
    <div className="ptc-box" id="perishable-transit-clock">
      <div className="ptc-header">
        <span style={{ fontSize: 24 }}>??</span>
        <h3>Perishable Produce Transit Clock &amp; Spoilage Risk Warning</h3>
      </div>

      <p className="dash-note" style={{ marginBottom: 14 }}>
        Track real-time transit duration for perishable agricultural produce. Automated multi-tier alerts: <strong>SAFE</strong> (&lt;70%), <strong>WARNING</strong> (70&ndash;90%), <strong>CRITICAL</strong> (90&ndash;100%), and <strong>EXCEEDED</strong> (&gt;100%).
      </p>

      {/* Form to Start Transit Clock */}
      <form onSubmit={handleStartClock} className="gb-create-box">
        <h4 style={{ fontSize: 15, fontWeight: 800, color: "#ea580c", margin: "0 0 12px 0" }}>
          ?? Start Transit Clock on Perishable Shipment
        </h4>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 12 }}>
          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Produce / Product Name</span>
            <input
              id="ptc-product-name"
              type="text"
              className="field-input"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="e.g. Fresh Milk, Tomatoes, Spinach"
              required
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Shipment Tracking #</span>
            <input
              id="ptc-shipment-id"
              type="text"
              className="field-input"
              value={shipmentId}
              onChange={(e) => setShipmentId(e.target.value)}
              required
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Configurable Max Transit (Hours)</span>
            <input
              id="ptc-max-hours"
              type="number"
              className="field-input"
              min="0.1"
              step="any"
              value={maxHours}
              onChange={(e) => setMaxHours(e.target.value)}
              required
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Vehicle #</span>
            <input
              id="ptc-vehicle-num"
              type="text"
              className="field-input"
              value={vehicleNum}
              onChange={(e) => setVehicleNum(e.target.value)}
            />
          </label>

          <label className="field" style={{ margin: 0, gridColumn: "1 / -1" }}>
            <span className="field-label">Transit Route</span>
            <input
              id="ptc-route"
              type="text"
              className="field-input"
              value={route}
              onChange={(e) => setRoute(e.target.value)}
            />
          </label>
        </div>

        {formErr && <div className="form-error" style={{ marginBottom: 10 }}>{formErr}</div>}
        {formMsg && <div className="form-ok" style={{ marginBottom: 10 }}>{formMsg}</div>}

        <button
          id="btn-start-transit-clock"
          type="submit"
          className="btn btn-primary"
          style={{ width: "100%", padding: "10px", fontWeight: 700 }}
        >
          ?? Start Perishable Transit Clock
        </button>
      </form>

      {/* Active & Delivered Clocks Feed */}
      <div style={{ marginTop: 20 }}>
        <h4 style={{ fontSize: 15, fontWeight: 800, color: "#1e293b", marginBottom: 8 }}>
          ?? Active &amp; Tracked Perishable Transit Clocks ({clocks.length})
        </h4>

        {loading && <p style={{ fontSize: 13, color: "#64748b" }}>Loading transit clocks...</p>}

        {!loading && clocks.length === 0 && (
          <p style={{ fontSize: 13, color: "#94a3b8" }}>No active perishable transit clocks. Start a clock above.</p>
        )}

        {clocks.map((c) => {
          const status = c.spoilageRiskStatus || "SAFE";
          const isDone = c.isDelivered;

          return (
            <div key={c.shipmentId || c.id} className={`ptc-card ${status}`} id={`clock-card-${c.shipmentId}`}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 16 }}>{c.productName}</strong> ({c.shipmentId}) &middot; <span style={{ color: "#64748b" }}>{c.vehicleNumber}</span>
                  <div style={{ fontSize: 12, color: "#475569", marginTop: 2 }}>
                    ?? Route: {c.route} &middot; Category: <strong>{c.perishabilityCategory}</strong>
                  </div>
                </div>
                <span className={`ptc-status-badge ${status}`}>
                  {status === "SAFE" && "?? "}
                  {status === "WARNING" && "?? "}
                  {status === "CRITICAL" && "?? "}
                  {status === "EXCEEDED" && "?? "}
                  {status}
                </span>
              </div>

              {/* Transit metrics */}
              <div className="ptc-timer-grid">
                <div className="ptc-timer-item">
                  <div style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase" }}>Time Elapsed</div>
                  <div className="ptc-timer-val">{formatDuration(c.elapsedMinutes)}</div>
                </div>
                <div className="ptc-timer-item">
                  <div style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase" }}>Max Threshold</div>
                  <div className="ptc-timer-val" style={{ color: "#ea580c" }}>{c.maxTransitHours}h ({c.thresholdMinutes}m)</div>
                </div>
                <div className="ptc-timer-item">
                  <div style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase" }}>
                    {isDone ? "Final Duration" : "Time Remaining"}
                  </div>
                  <div className="ptc-timer-val" style={{ color: c.remainingMinutes <= 0 ? "#dc2626" : "#16a34a" }}>
                    {isDone ? formatDuration(c.totalTransitMinutes) : formatDuration(c.remainingMinutes)}
                  </div>
                </div>
              </div>

              {/* Progress Bar */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, color: "#475569" }}>
                  <span>Threshold Consumed: {c.progressPercentage}%</span>
                  <span>{isDone ? "? DELIVERED" : `Pickup: ${new Date(c.pickedUpAt).toLocaleTimeString("en-IN")}`}</span>
                </div>
                <div className="ptc-progress-bg">
                  <div
                    className={`ptc-progress-fill ${status}`}
                    style={{ width: `${Math.min(100, c.progressPercentage)}%` }}
                  />
                </div>
              </div>

              {/* Warning Alert Note */}
              <div style={{ fontSize: 12, fontWeight: 700, marginTop: 8, color: status === "EXCEEDED" ? "#dc2626" : status === "CRITICAL" ? "#c2410c" : status === "WARNING" ? "#854d0e" : "#15803d" }}>
                ?? <strong>Status:</strong> {c.statusNote}
              </div>

              {/* Complete Delivery Action */}
              {!isDone && (
                <div style={{ marginTop: 10, textAlign: "right" }}>
                  <button
                    id={`btn-deliver-${c.shipmentId}`}
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleCompleteDelivery(c.shipmentId)}
                  >
                    ?? Complete Delivery &amp; Stop Clock
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
