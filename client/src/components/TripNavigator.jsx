import { useEffect, useRef, useState, useCallback } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Polyline,
  Popup,
  CircleMarker,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  startNavigation,
  fetchTrip,
  updateGps,
  generatePickupOtp,
  verifyPickupOtp,
  generateDropoffOtp,
  verifyDropoffOtp,
  completeTrip,
  setPhase,
} from "../api/navigation.js";
import { useAuth } from "../context/AuthContext.jsx";

const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";

const DEFAULT_PICKUP = [28.6139, 77.209];
const DEFAULT_DROPOFF = [28.5355, 77.391];

const GREEN_ICON = L.divIcon({
  className: "",
  html: '<div style="width:22px;height:22px;background:#16a34a;border:3px solid #fff;border-radius:50%;box-shadow:0 0 0 2px #16a34a;"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

const RED_ICON = L.divIcon({
  className: "",
  html: '<div style="width:22px;height:22px;background:#dc2626;border:3px solid #fff;border-radius:50%;box-shadow:0 0 0 2px #dc2626;"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

const BLUE_ICON = L.divIcon({
  className: "",
  html: '<div style="width:18px;height:18px;background:#2563eb;border:3px solid #fff;border-radius:50%;box-shadow:0 0 0 2px #2563eb;"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function FitBounds({ coords }) {
  const map = useMap();
  useEffect(() => {
    if (coords && coords.length >= 2) {
      map.fitBounds(coords, { padding: [40, 40] });
    } else if (coords && coords.length === 1) {
      map.setView(coords[0], 15);
    }
  }, [map, coords]);
  return null;
}

function formatDistance(km) {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

function formatDuration(sec) {
  if (!sec || sec < 0) return "—";
  if (sec < 60) return `${Math.round(sec)} sec`;
  const mins = Math.round(sec / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function parseManeuverText(maneuver, steps) {
  if (!maneuver || !maneuver.type) return "";
  const modifier = maneuver.modifier ? `${maneuver.modifier} ` : "";
  let instruction = "";
  switch (maneuver.type) {
    case "depart": instruction = "Head "; break;
    case "arrive": instruction = "You have arrived at "; break;
    case "turn": instruction = `Turn ${modifier}`; break;
    case "new name": instruction = "Continue onto "; break;
    case "merge": instruction = `Merge ${modifier}`; break;
    case "on ramp": instruction = `Take the ramp ${modifier}`; break;
    case "off ramp": instruction = `Take the exit ${modifier}`; break;
    case "fork": instruction = `Keep ${modifier} at the fork`; break;
    case "end of road": instruction = `Turn ${modifier} at the end of the road`; break;
    case "roundabout": instruction = `Enter the roundabout and take exit`; break;
    case "exit roundabout": instruction = "Exit the roundabout"; break;
    case "continue": instruction = "Continue"; break;
    case "roundabout turn": instruction = `At the roundabout turn ${modifier}`; break;
    case "uturn": instruction = `Make a U-turn ${modifier}`; break;
    case "notification": instruction = ""; break;
    default: instruction = modifier ? `Continue ${modifier}` : "Continue";
  }
  const roadName = maneuver.name || maneuver.ref || "";
  if ((maneuver.type === "depart" || maneuver.type === "continue" || maneuver.type === "new name" || maneuver.type === "merge") && roadName) {
    instruction = `${instruction}${roadName}`;
  }
  return instruction;
}

export default function TripNavigator({ trip: initialTripData, startData, onDone }) {
  const { user } = useAuth();
  const [trip, setTrip] = useState(initialTripData);
  const [activeTripId, setActiveTripId] = useState(initialTripData ? initialTripData.navigationId : null);
  const [startForm, setStartForm] = useState({
    pickupAddress: startData?.pickupAddress || "Farm Gate, Sonipat, Haryana",
    dropoffAddress: startData?.dropoffAddress || "Azadpur APMC Mandi, Delhi",
    pickupCoordinates: startData?.pickupCoordinates || DEFAULT_PICKUP,
    dropoffCoordinates: startData?.dropoffCoordinates || DEFAULT_DROPOFF,
  });

  const [gpsState, setGpsState] = useState({
    status: "idle", // idle | requesting | granted | denied | unavailable
    position: null, // [lat, lng]
    error: null,
  });

  const [route, setRoute] = useState({
    geometry: null,
    distanceKm: 0,
    durationSec: 0,
    steps: [],
    currentStepIndex: 0,
    loading: false,
    error: null,
  });

  const [otpState, setOtpState] = useState({
    pickupOtpCode: null,
    pickupExpiry: null,
    pickupInput: "",
    pickupMessage: null,
    pickupError: null,
    pickupBusy: false,
    dropoffOtpCode: null,
    dropoffExpiry: null,
    dropoffInput: "",
    dropoffMessage: null,
    dropoffError: null,
    dropoffBusy: false,
  });

  const [globalError, setGlobalError] = useState(null);
  const [loading, setLoading] = useState(false);
  const watchIdRef = useRef(null);
  const tripRef = useRef(trip);
  tripRef.current = trip;

  const getStartCoords = useCallback(() => {
    if (!trip) return { pickup: trip.pickupCoordinates, dropoff: trip.dropoffCoordinates };
    return { pickup: trip.pickupCoordinates, dropoff: trip.dropoffCoordinates };
  }, [trip]);

  const startGpsWatch = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setGpsState((s) => ({ ...s, status: "unavailable", error: "Geolocation API is not supported by this browser." }));
      return;
    }
    setGpsState((s) => ({ ...s, status: "requesting", error: null }));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = [pos.coords.latitude, pos.coords.longitude];
        setGpsState((s) => ({
          ...s,
          status: "granted",
          position: coords,
          error: null,
        }));
      },
      (err) => {
        let msg = "Unable to access GPS location.";
        if (err.code === 1) msg = "GPS permission denied. Please allow location access and refresh.";
        else if (err.code === 2) msg = "GPS position unavailable. Try again.";
        else if (err.code === 3) msg = "GPS request timed out. Try again.";
        setGpsState((s) => ({ ...s, status: "denied", error: msg }));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const coords = [pos.coords.latitude, pos.coords.longitude];
        setGpsState((s) => ({ ...s, status: "granted", position: coords, error: null }));
        const id = tripRef.current?.navigationId;
        if (id) {
          try {
            updateGps(id, {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              speed: pos.coords.speed || 0,
              heading: pos.coords.heading || 0,
            });
          } catch {
            /* non-fatal */
          }
        }
      },
      (err) => {
        if (err.code === 1) setGpsState((s) => ({ ...s, status: "denied", error: "GPS permission denied." }));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  }, []);

  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  const fetchOsrmRoute = useCallback(async (origin, destination) => {
    if (!origin || !destination) return;
    setRoute((r) => ({ ...r, loading: true, error: null }));
    const url = `${OSRM_BASE}/${origin[1]},${origin[0]};${destination[1]},${destination[0]}?overview=full&geometries=geojson&steps=true&annotations=distance`;
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`OSRM routing failed with status ${res.status}`);
      }
      const data = await res.json();
      if (data.code !== "Ok" || !data.routes || data.routes.length === 0) {
        throw new Error("OSRM returned no route for these coordinates.");
      }
      const routeData = data.routes[0];
      const geometry = routeData.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
      const steps = routeData.legs.flatMap((leg) => leg.steps || []);

      setRoute((r) => ({
        ...r,
        geometry,
        distanceKm: routeData.distance / 1000,
        durationSec: routeData.duration,
        steps,
        currentStepIndex: 0,
        loading: false,
        error: null,
      }));
    } catch (err) {
      setRoute((r) => ({
        ...r,
        loading: false,
        error: err.message || "Failed to fetch route from OSRM.",
      }));
    }
  }, []);

  useEffect(() => {
    if (trip) {
      const target = trip.status === "pickup_verified" || trip.status === "navigating_to_dropoff" || trip.status === "at_dropoff"
        ? trip.dropoffCoordinates
        : trip.pickupCoordinates;
      const origin = gpsState.position || (trip.status === "pickup_verified" ? trip.dropoffCoordinates : trip.pickupCoordinates);
      if (origin && target) {
        fetchOsrmRoute(origin, target);
      }
    }
  }, [trip, gpsState.position, fetchOsrmRoute]);

  const handleStart = async (e) => {
    e.preventDefault();
    setLoading(true);
    setGlobalError(null);
    try {
      const { data } = await startNavigation({
        pickupAddress: startForm.pickupAddress,
        pickupCoordinates: startForm.pickupCoordinates,
        dropoffAddress: startForm.dropoffAddress,
        dropoffCoordinates: startForm.dropoffCoordinates,
      });
      if (data && data.trip) {
        setTrip(data.trip);
        setActiveTripId(data.trip.navigationId);
        startGpsWatch();
      } else {
        setGlobalError("Failed to start navigation trip.");
      }
    } catch (err) {
      setGlobalError(err.message || "Failed to start navigation trip.");
    } finally {
      setLoading(false);
    }
  };

  const handleUseGps = useCallback(() => {
    startGpsWatch();
  }, [startGpsWatch]);

  const handlePickupOtpGenerate = async () => {
    if (!activeTripId) return;
    setOtpState((s) => ({ ...s, pickupBusy: true, pickupMessage: null, pickupError: null }));
    setGlobalError(null);
    try {
      const { data } = await generatePickupOtp(activeTripId);
      if (data && data.otpCode) {
        setOtpState((s) => ({
          ...s,
          pickupOtpCode: data.otpCode,
          pickupExpiry: data.expiresAt,
          pickupBusy: false,
        }));
        setTrip((t) => ({ ...t, status: "at_pickup" }));
      } else {
        setOtpState((s) => ({ ...s, pickupError: data.message || "Failed to generate pickup OTP.", pickupBusy: false }));
      }
    } catch (err) {
      setOtpState((s) => ({ ...s, pickupError: "Failed to generate pickup OTP.", pickupBusy: false }));
    }
  };

  const handlePickupVerify = async (e) => {
    e.preventDefault();
    if (!activeTripId || !otpState.pickupInput) return;
    setOtpState((s) => ({ ...s, pickupBusy: true, pickupMessage: null, pickupError: null }));
    setGlobalError(null);
    try {
      const { data } = await verifyPickupOtp(activeTripId, otpState.pickupInput.trim());

      if (data && data.success && data.trip) {
        setTrip(data.trip);
        setOtpState((s) => ({ ...s, pickupMessage: "Pickup VERIFIED! Head to drop-off.", pickupInput: "", pickupOtpCode: null, pickupBusy: false }));
      } else {
        setOtpState((s) => ({ ...s, pickupError: data.message || "Invalid OTP.", pickupBusy: false }));
      }
    } catch (err) {
      setOtpState((s) => ({ ...s, pickupError: "An error occurred while verifying pickup OTP.", pickupBusy: false }));
    }
  };

  const handleBeginDropoffNavigation = async () => {
    if (!activeTripId) return;
    setLoading(true);
    setGlobalError(null);
    try {
      await setPhase(activeTripId, "navigating_to_dropoff");
      setTrip((t) => ({ ...t, status: "navigating_to_dropoff" }));
    } catch (err) {
      setGlobalError("Failed to begin drop-off navigation.");
    } finally {
      setLoading(false);
    }
  };

  const handleDropoffOtpGenerate = async () => {
    if (!activeTripId) return;
    setOtpState((s) => ({ ...s, dropoffBusy: true, dropoffMessage: null, dropoffError: null }));
    setGlobalError(null);
    try {
      const { data } = await generateDropoffOtp(activeTripId);
      if (data && data.otpCode) {
        setOtpState((s) => ({
          ...s,
          dropoffOtpCode: data.otpCode,
          dropoffExpiry: data.expiresAt,
          dropoffBusy: false,
        }));
        setTrip((t) => ({ ...t, status: "at_dropoff" }));
      } else {
        setOtpState((s) => ({ ...s, dropoffError: data.message || "Failed to generate drop-off OTP.", dropoffBusy: false }));
      }
    } catch (err) {
      setOtpState((s) => ({ ...s, dropoffError: "Failed to generate drop-off OTP.", dropoffBusy: false }));
    }
  };

  const handleDropoffVerify = async (e) => {
    e.preventDefault();
    if (!activeTripId || !otpState.dropoffInput) return;
    setOtpState((s) => ({ ...s, dropoffBusy: true, dropoffMessage: null, dropoffError: null }));
    setGlobalError(null);
    try {
      const { data } = await verifyDropoffOtp(activeTripId, otpState.dropoffInput.trim());
      if (data && data.success && data.trip) {
        setTrip(data.trip);
        setOtpState((s) => ({ ...s, dropoffMessage: "Drop-off VERIFIED! Delivery complete.", dropoffInput: "", dropoffOtpCode: null, dropoffBusy: false }));
      } else {
        setOtpState((s) => ({ ...s, dropoffError: data.message || "Invalid OTP.", dropoffBusy: false }));
      }
    } catch (err) {
      setOtpState((s) => ({ ...s, dropoffError: "An error occurred while verifying drop-off OTP.", dropoffBusy: false }));
    }
  };

  const handleComplete = async () => {
    if (!activeTripId) return;
    setLoading(true);
    setGlobalError(null);
    try {
      const { data } = await completeTrip(activeTripId);
      if (data && data.success && data.trip) {
        setTrip(data.trip);
        stopGpsWatch();
        if (onDone) onDone(data.trip);
      } else {
        setGlobalError(data.message || "Failed to complete trip.");
      }
    } catch (err) {
      setGlobalError("Failed to complete trip.");
    } finally {
      setLoading(false);
    }
  };

  if (!trip) {
    return (
      <section className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">🧭</span>
          <h2>Turn-by-Turn GPS Navigation</h2>
        </div>
        {globalError && <div className="nav-error-box">{globalError}</div>}
        <form className="dash-form nav-start-form" onSubmit={handleStart}>
          <h3>Start Navigation Trip</h3>
          <label>Pickup Address
            <input
              type="text"
              value={startForm.pickupAddress}
              onChange={(e) => setStartForm((f) => ({ ...f, pickupAddress: e.target.value }))}
              required
            />
          </label>
          <label>Pickup Coordinates (lat, lng)
            <input
              type="text"
              defaultValue={startForm.pickupCoordinates.join(", ")}
              onChange={(e) => {
                const parts = e.target.value.split(",").map((p) => parseFloat(p.trim()));
                if (parts.length === 2 && parts.every((n) => !Number.isNaN(n))) {
                  setStartForm((f) => ({ ...f, pickupCoordinates: parts }));
                }
              }}
              placeholder="28.6139, 77.209"
              required
            />
          </label>
          <label>Drop-off / Hub Address
            <input
              type="text"
              value={startForm.dropoffAddress}
              onChange={(e) => setStartForm((f) => ({ ...f, dropoffAddress: e.target.value }))}
              required
            />
          </label>
          <label>Drop-off / Hub Coordinates (lat, lng)
            <input
              type="text"
              defaultValue={startForm.dropoffCoordinates.join(", ")}
              onChange={(e) => {
                const parts = e.target.value.split(",").map((p) => parseFloat(p.trim()));
                if (parts.length === 2 && parts.every((n) => !Number.isNaN(n))) {
                  setStartForm((f) => ({ ...f, dropoffCoordinates: parts }));
                }
              }}
              placeholder="28.5355, 77.391"
              required
            />
          </label>
          <div className="nav-gps-row">
            <button type="button" className="btn btn-outline" onClick={handleUseGps}>
              📍 Use my current location for pickup
            </button>
            {gpsState.status === "granted" && gpsState.position && (
              <span className="nav-gps-confirmed">GPS: {gpsState.position[0].toFixed(5)}, {gpsState.position[1].toFixed(5)}</span>
            )}
          </div>
          <div className="dash-form-actions">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Starting..." : "Start Navigation"}
            </button>
          </div>
        </form>
      </section>
    );
  }

  const targetCoords =
    trip.status === "pickup_verified" || trip.status === "navigating_to_dropoff" || trip.status === "at_dropoff"
      ? trip.dropoffCoordinates
      : trip.pickupCoordinates;

  const currentStep = route.steps[route.currentStepIndex];
  const currentStepText = currentStep
    ? parseManeuverText(currentStep.maneuver, route.steps)
    : "";

  const allCoordinates = [
    ...(gpsState.position ? [gpsState.position] : []),
    trip.pickupCoordinates,
    trip.dropoffCoordinates,
    ...(route.geometry || []),
  ];

  const fitCoords = allCoordinates.length >= 2 ? allCoordinates : (allCoordinates[0] ? [allCoordinates[0]] : null);

  const isPickupVerified = trip.status === "pickup_verified" || trip.status === "navigating_to_dropoff" || trip.status === "at_dropoff" || trip.status === "dropoff_verified" || trip.status === "completed";
  const isDropoffVerified = trip.status === "dropoff_verified" || trip.status === "completed";

  return (
    <section className="dash-section nav-section">
      <div className="dash-section-head">
        <span className="dash-section-icon" aria-hidden="true">🧭</span>
        <h2>Turn-by-Turn GPS Navigation</h2>
        <span className={`nav-status-badge nav-status-${trip.status}`}>{trip.status.replace(/_/g, " ").toUpperCase()}</span>
      </div>

      {globalError && <div className="nav-error-box">{globalError}</div>}

      <div className="nav-trip-meta">
        <span>Navigation ID: <strong>{trip.navigationId}</strong></span>
        <span>📍 Pickup: <strong>{trip.pickupAddress}</strong></span>
        <span>🏁 Drop-off: <strong>{trip.dropoffAddress}</strong></span>
      </div>

      {gpsState.status === "idle" || gpsState.status === "requesting" ? (
        <div className="nav-gps-prompt">
          <p>{gpsState.status === "requesting" ? "Requesting GPS location..." : "Allow GPS access to see your live location and route."}</p>
          <button type="button" className="btn btn-primary" onClick={handleUseGps}>📍 Enable GPS</button>
        </div>
      ) : gpsState.status === "denied" || gpsState.status === "unavailable" ? (
        <div className="nav-gps-prompt nav-gps-error">
          <p>⚠️ {gpsState.error}</p>
          <button type="button" className="btn btn-outline" onClick={handleUseGps}>Retry GPS</button>
        </div>
      ) : (
        <div className="nav-gps-live">
          <span className="nav-gps-live-dot" /> Live GPS:{" "}
          {gpsState.position
            ? `${gpsState.position[0].toFixed(5)}, ${gpsState.position[1].toFixed(5)}`
            : "acquiring..."}
        </div>
      )}

      <div className="nav-map-wrap">
        <MapContainer
          center={gpsState.position || targetCoords || [28.6139, 77.209]}
          zoom={13}
          style={{ height: "420px", width: "100%" }}
          scrollWheelZoom={true}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {trip.pickupCoordinates && (
            <Marker position={trip.pickupCoordinates} icon={GREEN_ICON}>
              <Popup>Pickup: {trip.pickupAddress}</Popup>
            </Marker>
          )}
          {trip.dropoffCoordinates && (
            <Marker position={trip.dropoffCoordinates} icon={RED_ICON}>
              <Popup>Drop-off / Hub: {trip.dropoffAddress}</Popup>
            </Marker>
          )}
          {gpsState.position && (
            <CircleMarker
              center={gpsState.position}
              radius={10}
              pathOptions={{ color: "#2563eb", fillColor: "#2563eb", fillOpacity: 0.8 }}
            >
              <Popup>Your live location</Popup>
            </CircleMarker>
          )}
          {route.geometry && route.geometry.length > 0 && (
            <Polyline
              positions={route.geometry}
              pathOptions={{ color: "#2563eb", weight: 5, opacity: 0.8 }}
            />
          )}
          {fitCoords && <FitBounds coords={fitCoords} />}
        </MapContainer>
        {route.loading && (
          <div className="nav-map-overlay">Routing in progress...</div>
        )}
      </div>

      <div className="nav-route-stats">
        <div className="nav-stat">
          <span className="nav-stat-label">Distance</span>
          <span className="nav-stat-value">{route.distanceKm ? formatDistance(route.distanceKm) : "—"}</span>
        </div>
        <div className="nav-stat">
          <span className="nav-stat-label">Est. Travel Time</span>
          <span className="nav-stat-value">{route.durationSec ? formatDuration(route.durationSec) : "—"}</span>
        </div>
        <div className="nav-stat">
          <span className="nav-stat-label">Steps</span>
          <span className="nav-stat-value">{route.steps.length}</span>
        </div>
      </div>

      {route.error && (
        <div className="nav-error-box">⚠️ Route error: {route.error}</div>
      )}

      {route.steps && route.steps.length > 0 && (
        <div className="nav-tbt">
          <div className="nav-tbt-heading">Next instruction</div>
          <div className="nav-tbt-instruction">
            <span className="nav-tbt-icon">➡️</span>
            <span>{currentStepText || route.steps[0].maneuver.type}</span>
            {currentStep && currentStep.distance && currentStep.distance > 0 && (
              <span className="nav-tbt-distance">after {formatDistance((currentStep.distance || 0) / 1000)}</span>
            )}
          </div>
          <div className="nav-tbt-actions">
            <button
              type="button"
              className="btn btn-sm btn-outline"
              disabled={route.currentStepIndex <= 0}
              onClick={() => setRoute((r) => ({ ...r, currentStepIndex: Math.max(0, r.currentStepIndex - 1) }))}
            >
              ← Prev
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={route.currentStepIndex >= route.steps.length - 1}
              onClick={() => setRoute((r) => ({ ...r, currentStepIndex: Math.min(route.steps.length - 1, r.currentStepIndex + 1) }))}
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {!isPickupVerified && (
        <div className="nav-otp-card">
          <h3>Pickup Verification</h3>
          {otpState.pickupOtpCode ? (
            <>
              <div className="nav-otp-display">
                <div className="nav-otp-label">Share this OTP with the authorized pickup party:</div>
                <div className="nav-otp-code">{otpState.pickupOtpCode}</div>
                {otpState.pickupExpiry && (
                  <div className="nav-otp-expiry">Expires: {new Date(otpState.pickupExpiry).toLocaleTimeString()}</div>
                )}
              </div>
            </>
          ) : (
            <button type="button" className="btn btn-primary" onClick={handlePickupOtpGenerate} disabled={otpState.pickupBusy}>
              {otpState.pickupBusy ? "Generating..." : "Generate Pickup OTP"}
            </button>
          )}
          {otpState.pickupMessage && <div className="nav-otp-success">{otpState.pickupMessage}</div>}
          {otpState.pickupError && <div className="nav-otp-error">{otpState.pickupError}</div>}
          {otpState.pickupOtpCode && (
            <form className="nav-otp-form" onSubmit={handlePickupVerify}>
              <label>Enter OTP provided by pickup party
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={otpState.pickupInput}
                  onChange={(e) => setOtpState((s) => ({ ...s, pickupInput: e.target.value.replace(/[^0-9]/g, "") }))}
                  placeholder="6-digit OTP"
                  required
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={otpState.pickupBusy || otpState.pickupInput.length !== 6}>
                {otpState.pickupBusy ? "Verifying..." : "Verify Pickup OTP"}
              </button>
            </form>
          )}
        </div>
      )}

      {isPickupVerified && !isDropoffVerified && (
        <>
          <div className="nav-otp-success" style={{ margin: "8px 0" }}>
            ✅ Pickup verified. Proceed to drop-off.
          </div>
          {trip.status === "pickup_verified" && (
            <button type="button" className="btn btn-primary" onClick={handleBeginDropoffNavigation} disabled={loading}>
              {loading ? "Starting..." : "Start Navigation to Drop-off"}
            </button>
          )}
          <div className="nav-otp-card">
            <h3>Drop-off Verification</h3>
            {otpState.dropoffOtpCode ? (
              <>
                <div className="nav-otp-display">
                  <div className="nav-otp-label">Ask the authorized receiver for the drop-off OTP:</div>
                  <div className="nav-otp-code">{otpState.dropoffOtpCode}</div>
                  {otpState.dropoffExpiry && (
                    <div className="nav-otp-expiry">Expires: {new Date(otpState.dropoffExpiry).toLocaleTimeString()}</div>
                  )}
                </div>
              </>
            ) : (
              <button type="button" className="btn btn-primary" onClick={handleDropoffOtpGenerate} disabled={otpState.dropoffBusy}>
                {otpState.dropoffBusy ? "Generating..." : "Generate Drop-off OTP"}
              </button>
            )}
            {otpState.dropoffMessage && <div className="nav-otp-success">{otpState.dropoffMessage}</div>}
            {otpState.dropoffError && <div className="nav-otp-error">{otpState.dropoffError}</div>}
            {otpState.dropoffOtpCode && (
              <form className="nav-otp-form" onSubmit={handleDropoffVerify}>
                <label>Enter OTP provided by receiver
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={otpState.dropoffInput}
                    onChange={(e) => setOtpState((s) => ({ ...s, dropoffInput: e.target.value.replace(/[^0-9]/g, "") }))}
                    placeholder="6-digit OTP"
                    required
                  />
                </label>
                <button type="submit" className="btn btn-primary" disabled={otpState.dropoffBusy || otpState.dropoffInput.length !== 6}>
                  {otpState.dropoffBusy ? "Verifying..." : "Verify Drop-off OTP"}
                </button>
              </form>
            )}
          </div>
        </>
      )}

      {trip.status === "dropoff_verified" && (
        <div className="nav-complete-card">
          <div className="nav-otp-success">✅ Drop-off verified. Delivery complete.</div>
          <button type="button" className="btn btn-primary btn-large" onClick={handleComplete} disabled={loading}>
            {loading ? "Completing..." : "Mark Trip DELIVERED"}
          </button>
        </div>
      )}

      {trip.status === "completed" && (
        <div className="nav-complete-card nav-complete-done">
          <div className="nav-otp-success">🎉 Trip DELIVERED and completed successfully.</div>
          <p>Pickup verified at: {trip.pickupVerifiedAt ? new Date(trip.pickupVerifiedAt).toLocaleString() : "—"}</p>
          <p>Drop-off verified at: {trip.dropoffVerifiedAt ? new Date(trip.dropoffVerifiedAt).toLocaleString() : "—"}</p>
          <p>Completed at: {trip.completedAt ? new Date(trip.completedAt).toLocaleString() : "—"}</p>
          {onDone && (
            <button type="button" className="btn btn-outline" onClick={() => onDone(trip)}>Done</button>
          )}
        </div>
      )}
    </section>
  );
}
