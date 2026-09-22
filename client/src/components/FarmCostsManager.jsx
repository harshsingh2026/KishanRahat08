import { useState, useEffect } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import {
  fetchFarmExpenses,
  createFarmExpense,
  updateFarmExpense,
  deleteFarmExpense,
  updateCropProductionTarget,
  fetchMandiBenchmark,
} from "../api/farmCosts.js";

const EXPENSE_CATEGORIES = [
  { id: "Seed", label: "🌱 Seed", color: "#16a34a", bg: "#dcfce7" },
  { id: "Fertilizer", label: "🧪 Fertilizer", color: "#2563eb", bg: "#dbeafe" },
  { id: "Pesticide", label: "🛡️ Pesticide", color: "#9333ea", bg: "#f3e8ff" },
  { id: "Labour", label: "👥 Labour", color: "#d97706", bg: "#fef3c7" },
  { id: "Irrigation", label: "💧 Irrigation", color: "#0284c7", bg: "#e0f2fe" },
  { id: "Transport", label: "🚚 Transport", color: "#ea580c", bg: "#ffedd5" },
  { id: "Other", label: "📦 Other", color: "#475569", bg: "#f1f5f9" },
];

const COMMON_CROPS = [
  "Tomato",
  "Wheat",
  "Rice / Paddy",
  "Potato",
  "Onion",
  "Cotton",
  "Soybean",
  "Maize / Corn",
  "Mustard",
  "Gram / Chana",
  "Sugarcane",
  "Chilli",
  "Brinjal / Eggplant",
  "Cabbage",
  "Cauliflower",
];

export default function FarmCostsManager({ farmerLocation, farmerLat, farmerLng }) {
  const { t } = useLanguage();

  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState({
    totalCost: 0,
    byCategory: {},
    expectedProductionKg: 0,
    costPerKg: 0,
    breakEvenPricePerKg: 0,
    crop: "All Crops",
    distinctCrops: [],
  });
  const [selectedCrop, setSelectedCrop] = useState("All Crops");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Mandi Benchmark state (real Agmarknet rate only)
  const [mandiBenchmark, setMandiBenchmark] = useState(null);
  const [mandiLoading, setMandiLoading] = useState(false);

  // Modal / Form state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [formData, setFormData] = useState({
    crop: "Tomato",
    category: "Seed",
    amount: "",
    date: new Date().toISOString().split("T")[0],
    description: "",
    expectedProductionKg: "",
  });
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Inline expected production edit
  const [isEditingProduction, setIsEditingProduction] = useState(false);
  const [prodInputValue, setProdInputValue] = useState("");
  const [prodSaving, setProdSaving] = useState(false);

  // Load expenses on mount and when selectedCrop changes
  useEffect(() => {
    loadExpenses(selectedCrop);
  }, [selectedCrop]);

  // Query Mandi Benchmark when selected crop changes
  useEffect(() => {
    if (selectedCrop && selectedCrop !== "All Crops") {
      setMandiLoading(true);
      fetchMandiBenchmark(selectedCrop, { lat: farmerLat, lng: farmerLng })
        .then((res) => {
          setMandiLoading(false);
          if (res.ok && res.data) {
            setMandiBenchmark(res.data);
          } else {
            setMandiBenchmark(null);
          }
        })
        .catch(() => {
          setMandiLoading(false);
          setMandiBenchmark(null);
        });
    } else {
      setMandiBenchmark(null);
      setMandiLoading(false);
    }
  }, [selectedCrop, farmerLat, farmerLng]);

  async function loadExpenses(cropFilter) {
    setLoading(true);
    setError("");
    try {
      const res = await fetchFarmExpenses({ crop: cropFilter === "All Crops" ? undefined : cropFilter });
      setLoading(false);
      if (res.ok && res.data?.success) {
        setExpenses(res.data.expenses || []);
        setSummary(res.data.summary || {});
        setProdInputValue(String(res.data.summary?.expectedProductionKg || ""));
      } else {
        setError(res.data?.message || "Could not load farm costs.");
      }
    } catch (err) {
      setLoading(false);
      setError("Failed to connect to server. Please try again.");
    }
  }

  function handleOpenCreateForm() {
    setEditingExpenseId(null);
    setFormData({
      crop: selectedCrop !== "All Crops" ? selectedCrop : "Tomato",
      category: "Seed",
      amount: "",
      date: new Date().toISOString().split("T")[0],
      description: "",
      expectedProductionKg: summary.expectedProductionKg > 0 ? String(summary.expectedProductionKg) : "",
    });
    setFormError("");
    setIsFormOpen(true);
  }

  function handleOpenEditForm(exp) {
    setEditingExpenseId(exp.id || exp._id);
    setFormData({
      crop: exp.crop || "Tomato",
      category: exp.category || "Seed",
      amount: String(exp.amount || ""),
      date: exp.date ? new Date(exp.date).toISOString().split("T")[0] : new Date().toISOString().split("T")[0],
      description: exp.description || "",
      expectedProductionKg: exp.expectedProductionKg ? String(exp.expectedProductionKg) : "",
    });
    setFormError("");
    setIsFormOpen(true);
  }

  async function handleSaveExpense(e) {
    e.preventDefault();
    setFormError("");

    if (!formData.crop || !formData.crop.trim()) {
      setFormError("Please enter or select a crop name.");
      return;
    }
    const amt = Number(formData.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError("Please enter a valid expense amount greater than ₹0.");
      return;
    }

    setFormSubmitting(true);
    try {
      const payload = {
        crop: formData.crop.trim(),
        category: formData.category,
        amount: amt,
        date: formData.date,
        description: formData.description.trim(),
        expectedProductionKg: formData.expectedProductionKg ? Number(formData.expectedProductionKg) : 0,
      };

      let res;
      if (editingExpenseId) {
        res = await updateFarmExpense(editingExpenseId, payload);
      } else {
        res = await createFarmExpense(payload);
      }

      setFormSubmitting(false);
      if (res.ok && res.data?.success) {
        setIsFormOpen(false);
        setSuccessMsg(editingExpenseId ? "Expense updated successfully!" : "Expense recorded successfully!");
        setTimeout(() => setSuccessMsg(""), 3500);
        loadExpenses(selectedCrop);
      } else {
        setFormError(res.data?.message || "Could not save expense.");
      }
    } catch (err) {
      setFormSubmitting(false);
      setFormError("Network error. Please try again.");
    }
  }

  async function handleDeleteExpense(id) {
    if (!window.confirm("Are you sure you want to delete this expense record?")) {
      return;
    }
    try {
      const res = await deleteFarmExpense(id);
      if (res.ok && res.data?.success) {
        setSuccessMsg("Expense deleted successfully.");
        setTimeout(() => setSuccessMsg(""), 3000);
        loadExpenses(selectedCrop);
      } else {
        alert(res.data?.message || "Could not delete expense.");
      }
    } catch (err) {
      alert("Network error. Please try again.");
    }
  }

  async function handleSaveExpectedProduction() {
    const val = Number(prodInputValue);
    if (!Number.isFinite(val) || val < 0) {
      alert("Please enter a valid non-negative number for expected production in kg.");
      return;
    }
    if (selectedCrop === "All Crops") {
      alert("Please select a specific crop tab (e.g., Tomato) to set its expected production target.");
      return;
    }

    setProdSaving(true);
    try {
      const res = await updateCropProductionTarget(selectedCrop, val);
      setProdSaving(false);
      if (res.ok && res.data?.success) {
        setIsEditingProduction(false);
        setSuccessMsg(`Expected production updated for ${selectedCrop}!`);
        setTimeout(() => setSuccessMsg(""), 3000);
        loadExpenses(selectedCrop);
      } else {
        alert(res.data?.message || "Could not update expected production.");
      }
    } catch (err) {
      setProdSaving(false);
      alert("Network error. Please try again.");
    }
  }

  const allCropsList = Array.from(
    new Set(["All Crops", ...((summary.distinctCrops || []).filter(Boolean)), ...COMMON_CROPS])
  );

  const totalCost = Number(summary.totalCost || 0);
  const expectedKg = Number(summary.expectedProductionKg || 0);
  const breakEvenPerKg = expectedKg > 0 ? Number((totalCost / expectedKg).toFixed(2)) : 0;

  return (
    <div id="farm-costs-manager" className="section-card" style={{ padding: "24px", maxWidth: "1100px", margin: "0 auto" }}>
      {/* ── Header ─────────────────────────────────────────── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "16px", marginBottom: "20px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "28px" }}>📊</span>
            <h2 style={{ margin: 0, fontSize: "24px", color: "#0f172a", fontWeight: 800 }}>
              {t("farmCostsTitle") || "Farm Costs & Break-Even Tracker"}
            </h2>
          </div>
          <p style={{ color: "#64748b", margin: "6px 0 0", fontSize: "14px" }}>
            Track input expenses (seeds, fertilizer, labour, transport) and calculate your true break-even selling price per kg.
          </p>
        </div>

        <button
          type="button"
          id="btn-add-farm-expense"
          className="btn btn-primary"
          onClick={handleOpenCreateForm}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            background: "linear-gradient(135deg, #16a34a 0%, #15803d 100%)",
            border: "none",
            borderRadius: "10px",
            padding: "10px 18px",
            fontSize: "14px",
            fontWeight: 700,
            boxShadow: "0 2px 8px rgba(22, 163, 74, 0.25)",
            cursor: "pointer",
          }}
        >
          ➕ Record New Expense
        </button>
      </div>

      {successMsg && (
        <div className="form-ok" style={{ marginBottom: "16px", padding: "12px 16px", borderRadius: "8px" }}>
          ✅ {successMsg}
        </div>
      )}

      {error && (
        <div className="form-error" style={{ marginBottom: "16px", padding: "12px 16px", borderRadius: "8px" }}>
          ⚠️ {error}
        </div>
      )}

      {/* ── Crop Selection Tabs ───────────────────────────── */}
      <div style={{ marginBottom: "20px", overflowX: "auto", paddingBottom: "4px" }}>
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "nowrap" }}>
          <span style={{ fontSize: "13px", fontWeight: 700, color: "#475569", marginRight: "4px", whiteSpace: "nowrap" }}>
            Filter Crop:
          </span>
          {allCropsList.slice(0, 10).map((cropName) => {
            const isActive = selectedCrop === cropName;
            return (
              <button
                key={cropName}
                type="button"
                id={`tab-crop-${cropName.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                onClick={() => setSelectedCrop(cropName)}
                style={{
                  padding: "6px 14px",
                  borderRadius: "20px",
                  fontSize: "13px",
                  fontWeight: isActive ? 700 : 500,
                  background: isActive ? "#16a34a" : "#f1f5f9",
                  color: isActive ? "#ffffff" : "#334155",
                  border: isActive ? "1px solid #15803d" : "1px solid #cbd5e1",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "all 0.15s ease",
                }}
              >
                {cropName === "All Crops" ? "🌐 All Crops" : `🌾 ${cropName}`}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Key Financial & Break-Even Metric Cards ────────── */}
      <div
        id="farm-cost-summary-cards"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "14px",
          marginBottom: "24px",
        }}
      >
        {/* Total Cost */}
        <div
          style={{
            background: "linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)",
            border: "1.5px solid #cbd5e1",
            borderRadius: "14px",
            padding: "16px 18px",
            boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
              💰 Total Farm Cost
            </span>
            <span style={{ fontSize: "18px" }}>💵</span>
          </div>
          <div id="stat-total-cost" style={{ fontSize: "26px", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            ₹{totalCost.toLocaleString("en-IN")}
          </div>
          <span style={{ fontSize: "12px", color: "#64748b" }}>
            {selectedCrop === "All Crops" ? "Summed across all crops" : `Expenses for ${selectedCrop}`}
          </span>
        </div>

        {/* Expected Production */}
        <div
          style={{
            background: "linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)",
            border: "1.5px solid #93c5fd",
            borderRadius: "14px",
            padding: "16px 18px",
            boxShadow: "0 2px 6px rgba(37,99,235,0.05)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 700, color: "#1e40af", textTransform: "uppercase" }}>
              ⚖️ Expected Production
            </span>
            <button
              type="button"
              id="btn-edit-production-target"
              onClick={() => {
                if (selectedCrop === "All Crops") {
                  alert("Please select a specific crop to edit its expected harvest target.");
                } else {
                  setIsEditingProduction(!isEditingProduction);
                }
              }}
              style={{
                background: "#ffffff",
                border: "1px solid #93c5fd",
                borderRadius: "6px",
                padding: "2px 8px",
                fontSize: "11px",
                fontWeight: 700,
                color: "#1d4ed8",
                cursor: "pointer",
              }}
            >
              {isEditingProduction ? "Cancel" : "✏️ Edit"}
            </button>
          </div>

          {isEditingProduction ? (
            <div style={{ marginTop: "6px", display: "flex", gap: "6px" }}>
              <input
                type="number"
                id="input-expected-production"
                value={prodInputValue}
                onChange={(e) => setProdInputValue(e.target.value)}
                placeholder="kg"
                style={{
                  width: "100px",
                  padding: "4px 8px",
                  borderRadius: "6px",
                  border: "1.5px solid #2563eb",
                  fontSize: "15px",
                  fontWeight: 700,
                }}
              />
              <button
                type="button"
                id="btn-save-production-target"
                onClick={handleSaveExpectedProduction}
                disabled={prodSaving}
                style={{
                  background: "#2563eb",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "4px 10px",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {prodSaving ? "..." : "Save"}
              </button>
            </div>
          ) : (
            <div id="stat-expected-production" style={{ fontSize: "26px", fontWeight: 800, color: "#1d4ed8", marginTop: "6px" }}>
              {expectedKg > 0 ? `${expectedKg.toLocaleString("en-IN")} kg` : "—"}
            </div>
          )}

          <span style={{ fontSize: "12px", color: "#3b82f6" }}>
            {expectedKg > 0
              ? `${(expectedKg / 100).toFixed(1)} quintals target harvest`
              : selectedCrop === "All Crops"
              ? "Select a crop tab to set target"
              : "Tap Edit to set target harvest kg"}
          </span>
        </div>

        {/* Break-Even Price */}
        <div
          style={{
            background: "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)",
            border: "1.5px solid #86efac",
            borderRadius: "14px",
            padding: "16px 18px",
            boxShadow: "0 2px 6px rgba(22,163,74,0.08)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 700, color: "#166534", textTransform: "uppercase" }}>
              🎯 Break-Even Price
            </span>
            <span style={{ fontSize: "18px" }}>🏷️</span>
          </div>
          <div id="stat-break-even-price" style={{ fontSize: "26px", fontWeight: 800, color: "#15803d", marginTop: "6px" }}>
            {expectedKg > 0 ? `₹${breakEvenPerKg.toFixed(2)}/kg` : "—"}
          </div>
          <span style={{ fontSize: "12px", color: "#16a34a" }}>
            {expectedKg > 0
              ? `₹${(breakEvenPerKg * 100).toFixed(0)} / quintal min selling price`
              : "Requires expected production kg"}
          </span>
        </div>

        {/* Mandi Benchmark (Real Data Only) */}
        <div
          style={{
            background: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)",
            border: "1.5px solid #fde68a",
            borderRadius: "14px",
            padding: "16px 18px",
            boxShadow: "0 2px 6px rgba(217,119,6,0.05)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 700, color: "#92400e", textTransform: "uppercase" }}>
              🏛️ Mandi Benchmark
            </span>
            <span style={{ fontSize: "18px" }}>📈</span>
          </div>
          <div id="stat-mandi-benchmark" style={{ fontSize: "26px", fontWeight: 800, color: "#b45309", marginTop: "6px" }}>
            {mandiLoading ? (
              "Querying..."
            ) : mandiBenchmark ? (
              `₹${mandiBenchmark.pricePerKg.toFixed(2)}/kg`
            ) : selectedCrop === "All Crops" ? (
              "—"
            ) : (
              <span style={{ fontSize: "15px", color: "#a16207" }}>No live rate</span>
            )}
          </div>
          <span style={{ fontSize: "12px", color: "#b45309" }}>
            {mandiBenchmark ? (
              <span>
                🏛️ {mandiBenchmark.mandiName} {mandiBenchmark.arrivalDate ? `(${mandiBenchmark.arrivalDate})` : ""}
                {breakEvenPerKg > 0 && mandiBenchmark.pricePerKg > breakEvenPerKg && (
                  <strong style={{ color: "#15803d", display: "block", marginTop: "2px" }}>
                    +₹{(mandiBenchmark.pricePerKg - breakEvenPerKg).toFixed(2)}/kg profit window
                  </strong>
                )}
              </span>
            ) : selectedCrop === "All Crops" ? (
              "Select a crop to view mandi rate"
            ) : (
              "Agmarknet live query (no invented rates)"
            )}
          </span>
        </div>
      </div>

      {/* ── Category Breakdown Bars ───────────────────────── */}
      <div
        style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "14px",
          padding: "20px",
          marginBottom: "24px",
        }}
      >
        <h3 style={{ fontSize: "16px", fontWeight: 700, margin: "0 0 16px", color: "#1e293b", display: "flex", alignItems: "center", gap: "8px" }}>
          <span>🧾</span> Expense Breakdown by Category
        </h3>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px" }}>
          {EXPENSE_CATEGORIES.map((cat) => {
            const catAmount = Number(summary.byCategory?.[cat.id] || 0);
            const percentage = totalCost > 0 ? ((catAmount / totalCost) * 100).toFixed(1) : 0;

            return (
              <div
                key={cat.id}
                style={{
                  background: cat.bg,
                  borderRadius: "10px",
                  padding: "12px 14px",
                  border: `1px solid ${cat.color}33`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "13px", fontWeight: 700, color: cat.color }}>
                    {cat.label}
                  </span>
                  <span style={{ fontSize: "12px", fontWeight: 700, color: cat.color }}>
                    {percentage}%
                  </span>
                </div>
                <div style={{ fontSize: "17px", fontWeight: 800, color: "#1e293b", marginTop: "4px" }}>
                  ₹{catAmount.toLocaleString("en-IN")}
                </div>
                {/* Visual Progress Bar */}
                <div style={{ width: "100%", height: "4px", background: "#e2e8f0", borderRadius: "2px", marginTop: "6px", overflow: "hidden" }}>
                  <div style={{ width: `${percentage}%`, height: "100%", background: cat.color, borderRadius: "2px" }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Expense List Table / Grid ─────────────────────── */}
      <div
        style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "14px",
          padding: "20px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
          <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0, color: "#1e293b", display: "flex", alignItems: "center", gap: "8px" }}>
            <span>📜</span> Recorded Farm Expenses ({expenses.length})
          </h3>
          <button
            type="button"
            onClick={() => loadExpenses(selectedCrop)}
            style={{
              background: "#f8fafc",
              border: "1px solid #cbd5e1",
              borderRadius: "8px",
              padding: "6px 12px",
              fontSize: "12px",
              fontWeight: 600,
              color: "#475569",
              cursor: "pointer",
            }}
          >
            🔄 Refresh Records
          </button>
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: "30px", color: "#64748b" }}>
            Loading expense records...
          </div>
        ) : expenses.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "40px 20px",
              background: "#f8fafc",
              borderRadius: "10px",
              border: "1px dashed #cbd5e1",
            }}
          >
            <span style={{ fontSize: "36px" }}>🌱</span>
            <p style={{ fontWeight: 700, color: "#334155", margin: "10px 0 4px" }}>
              No expenses recorded yet for {selectedCrop}.
            </p>
            <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 16px" }}>
              Start by logging your seed, fertilizer, or labour costs to track your true break-even price.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleOpenCreateForm}
              style={{
                background: "#16a34a",
                border: "none",
                borderRadius: "8px",
                padding: "8px 16px",
                fontWeight: 700,
                fontSize: "13px",
              }}
            >
              ➕ Add First Expense
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gap: "10px" }}>
            {expenses.map((exp) => {
              const catObj = EXPENSE_CATEGORIES.find((c) => c.id === exp.category) || EXPENSE_CATEGORIES[6];
              const expDate = exp.date ? new Date(exp.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

              return (
                <div
                  key={exp.id || exp._id}
                  id={`expense-row-${exp.id || exp._id}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "14px 16px",
                    flexWrap: "wrap",
                    gap: "12px",
                  }}
                >
                  {/* Left: Info */}
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", flex: 1, minWidth: "240px" }}>
                    <span
                      style={{
                        background: catObj.bg,
                        color: catObj.color,
                        padding: "6px 12px",
                        borderRadius: "8px",
                        fontWeight: 700,
                        fontSize: "12px",
                        border: `1px solid ${catObj.color}33`,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {catObj.label}
                    </span>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <strong style={{ fontSize: "15px", color: "#0f172a" }}>🌾 {exp.crop}</strong>
                        <span style={{ fontSize: "12px", color: "#64748b" }}>· 📅 {expDate}</span>
                      </div>
                      {exp.description ? (
                        <p style={{ margin: "3px 0 0", fontSize: "13px", color: "#475569" }}>
                          "{exp.description}"
                        </p>
                      ) : (
                        <span style={{ fontSize: "12px", color: "#94a3b8", fontStyle: "italic" }}>No extra notes</span>
                      )}
                    </div>
                  </div>

                  {/* Right: Amount & Actions */}
                  <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontSize: "18px", fontWeight: 800, color: "#16a34a" }}>
                        ₹{Number(exp.amount).toLocaleString("en-IN")}
                      </div>
                      {exp.expectedProductionKg > 0 && (
                        <span style={{ fontSize: "11px", color: "#64748b" }}>
                          Target: {exp.expectedProductionKg} kg
                        </span>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        type="button"
                        id={`btn-edit-expense-${exp.id || exp._id}`}
                        onClick={() => handleOpenEditForm(exp)}
                        title="Edit Expense"
                        style={{
                          background: "#ffffff",
                          border: "1px solid #cbd5e1",
                          borderRadius: "6px",
                          padding: "6px 10px",
                          fontSize: "12px",
                          cursor: "pointer",
                          color: "#1e293b",
                        }}
                      >
                        ✏️ Edit
                      </button>
                      <button
                        type="button"
                        id={`btn-delete-expense-${exp.id || exp._id}`}
                        onClick={() => handleDeleteExpense(exp.id || exp._id)}
                        title="Delete Expense"
                        style={{
                          background: "#fef2f2",
                          border: "1px solid #fecaca",
                          borderRadius: "6px",
                          padding: "6px 10px",
                          fontSize: "12px",
                          cursor: "pointer",
                          color: "#dc2626",
                        }}
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Modal / Add or Edit Expense Form ───────────────── */}
      {isFormOpen && (
        <div
          id="modal-farm-expense"
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              padding: "24px",
              maxWidth: "500px",
              width: "100%",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
              border: "1px solid #e2e8f0",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                {editingExpenseId ? "✏️ Edit Farm Expense" : "➕ Record Farm Expense"}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  fontSize: "20px",
                  cursor: "pointer",
                  color: "#64748b",
                }}
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="form-error" style={{ marginBottom: "14px", padding: "10px" }}>
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveExpense} style={{ display: "grid", gap: "14px" }}>
              {/* Crop Field */}
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#334155", marginBottom: "4px" }}>
                  🌾 Crop Name *
                </label>
                <input
                  type="text"
                  id="input-expense-crop"
                  className="field-input"
                  value={formData.crop}
                  onChange={(e) => setFormData({ ...formData, crop: e.target.value })}
                  placeholder="e.g. Tomato, Wheat, Potato"
                  required
                  list="crop-datalist-options"
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                />
                <datalist id="crop-datalist-options">
                  {COMMON_CROPS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              {/* Expense Category */}
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#334155", marginBottom: "4px" }}>
                  🏷️ Expense Category *
                </label>
                <select
                  id="select-expense-category"
                  className="field-input"
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Amount & Date in 2 columns */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#334155", marginBottom: "4px" }}>
                    💰 Amount (₹) *
                  </label>
                  <input
                    type="number"
                    id="input-expense-amount"
                    className="field-input"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    placeholder="e.g. 2500"
                    min="1"
                    step="any"
                    required
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#334155", marginBottom: "4px" }}>
                    📅 Date *
                  </label>
                  <input
                    type="date"
                    id="input-expense-date"
                    className="field-input"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                  />
                </div>
              </div>

              {/* Expected Production (optional / break-even helper) */}
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#334155", marginBottom: "4px" }}>
                  ⚖️ Expected Harvest / Production (kg)
                </label>
                <input
                  type="number"
                  id="input-expense-production-kg"
                  className="field-input"
                  value={formData.expectedProductionKg}
                  onChange={(e) => setFormData({ ...formData, expectedProductionKg: e.target.value })}
                  placeholder="e.g. 2000"
                  min="0"
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                />
                <span style={{ fontSize: "11px", color: "#64748b" }}>
                  Used to compute your ₹/kg break-even threshold.
                </span>
              </div>

              {/* Description / Notes */}
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#334155", marginBottom: "4px" }}>
                  📝 Description &amp; Notes
                </label>
                <textarea
                  id="textarea-expense-description"
                  className="field-input"
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="e.g. Purchased 10 bags of NPK from local agro center."
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1" }}
                />
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "10px" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsFormOpen(false)}
                  style={{ padding: "8px 16px", borderRadius: "8px" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-submit-farm-expense"
                  className="btn btn-primary"
                  disabled={formSubmitting}
                  style={{
                    background: "#16a34a",
                    border: "none",
                    borderRadius: "8px",
                    padding: "8px 20px",
                    fontWeight: 700,
                  }}
                >
                  {formSubmitting ? "Saving..." : editingExpenseId ? "Update Expense" : "Save Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
