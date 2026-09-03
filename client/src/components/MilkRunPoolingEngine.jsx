import { useState, useEffect, useCallback } from "react";
import { getToken } from "../api/auth.js";

export default function MilkRunPoolingEngine() {
  const [pickups, setPickups] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [truckCapacityKg, setTruckCapacityKg] = useState("1000");
  const [vehicleNumber, setVehicleNumber] = useState("MH12-TRK-900");
  const [destinationHub, setDestinationHub] = useState("Azadpur APMC Central Hub, Delhi");

  const [loading, setLoading] = useState(false);
  const [optimizedRoute, setOptimizedRoute] = useState(null);
  const [errMsg, setErrMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [trips, setTrips] = useState([]);
  const [tripsLoading, setTripsLoading] = useState(false);

  const loadPickupsAndTrips = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    try {
      const [pRes, tRes] = await Promise.all([
        fetch("/api/milk-run/pickups", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/milk-run/trips", { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const [pData, tData] = await Promise.all([pRes.json(), tRes.json()]);

      if (pRes.ok && pData.pickups) setPickups(pData.pickups);
      if (tRes.ok && tData.trips) setTrips(tData.trips);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadPickupsAndTrips();
  }, [loadPickupsAndTrips]);

  function togglePickupSelect(id) {
    setErrMsg(""); setSuccessMsg(""); setOptimizedRoute(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  // Calculate live selected weight
  const selectedWeight = pickups
    .filter((p) => selectedIds.includes(String(p.id || p._id)))
    .reduce((sum, p) => sum + p.quantityKg, 0);

  const capNum = Number(truckCapacityKg) || 1000;
  const isOverloaded = selectedWeight > capNum;

  // Run Backend Multi-Stop Route Optimizer
  async function handleOptimizeRoute(e) {
    if (e) e.preventDefault();
    setErrMsg(""); setSuccessMsg(""); setOptimizedRoute(null);

    if (selectedIds.length === 0) {
      setErrMsg("Please select at least one farmer pickup request to pool.");
      return;
    }
    if (isOverloaded) {
      setErrMsg(`Capacity overloaded: Total volume (${selectedWeight} kg) exceeds truck capacity (${capNum} kg).`);
      return;
    }

    setLoading(true);
    const token = getToken();

    try {
      const res = await fetch("/api/milk-run/optimize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          pickupRequestIds: selectedIds,
          truckCapacityKg: capNum,
          vehicleNumber,
          destinationHub,
        }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success) {
        setOptimizedRoute(data.optimizedRoute);
        setSuccessMsg(data.message);
      } else {
        setErrMsg(data.message || "Route optimization failed.");
      }
    } catch {
      setLoading(false);
      setErrMsg("Network error running route optimizer.");
    }
  }

  // Confirm Milk-Run Trip & save to MongoDB
  async function handleConfirmTrip(e) {
    e.preventDefault();
    setErrMsg(""); setSuccessMsg("");

    if (selectedIds.length === 0) {
      setErrMsg("Please select at least one farmer pickup request.");
      return;
    }

    setLoading(true);
    const token = getToken();

    try {
      const res = await fetch("/api/milk-run/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          pickupRequestIds: selectedIds,
          truckCapacityKg: capNum,
          vehicleNumber,
          destinationHub,
        }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success) {
        setSuccessMsg(data.message);
        setOptimizedRoute(null);
        setSelectedIds([]);
        loadPickupsAndTrips();
      } else {
        setErrMsg(data.message || "Trip confirmation failed.");
      }
    } catch {
      setLoading(false);
      setErrMsg("Network error confirming trip.");
    }
  }

  return (
    <div className="mrp-box" id="milk-run-pooling-engine">
      <div className="mrp-header">
        <span style={{ fontSize: 24 }}>??</span>
        <h3>Milk-Run Multi-Stop Pooling Engine</h3>
      </div>

      <p className="dash-note" style={{ marginBottom: 14 }}>
        Combine multiple smallholder farmer pickups along one optimized shared truck route to the same delivery hub. <strong>Maximizes truck fill-rate and cuts per-farmer logistics costs.</strong>
      </p>

      {/* Inputs for Truck & Hub */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 16 }}>
        <label className="field" style={{ margin: 0 }}>
          <span className="field-label">Truck Capacity (kg)</span>
          <input
            id="mr-capacity-input"
            type="number"
            className="field-input"
            min="100"
            value={truckCapacityKg}
            onChange={(e) => setTruckCapacityKg(e.target.value)}
          />
        </label>

        <label className="field" style={{ margin: 0 }}>
          <span className="field-label">Vehicle Number</span>
          <input
            id="mr-vehicle-input"
            type="text"
            className="field-input"
            value={vehicleNumber}
            onChange={(e) => setVehicleNumber(e.target.value)}
          />
        </label>

        <label className="field" style={{ margin: 0, gridColumn: "1 / -1" }}>
          <span className="field-label">Destination Delivery Hub</span>
          <input
            id="mr-hub-input"
            type="text"
            className="field-input"
            value={destinationHub}
            onChange={(e) => setDestinationHub(e.target.value)}
          />
        </label>
      </div>

      {/* Select Farmer Pickups List */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <h4 style={{ fontSize: 15, fontWeight: 800, color: "#1e293b", margin: 0 }}>
            ?? Select Eligible Farmer Pickups to Pool
          </h4>
          <span style={{ fontSize: 13, fontWeight: 700, color: isOverloaded ? "#dc2626" : "#15803d" }}>
            Total Selected: <strong>{selectedWeight} kg</strong> / {capNum} kg
          </span>
        </div>

        {pickups.map((p) => {
          const pid = String(p.id || p._id);
          const isSelected = selectedIds.includes(pid);
          const isAssigned = p.status === "ASSIGNED/POOLED";

          return (
            <div
              key={pid}
              className={`mrp-pickup-item ${isSelected ? "selected" : ""}`}
              onClick={() => !isAssigned && togglePickupSelect(pid)}
              style={{ cursor: isAssigned ? "not-allowed" : "pointer", opacity: isAssigned ? 0.6 : 1 }}
              id={`pickup-item-${pid}`}
            >
              <input
                type="checkbox"
                checked={isSelected || isAssigned}
                disabled={isAssigned}
                onChange={() => !isAssigned && togglePickupSelect(pid)}
              />
              <div style={{ flex: 1 }}>
                <strong>{p.farmerName}</strong> &middot; {p.cropName} (<strong>{p.quantityKg} kg</strong>)
                <br />
                <span style={{ fontSize: 12, color: "#64748b" }}>
                  ?? {p.pickupLocation} &rarr; ?? {p.destinationHub}
                </span>
              </div>
              <span className={`gb-status-pill ${isAssigned ? "locked" : "active"}`}>
                {isAssigned ? "POOLED" : "AVAILABLE"}
              </span>
            </div>
          );
        })}
      </div>

      {errMsg && <div className="form-error" style={{ marginBottom: 12 }}>{errMsg}</div>}
      {successMsg && <div className="form-ok" style={{ marginBottom: 12 }}>{successMsg}</div>}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button
          id="btn-optimize-milk-run"
          type="button"
          className="btn btn-outline"
          onClick={handleOptimizeRoute}
          disabled={loading || selectedIds.length === 0 || isOverloaded}
        >
          ? Run Backend Multi-Stop Route Optimizer
        </button>

        {optimizedRoute && (
          <button
            id="btn-confirm-milk-run"
            type="button"
            className="btn btn-primary"
            onClick={handleConfirmTrip}
            disabled={loading}
          >
            {loading ? "Confirming Trip..." : "? Confirm & Save Milk-Run Trip"}
          </button>
        )}
      </div>

      {/* Optimized Route Timeline Preview */}
      {optimizedRoute && (
        <div className="mrp-route-preview" id="milk-run-optimized-preview">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
            <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "#6d28d9" }}>
              ??? Optimized Multi-Stop Route Timeline
            </h4>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#5b21b6" }}>
              Total Distance: <strong>{optimizedRoute.totalDistanceKm} km</strong> &middot; Travel Time: <strong>~{optimizedRoute.estimatedDurationMins} mins</strong>
            </span>
          </div>

          <div className="mrp-timeline">
            {optimizedRoute.stops.map((stop) => (
              <div key={stop.stopIndex} className="mrp-stop-step">
                <strong>Stop {stop.stopIndex}: {stop.farmerName}</strong> &middot; Collect <strong>{stop.quantityKg} kg {stop.cropName}</strong>
                <br />
                <span style={{ fontSize: 12, color: "#64748b" }}>
                  ?? {stop.pickupLocation} &middot; Est. Arrival: {new Date(stop.estimatedArrival).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
            ))}

            <div className="mrp-stop-step" style={{ background: "#dcfce7", borderColor: "#16a34a" }}>
              ?? <strong>Final Delivery Hub: {optimizedRoute.destinationHub}</strong>
              <br />
              <span style={{ fontSize: 12, color: "#15803d" }}>
                Delivering combined <strong>{optimizedRoute.totalPooledQuantityKg} kg</strong> payload (Truck Remaining Capacity: {optimizedRoute.remainingCapacityKg} kg).
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Confirmed Trips History */}
      <div style={{ marginTop: 24 }}>
        <h4 style={{ fontSize: 15, fontWeight: 800, color: "#334155", marginBottom: 8 }}>
          ?? Confirmed Milk-Run Multi-Stop Trips ({trips.length})
        </h4>

        {tripsLoading && <p style={{ fontSize: 13, color: "#64748b" }}>Loading confirmed Milk-Run trips...</p>}

        {!tripsLoading && trips.length === 0 && (
          <p style={{ fontSize: 13, color: "#94a3b8" }}>No confirmed Milk-Run trips recorded yet. Select pickups and confirm a trip above.</p>
        )}

        {trips.map((trip) => (
          <div key={trip.id || trip._id} className="mrp-trip-card" id={`trip-card-${trip.id || trip._id}`}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>Trip Code: {trip.tripCode} ({trip.vehicleNumber})</strong>
              <span className="gb-status-pill locked">{trip.status?.toUpperCase()}</span>
            </div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
              Destination Hub: <strong>{trip.destinationHub}</strong> &middot; Stops: <strong>{trip.stops?.length || 0} Pickups</strong>
              <br />
              Pooled Quantity: <strong>{trip.totalPooledQuantityKg} kg</strong> / {trip.truckCapacityKg} kg &middot; Total Route: <strong>{trip.totalDistanceKm} km</strong> &middot; {new Date(trip.createdAt).toLocaleDateString("en-IN")}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
