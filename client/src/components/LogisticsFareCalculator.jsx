import { useState, useEffect, useCallback } from "react";
import { getToken } from "../api/auth.js";

function formatINR(n) {
  return `\u20b9${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function LogisticsFareCalculator({ orderId = "ORD-GENERAL", onFareSaved }) {
  const [distanceKm, setDistanceKm] = useState("50");
  const [weightKg, setWeightKg] = useState("250");
  const [baseFare, setBaseFare] = useState("150");
  const [fuelRatePerKm, setFuelRatePerKm] = useState("12");
  const [proposedFare, setProposedFare] = useState("");

  const [loading, setLoading] = useState(false);
  const [calcResult, setCalcResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [fareHistory, setFareHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/logistics/fare/history", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.fares) {
        setFareHistory(data.fares);
      }
    } catch {
      // ignore
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleCalculate(e) {
    if (e) e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const dist = Number(distanceKm);
    const weight = Number(weightKg);

    if (!Number.isFinite(dist) || dist <= 0) {
      setErrorMsg("Please enter a valid distance greater than 0 km.");
      return;
    }
    if (!Number.isFinite(weight) || weight <= 0) {
      setErrorMsg("Please enter a valid shipment weight greater than 0 kg.");
      return;
    }

    setLoading(true);
    const token = getToken();

    try {
      const res = await fetch("/api/logistics/fare/calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          distanceKm: dist,
          weightKg: weight,
          baseFare: Number(baseFare) || 150,
          fuelRatePerKm: Number(fuelRatePerKm) || 12,
          proposedFare: proposedFare !== "" ? Number(proposedFare) : undefined,
        }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success && data.fare) {
        setCalcResult(data.fare);
      } else {
        setCalcResult(data.fare || null);
        setErrorMsg(data.message || "Failed to calculate fare.");
      }
    } catch {
      setLoading(false);
      setErrorMsg("Network error connecting to logistics fare server.");
    }
  }

  async function handleSaveFare(e) {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const dist = Number(distanceKm);
    const weight = Number(weightKg);

    if (!Number.isFinite(dist) || dist <= 0 || !Number.isFinite(weight) || weight <= 0) {
      setErrorMsg("Invalid distance or weight input.");
      return;
    }

    setLoading(true);
    const token = getToken();

    try {
      const res = await fetch("/api/logistics/fare/save", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId,
          distanceKm: dist,
          weightKg: weight,
          baseFare: Number(baseFare) || 150,
          fuelRatePerKm: Number(fuelRatePerKm) || 12,
          proposedFare: proposedFare !== "" ? Number(proposedFare) : undefined,
        }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success && data.fare) {
        setCalcResult(data.fare);
        setSuccessMsg(data.message || "Fare saved and approved!");
        loadHistory();
        if (onFareSaved) onFareSaved(data.fare);
      } else {
        setCalcResult(data.fare || null);
        setErrorMsg(data.message || "Fare validation failed.");
      }
    } catch {
      setLoading(false);
      setErrorMsg("Network error saving fare.");
    }
  }

  return (
    <div className="lfp-box" id="logistics-fare-calculator">
      <div className="lfp-header">
        <span style={{ fontSize: 24 }}>??</span>
        <h3>Platform-Enforced Standard Pricing for Logistics</h3>
      </div>

      <div className="dash-note" style={{ marginBottom: 14 }}>
        Deterministic formula: <strong>Base Fare + (Distance &times; Fuel Rate) + Weight Tier Charge</strong>. The platform enforces a strict <strong>&plusmn;10% pricing band</strong> around the calculated standard fare.
      </div>

      <form onSubmit={handleSaveFare}>
        <div className="lfp-form-grid">
          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Distance (km)</span>
            <input
              id="fare-distance-input"
              type="number"
              className="field-input"
              min="0.1"
              step="any"
              value={distanceKm}
              onChange={(e) => setDistanceKm(e.target.value)}
              placeholder="e.g. 50"
              required
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Shipment Weight (kg)</span>
            <input
              id="fare-weight-input"
              type="number"
              className="field-input"
              min="0.1"
              step="any"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder="e.g. 250"
              required
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Base Fare (?)</span>
            <input
              id="fare-base-input"
              type="number"
              className="field-input"
              min="0"
              value={baseFare}
              onChange={(e) => setBaseFare(e.target.value)}
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Fuel Rate (?/km)</span>
            <input
              id="fare-fuel-input"
              type="number"
              className="field-input"
              min="0"
              value={fuelRatePerKm}
              onChange={(e) => setFuelRatePerKm(e.target.value)}
            />
          </label>

          <label className="field" style={{ margin: 0, gridColumn: "1 / -1" }}>
            <span className="field-label">Optional Fare Override (Must be within &plusmn;10% Band)</span>
            <input
              id="fare-proposed-input"
              type="number"
              className="field-input"
              step="any"
              placeholder="Leave blank to use standard fare"
              value={proposedFare}
              onChange={(e) => setProposedFare(e.target.value)}
            />
          </label>
        </div>

        {errorMsg && <div className="form-error" style={{ marginBottom: 12 }}>{errorMsg}</div>}
        {successMsg && <div className="form-ok" style={{ marginBottom: 12 }}>{successMsg}</div>}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            id="btn-calc-fare"
            type="button"
            className="btn btn-outline"
            onClick={handleCalculate}
            disabled={loading}
          >
            ?? Preview Standard Fare
          </button>

          <button
            id="btn-save-fare"
            type="submit"
            className="btn btn-primary"
            disabled={loading}
          >
            {loading ? "Processing..." : "?? Approve & Save Fare to MongoDB"}
          </button>
        </div>
      </form>

      {/* Fare Breakdown Card */}
      {calcResult && (
        <div className="lfp-card" id="fare-breakdown-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "#0369a1" }}>
              Auditable Fare Calculation Breakdown
            </h4>
            <span className="lfp-band-pill">
              ??? Band: {formatINR(calcResult.minAllowedFare)} &ndash; {formatINR(calcResult.maxAllowedFare)}
            </span>
          </div>

          <table className="lfp-breakdown-table">
            <tbody>
              <tr>
                <td>?? Distance Charge ({calcResult.distanceKm} km &times; {formatINR(calcResult.fuelRatePerKm)}/km)</td>
                <td>{formatINR(calcResult.distanceCharge)}</td>
              </tr>
              <tr>
                <td>?? Weight Tier Charge ({calcResult.weightTierLabel || `${calcResult.shipmentWeightKg} kg`})</td>
                <td>{formatINR(calcResult.weightTierCharge)}</td>
              </tr>
              <tr>
                <td>?? Base Fare</td>
                <td>{formatINR(calcResult.baseFare)}</td>
              </tr>
              <tr style={{ background: "#e0f2fe", fontWeight: 800 }}>
                <td>??? Standard Fare (Deterministic Base)</td>
                <td style={{ color: "#0369a1", fontSize: 15 }}>{formatINR(calcResult.standardFare)}</td>
              </tr>
              <tr>
                <td>Allowed Minimum Fare (&minus;10%)</td>
                <td style={{ color: "#166534" }}>{formatINR(calcResult.minAllowedFare)}</td>
              </tr>
              <tr>
                <td>Allowed Maximum Fare (&plusmn;10%)</td>
                <td style={{ color: "#991b1b" }}>{formatINR(calcResult.maxAllowedFare)}</td>
              </tr>
              <tr style={{ background: "#dcfce7", fontSize: 16 }}>
                <td><strong>?? Final Approved Fare</strong></td>
                <td style={{ color: "#15803d", fontSize: 17 }}><strong>{formatINR(calcResult.finalApprovedFare || calcResult.standardFare)}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* History List */}
      <div style={{ marginTop: 24 }}>
        <h4 style={{ fontSize: 15, fontWeight: 700, color: "#334155", marginBottom: 8 }}>
          ?? Saved Logistics Fare History ({fareHistory.length})
        </h4>

        {historyLoading && <p style={{ fontSize: 13, color: "#64748b" }}>Loading saved fare history...</p>}

        {!historyLoading && fareHistory.length === 0 && (
          <p style={{ fontSize: 13, color: "#94a3b8" }}>No fare history recorded yet. Calculate and save a fare above.</p>
        )}

        {fareHistory.map((fare) => (
          <div key={fare.id || fare._id} className="lfp-history-item" id={`fare-record-${fare.id || fare._id}`}>
            <div>
              <strong>Order {fare.orderId}</strong> &middot; {fare.distanceKm} km &middot; {fare.shipmentWeightKg} kg
              <br />
              <span style={{ fontSize: 11, color: "#64748b" }}>
                Std: {formatINR(fare.standardFare)} &middot; Band: {formatINR(fare.minAllowedFare)}&ndash;{formatINR(fare.maxAllowedFare)} &middot; {new Date(fare.createdAt).toLocaleDateString("en-IN")}
              </span>
            </div>
            <div>
              <span style={{ fontWeight: 800, fontSize: 14, color: "#0369a1" }}>
                {formatINR(fare.finalApprovedFare)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
