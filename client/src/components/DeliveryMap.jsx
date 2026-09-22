/**
 * DeliveryMap — Leaflet + OpenStreetMap + OSRM Road Routing
 *
 * Displays a Leaflet map with:
 *  - Pickup marker (green 📍)
 *  - Drop-off marker (red 🏁)
 *  - Optional vehicle marker (blue 🚚)
 *  - Real road route Polyline drawn from OSRM geometry (never a straight line)
 *  - Route info panel: road distance, ETA, collapsible turn-by-turn steps
 *
 * Direct Leaflet DOM implementation:
 *  - Eliminates react-leaflet Context.Consumer incompatibilities
 *  - Completely native, reliable, zero render2 crashes
 *  - Automatically manages markers, route polyline, and bounds fitting
 */
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Fix Leaflet default icon asset URLs when bundled with Vite
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

import {
  isValidCoordinate,
  toLeafletCoordinates,
  DEFAULT_TILE_URL,
  DEFAULT_ATTRIBUTION,
  DEFAULT_OSRM_URL,
} from "../utils/mapUtils.js";

import {
  makeRouteCacheKey,
  getCachedRoute,
  setCachedRoute,
  fetchOsrmRoute,
  formatDistance,
  formatDuration,
} from "../utils/osrmUtils.js";

// ---------------------------------------------------------------------------
// Marker icons
// ---------------------------------------------------------------------------

const PICKUP_ICON = L.divIcon({
  className: "custom-map-icon pickup-marker",
  html: `<div style="
    width: 28px; height: 28px;
    background: #16a34a; border: 3px solid #ffffff;
    border-radius: 50%; box-shadow: 0 2px 8px rgba(0,0,0,0.35);
    display: flex; align-items: center; justify-content: center;
    font-size: 13px;
  ">📍</div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -14],
});

const DROPOFF_ICON = L.divIcon({
  className: "custom-map-icon dropoff-marker",
  html: `<div style="
    width: 28px; height: 28px;
    background: #dc2626; border: 3px solid #ffffff;
    border-radius: 50%; box-shadow: 0 2px 8px rgba(0,0,0,0.35);
    display: flex; align-items: center; justify-content: center;
    font-size: 13px;
  ">🏁</div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -14],
});

const VEHICLE_ICON = L.divIcon({
  className: "custom-map-icon vehicle-marker",
  html: `<div style="
    width: 30px; height: 30px;
    background: #2563eb; border: 3px solid #ffffff;
    border-radius: 50%; box-shadow: 0 2px 10px rgba(0,0,0,0.4);
    display: flex; align-items: center; justify-content: center;
    font-size: 14px;
  ">🚚</div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15],
  popupAnchor: [0, -15],
});

// ---------------------------------------------------------------------------
// Route info panel (rendered outside the Leaflet container)
// ---------------------------------------------------------------------------

function RouteInfoPanel({ routeState, onRetry }) {
  const { status, data, error } = routeState;

  if (status === "idle") return null;

  const panelBase = {
    marginTop: "12px",
    borderRadius: "10px",
    padding: "14px 16px",
    fontSize: "13px",
    lineHeight: "1.5",
  };

  // Loading
  if (status === "loading") {
    return (
      <div style={{ ...panelBase, background: "#f0f9ff", border: "1px solid #bae6fd", color: "#0369a1", display: "flex", alignItems: "center", gap: "8px" }}>
        <span style={{ fontSize: "16px" }}>⏳</span>
        <span>Calculating road route via OSRM…</span>
      </div>
    );
  }

  // Error
  if (status === "error") {
    return (
      <div style={{ ...panelBase, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
          <span style={{ fontSize: "16px", flexShrink: 0 }}>⚠️</span>
          <div style={{ flex: 1 }}>
            <strong style={{ display: "block", marginBottom: "4px" }}>Route Unavailable</strong>
            <span style={{ fontSize: "12px", color: "#7f1d1d" }}>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              style={{
                flexShrink: 0,
                padding: "4px 10px",
                fontSize: "12px",
                background: "#dc2626",
                color: "#fff",
                border: "none",
                borderRadius: "6px",
                cursor: "pointer",
              }}
            >
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  // Success
  if (status === "success" && data) {
    const { distanceKm, durationSec, steps } = data;
    return (
      <div style={{ marginTop: "12px" }}>
        {/* Summary row */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: "10px",
          marginBottom: "12px",
        }}>
          {/* Distance */}
          <div style={{
            background: "#eff6ff",
            border: "1px solid #bfdbfe",
            borderRadius: "8px",
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}>
            <span style={{ fontSize: "22px" }}>📏</span>
            <div>
              <div style={{ fontSize: "11px", color: "#1e40af", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                Road Distance
              </div>
              <div style={{ fontSize: "18px", fontWeight: "700", color: "#1d4ed8" }}>
                {formatDistance(distanceKm)}
              </div>
            </div>
          </div>

          {/* Duration / ETA */}
          <div style={{
            background: "#f0fdf4",
            border: "1px solid #bbf7d0",
            borderRadius: "8px",
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}>
            <span style={{ fontSize: "22px" }}>⏱️</span>
            <div>
              <div style={{ fontSize: "11px", color: "#166534", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                Estimated Duration
              </div>
              <div style={{ fontSize: "18px", fontWeight: "700", color: "#15803d" }}>
                {formatDuration(durationSec)}
              </div>
            </div>
          </div>

          {/* Route source */}
          <div style={{
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: "8px",
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}>
            <span style={{ fontSize: "22px" }}>🛣️</span>
            <div>
              <div style={{ fontSize: "11px", color: "#475569", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                Routing Engine
              </div>
              <div style={{ fontSize: "13px", fontWeight: "600", color: "#334155" }}>
                OSRM Driving
              </div>
            </div>
          </div>
        </div>

        {/* Collapsible turn-by-turn steps */}
        {steps && steps.length > 0 && (
          <details style={{
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: "8px",
            padding: "8px 12px",
            fontSize: "12px",
            color: "#334155",
          }}>
            <summary style={{ cursor: "pointer", fontWeight: "600", color: "#1d4ed8", userSelect: "none" }}>
              Turn-by-turn navigation steps ({steps.length} maneuvers)
            </summary>
            <ol style={{ margin: "8px 0 0", paddingLeft: "20px", lineHeight: "1.8" }}>
              {steps.map((step, idx) => {
                const instruction =
                  step.maneuver?.instruction ||
                  `${step.maneuver?.type || "Continue"} on ${step.name || "road"}`;
                const stepDist =
                  typeof step.distance === "number"
                    ? step.distance >= 1000
                      ? `${(step.distance / 1000).toFixed(1)} km`
                      : `${Math.round(step.distance)} m`
                    : "";
                return (
                  <li key={idx} style={{ marginBottom: "2px" }}>
                    <span>{instruction}</span>
                    {stepDist && (
                      <span style={{ color: "#64748b", marginLeft: "6px" }}>
                        ({stepDist})
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </details>
        )}
      </div>
    );
  }

  return null;
}

// ---------------------------------------------------------------------------
// Main DeliveryMap Component
// ---------------------------------------------------------------------------

/**
 * @param {object} props
 * @param {[number,number]|null} props.pickupCoordinates   Leaflet [lat, lng]
 * @param {[number,number]|null} props.dropoffCoordinates  Leaflet [lat, lng]
 * @param {[number,number]|null} [props.vehicleCoordinates] Leaflet [lat, lng]
 * @param {string} [props.pickupAddress]
 * @param {string} [props.dropoffAddress]
 * @param {string} [props.vehicleLabel]
 * @param {string} [props.tileUrl]    OSM tile URL (configurable)
 * @param {string} [props.attribution] OSM attribution text
 * @param {string} [props.osrmUrl]    OSRM base URL (configurable)
 * @param {string} [props.height]     CSS height of the map container
 */
export default function DeliveryMap({
  pickupCoordinates,
  dropoffCoordinates,
  vehicleCoordinates,
  pickupAddress = "Pickup Location",
  dropoffAddress = "Drop-off Location",
  vehicleLabel = "Delivery Vehicle",
  tileUrl = DEFAULT_TILE_URL,
  attribution = DEFAULT_ATTRIBUTION,
  osrmUrl = DEFAULT_OSRM_URL,
  height = "420px",
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersRef = useRef([]);
  const polylineRef = useRef(null);

  // Validate and normalize coordinates to Leaflet [lat, lng]
  const validPickup = useMemo(
    () => toLeafletCoordinates(pickupCoordinates),
    [pickupCoordinates]
  );
  const validDropoff = useMemo(
    () => toLeafletCoordinates(dropoffCoordinates),
    [dropoffCoordinates]
  );
  const validVehicle = useMemo(
    () => toLeafletCoordinates(vehicleCoordinates),
    [vehicleCoordinates]
  );

  // All valid marker points (used for initial bounds / fallback bounds)
  const markerPoints = useMemo(() => {
    const pts = [];
    if (validPickup) pts.push(validPickup);
    if (validDropoff) pts.push(validDropoff);
    if (validVehicle) pts.push(validVehicle);
    return pts;
  }, [validPickup, validDropoff, validVehicle]);

  // ---------------------------------------------------------------------------
  // OSRM route state
  // ---------------------------------------------------------------------------
  const [routeState, setRouteState] = useState({ status: "idle", data: null, error: null });
  const abortRef = useRef(null);

  // Stable cache key for the current pickup→dropoff pair
  const cacheKey = useMemo(() => {
    if (!validPickup || !validDropoff) return null;
    return makeRouteCacheKey(validPickup, validDropoff);
  }, [validPickup, validDropoff]);

  const fetchRoute = useMemo(() => {
    return async (pickup, dropoff, key) => {
      const cached = getCachedRoute(key);
      if (cached) {
        setRouteState({ status: "success", data: cached, error: null });
        return;
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setRouteState({ status: "loading", data: null, error: null });

      try {
        const result = await fetchOsrmRoute(pickup, dropoff, osrmUrl, controller.signal);
        setCachedRoute(key, result);
        setRouteState({ status: "success", data: result, error: null });
      } catch (err) {
        if (err.name === "AbortError") return;
        setRouteState({
          status: "error",
          data: null,
          error: err.message || "Unknown routing error",
        });
      } finally {
        abortRef.current = null;
      }
    };
  }, [osrmUrl]);

  useEffect(() => {
    if (!validPickup || !validDropoff || !cacheKey) {
      setRouteState({ status: "idle", data: null, error: null });
      return;
    }
    fetchRoute(validPickup, validDropoff, cacheKey);

    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [cacheKey, fetchRoute, validPickup, validDropoff]);

  const routePolyline =
    routeState.status === "success" ? routeState.data?.polyline ?? null : null;

  // ---------------------------------------------------------------------------
  // Initialize and update Leaflet Map
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!mapContainerRef.current || markerPoints.length === 0) return;

    const initialCenter = validPickup ?? validDropoff ?? markerPoints[0];

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: initialCenter,
        zoom: 6,
        scrollWheelZoom: true,
      });

      L.tileLayer(tileUrl, { attribution, maxZoom: 19 }).addTo(map);
      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;

    // Invalidate map size so newly rendered / transitioned containers load tiles properly
    setTimeout(() => {
      try {
        map.invalidateSize();
      } catch (_) {}
    }, 150);

    // Clear existing markers
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    // Pickup marker
    if (validPickup) {
      const m = L.marker(validPickup, { icon: PICKUP_ICON }).addTo(map);
      m.bindPopup(`
        <div style="font-size: 12px; min-width: 160px;">
          <strong style="color: #16a34a;">📍 Pickup Location</strong>
          <div style="margin-top: 4px;">${pickupAddress}</div>
          <div style="margin-top: 2px; color: #64748b; font-size: 10px;">
            [${validPickup[0].toFixed(5)}, ${validPickup[1].toFixed(5)}]
          </div>
        </div>
      `);
      markersRef.current.push(m);
    }

    // Drop-off marker
    if (validDropoff) {
      const m = L.marker(validDropoff, { icon: DROPOFF_ICON }).addTo(map);
      m.bindPopup(`
        <div style="font-size: 12px; min-width: 160px;">
          <strong style="color: #dc2626;">🏁 Delivery Location</strong>
          <div style="margin-top: 4px;">${dropoffAddress}</div>
          <div style="margin-top: 2px; color: #64748b; font-size: 10px;">
            [${validDropoff[0].toFixed(5)}, ${validDropoff[1].toFixed(5)}]
          </div>
        </div>
      `);
      markersRef.current.push(m);
    }

    // Vehicle marker
    if (validVehicle) {
      const m = L.marker(validVehicle, { icon: VEHICLE_ICON }).addTo(map);
      m.bindPopup(`
        <div style="font-size: 12px; min-width: 160px;">
          <strong style="color: #2563eb;">🚚 Vehicle Location</strong>
          <div style="margin-top: 4px;">${vehicleLabel}</div>
          <div style="margin-top: 2px; color: #64748b; font-size: 10px;">
            [${validVehicle[0].toFixed(5)}, ${validVehicle[1].toFixed(5)}]
          </div>
        </div>
      `);
      markersRef.current.push(m);
    }

    // Fit markers bounds if no route yet
    if (!routePolyline && markerPoints.length > 0) {
      if (markerPoints.length === 1) {
        map.setView(markerPoints[0], 13);
      } else {
        try {
          map.fitBounds(L.latLngBounds(markerPoints), { padding: [40, 40], maxZoom: 14 });
        } catch (_) {}
      }
    }
  }, [validPickup, validDropoff, validVehicle, markerPoints, pickupAddress, dropoffAddress, vehicleLabel, tileUrl, attribution, routePolyline]);

  // Update route polyline on map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (polylineRef.current) {
      polylineRef.current.remove();
      polylineRef.current = null;
    }

    if (routePolyline && routePolyline.length > 1) {
      polylineRef.current = L.polyline(routePolyline, {
        color: "#2563eb",
        weight: 5,
        opacity: 0.85,
        lineJoin: "round",
        lineCap: "round",
      }).addTo(map);

      try {
        map.fitBounds(L.latLngBounds(routePolyline), { padding: [40, 40], maxZoom: 14 });
      } catch (_) {}
    }
  }, [routePolyline]);

  // Cleanup map instance on unmount
  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // ---------------------------------------------------------------------------
  // No coordinates at all → clean fallback
  // ---------------------------------------------------------------------------
  if (markerPoints.length === 0) {
    return (
      <div
        className="delivery-map-fallback"
        style={{
          height,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#f8fafc",
          border: "1.5px dashed #cbd5e1",
          borderRadius: "12px",
          padding: "24px",
          textAlign: "center",
          color: "#64748b",
        }}
      >
        <div style={{ fontSize: "40px", marginBottom: "10px" }}>🗺️</div>
        <h4 style={{ margin: "0 0 6px", color: "#334155", fontSize: "16px" }}>
          Location unavailable for this shipment
        </h4>
        <p style={{ margin: 0, fontSize: "13px", maxWidth: "420px", lineHeight: "1.5" }}>
          GPS coordinates have not been recorded for this delivery yet.
        </p>
        <div style={{ marginTop: "14px", fontSize: "12px", textAlign: "left", width: "100%", maxWidth: "380px" }}>
          <div>📍 <strong>Pickup:</strong> {pickupAddress || "Not specified"}</div>
          <div style={{ marginTop: "6px" }}>🏁 <strong>Drop-off:</strong> {dropoffAddress || "Not specified"}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="delivery-map-root">
      {/* Leaflet map container */}
      <div
        className="delivery-map-wrapper"
        style={{
          height,
          width: "100%",
          borderRadius: "12px",
          overflow: "hidden",
          border: "1px solid #e2e8f0",
          boxShadow: "0 2px 8px rgba(0,0,0,0.07)",
          position: "relative",
        }}
      >
        <div
          ref={mapContainerRef}
          className="leaflet-container"
          style={{ height: "100%", width: "100%" }}
        />

        {/* Loading overlay on top of map */}
        {routeState.status === "loading" && (
          <div
            style={{
              position: "absolute",
              top: "10px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 1000,
              background: "rgba(255,255,255,0.93)",
              border: "1px solid #bae6fd",
              borderRadius: "20px",
              padding: "6px 14px",
              fontSize: "12px",
              color: "#0369a1",
              fontWeight: "600",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
              pointerEvents: "none",
            }}
          >
            <span>⏳</span> Calculating road route…
          </div>
        )}
      </div>

      {/* Route info panel (distance, ETA, steps) — rendered outside the map */}
      <RouteInfoPanel
        routeState={routeState}
        onRetry={
          cacheKey
            ? () => {
                fetchRoute(validPickup, validDropoff, cacheKey);
              }
            : null
        }
      />
    </div>
  );
}
