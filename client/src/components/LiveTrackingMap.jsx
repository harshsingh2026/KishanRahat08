/**
 * LiveTrackingMap — Buyer/Farmer-side order tracking map with live GPS polling.
 *
 * Polls GET /api/tracking/:orderId every POLL_INTERVAL_MS to fetch the driver's
 * latest GPS position (from the NavigationTrip stored in MongoDB).
 *
 * Security guarantees (enforced server-side):
 *  - Only the buyer or seller of the order can view its tracking.
 *  - Logistics users see all trips.
 *  - A 403 from the server means unauthorized — polling stops and an error is shown.
 *  - One customer cannot see another customer's location (orderId-scoped endpoint).
 *
 * Requirements:
 *  - Never renders fake/hardcoded coordinates.
 *  - Clearly shows when live location is unavailable.
 *  - Polling is paused when the tab is hidden (Page Visibility API).
 *  - Polling stops on unmount.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon   from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

import { getToken } from "../api/auth.js";
import { DEFAULT_TILE_URL, DEFAULT_ATTRIBUTION, isValidCoordinate } from "../utils/mapUtils.js";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Polling interval for live driver location. */
const POLL_INTERVAL_MS = 15000; // 15 seconds

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

const VEHICLE_ICON = L.divIcon({
  className: "custom-map-icon",
  html: `<div style="
    width: 32px; height: 32px;
    background: #2563eb; border: 3px solid #fff;
    border-radius: 50%; box-shadow: 0 2px 10px rgba(0,0,0,0.4);
    display: flex; align-items: center; justify-content: center;
    font-size: 15px; animation: tracking-pulse 2s infinite;
  ">🚚</div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
  popupAnchor: [0, -16],
});

const PICKUP_ICON = L.divIcon({
  className: "custom-map-icon",
  html: `<div style="
    width: 26px; height: 26px;
    background: #16a34a; border: 3px solid #fff;
    border-radius: 50%; box-shadow: 0 2px 8px rgba(0,0,0,0.35);
    display: flex; align-items: center; justify-content: center;
    font-size: 12px;
  ">🏠</div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  popupAnchor: [0, -13],
});

const DROPOFF_ICON = L.divIcon({
  className: "custom-map-icon",
  html: `<div style="
    width: 26px; height: 26px;
    background: #dc2626; border: 3px solid #fff;
    border-radius: 50%; box-shadow: 0 2px 8px rgba(0,0,0,0.35);
    display: flex; align-items: center; justify-content: center;
    font-size: 12px;
  ">🏁</div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  popupAnchor: [0, -13],
});

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Smoothly pan the map to a new centre. */
function PanTo({ position }) {
  const map = useMap();
  useEffect(() => {
    if (position && isValidCoordinate(position)) {
      map.panTo(position, { animate: true, duration: 0.8 });
    }
  }, [map, position]);
  return null;
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

/**
 * @param {object} props
 * @param {string}              props.orderId         MongoDB _id or order number to track
 * @param {[number,number]|null} [props.pickupCoordinates]    Farm pickup coordinates [lat, lng]
 * @param {[number,number]|null} [props.dropoffCoordinates]   Buyer's address coordinates [lat, lng]
 * @param {string}              [props.dropoffAddress] Delivery address text
 * @param {string}              [props.height]        CSS height for the map container
 * @param {string}              [props.tileUrl]
 * @param {string}              [props.attribution]
 */
export default function LiveTrackingMap({
  orderId,
  pickupCoordinates,
  dropoffCoordinates,
  dropoffAddress = "Delivery Location",
  height = "380px",
  tileUrl = DEFAULT_TILE_URL,
  attribution = DEFAULT_ATTRIBUTION,
}) {
const [trackingState, setTrackingState] = useState({
    status: "idle",       // 'idle' | 'loading' | 'live' | 'no_gps' | 'error' | 'forbidden'
    vehicleCoords: null,  // [lat, lng] — from NavigationTrip.currentLocation
    pickupCoords: null,   // [lat, lng] — from tracking payload
    dropoffCoords: null,  // [lat, lng] — from tracking payload
    locationText: null,   // human-readable location string from server
    driverName: "",
    vehicleNumber: "",
    eta: "",

    error: null,
  });

  const pollTimerRef   = useRef(null);
  const isMountedRef   = useRef(true);
  const isPollingRef   = useRef(false);

  // Stop all polling on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, []);

  const fetchLocation = useCallback(async () => {
    if (!orderId || !isMountedRef.current) return;

    const token = getToken();
    if (!token) {
      if (isMountedRef.current) {
        setTrackingState((p) => ({ ...p, status: "error", error: "Not authenticated." }));
      }
      return;
    }

    try {
      const res = await fetch(`/api/tracking/${encodeURIComponent(orderId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!isMountedRef.current) return;

      if (res.status === 401 || res.status === 403) {
        // Unauthorized — stop polling, show error
        isPollingRef.current = false;
        setTrackingState((p) => ({
          ...p,
          status: "forbidden",
          error: "You are not authorized to view this delivery's location.",
        }));
        return;
      }

      if (res.status === 503) {
        // DB unavailable — keep polling, show degraded state
        setTrackingState((p) => ({
          ...p,
          status: "no_gps",
          error: "Tracking service temporarily unavailable. Will retry…",
        }));
        scheduleNextPoll();
        return;
      }

      if (!res.ok) {
        setTrackingState((p) => ({
          ...p,
          status: "no_gps",
          error: `Server error (HTTP ${res.status}). Will retry…`,
        }));
        scheduleNextPoll();
        return;
      }

      const data = await res.json();
      const tracking = data?.tracking;

      if (!tracking) {
        setTrackingState((p) => ({
          ...p,
          status: "no_gps",
          error: "No tracking data available for this order yet.",
        }));
        scheduleNextPoll();
        return;
      }

      // Coordinates come directly from the tracking payload (Leaflet [lat, lng]).
      // The server derives them from the real NavigationTrip currentLocation,
      // pickup/dropoff coords — no secondary driver-only navigation fetch needed.
      const vehicleCoords =
        Array.isArray(tracking.currentCoordinates) && isValidCoordinate(tracking.currentCoordinates)
          ? [tracking.currentCoordinates[0], tracking.currentCoordinates[1]]
          : null;
      const pickupCoords =
        Array.isArray(tracking.pickupCoordinates) && isValidCoordinate(tracking.pickupCoordinates)
          ? [tracking.pickupCoordinates[0], tracking.pickupCoordinates[1]]
          : (isValidCoordinate(pickupCoordinates) ? pickupCoordinates : null);
      const dropoffCoords =
        Array.isArray(tracking.dropoffCoordinates) && isValidCoordinate(tracking.dropoffCoordinates)
          ? [tracking.dropoffCoordinates[0], tracking.dropoffCoordinates[1]]
          : (isValidCoordinate(dropoffCoordinates) ? dropoffCoordinates : null);

      if (!isMountedRef.current) return;

      setTrackingState({
        status: vehicleCoords ? "live" : "no_gps",
        vehicleCoords,
        pickupCoords,
        dropoffCoords,
        locationText: tracking.currentLocation || null,
        driverName: tracking.driverName || "",
        vehicleNumber: tracking.vehicleNumber || "",
        eta: tracking.eta || "",
        error: vehicleCoords
          ? null
          : "GPS coordinates not yet available. Driver may not have started live tracking.",
      });

      scheduleNextPoll();
    } catch (err) {
      if (!isMountedRef.current) return;
      setTrackingState((p) => ({
        ...p,
        status: "no_gps",
        error: "Network error fetching location. Will retry…",
      }));
      scheduleNextPoll();
    }
  }, [orderId, pickupCoordinates, dropoffCoordinates]); // eslint-disable-line react-hooks/exhaustive-deps

  function scheduleNextPoll() {
    if (!isMountedRef.current || !isPollingRef.current) return;
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    pollTimerRef.current = setTimeout(() => {
      if (isMountedRef.current && isPollingRef.current) {
        fetchLocation();
      }
    }, POLL_INTERVAL_MS);
  }

  // Start polling when orderId is available
  useEffect(() => {
    if (!orderId) return;
    isPollingRef.current = true;
    setTrackingState({
      status: "loading",
      vehicleCoords: null,
      pickupCoords: null,
      dropoffCoords: null,
      locationText: null,
      driverName: "",
      vehicleNumber: "",
      eta: "",
      error: null,
    });
    fetchLocation();

    // Pause polling when tab is hidden (Page Visibility API)
    function onVisibilityChange() {
      if (document.hidden) {
        if (pollTimerRef.current) {
          clearTimeout(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      } else {
        // Tab became visible again — fetch immediately
        if (isPollingRef.current && isMountedRef.current) {
          fetchLocation();
        }
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      isPollingRef.current = false;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [orderId, fetchLocation]);

  const { status, vehicleCoords, pickupCoords, dropoffCoords, locationText, driverName, vehicleNumber, eta, error } = trackingState;

  const validPickup = isValidCoordinate(pickupCoords) ? pickupCoords : null;
  const validDropoff = isValidCoordinate(dropoffCoords) ? dropoffCoords : null;
  const initialCenter = vehicleCoords ?? validPickup ?? validDropoff ?? [20.5937, 78.9629]; // India fallback

  return (
    <div className="live-tracking-root">
      {/* Status banner */}
      <TrackingStatusBanner status={status} error={error} driverName={driverName} vehicleNumber={vehicleNumber} eta={eta} locationText={locationText} />

      {/* Map — always rendered; shows vehicle marker only when we have real coords */}
      <div
        style={{
          height,
          width: "100%",
          borderRadius: "12px",
          overflow: "hidden",
          border: "1px solid #e2e8f0",
          boxShadow: "0 2px 8px rgba(0,0,0,0.07)",
          marginTop: "10px",
          position: "relative",
        }}
      >
        <MapContainer
          center={initialCenter}
          zoom={vehicleCoords ? 13 : 5}
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom={false}
        >
          <TileLayer attribution={attribution} url={tileUrl} maxZoom={19} />

          {/* Pan smoothly to vehicle position as it updates */}
          {vehicleCoords && <PanTo position={vehicleCoords} />}

          {/* Live vehicle marker */}
          {vehicleCoords && (
            <Marker position={vehicleCoords} icon={VEHICLE_ICON}>
              <Popup>
                <div style={{ fontSize: "12px", minWidth: "160px" }}>
                  <strong style={{ color: "#2563eb" }}>🚚 Live Vehicle Position</strong>
                  {driverName && <div style={{ marginTop: "4px" }}>Driver: {driverName}</div>}
                  {vehicleNumber && <div style={{ marginTop: "2px" }}>Vehicle: {vehicleNumber}</div>}
                  <div style={{ marginTop: "2px", color: "#64748b", fontSize: "10px" }}>
                    [{vehicleCoords[0].toFixed(5)}, {vehicleCoords[1].toFixed(5)}]
                  </div>
                  {eta && <div style={{ marginTop: "4px", color: "#16a34a", fontWeight: "600" }}>ETA: {eta}</div>}
                </div>
              </Popup>
            </Marker>
          )}

          {/* Farm pickup marker */}
          {validPickup && (
            <Marker position={validPickup} icon={PICKUP_ICON}>
              <Popup>
                <div style={{ fontSize: "12px" }}>
                  <strong style={{ color: "#16a34a" }}>🏠 Farm Pickup Location</strong>
                  <div style={{ marginTop: "4px" }}>Farm pickup point</div>
                </div>
              </Popup>
            </Marker>
          )}

          {/* Delivery destination marker */}
          {validDropoff && (
            <Marker position={validDropoff} icon={DROPOFF_ICON}>
              <Popup>
                <div style={{ fontSize: "12px" }}>
                  <strong style={{ color: "#dc2626" }}>🏁 Your Delivery Location</strong>
                  <div style={{ marginTop: "4px" }}>{dropoffAddress}</div>
                </div>
              </Popup>
            </Marker>
          )}
        </MapContainer>

        {/* Loading overlay */}
        {status === "loading" && (
          <div style={{
            position: "absolute", top: "10px", left: "50%", transform: "translateX(-50%)",
            zIndex: 1000, background: "rgba(255,255,255,0.93)", border: "1px solid #bae6fd",
            borderRadius: "20px", padding: "6px 14px", fontSize: "12px", color: "#0369a1",
            fontWeight: "600", display: "flex", alignItems: "center", gap: "6px",
            boxShadow: "0 2px 8px rgba(0,0,0,0.12)", pointerEvents: "none",
          }}>
            ⏳ Loading live tracking…
          </div>
        )}

        {/* No GPS overlay — shown over map when we have no coordinates */}
        {status === "no_gps" && !vehicleCoords && (
          <div style={{
            position: "absolute", inset: 0, zIndex: 999,
            background: "rgba(248,250,252,0.88)",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
            gap: "8px", textAlign: "center", padding: "24px",
          }}>
            <div style={{ fontSize: "32px" }}>📍</div>
            <div style={{ fontWeight: "700", fontSize: "15px", color: "#334155" }}>
              Live Location Not Available
            </div>
            <div style={{ fontSize: "12px", color: "#64748b", maxWidth: "320px" }}>
              {error || "The driver has not started GPS tracking yet. This page will automatically refresh."}
            </div>
            <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "4px" }}>
              Auto-refreshing every 15 seconds…
            </div>
          </div>
        )}
      </div>

      {/* Pulse animation */}
      <style>{`
        @keyframes tracking-pulse {
          0%   { box-shadow: 0 0 0 0   rgba(37,99,235,0.6); }
          70%  { box-shadow: 0 0 0 8px rgba(37,99,235,0);   }
          100% { box-shadow: 0 0 0 0   rgba(37,99,235,0);   }
        }
      `}</style>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Status banner sub-component
// ---------------------------------------------------------------------------

function TrackingStatusBanner({ status, error, driverName, vehicleNumber, eta, locationText }) {
  if (status === "forbidden") {
    return (
      <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "10px", padding: "12px 14px", display: "flex", gap: "10px", alignItems: "flex-start" }}>
        <span style={{ fontSize: "18px" }}>🔒</span>
        <div>
          <div style={{ fontWeight: "700", color: "#991b1b", fontSize: "13px" }}>Access Denied</div>
          <div style={{ fontSize: "12px", color: "#7f1d1d", marginTop: "2px" }}>{error}</div>
        </div>
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: "10px", padding: "12px 14px", fontSize: "13px", color: "#0369a1" }}>
        ⏳ Fetching live driver location…
      </div>
    );
  }

  if (status === "live") {
    return (
      <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "10px", padding: "12px 14px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span style={{ display: "inline-block", width: "8px", height: "8px", borderRadius: "50%", background: "#16a34a", animation: "tracking-pulse 2s infinite", flexShrink: 0 }} />
          <span style={{ fontWeight: "700", color: "#166534", fontSize: "13px" }}>Live Tracking Active</span>
          {eta && <span style={{ fontSize: "12px", color: "#15803d", background: "#dcfce7", padding: "2px 8px", borderRadius: "4px", fontWeight: "600" }}>ETA: {eta}</span>}
        </div>
        {(driverName || vehicleNumber) && (
          <div style={{ marginTop: "6px", fontSize: "12px", color: "#166534" }}>
            {driverName && <>Driver: <strong>{driverName}</strong></>}
            {driverName && vehicleNumber && " · "}
            {vehicleNumber && <>Vehicle: <strong>{vehicleNumber}</strong></>}
          </div>
        )}
        {locationText && (
          <div style={{ marginTop: "4px", fontSize: "11px", color: "#64748b" }}>📍 {locationText}</div>
        )}
        <div style={{ marginTop: "4px", fontSize: "11px", color: "#94a3b8" }}>Auto-refreshing every 15 s</div>
      </div>
    );
  }

  if (status === "no_gps" || status === "error") {
    return (
      <div style={{ background: "#fefce8", border: "1px solid #fde68a", borderRadius: "10px", padding: "12px 14px" }}>
        <div style={{ fontWeight: "700", color: "#92400e", fontSize: "13px" }}>📍 GPS Location Unavailable</div>
        <div style={{ fontSize: "12px", color: "#78350f", marginTop: "4px" }}>
          {error || "Driver location not yet available. This page refreshes automatically."}
        </div>
        {locationText && (
          <div style={{ marginTop: "6px", fontSize: "12px", color: "#92400e" }}>
            Last known location: {locationText}
          </div>
        )}
      </div>
    );
  }

  return null;
}
