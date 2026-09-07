/**
 * GpsTrackingPanel — Driver-side GPS tracking control panel.
 *
 * Rendered inside the active trip map view (LogisticsDashboard).
 * Gives the driver a single button to start/stop live GPS broadcasting.
 * Uses useGpsTracking() to manage the browser Geolocation watcher.
 *
 * Requirements met:
 *  - GPS only starts after explicit user action (button click).
 *  - Never sends fake coordinates.
 *  - Throttled at 15 s (enforced inside useGpsTracking).
 *  - Clearly shows: requesting / tracking / stopped / error states.
 *  - Shows last-sent timestamp and running send count.
 *  - Calls onVehicleMove([lat, lng]) so the parent can update the map marker.
 */

import { useGpsTracking } from "../hooks/useGpsTracking.js";

const STATUS_CONFIG = {
  idle: {
    dot: "#94a3b8",
    label: "GPS Inactive",
    sub: "Press 'Start Live GPS' to begin broadcasting your location.",
  },
  requesting: {
    dot: "#f59e0b",
    label: "Requesting GPS…",
    sub: "Waiting for browser permission and first location fix.",
  },
  tracking: {
    dot: "#16a34a",
    label: "Live GPS Active",
    sub: "Your location is being sent to the server every ~15 seconds.",
  },
  stopped: {
    dot: "#64748b",
    label: "GPS Stopped",
    sub: "Tracking paused. Press 'Start Live GPS' to resume.",
  },
  error: {
    dot: "#dc2626",
    label: "GPS Error",
    sub: null, // error text shown from gpsState.error
  },
};

/**
 * @param {object} props
 * @param {string|null}  props.navigationId   Active NavigationTrip navigationId (null = no trip started)
 * @param {function}     props.onVehicleMove  Callback([lat, lng]) each time the map marker should move
 */
export default function GpsTrackingPanel({ navigationId, onVehicleMove }) {
  const { gpsState, startTracking, stopTracking } = useGpsTracking({
    navigationId,
    onLocationUpdate: onVehicleMove,
  });

  const { status, position, error, sendCount, lastSentAt } = gpsState;
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.idle;
  const isTracking = status === "tracking" || status === "requesting";

  const formattedLastSent = lastSentAt
    ? new Date(lastSentAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : null;

  return (
    <div
      style={{
        background: "#f8fafc",
        border: "1px solid #e2e8f0",
        borderRadius: "10px",
        padding: "14px 16px",
        marginTop: "12px",
      }}
    >
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {/* Status dot */}
          <span
            style={{
              display: "inline-block",
              width: "10px",
              height: "10px",
              borderRadius: "50%",
              background: cfg.dot,
              boxShadow: status === "tracking" ? `0 0 0 3px ${cfg.dot}33` : "none",
              flexShrink: 0,
              // Pulsing animation when tracking
              animation: status === "tracking" ? "gps-pulse 2s infinite" : "none",
            }}
          />
          <div>
            <div style={{ fontSize: "13px", fontWeight: "700", color: "#1e293b" }}>{cfg.label}</div>
            {status !== "error" && (
              <div style={{ fontSize: "11px", color: "#64748b", marginTop: "1px" }}>{cfg.sub}</div>
            )}
            {status === "error" && error && (
              <div style={{ fontSize: "11px", color: "#dc2626", marginTop: "1px" }}>{error}</div>
            )}
          </div>
        </div>

        {/* Start / Stop button */}
        <div style={{ display: "flex", gap: "8px" }}>
          {!isTracking ? (
            <button
              type="button"
              id="btn-start-gps"
              onClick={startTracking}
              disabled={status === "requesting"}
              style={{
                padding: "7px 16px",
                fontSize: "13px",
                fontWeight: "700",
                background: "#16a34a",
                color: "#fff",
                border: "none",
                borderRadius: "8px",
                cursor: status === "requesting" ? "default" : "pointer",
                opacity: status === "requesting" ? 0.7 : 1,
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              📡 Start Live GPS
            </button>
          ) : (
            <button
              type="button"
              id="btn-stop-gps"
              onClick={stopTracking}
              style={{
                padding: "7px 16px",
                fontSize: "13px",
                fontWeight: "700",
                background: "#dc2626",
                color: "#fff",
                border: "none",
                borderRadius: "8px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              ⏹ Stop GPS
            </button>
          )}
        </div>
      </div>

      {/* Live position + send stats */}
      {position && (
        <div
          style={{
            marginTop: "10px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: "8px",
          }}
        >
          <Stat label="Latitude"  value={position.latitude.toFixed(6)}  />
          <Stat label="Longitude" value={position.longitude.toFixed(6)} />
          <Stat label="Accuracy"  value={`±${Math.round(position.accuracy)} m`} />
          <Stat label="Updates sent" value={String(sendCount)} />
          {formattedLastSent && (
            <Stat label="Last sent" value={formattedLastSent} />
          )}
        </div>
      )}

      {/* Pulse animation keyframes injected inline once */}
      <style>{`
        @keyframes gps-pulse {
          0%   { box-shadow: 0 0 0 0   rgba(22,163,74,0.5); }
          70%  { box-shadow: 0 0 0 7px rgba(22,163,74,0);   }
          100% { box-shadow: 0 0 0 0   rgba(22,163,74,0);   }
        }
      `}</style>

      {/* Warning when no navigationId */}
      {!navigationId && (
        <div style={{ marginTop: "10px", fontSize: "12px", color: "#92400e", background: "#fefce8", border: "1px solid #fde68a", borderRadius: "6px", padding: "6px 10px" }}>
          ⚠️ No active navigation trip. GPS updates will not be sent to the server until a trip is started.
        </div>
      )}
    </div>
  );
}

/** Small stat cell. */
function Stat({ label, value }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #f1f5f9", borderRadius: "6px", padding: "6px 10px" }}>
      <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "2px" }}>
        {label}
      </div>
      <div style={{ fontSize: "13px", fontWeight: "700", color: "#1e293b", fontVariantNumeric: "tabular-nums" }}>
        {value}
      </div>
    </div>
  );
}
