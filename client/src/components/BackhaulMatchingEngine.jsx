import { useState, useEffect, useCallback } from "react";
import { getToken } from "../api/auth.js";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function BackhaulMatchingEngine({ onBackToHub }) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState("matches"); // "matches" | "trip" | "request" | "assignments" | "records"

  // ─────────────────────────────────────────────────────────────────────────
  // FORM STATES
  // ─────────────────────────────────────────────────────────────────────────
  // 1. Truck Return Trip Registration State
  const [origin, setOrigin] = useState("Mumbai");
  const [destination, setDestination] = useState("Nashik");
  const [totalCap, setTotalCap] = useState("1000");
  const [vehNum, setVehNum] = useState("MH12AB9988");
  const [vehType, setVehType] = useState("truck");
  const [depDate, setDepDate] = useState(new Date().toISOString().slice(0, 10));

  // 2. Backhaul Supply Request State
  const [materialType, setMaterialType] = useState("Fertilizer");
  const [shipmentWeight, setShipmentWeight] = useState("400");
  const [pickupLoc, setPickupLoc] = useState("Mumbai");
  const [destVillage, setDestVillage] = useState("Nashik");
  const [reqDate, setReqDate] = useState(new Date().toISOString().slice(0, 10));
  const [reqVehType, setReqVehType] = useState("any");

  // 3. Match Finder Selector State
  const [selectedMatchRequestId, setSelectedMatchRequestId] = useState("");
  const [selectedMatchTripId, setSelectedMatchTripId] = useState("");

  // ─────────────────────────────────────────────────────────────────────────
  // DATA LISTS & RESULTS
  // ─────────────────────────────────────────────────────────────────────────
  const [trucks, setTrucks] = useState([]);
  const [requests, setRequests] = useState([]);
  const [myTrips, setMyTrips] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [matches, setMatches] = useState([]);

  // ─────────────────────────────────────────────────────────────────────────
  // UI STATUS STATES
  // ─────────────────────────────────────────────────────────────────────────
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [errMsg, setErrMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Load all real MongoDB data
  const loadAllData = useCallback(async () => {
    const token = getToken();
    if (!token) return;

    try {
      const [truckRes, reqRes, myTrkRes, myReqRes, assignRes] = await Promise.all([
        fetch("/api/backhaul/trucks", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/backhaul/requests", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/backhaul/my-trips", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/backhaul/my-requests", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/backhaul/assignments", { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      const [truckData, reqData, myTrkData, myReqData, assignData] = await Promise.all([
        truckRes.json(),
        reqRes.json(),
        myTrkRes.json(),
        myReqRes.json(),
        assignRes.json(),
      ]);

      if (truckRes.ok && truckData.trucks) setTrucks(truckData.trucks);
      if (reqRes.ok && reqData.requests) setRequests(reqData.requests);
      if (myTrkRes.ok && myTrkData.trips) setMyTrips(myTrkData.trips);
      if (myReqRes.ok && myReqData.requests) setMyRequests(myReqData.requests);
      if (assignRes.ok && assignData.assignments) setAssignments(assignData.assignments);
    } catch {
      // ignore background fetch error
    }
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Automatically execute match query when switching to matches tab if none loaded
  useEffect(() => {
    if (activeTab === "matches" && matches.length === 0) {
      runBackendMatcher();
    }
  }, [activeTab]);

  // ─────────────────────────────────────────────────────────────────────────
  // HANDLERS
  // ─────────────────────────────────────────────────────────────────────────

  // 1. Register Return Trip (Logistics Provider)
  async function handleRegisterTrip(e) {
    e.preventDefault();
    setErrMsg("");
    setSuccessMsg("");
    const cap = Number(totalCap);

    if (!origin.trim() || !destination.trim() || !Number.isFinite(cap) || cap <= 0) {
      setErrMsg("Please enter valid origin, destination, and positive vehicle capacity.");
      return;
    }

    setLoading(true);
    const token = getToken();

    try {
      const res = await fetch("/api/backhaul/trucks", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          origin: origin.trim(),
          destination: destination.trim(),
          totalCapacityKg: cap,
          vehicleNumber: vehNum.trim().toUpperCase(),
          vehicleType: vehType.trim(),
          departureDateTime: depDate,
        }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success) {
        setSuccessMsg(data.message || "Return trip registered in MongoDB!");
        await loadAllData();
        setActiveTab("matches");
        runBackendMatcher({ tripId: data.truck?.id || data.truck?._id });
      } else {
        setErrMsg(data.message || "Failed to register return trip.");
      }
    } catch {
      setLoading(false);
      setErrMsg("Network error registering return trip.");
    }
  }

  // 2. Create Load Request (Supplier)
  async function handleCreateRequest(e) {
    e.preventDefault();
    setErrMsg("");
    setSuccessMsg("");
    const weight = Number(shipmentWeight);

    if (!materialType.trim() || !pickupLoc.trim() || !destVillage.trim() || !Number.isFinite(weight) || weight <= 0) {
      setErrMsg("Please enter valid material type, locations, and positive weight.");
      return;
    }

    setLoading(true);
    const token = getToken();

    try {
      const res = await fetch("/api/backhaul/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          materialType: materialType.trim(),
          weightKg: weight,
          pickupLocation: pickupLoc.trim(),
          deliveryDestination: destVillage.trim(),
          requiredDateTime: reqDate,
          requiredVehicleType: reqVehType,
        }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success) {
        setSuccessMsg(data.message || "Backhaul supply request created in MongoDB!");
        await loadAllData();
        setActiveTab("matches");
        runBackendMatcher({ requestId: data.request?.id || data.request?._id });
      } else {
        setErrMsg(data.message || "Failed to create shipment request.");
      }
    } catch {
      setLoading(false);
      setErrMsg("Network error creating shipment request.");
    }
  }

  // 3. Run Backend Matching Engine
  async function runBackendMatcher(overrideParams = {}) {
    setErrMsg("");
    setLoading(true);
    const token = getToken();

    const payload = {
      ...overrideParams,
    };

    if (!payload.requestId && selectedMatchRequestId) {
      payload.requestId = selectedMatchRequestId;
    }
    if (!payload.tripId && !payload.truckId && selectedMatchTripId) {
      payload.truckId = selectedMatchTripId;
    }

    try {
      const res = await fetch("/api/backhaul/match", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success) {
        setMatches(data.matches || []);
        if (data.matches?.length === 0) {
          setErrMsg("No compatible backhaul return trucks found matching route, vehicle type, & capacity.");
        }
      } else {
        setErrMsg(data.message || "Error running matching engine.");
      }
    } catch {
      setLoading(false);
      setErrMsg("Network error running backend matching engine.");
    }
  }

  // 4. Accept Match (Strict Atomic Reservation in MongoDB)
  async function handleAcceptMatch(requestId, truckId, matchId) {
    setErrMsg("");
    setSuccessMsg("");
    setActionLoadingId(matchId);
    const token = getToken();

    try {
      const res = await fetch("/api/backhaul/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ requestId, truckId }),
      });

      const data = await res.json();
      setActionLoadingId(null);

      if (res.ok && data.success) {
        setSuccessMsg(data.message || "Match successfully accepted and backhaul assignment saved in MongoDB!");
        await loadAllData();
        // Update local matched status
        setMatches((prev) =>
          prev.map((m) =>
            m.requestId === requestId && m.truckId === truckId
              ? { ...m, matchStatus: "ACCEPTED" }
              : m
          )
        );
      } else {
        setErrMsg(data.message || "Failed to accept backhaul match.");
      }
    } catch {
      setActionLoadingId(null);
      setErrMsg("Network error assigning backhaul shipment.");
    }
  }

  // 5. Update Status Flow (ACCEPTED -> IN_TRANSIT -> DELIVERED / CANCELLED)
  async function handleUpdateAssignmentStatus(assignmentId, newStatus) {
    setErrMsg("");
    setSuccessMsg("");
    setActionLoadingId(assignmentId);
    const token = getToken();

    try {
      const res = await fetch(`/api/backhaul/assignments/${assignmentId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: newStatus }),
      });

      const data = await res.json();
      setActionLoadingId(null);

      if (res.ok && data.success) {
        setSuccessMsg(data.message || `Status updated to ${newStatus}!`);
        await loadAllData();
      } else {
        setErrMsg(data.message || "Failed to update assignment status.");
      }
    } catch {
      setActionLoadingId(null);
      setErrMsg("Network error updating assignment status.");
    }
  }

  return (
    <div className="bhm-box" id="backhaul-matching-engine">
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
        <div className="bhm-header" style={{ marginBottom: 4 }}>
          <span style={{ fontSize: 26 }} aria-hidden="true">🔄</span>
          <div>
            <h3 style={{ margin: 0 }}>{t("bmeTitle")}</h3>
            <p className="dash-note" style={{ margin: "4px 0 0 0", color: "#64748b" }}>
              {t("bmeSubtitle")}
            </p>
          </div>
        </div>

        {onBackToHub && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onBackToHub}
            id="btn-bme-back-to-hub"
          >
            ← {t("backToLogisticsHub") || "Back to Logistics Hub"}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="bhm-tabs" style={{ marginTop: 14 }}>
        <button
          type="button"
          id="tab-bme-matches"
          className={`bhm-tab-btn ${activeTab === "matches" ? "active" : ""}`}
          onClick={() => { setActiveTab("matches"); setErrMsg(""); setSuccessMsg(""); }}
        >
          🔍 {t("bmeTabMatches") || "Find Matches & Accept"}
        </button>

        <button
          type="button"
          id="tab-bme-register-trip"
          className={`bhm-tab-btn ${activeTab === "trip" ? "active" : ""}`}
          onClick={() => { setActiveTab("trip"); setErrMsg(""); setSuccessMsg(""); }}
        >
          🚚 {t("bmeTabRegisterTrip") || "Register Return Trip"}
        </button>

        <button
          type="button"
          id="tab-bme-create-request"
          className={`bhm-tab-btn ${activeTab === "request" ? "active" : ""}`}
          onClick={() => { setActiveTab("request"); setErrMsg(""); setSuccessMsg(""); }}
        >
          📦 {t("bmeTabCreateRequest") || "Create Load Request"}
        </button>

        <button
          type="button"
          id="tab-bme-assignments"
          className={`bhm-tab-btn ${activeTab === "assignments" ? "active" : ""}`}
          onClick={() => { setActiveTab("assignments"); setErrMsg(""); setSuccessMsg(""); }}
        >
          📋 {t("bmeTabActiveAssignments") || "Active Matches & Assignments"} ({assignments.length})
        </button>

        <button
          type="button"
          id="tab-bme-my-records"
          className={`bhm-tab-btn ${activeTab === "records" ? "active" : ""}`}
          onClick={() => { setActiveTab("records"); setErrMsg(""); setSuccessMsg(""); }}
        >
          🚛 {t("bmeTabMyTrips") || "My Trips & Requests"}
        </button>
      </div>

      {/* Messages */}
      {errMsg && (
        <div className="form-error" id="bme-error-banner" style={{ marginBottom: 14 }}>
          {errMsg}
        </div>
      )}
      {successMsg && (
        <div className="form-ok" id="bme-success-banner" style={{ marginBottom: 14 }}>
          {successMsg}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 1: FIND & ACCEPT MATCHES */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === "matches" && (
        <div>
          {/* Match Query Selector Bar */}
          <div className="gb-create-box" style={{ padding: "14px 16px", marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontWeight: 800, fontSize: 14, color: "#166534" }}>
                ⚙️ Backend Matching Filter
              </span>
              <button
                id="btn-refresh-matches"
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => runBackendMatcher()}
                disabled={loading}
              >
                {loading ? "Matching..." : "🔄 Run Matching Engine"}
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Filter by Return Trip</span>
                <select
                  id="select-filter-trip"
                  className="field-input"
                  value={selectedMatchTripId}
                  onChange={(e) => {
                    setSelectedMatchTripId(e.target.value);
                    runBackendMatcher({ truckId: e.target.value });
                  }}
                >
                  <option value="">All Available Return Trucks ({trucks.length})</option>
                  {trucks.map((trk) => (
                    <option key={trk.id || trk._id} value={trk.id || trk._id}>
                      {trk.vehicleNumber} ({trk.origin || trk.returnFromLocation} → {trk.destination || trk.returnToVillage}) - {trk.remainingCapacityKg} kg
                    </option>
                  ))}
                </select>
              </label>

              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Filter by Load Request</span>
                <select
                  id="select-filter-request"
                  className="field-input"
                  value={selectedMatchRequestId}
                  onChange={(e) => {
                    setSelectedMatchRequestId(e.target.value);
                    runBackendMatcher({ requestId: e.target.value });
                  }}
                >
                  <option value="">All Open Load Requests ({requests.length})</option>
                  {requests.map((r) => (
                    <option key={r.id || r._id} value={r.id || r._id}>
                      {r.materialType || r.productType} ({r.weightKg} kg) - {r.pickupLocation} → {r.deliveryDestination || r.destinationVillage}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Matches List Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <h4 style={{ fontSize: 16, fontWeight: 800, color: "#1e293b", margin: 0 }}>
              🎯 Compatible Backhaul Matches ({matches.length})
            </h4>
            <span style={{ fontSize: 12, color: "#64748b" }}>
              Real distance &amp; capacity verified
            </span>
          </div>

          {/* Empty State */}
          {matches.length === 0 && !loading && (
            <div style={{ background: "#f8fafc", border: "1.5px dashed #cbd5e1", borderRadius: 12, padding: "28px 20px", textAlign: "center", marginTop: 8 }}>
              <span style={{ fontSize: 32 }} aria-hidden="true">🚛💨</span>
              <h5 style={{ fontSize: 15, fontWeight: 700, color: "#475569", margin: "8px 0 4px 0" }}>
                {t("bmeNoMatches") || "No compatible backhaul return matches found."}
              </h5>
              <p style={{ fontSize: 13, color: "#94a3b8", maxWidth: 460, margin: "0 auto 14px auto" }}>
                Register a return trip from a city to a village route or create a village-bound load request (Fertilizer, Seeds, FMCG) to trigger compatible matches.
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setActiveTab("trip")}
                >
                  + Register Return Trip
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setActiveTab("request")}
                >
                  + Create Load Request
                </button>
              </div>
            </div>
          )}

          {/* Matched Cards */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {matches.map((m, idx) => {
              const isOverbooking = m.quantityKg > m.availableCapacityKg;
              const isAssigned = m.matchStatus === "ACCEPTED";
              const isActionLoading = actionLoadingId === (m.matchId || idx);

              return (
                <div key={m.matchId || idx} className="bhm-match-card" id={`match-card-${idx}`}>
                  {/* Top Bar: Vehicle & Route & Status */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <strong style={{ fontSize: 16, color: "#15803d" }}>
                          🚚 Truck {m.vehicleNumber} ({m.driverName})
                        </strong>
                        <span style={{ fontSize: 11, background: "#dcfce7", color: "#166534", padding: "2px 8px", borderRadius: 10, fontWeight: 700 }}>
                          {m.vehicleType?.toUpperCase()}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: "#334155", marginTop: 4 }}>
                        Route: <strong>{m.route}</strong> &middot; Distance: <strong>~{m.distanceKm} km</strong>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: "#15803d" }}>
                        ✨ {m.matchScore}% Compatibility
                      </span>
                      <span className={`gb-status-pill ${isAssigned ? "locked" : "active"}`}>
                        {isAssigned ? "✓ ACCEPTED" : "OPEN MATCH"}
                      </span>
                    </div>
                  </div>

                  {/* Load Details Grid */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, background: "#ffffff", padding: "12px", borderRadius: 10, marginTop: 12, border: "1px solid #bbf7d0" }}>
                    <div>
                      <span style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>Material / Load</span>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                        📦 {m.materialType} ({m.quantityKg} kg)
                      </div>
                      <div style={{ fontSize: 12, color: "#64748b" }}>Supplier: {m.supplierName}</div>
                    </div>

                    <div>
                      <span style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>Pickup Location</span>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#334155" }}>
                        📍 {m.pickupLocation}
                      </div>
                    </div>

                    <div>
                      <span style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>Delivery Destination</span>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#334155" }}>
                        🏁 {m.deliveryDestination}
                      </div>
                    </div>

                    <div>
                      <span style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>Departure Schedule</span>
                      <div style={{ fontSize: 12, color: "#334155" }}>
                        🗓️ {new Date(m.departureDateTime).toLocaleDateString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                  </div>

                  {/* Capacity Bar */}
                  <div style={{ marginTop: 10, fontSize: 13 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
                      <span>Remaining Capacity: <strong>{m.availableCapacityKg} kg</strong> / {m.totalCapacityKg} kg</span>
                      <span style={{ fontSize: 12, color: "#166534", fontWeight: 700 }}>
                        {m.capacityUtilizationPercent}% Load Utilization
                      </span>
                    </div>
                    <div className="bhm-cap-bar-bg">
                      <div
                        className="bhm-cap-bar-fill"
                        style={{ width: `${Math.max(0, Math.min(100, (m.availableCapacityKg / m.totalCapacityKg) * 100))}%` }}
                      />
                    </div>
                  </div>

                  {/* Action Bar */}
                  <div style={{ marginTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: isOverbooking ? "#dc2626" : "#166534" }}>
                      {isOverbooking
                        ? "⚠️ Overbooking Blocked: Load exceeds available capacity"
                        : "✓ Capacity Verified & Compatible Route"}
                    </span>

                    {!isAssigned ? (
                      <button
                        id={`btn-accept-match-${idx}`}
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ padding: "8px 16px", fontWeight: 800 }}
                        onClick={() => handleAcceptMatch(m.requestId, m.truckId, m.matchId || idx)}
                        disabled={isOverbooking || isActionLoading || loading}
                      >
                        {isActionLoading ? "Reserving..." : `🤝 ${t("bmeAcceptLoad") || "Accept Backhaul Load"}`}
                      </button>
                    ) : (
                      <span style={{ fontSize: 13, color: "#15803d", fontWeight: 800 }}>
                        ✓ Load Confirmed in MongoDB
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 2: REGISTER RETURN TRIP (Logistics Provider / Driver) */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === "trip" && (
        <form onSubmit={handleRegisterTrip} className="gb-create-box" id="form-register-return-trip">
          <h4 style={{ fontSize: 15, fontWeight: 800, color: "#0369a1", margin: "0 0 12px 0" }}>
            🚚 Register Empty Return Trip (City → Village)
          </h4>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 12 }}>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Vehicle Number</span>
              <input
                id="trk-vehicle-number"
                type="text"
                className="field-input"
                value={vehNum}
                onChange={(e) => setVehNum(e.target.value)}
                placeholder="e.g. MH12AB9988"
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Vehicle Type</span>
              <select
                id="trk-vehicle-type"
                className="field-input"
                value={vehType}
                onChange={(e) => setVehType(e.target.value)}
              >
                <option value="truck">Truck (Heavy)</option>
                <option value="tempo">Tempo</option>
                <option value="miniTruck">Mini Truck</option>
                <option value="van">Van</option>
                <option value="other">Other</option>
              </select>
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Return Starting City (Origin)</span>
              <input
                id="trk-origin"
                type="text"
                className="field-input"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="e.g. Mumbai"
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Destination Village</span>
              <input
                id="trk-destination"
                type="text"
                className="field-input"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g. Nashik"
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Total Available Capacity (kg)</span>
              <input
                id="trk-capacity"
                type="number"
                className="field-input"
                min="1"
                value={totalCap}
                onChange={(e) => setTotalCap(e.target.value)}
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Departure Date &amp; Time</span>
              <input
                id="trk-departure-date"
                type="date"
                className="field-input"
                value={depDate}
                onChange={(e) => setDepDate(e.target.value)}
                required
              />
            </label>
          </div>

          <button
            id="btn-submit-return-trip"
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%", padding: "10px", fontWeight: 700 }}
            disabled={loading}
          >
            {loading ? "Saving Return Trip to MongoDB..." : "🚚 Register Return Journey & Find Backhaul Loads"}
          </button>
        </form>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 3: CREATE LOAD REQUEST (Supplier) */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === "request" && (
        <form onSubmit={handleCreateRequest} className="gb-create-box" id="form-create-backhaul-request">
          <h4 style={{ fontSize: 15, fontWeight: 800, color: "#15803d", margin: "0 0 12px 0" }}>
            📦 Post Backhaul Shipment Request (Fertilizer, Seeds, FMCG)
          </h4>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 12 }}>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Material / Product Type</span>
              <input
                id="req-material-type"
                type="text"
                className="field-input"
                value={materialType}
                onChange={(e) => setMaterialType(e.target.value)}
                placeholder="e.g. Fertilizer, Seeds, FMCG"
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Shipment Weight (kg)</span>
              <input
                id="req-weight"
                type="number"
                className="field-input"
                min="1"
                value={shipmentWeight}
                onChange={(e) => setShipmentWeight(e.target.value)}
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Pickup City / Location</span>
              <input
                id="req-pickup-loc"
                type="text"
                className="field-input"
                value={pickupLoc}
                onChange={(e) => setPickupLoc(e.target.value)}
                placeholder="e.g. Mumbai"
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Delivery Destination Village</span>
              <input
                id="req-delivery-dest"
                type="text"
                className="field-input"
                value={destVillage}
                onChange={(e) => setDestVillage(e.target.value)}
                placeholder="e.g. Nashik"
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Required Vehicle Type</span>
              <select
                id="req-vehicle-type"
                className="field-input"
                value={reqVehType}
                onChange={(e) => setReqVehType(e.target.value)}
              >
                <option value="any">Any Compatible Vehicle</option>
                <option value="truck">Truck</option>
                <option value="tempo">Tempo</option>
                <option value="miniTruck">Mini Truck</option>
                <option value="van">Van</option>
              </select>
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Required Pickup Date</span>
              <input
                id="req-pickup-date"
                type="date"
                className="field-input"
                value={reqDate}
                onChange={(e) => setReqDate(e.target.value)}
                required
              />
            </label>
          </div>

          <button
            id="btn-submit-load-request"
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%", padding: "10px", fontWeight: 700 }}
            disabled={loading}
          >
            {loading ? "Saving Request to MongoDB..." : "📦 Save Load Request & Find Returning Trucks"}
          </button>
        </form>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 4: ACTIVE MATCHES & ASSIGNMENTS (Status Lifecycle) */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === "assignments" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h4 style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", margin: 0 }}>
              📋 Confirmed Backhaul Assignments ({assignments.length})
            </h4>
            <span style={{ fontSize: 12, color: "#64748b" }}>
              MongoDB Confirmed &middot; Status: OPEN → MATCHED → ACCEPTED → IN_TRANSIT → DELIVERED
            </span>
          </div>

          {assignments.length === 0 && (
            <div style={{ background: "#f8fafc", border: "1.5px dashed #cbd5e1", borderRadius: 12, padding: "24px", textAlign: "center" }}>
              <p style={{ color: "#64748b", margin: 0 }}>
                No active backhaul assignments yet. Accept a compatible match from the <strong>Find Matches &amp; Accept</strong> tab to create an assignment.
              </p>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {assignments.map((assign, idx) => {
              const isActionLoading = actionLoadingId === (assign.id || assign._id);

              return (
                <div key={assign.id || assign._id || idx} className="bhm-card" id={`assignment-card-${idx}`} style={{ borderLeft: "4px solid #16a34a" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <span style={{ fontSize: 12, fontWeight: 800, color: "#0369a1" }}>
                        {assign.assignmentId}
                      </span>
                      <h5 style={{ margin: "2px 0 0 0", fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                        🚚 Truck {assign.vehicleNumber} ({assign.driverName}) &middot; 📦 {assign.materialType} ({assign.assignedWeightKg} kg)
                      </h5>
                    </div>

                    <span className={`gb-status-pill ${assign.status === "DELIVERED" ? "delivered" : assign.status === "IN_TRANSIT" ? "in-transit" : assign.status === "CANCELLED" ? "locked" : "active"}`}>
                      {assign.status}
                    </span>
                  </div>

                  <div style={{ fontSize: 13, color: "#475569", marginTop: 4 }}>
                    Route: <strong>{assign.route}</strong> &middot; Distance: <strong>~{assign.distanceKm} km</strong>
                    <br />
                    Pickup: <strong>{assign.pickupLocation}</strong> &rarr; Destination: <strong>{assign.deliveryDestination}</strong>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, borderTop: "1px solid #e2e8f0", paddingTop: 8, flexWrap: "wrap", gap: 8 }}>
                    <span style={{ fontSize: 11, color: "#94a3b8" }}>
                      Booked At: {new Date(assign.acceptedAt || Date.now()).toLocaleString("en-IN")}
                    </span>

                    {/* Status progression buttons */}
                    <div style={{ display: "flex", gap: 8 }}>
                      {assign.status === "ACCEPTED" && (
                        <>
                          <button
                            id={`btn-start-transit-${idx}`}
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleUpdateAssignmentStatus(assign.id || assign._id, "IN_TRANSIT")}
                            disabled={isActionLoading}
                          >
                            🚚 Start In-Transit
                          </button>
                          <button
                            id={`btn-cancel-assignment-${idx}`}
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ borderColor: "#dc2626", color: "#dc2626" }}
                            onClick={() => handleUpdateAssignmentStatus(assign.id || assign._id, "CANCELLED")}
                            disabled={isActionLoading}
                          >
                            Cancel
                          </button>
                        </>
                      )}

                      {assign.status === "IN_TRANSIT" && (
                        <button
                          id={`btn-mark-delivered-${idx}`}
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleUpdateAssignmentStatus(assign.id || assign._id, "DELIVERED")}
                          disabled={isActionLoading}
                        >
                          ✅ Mark Delivered
                        </button>
                      )}

                      {assign.status === "DELIVERED" && (
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#15803d" }}>
                          ✓ Backhaul Shipment Delivered to Village Destination
                        </span>
                      )}

                      {assign.status === "CANCELLED" && (
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#dc2626" }}>
                          Cancelled &middot; Capacity Restored
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 5: MY RETURN TRIPS & LOAD REQUESTS */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === "records" && (
        <div>
          {/* Section A: My Registered Return Trips */}
          <h4 style={{ fontSize: 15, fontWeight: 800, color: "#0f172a", marginBottom: 8 }}>
            🚚 My Registered Return Trips ({myTrips.length})
          </h4>

          {myTrips.length === 0 ? (
            <p style={{ fontSize: 13, color: "#94a3b8", marginBottom: 20 }}>
              No registered return trips yet. Use the <strong>Register Return Trip</strong> tab above.
            </p>
          ) : (
            <div className="bhm-grid" style={{ marginBottom: 24 }}>
              {myTrips.map((trk) => (
                <div className="bhm-card" key={trk.id || trk._id} id={`my-truck-card-${trk.id || trk._id}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{trk.vehicleNumber}</strong>
                    <span className={`gb-status-pill ${trk.status === "OPEN" || trk.status === "available" ? "active" : "locked"}`}>
                      {trk.status?.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b" }}>
                    Route: <strong>{trk.origin || trk.returnFromLocation} &rarr; {trk.destination || trk.returnToVillage}</strong>
                    <br />
                    Departure: {new Date(trk.departureDateTime || trk.availableDate || Date.now()).toLocaleDateString("en-IN")}
                  </div>
                  <div style={{ fontSize: 12, color: "#166534", fontWeight: 700, marginTop: 4 }}>
                    Remaining: {trk.remainingCapacityKg} kg / {trk.totalCapacityKg} kg
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Section B: My Backhaul Load Requests */}
          <h4 style={{ fontSize: 15, fontWeight: 800, color: "#0f172a", marginBottom: 8 }}>
            📦 My Backhaul Shipment Requests ({myRequests.length})
          </h4>

          {myRequests.length === 0 ? (
            <p style={{ fontSize: 13, color: "#94a3b8" }}>
              No shipment requests posted yet. Use the <strong>Create Load Request</strong> tab above.
            </p>
          ) : (
            <div className="bhm-grid">
              {myRequests.map((req) => (
                <div className="bhm-card" key={req.id || req._id} id={`my-request-card-${req.id || req._id}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{req.materialType || req.productType} ({req.weightKg} kg)</strong>
                    <span className={`gb-status-pill ${req.status === "OPEN" || req.status === "pending" ? "active" : "locked"}`}>
                      {req.status?.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b" }}>
                    Route: <strong>{req.pickupLocation} &rarr; {req.deliveryDestination || req.destinationVillage}</strong>
                    <br />
                    Required Vehicle: {req.requiredVehicleType || "any"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
