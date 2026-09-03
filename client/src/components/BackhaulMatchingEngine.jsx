import { useState, useEffect, useCallback } from "react";
import { getToken } from "../api/auth.js";

export default function BackhaulMatchingEngine() {
  const [activeTab, setActiveTab] = useState("match"); // "match" | "trucks" | "requests"

  // Truck posting form state
  const [returnFrom, setReturnFrom] = useState("Mumbai");
  const [returnTo, setReturnTo] = useState("Nashik");
  const [totalCap, setTotalCap] = useState("1000");
  const [vehNum, setVehNum] = useState("MH12AB9988");
  const [vehType, setVehType] = useState("truck");
  const [availDate, setAvailDate] = useState(new Date().toISOString().slice(0, 10));

  // Shipment request form state
  const [productType, setProductType] = useState("Fertilizer");
  const [shipmentWeight, setShipmentWeight] = useState("400");
  const [pickupLoc, setPickupLoc] = useState("Mumbai");
  const [destVillage, setDestVillage] = useState("Nashik");
  const [pickupDate, setPickupDate] = useState(new Date().toISOString().slice(0, 10));

  // Lists & Match Results
  const [trucks, setTrucks] = useState([]);
  const [requests, setRequests] = useState([]);
  const [matches, setMatches] = useState([]);

  // States
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const loadTrucksAndRequests = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    try {
      const [tRes, rRes] = await Promise.all([
        fetch("/api/backhaul/trucks", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/backhaul/requests", { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const [tData, rData] = await Promise.all([tRes.json(), rRes.json()]);

      if (tRes.ok && tData.trucks) setTrucks(tData.trucks);
      if (rRes.ok && rData.requests) setRequests(rData.requests);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadTrucksAndRequests();
  }, [loadTrucksAndRequests]);

  // Handle posting a returning truck
  async function handlePostTruck(e) {
    e.preventDefault();
    setErrMsg(""); setSuccessMsg("");
    const cap = Number(totalCap);

    if (!returnFrom.trim() || !returnTo.trim() || !Number.isFinite(cap) || cap <= 0) {
      setErrMsg("Please enter valid locations and positive truck capacity.");
      return;
    }

    setLoading(true);
    const token = getToken();

    try {
      const res = await fetch("/api/backhaul/trucks", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          returnFromLocation: returnFrom.trim(),
          returnToVillage: returnTo.trim(),
          totalCapacityKg: cap,
          vehicleNumber: vehNum.trim(),
          vehicleType: vehType.trim(),
          availableDate: availDate,
        }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success) {
        setSuccessMsg(data.message || "Truck registered as AVAILABLE FOR BACKHAUL!");
        loadTrucksAndRequests();
      } else {
        setErrMsg(data.message || "Failed to register truck.");
      }
    } catch {
      setLoading(false);
      setErrMsg("Network error registering truck.");
    }
  }

  // Handle posting a supplier request & running backend matching engine
  async function handleCreateRequestAndMatch(e) {
    e.preventDefault();
    setErrMsg(""); setSuccessMsg(""); setMatches([]);
    const w = Number(shipmentWeight);

    if (!productType.trim() || !pickupLoc.trim() || !destVillage.trim() || !Number.isFinite(w) || w <= 0) {
      setErrMsg("Please enter valid product type, locations, and positive shipment weight.");
      return;
    }

    setLoading(true);
    const token = getToken();

    try {
      // 1. Create request
      const reqRes = await fetch("/api/backhaul/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          productType: productType.trim(),
          weightKg: w,
          pickupLocation: pickupLoc.trim(),
          destinationVillage: destVillage.trim(),
          pickupDate,
        }),
      });

      const reqData = await reqRes.json();
      if (!reqRes.ok || !reqData.success) {
        setLoading(false);
        setErrMsg(reqData.message || "Failed to create shipment request.");
        return;
      }

      // 2. Call BACKEND MATCHING ENGINE
      const matchRes = await fetch("/api/backhaul/match", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          pickupLocation: pickupLoc.trim(),
          destinationVillage: destVillage.trim(),
          weightKg: w,
        }),
      });

      const matchData = await matchRes.json();
      setLoading(false);

      if (matchRes.ok && matchData.success) {
        setMatches(matchData.matches || []);
        setSuccessMsg(`Shipment created! ${matchData.message}`);
        loadTrucksAndRequests();
      } else {
        setErrMsg(matchData.message || "No matches found.");
      }
    } catch {
      setLoading(false);
      setErrMsg("Network error running backend matching engine.");
    }
  }

  // Handle assigning shipment to a truck (with backend OVERBOOKING PREVENTION)
  async function handleAssignShipment(requestId, truckId) {
    setErrMsg(""); setSuccessMsg(""); setLoading(true);
    const token = getToken();

    try {
      const res = await fetch("/api/backhaul/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ requestId, truckId }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success) {
        setSuccessMsg(data.message);
        loadTrucksAndRequests();
        setMatches((prev) =>
          prev.map((m) =>
            m.truckId === truckId || m.truck?.id === truckId
              ? { ...m, matchStatus: "ASSIGNED", truck: data.truck }
              : m
          )
        );
      } else {
        setErrMsg(data.message || "Assignment failed.");
      }
    } catch {
      setLoading(false);
      setErrMsg("Network error assigning shipment.");
    }
  }

  return (
    <div className="bhm-box" id="backhaul-matching-engine">
      <div className="bhm-header">
        <span style={{ fontSize: 24 }}>??</span>
        <h3>Return-Load / Backhaul Matching Engine</h3>
      </div>

      <p className="dash-note" style={{ marginBottom: 14 }}>
        Match empty returning trucks with village-bound supply loads (fertilizers, seeds, FMCG, agricultural inputs). <strong>Prevents empty return trips &amp; cuts logistics costs.</strong>
      </p>

      {/* Tabs */}
      <div className="bhm-tabs">
        <button
          type="button"
          className={`bhm-tab-btn ${activeTab === "match" ? "active" : ""}`}
          onClick={() => { setActiveTab("match"); setErrMsg(""); setSuccessMsg(""); }}
        >
          ?? Supplier Request &amp; Backend Matcher
        </button>
        <button
          type="button"
          className={`bhm-tab-btn ${activeTab === "trucks" ? "active" : ""}`}
          onClick={() => { setActiveTab("trucks"); setErrMsg(""); setSuccessMsg(""); }}
        >
          ?? Register Returning Truck
        </button>
      </div>

      {errMsg && <div className="form-error" style={{ marginBottom: 12 }}>{errMsg}</div>}
      {successMsg && <div className="form-ok" style={{ marginBottom: 12 }}>{successMsg}</div>}

      {/* TAB 1: Supplier Request & Backend Matcher */}
      {activeTab === "match" && (
        <div>
          <form onSubmit={handleCreateRequestAndMatch} className="gb-create-box">
            <h4 style={{ fontSize: 15, fontWeight: 800, color: "#15803d", margin: "0 0 12px 0" }}>
              ?? Post Village-Bound Supply Shipment (Fertilizer, Seeds, FMCG)
            </h4>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 12 }}>
              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Product Type</span>
                <input
                  id="bh-product-type"
                  type="text"
                  className="field-input"
                  value={productType}
                  onChange={(e) => setProductType(e.target.value)}
                  placeholder="e.g. Fertilizer, Seeds, FMCG"
                  required
                />
              </label>

              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Shipment Weight (kg)</span>
                <input
                  id="bh-weight-kg"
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
                  id="bh-pickup-loc"
                  type="text"
                  className="field-input"
                  value={pickupLoc}
                  onChange={(e) => setPickupLoc(e.target.value)}
                  placeholder="e.g. Mumbai"
                  required
                />
              </label>

              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Destination Village</span>
                <input
                  id="bh-dest-village"
                  type="text"
                  className="field-input"
                  value={destVillage}
                  onChange={(e) => setDestVillage(e.target.value)}
                  placeholder="e.g. Nashik"
                  required
                />
              </label>

              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Pickup Date</span>
                <input
                  id="bh-pickup-date"
                  type="date"
                  className="field-input"
                  value={pickupDate}
                  onChange={(e) => setPickupDate(e.target.value)}
                />
              </label>
            </div>

            <button
              id="btn-match-backhaul"
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%", padding: "10px", fontWeight: 700 }}
              disabled={loading}
            >
              {loading ? "Running Backend Matching Engine..." : "?? Find Compatible Returning Trucks"}
            </button>
          </form>

          {/* Matched Trucks Results */}
          <div style={{ marginTop: 16 }}>
            <h4 style={{ fontSize: 15, fontWeight: 800, color: "#1e293b", marginBottom: 8 }}>
              ?? Backend Matched Returning Trucks ({matches.length})
            </h4>

            {matches.length === 0 && !loading && (
              <p style={{ fontSize: 13, color: "#94a3b8" }}>
                No matched trucks yet. Post a shipment request above to find compatible trucks returning empty from your pickup location.
              </p>
            )}

            {matches.map((m, idx) => {
              const trk = m.truck || {};
              const reqId = requests[0]?.id || requests[0]?._id || "req_demo";
              const remCap = trk.remainingCapacityKg ?? m.availableCapacityKg;
              const isFullyBooked = remCap < Number(shipmentWeight);

              return (
                <div key={idx} className="bhm-match-card" id={`match-card-${idx}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <strong style={{ fontSize: 16, color: "#15803d" }}>
                        ?? Truck {m.vehicleNumber} ({trk.driverName || m.driverName})
                      </strong>
                      <div style={{ fontSize: 12, color: "#475569", marginTop: 2 }}>
                        Route: <strong>{m.route}</strong> &middot; Distance: <strong>~{m.estimatedDistanceKm} km</strong>
                      </div>
                    </div>
                    <span className={`gb-status-pill ${m.matchStatus === "ASSIGNED" ? "locked" : "active"}`}>
                      {m.matchStatus === "ASSIGNED" ? "? ASSIGNED" : "?? MATCHED (95% Match)"}
                    </span>
                  </div>

                  <div style={{ marginTop: 10, fontSize: 13 }}>
                    Remaining Capacity: <strong>{remCap} kg</strong> / {trk.totalCapacityKg || 1000} kg
                    <div className="bhm-cap-bar-bg">
                      <div
                        className="bhm-cap-bar-fill"
                        style={{ width: `${Math.max(0, Math.min(100, (remCap / (trk.totalCapacityKg || 1000)) * 100))}%` }}
                      />
                    </div>
                  </div>

                  <div style={{ marginTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 12, color: isFullyBooked ? "#dc2626" : "#166534", fontWeight: 700 }}>
                      {isFullyBooked ? "? Capacity exceeded (Overbooking blocked)" : `? Can fit ${shipmentWeight} kg load`}
                    </span>

                    {m.matchStatus !== "ASSIGNED" && (
                      <button
                        id={`btn-assign-truck-${idx}`}
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleAssignShipment(reqId, m.truckId)}
                        disabled={loading || isFullyBooked}
                      >
                        {isFullyBooked ? "Capacity Full" : "Assign Shipment"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Register Returning Truck */}
      {activeTab === "trucks" && (
        <form onSubmit={handlePostTruck} className="gb-create-box">
          <h4 style={{ fontSize: 15, fontWeight: 800, color: "#0369a1", margin: "0 0 12px 0" }}>
            ?? Mark Truck Return Journey AVAILABLE FOR BACKHAUL
          </h4>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 12 }}>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Vehicle Number</span>
              <input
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
              <select className="field-input" value={vehType} onChange={(e) => setVehType(e.target.value)}>
                <option value="truck">Truck</option>
                <option value="tempo">Tempo</option>
                <option value="miniTruck">Mini Truck</option>
                <option value="van">Van</option>
              </select>
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Return Starting City</span>
              <input
                type="text"
                className="field-input"
                value={returnFrom}
                onChange={(e) => setReturnFrom(e.target.value)}
                placeholder="e.g. Mumbai"
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Destination Village</span>
              <input
                type="text"
                className="field-input"
                value={returnTo}
                onChange={(e) => setReturnTo(e.target.value)}
                placeholder="e.g. Nashik"
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Total Capacity (kg)</span>
              <input
                type="number"
                className="field-input"
                min="1"
                value={totalCap}
                onChange={(e) => setTotalCap(e.target.value)}
                required
              />
            </label>

            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Available Return Date</span>
              <input
                type="date"
                className="field-input"
                value={availDate}
                onChange={(e) => setAvailDate(e.target.value)}
              />
            </label>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%", padding: "10px", fontWeight: 700 }}
            disabled={loading}
          >
            {loading ? "Posting Return Journey..." : "?? Mark AVAILABLE FOR BACKHAUL"}
          </button>
        </form>
      )}

      {/* Active Backhaul Trucks List */}
      <div style={{ marginTop: 20 }}>
        <h4 style={{ fontSize: 15, fontWeight: 800, color: "#334155", marginBottom: 8 }}>
          ?? Active Trucks Available for Backhaul ({trucks.length})
        </h4>

        <div className="bhm-grid">
          {trucks.map((trk) => (
            <div className="bhm-card" key={trk.id || trk._id} id={`truck-card-${trk.id || trk._id}`}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>{trk.vehicleNumber} ({trk.driverName})</strong>
                <span className={`gb-status-pill ${trk.status === "available" ? "active" : "locked"}`}>
                  {trk.status?.toUpperCase()}
                </span>
              </div>
              <div style={{ fontSize: 12, color: "#64748b" }}>
                Route: <strong>{trk.returnFromLocation} &rarr; {trk.returnToVillage}</strong>
                <br />
                Available Date: {new Date(trk.availableDate || Date.now()).toLocaleDateString("en-IN")}
              </div>
              <div style={{ fontSize: 12, color: "#166534", fontWeight: 700, marginTop: 4 }}>
                Remaining Capacity: {trk.remainingCapacityKg} kg / {trk.totalCapacityKg} kg
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
