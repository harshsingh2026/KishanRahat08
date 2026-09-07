/**
 * useGpsTracking — React hook for browser-based GPS tracking (driver side).
 *
 * Behaviour:
 *  - GPS permission is only requested after the driver explicitly calls startTracking().
 *  - Location updates are THROTTLED: sent to the backend at most once per
 *    GPS_SEND_INTERVAL_MS (default 15 s) regardless of how often the browser
 *    fires position callbacks.
 *  - A single watchPosition() watcher is registered; it is always cleaned up on
 *    unmount or when stopTracking() is called — no leaks.
 *  - Never uses fake coordinates. If the browser returns a position that fails
 *    validation it is silently dropped and the last good position is kept.
 *  - Handles: permission denied, GPS unavailable, timeout, and network failure.
 *
 * Usage:
 *   const { gpsState, startTracking, stopTracking } = useGpsTracking({
 *     navigationId,       // required: the active NavigationTrip ID
 *     onLocationUpdate,   // optional: callback(latLng) after a successful send
 *   });
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { getToken } from "../api/auth.js";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Minimum milliseconds between GPS updates sent to the backend. */
const GPS_SEND_INTERVAL_MS = 15000; // 15 seconds

/** Geolocation options passed to watchPosition. */
const GEO_OPTIONS = {
  enableHighAccuracy: true,
  timeout: 20000,        // 20 s before a position timeout error
  maximumAge: 10000,     // accept cached position up to 10 s old
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Validate that lat/lng values are real, finite, in-range, non-null-island.
 * @param {number} lat
 * @param {number} lng
 * @returns {boolean}
 */
function isValidLatLng(lat, lng) {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  // Reject [0,0] (null island / uninitialised device GPS)
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

/**
 * Map a GeolocationPositionError code to a user-friendly message.
 * @param {GeolocationPositionError} err
 * @returns {string}
 */
function geoErrorMessage(err) {
  switch (err?.code) {
    case 1: // PERMISSION_DENIED
      return "GPS permission denied. Please allow location access in your browser settings and try again.";
    case 2: // POSITION_UNAVAILABLE
      return "GPS signal unavailable. Ensure location services are enabled on your device.";
    case 3: // TIMEOUT
      return "GPS timed out waiting for a position fix. Check your GPS signal and try again.";
    default:
      return err?.message || "Unknown GPS error.";
  }
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * @typedef {Object} GpsState
 * @property {'idle'|'requesting'|'tracking'|'stopped'|'error'} status
 * @property {{ latitude: number, longitude: number, accuracy: number, timestamp: number }|null} position
 *   The last confirmed-valid device position (never fake).
 * @property {string|null} error   Human-readable error message, set on status='error'.
 * @property {number}      sendCount  Total GPS updates successfully sent to backend.
 * @property {number|null} lastSentAt Timestamp (ms) of last successful backend send.
 */

/**
 * @param {object} opts
 * @param {string|null}       opts.navigationId    Active NavigationTrip navigationId.
 * @param {function}          [opts.onLocationUpdate] Callback(latLng: [lat, lng]) after each send.
 * @returns {{ gpsState: GpsState, startTracking: function, stopTracking: function }}
 */
export function useGpsTracking({ navigationId, onLocationUpdate } = {}) {
  const [gpsState, setGpsState] = useState({
    status: "idle",
    position: null,
    error: null,
    sendCount: 0,
    lastSentAt: null,
  });

  const watchIdRef     = useRef(null);
  const lastSentRef    = useRef(0);   // timestamp of last successful send
  const sendCountRef   = useRef(0);
  const isMountedRef   = useRef(true);
  const isTrackingRef  = useRef(false);

  // Keep navigation ID in a ref so callbacks close over the latest value
  const navigationIdRef = useRef(navigationId);
  useEffect(() => { navigationIdRef.current = navigationId; }, [navigationId]);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  /**
   * Send a validated GPS point to the backend (throttled).
   * @param {GeolocationPosition} position
   */
  const handlePosition = useCallback(async (position) => {
    if (!isTrackingRef.current || !isMountedRef.current) return;

    const { latitude, longitude, accuracy } = position.coords;
    const timestamp = position.timestamp;

    // Reject invalid GPS reads
    if (!isValidLatLng(latitude, longitude)) return;

    // Update UI with latest valid position even if we're still throttling the send
    if (isMountedRef.current) {
      setGpsState((prev) => ({
        ...prev,
        status: "tracking",
        position: { latitude, longitude, accuracy, timestamp },
        error: null,
      }));
    }

    // Throttle: only send to backend if enough time has elapsed
    const now = Date.now();
    if (now - lastSentRef.current < GPS_SEND_INTERVAL_MS) return;

    const navId = navigationIdRef.current;
    if (!navId) return; // No active navigation trip — skip send

    const token = getToken();
    if (!token) return;

    try {
      const res = await fetch(`/api/navigation/${encodeURIComponent(navId)}/gps`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ latitude, longitude, accuracy }),
      });

      if (res.ok) {
        lastSentRef.current = now;
        sendCountRef.current += 1;
        const count = sendCountRef.current;
        if (isMountedRef.current) {
          setGpsState((prev) => ({
            ...prev,
            sendCount: count,
            lastSentAt: now,
          }));
        }
        if (typeof onLocationUpdate === "function") {
          onLocationUpdate([latitude, longitude]);
        }
      } else if (res.status === 403 || res.status === 404) {
        // Trip ended or unauthorized — stop tracking gracefully
        stopTracking();
      }
      // Non-fatal HTTP errors (500, etc.) — keep tracking, retry next interval
    } catch {
      // Network error — keep tracking, retry next interval
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onLocationUpdate]);

  /**
   * Handle a geolocation error from watchPosition.
   * @param {GeolocationPositionError} err
   */
  const handleError = useCallback((err) => {
    if (!isMountedRef.current) return;
    const message = geoErrorMessage(err);
    // Permission denied is terminal — stop; others may be transient
    const isTerminal = err?.code === 1;
    if (isTerminal) {
      isTrackingRef.current = false;
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    }
    setGpsState((prev) => ({
      ...prev,
      status: "error",
      error: message,
    }));
  }, []);

  /**
   * Start GPS tracking. Called only on explicit user action (button click).
   * Does nothing if already tracking.
   */
  const startTracking = useCallback(() => {
    if (isTrackingRef.current) return;

    if (!("geolocation" in navigator)) {
      setGpsState((prev) => ({
        ...prev,
        status: "error",
        error: "This browser does not support GPS/Geolocation. Please use a modern browser.",
      }));
      return;
    }

    setGpsState((prev) => ({
      ...prev,
      status: "requesting",
      error: null,
    }));

    isTrackingRef.current = true;
    lastSentRef.current = 0; // allow first update to send immediately

    const watchId = navigator.geolocation.watchPosition(
      handlePosition,
      handleError,
      GEO_OPTIONS
    );
    watchIdRef.current = watchId;
  }, [handlePosition, handleError]);

  /**
   * Stop GPS tracking and clear the watcher.
   */
  const stopTracking = useCallback(() => {
    isTrackingRef.current = false;
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (isMountedRef.current) {
      setGpsState((prev) => ({
        ...prev,
        status: "stopped",
        error: null,
      }));
    }
  }, []);

  return { gpsState, startTracking, stopTracking };
}
