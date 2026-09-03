import { useState, useEffect, useCallback } from "react";
import { getToken } from "../api/auth.js";

function formatINR(n) {
  return `\u20b9${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function FairPriceAuditor() {
  const [cropName, setCropName] = useState("Tomato");
  const [quantity, setQuantity] = useState("10");
  const [paidPricePerKg, setPaidPricePerKg] = useState("22");
  const [mandiLocation, setMandiLocation] = useState("Azadpur Mandi, Delhi");
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [currentAudit, setCurrentAudit] = useState(null);

  const [auditsHistory, setAuditsHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/audits", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.audits) {
        setAuditsHistory(data.audits);
      }
    } catch {
      // ignore network glitch
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleAuditSubmit(e) {
    e.preventDefault();
    setErrorMsg("");
    setCurrentAudit(null);

    const q = Number(quantity);
    const p = Number(paidPricePerKg);

    if (!cropName.trim()) {
      setErrorMsg("Please enter a crop/product name.");
      return;
    }
    if (!Number.isFinite(q) || q <= 0) {
      setErrorMsg("Quantity must be a positive number greater than 0.");
      return;
    }
    if (!Number.isFinite(p) || p < 0) {
      setErrorMsg("Paid price per kg cannot be negative.");
      return;
    }

    setLoading(true);
    const token = getToken();

    try {
      const res = await fetch("/api/audits", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cropName: cropName.trim(),
          quantity: q,
          paidPricePerKg: p,
          purchaseDate,
          mandiLocation: mandiLocation.trim(),
        }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.success && data.audit) {
        setCurrentAudit(data.audit);
        loadHistory();
      } else {
        setErrorMsg(data.message || "Could not complete price audit. Please try again.");
      }
    } catch {
      setLoading(false);
      setErrorMsg("Network error connecting to APMC Mandi price server.");
    }
  }

  function getStatusClass(statusLabel) {
    if (statusLabel === "Fair Price") return "fair";
    if (statusLabel === "Slightly Above") return "slightly";
    return "overcharged";
  }

  return (
    <div className="fpa-box" id="fair-price-auditor">
      <div className="fpa-header">
        <span style={{ fontSize: 24 }}>??</span>
        <h3>Fair-Price Auditor / Mandi Benchmark Help Box</h3>
      </div>

      <div className="fpa-help-note">
        ?? <strong>Audit Offline Purchases:</strong> Record your produce purchase price and instantly check it against today’s real APMC/mandi benchmark rates. Check if you got a <strong>Fair Price</strong> or were <strong>Overcharged</strong>.
      </div>

      <form onSubmit={handleAuditSubmit}>
        <div className="fpa-form-grid">
          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Crop / Product</span>
            <input
              id="auditor-crop"
              type="text"
              className="field-input"
              value={cropName}
              onChange={(e) => setCropName(e.target.value)}
              placeholder="e.g. Tomato, Onion, Potato, Wheat"
              required
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Quantity Purchased (kg)</span>
            <input
              id="auditor-qty"
              type="number"
              className="field-input"
              min="0.1"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Paid Price per kg (?)</span>
            <input
              id="auditor-price"
              type="number"
              className="field-input"
              min="0"
              step="any"
              value={paidPricePerKg}
              onChange={(e) => setPaidPricePerKg(e.target.value)}
              required
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">APMC Mandi / Location</span>
            <input
              id="auditor-location"
              type="text"
              className="field-input"
              value={mandiLocation}
              onChange={(e) => setMandiLocation(e.target.value)}
              placeholder="e.g. Azadpur Mandi"
            />
          </label>

          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Purchase Date</span>
            <input
              id="auditor-date"
              type="date"
              className="field-input"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
            />
          </label>
        </div>

        {errorMsg && <div className="form-error" style={{ marginBottom: 12 }}>{errorMsg}</div>}

        <button
          id="btn-run-audit"
          type="submit"
          className="btn btn-primary"
          style={{ width: "100%", padding: "11px", fontWeight: 700, fontSize: 14 }}
          disabled={loading}
        >
          {loading ? "Fetching Real APMC Mandi Benchmark..." : "?? Run Fair-Price Audit"}
        </button>
      </form>

      {/* Audit Result Display */}
      {currentAudit && (
        <div className={`fpa-result-card ${getStatusClass(currentAudit.statusLabel)}`} id="audit-result-display">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
              Audit Summary for {currentAudit.cropName} ({currentAudit.quantity} kg)
            </h4>
            <span className={`fpa-status-badge ${getStatusClass(currentAudit.statusLabel)}`}>
              {currentAudit.statusLabel === "Fair Price" ? "? " : "?? "}
              {currentAudit.statusLabel}
            </span>
          </div>

          <div className="fpa-metrics-grid">
            <div className="fpa-metric-item">
              <div className="fpa-metric-label">Paid Rate</div>
              <div className="fpa-metric-val">{formatINR(currentAudit.paidPricePerKg)}/kg</div>
            </div>
            <div className="fpa-metric-item">
              <div className="fpa-metric-label">APMC Benchmark</div>
              <div className="fpa-metric-val" style={{ color: "#2563eb" }}>{formatINR(currentAudit.benchmarkRatePerKg)}/kg</div>
            </div>
            <div className="fpa-metric-item">
              <div className="fpa-metric-label">Total Difference</div>
              <div className="fpa-metric-val" style={{ color: currentAudit.difference > 0 ? "#dc2626" : "#16a34a" }}>
                {currentAudit.difference > 0 ? `+${formatINR(currentAudit.difference)}` : formatINR(currentAudit.difference)}
              </div>
            </div>
            <div className="fpa-metric-item">
              <div className="fpa-metric-label">Overcharge %</div>
              <div className="fpa-metric-val" style={{ color: currentAudit.overchargePercent > 0 ? "#dc2626" : "#16a34a" }}>
                {currentAudit.overchargePercent > 0 ? `+${currentAudit.overchargePercent}%` : `${currentAudit.overchargePercent}%`}
              </div>
            </div>
          </div>

          <div className={`fpa-explanation-box ${getStatusClass(currentAudit.statusLabel)}`}>
            ?? <strong>Explanation:</strong> {currentAudit.explanation}
          </div>
        </div>
      )}

      {/* Previous Audits History */}
      <div style={{ marginTop: 24 }}>
        <h4 style={{ fontSize: 15, fontWeight: 700, color: "#334155", marginBottom: 8 }}>
          ?? Your Previous Price Audit Records ({auditsHistory.length})
        </h4>

        {historyLoading && <p style={{ fontSize: 13, color: "#64748b" }}>Loading previous audit history...</p>}

        {!historyLoading && auditsHistory.length === 0 && (
          <p style={{ fontSize: 13, color: "#94a3b8" }}>No previous audit records found. Run an audit above to save records.</p>
        )}

        <div className="fpa-history-list">
          {auditsHistory.map((audit) => (
            <div className="fpa-history-item" key={audit.id || audit._id} id={`audit-record-${audit.id || audit._id}`}>
              <div>
                <strong>{audit.cropName}</strong> &middot; {audit.quantity} kg @ {formatINR(audit.paidPricePerKg)}/kg
                <br />
                <span style={{ fontSize: 11, color: "#64748b" }}>
                  ?? {audit.mandiLocation || "Mandi"} &middot; APMC Benchmark: {formatINR(audit.benchmarkRatePerKg)}/kg &middot; {new Date(audit.purchaseDate || audit.createdAt).toLocaleDateString("en-IN")}
                </span>
              </div>
              <div>
                <span className={`fpa-status-badge ${getStatusClass(audit.statusLabel)}`}>
                  {audit.statusLabel}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
