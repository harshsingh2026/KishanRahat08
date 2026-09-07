import { useEffect, useState, useCallback, useRef } from "react";
import { Navigate, Link, useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useVoiceContext } from "../context/VoiceActionContext.jsx";
import { getToken } from "../api/auth.js";
import {
  searchListings,
  createRfq,
  listRfqs,
  createContract,
  listContracts,
  previewEscrow,
  updateContractStatus,
  selectLogistics,
  createCluster,
  listClusters,
  updateClusterStatus,
} from "../api/wholesaler.js";
import {
  listRfqOffers,
  updateRfqOfferStatus,
} from "../api/rfqs.js";
import RazorpayPaymentModal from "../components/RazorpayPaymentModal.jsx";

const QUANTITY_SLABS = [
  { key: "", labelKey: "wsQtySlabAny" },
  { key: "s_10_50", labelKey: "wsRfqSlab10_50", min: 10, max: 50 },
  { key: "s_50_100", labelKey: "wsRfqSlab50_100", min: 50, max: 100 },
  { key: "s_100_500", labelKey: "wsRfqSlab100_500", min: 100, max: 500 },
  { key: "s_500_plus", labelKey: "wsRfqSlab500", min: 500, max: null },
];

const GRADES = ["A", "B", "C", "premium"];
const GRADE_KEY = { A: "wsGradeA", B: "wsGradeB", C: "wsGradeC", premium: "wsGradePremium" };

const RFQ_STATUS_KEY = {
  open: "wsRfqStatusOpen",
  matched: "wsRfqStatusMatched",
  in_contract: "wsRfqStatusInContract",
  closed: "wsRfqStatusClosed",
  cancelled: "wsRfqStatusCancelled",
};

const CONTRACT_STATUS_KEY = {
  draft: "wsContractStatusDraft",
  active: "wsContractStatusActive",
  escrow_paid: "wsContractStatusEscrowPaid",
  in_progress: "wsContractStatusInProgress",
  awaiting_delivery: "wsContractStatusAwaitingDelivery",
  delivered: "wsContractStatusDelivered",
  completed: "wsContractStatusCompleted",
  cancelled: "wsContractStatusCancelled",
  disputed: "wsContractStatusDisputed",
};

/* ──── Wholesaler Feature Card Definitions ──── */
const WHOLESALER_FEATURE_DEFS = [
  {
    id: "rfq",
    titleKey: "featWsRfqTitle",
    descKey: "featWsRfqDesc",
    tagKey: "featWsRfqTag",
    icon: "\uD83D\uDCDD",
  },
  {
    id: "contract",
    titleKey: "featWsContractTitle",
    descKey: "featWsContractDesc",
    tagKey: "featWsContractTag",
    icon: "\uD83E\uDD1D",
  },
  {
    id: "cluster",
    titleKey: "featWsClusterTitle",
    descKey: "featWsClusterDesc",
    tagKey: "featWsClusterTag",
    icon: "\uD83D\uDCE6",
  },
  {
    id: "logistics",
    titleKey: "featWsLogisticsTitle",
    descKey: "featWsLogisticsDesc",
    tagKey: "featWsLogisticsTag",
    icon: "\uD83D\uDE9A",
  },
  {
    id: "payments",
    titleKey: "featWsPaymentsTitle",
    titleFallback: "Escrow & Advance Payments",
    descKey: "featWsPaymentsDesc",
    descFallback: "Pay Forward Contract 15% advances and review verified cryptographic receipts.",
    tagKey: "featWsPaymentsTag",
    tagFallback: "Razorpay Escrow",
    icon: "💳",
  },
];

function gradeLabel(t, grade) {
  return t(GRADE_KEY[grade] || "wsGradeAny");
}

function formatINR(n) {
  return `₹${Number(n || 0).toLocaleString("en-IN")}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// LogisticsPanel: inline panel for selecting PLATFORM or SELF_PICKUP logistics
// ─────────────────────────────────────────────────────────────────────────────
function LogisticsPanel({ contract, loading, onSelect, onClose }) {
  const [mode, setMode] = useState("");
  const [pickupLocation, setPickupLocation] = useState("");
  const [pickupDateTime, setPickupDateTime] = useState("");
  const [localError, setLocalError] = useState("");

  function handleConfirm() {
    if (!mode) {
      setLocalError("Please select a logistics mode before confirming.");
      return;
    }
    setLocalError("");
    onSelect(contract.id, mode, pickupLocation, pickupDateTime);
  }

  return (
    <div
      id={`logistics-panel-${contract.id}`}
      style={{
        marginTop: 12,
        padding: "16px 18px",
        background: "linear-gradient(135deg, #f5f3ff 0%, #eff6ff 100%)",
        border: "1.5px solid #c4b5fd",
        borderRadius: 12,
      }}
    >
      <p style={{ fontWeight: 700, fontSize: 14, color: "#4c1d95", marginBottom: 10 }}>
        🚚 Select Logistics Mode for <strong>{contract.contractNumber}</strong>
      </p>

      {/* Mode buttons */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <button
          id={`logistics-platform-${contract.id}`}
          type="button"
          onClick={() => setMode("PLATFORM")}
          style={{
            flex: 1,
            minWidth: 180,
            padding: "14px 16px",
            border: `2px solid ${mode === "PLATFORM" ? "#6366f1" : "#c7d2fe"}`,
            borderRadius: 10,
            background: mode === "PLATFORM" ? "#6366f1" : "#fff",
            color: mode === "PLATFORM" ? "#fff" : "#374151",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: 13,
            transition: "all 0.15s ease",
            textAlign: "left",
          }}
        >
          <div style={{ fontSize: 22, marginBottom: 4 }}>🏭</div>
          <div>Platform Managed Logistics</div>
          <div style={{ fontSize: 11, opacity: 0.8, marginTop: 3 }}>
            Platform automatically dispatches a delivery task
          </div>
        </button>

        <button
          id={`logistics-selfpickup-${contract.id}`}
          type="button"
          onClick={() => setMode("SELF_PICKUP")}
          style={{
            flex: 1,
            minWidth: 180,
            padding: "14px 16px",
            border: `2px solid ${mode === "SELF_PICKUP" ? "#16a34a" : "#bbf7d0"}`,
            borderRadius: 10,
            background: mode === "SELF_PICKUP" ? "#16a34a" : "#fff",
            color: mode === "SELF_PICKUP" ? "#fff" : "#374151",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: 13,
            transition: "all 0.15s ease",
            textAlign: "left",
          }}
        >
          <div style={{ fontSize: 22, marginBottom: 4 }}>🧑‍💼</div>
          <div>Self-Pickup</div>
          <div style={{ fontSize: 11, opacity: 0.8, marginTop: 3 }}>
            Wholesaler/driver picks up directly — digital gate-pass generated
          </div>
        </button>
      </div>

      {/* Optional pickup details */}
      {mode && (
        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "1fr 1fr", marginBottom: 12 }}>
          <label className="field" style={{ margin: 0 }}>
            <span className="field-label" style={{ fontSize: 12 }}>Pickup Location (optional)</span>
            <input
              type="text"
              className="field-input"
              value={pickupLocation}
              onChange={(e) => setPickupLocation(e.target.value)}
              placeholder="Farm address / gate no."
              style={{ fontSize: 13 }}
            />
          </label>
          <label className="field" style={{ margin: 0 }}>
            <span className="field-label" style={{ fontSize: 12 }}>Pickup Date &amp; Time (optional)</span>
            <input
              type="datetime-local"
              className="field-input"
              value={pickupDateTime}
              onChange={(e) => setPickupDateTime(e.target.value)}
              style={{ fontSize: 13 }}
            />
          </label>
        </div>
      )}

      {localError && (
        <div className="form-error" style={{ marginBottom: 8, fontSize: 13 }}>
          {localError}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          id={`logistics-confirm-${contract.id}`}
          type="button"
          className="btn btn-primary"
          style={{ fontSize: 13, padding: "8px 20px" }}
          onClick={handleConfirm}
          disabled={loading}
        >
          {loading ? "Processing…" : "✓ Confirm"}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={onClose}
          disabled={loading}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// GatePassCard: displays the digital gate-pass for SELF_PICKUP
// ─────────────────────────────────────────────────────────────────────────────
function GatePassCard({ gatePass, contract, user }) {
  if (!gatePass) return null;

  const rows = [
    ["Gate Pass ID", gatePass.gatePassId],
    ["Contract / Order ID", contract.contractNumber],
    ["Wholesaler", user?.wholesalerProfile?.businessName || user?.name || "—"],
    ["Crop", `${contract.cropName}${contract.variety ? ` (${contract.variety})` : ""}`],
    ["Quantity", `${contract.quantity} ${contract.unit}`],
    ["Pickup Location", gatePass.pickupLocation || "Farmer's farm (as per contract)"],
    [
      "Pickup Date/Time",
      gatePass.pickupDateTime
        ? new Date(gatePass.pickupDateTime).toLocaleString("en-IN")
        : "As agreed",
    ],
    ["Status", gatePass.status?.toUpperCase() || "ISSUED"],
  ];

  return (
    <div
      id={`gate-pass-${contract.id}`}
      style={{
        marginTop: 14,
        background: "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)",
        border: "2px solid #16a34a",
        borderRadius: 12,
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          background: "linear-gradient(90deg, #16a34a, #15803d)",
          padding: "12px 18px",
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <span style={{ fontSize: 24 }}>🎫</span>
        <div>
          <div style={{ color: "#fff", fontWeight: 800, fontSize: 15, letterSpacing: 0.5 }}>
            DIGITAL GATE-PASS
          </div>
          <div style={{ color: "#bbf7d0", fontSize: 11 }}>
            KishanRahat Platform &middot; Self-Pickup Authorization
          </div>
        </div>
        <div style={{ marginLeft: "auto", textAlign: "right" }}>
          <div
            style={{
              background: "#fff",
              color: "#16a34a",
              fontWeight: 800,
              fontSize: 11,
              padding: "3px 10px",
              borderRadius: 20,
              letterSpacing: 0.5,
            }}
          >
            {gatePass.status?.toUpperCase() || "ISSUED"}
          </div>
          <div style={{ color: "#bbf7d0", fontSize: 10, marginTop: 2 }}>
            Generated: {new Date(gatePass.generatedAt).toLocaleString("en-IN")}
          </div>
        </div>
      </div>

      {/* Body */}
      <div style={{ padding: "14px 18px", display: "grid", gap: 6 }}>
        {rows.map(([label, value]) => (
          <div
            key={label}
            style={{
              display: "flex",
              gap: 8,
              fontSize: 13,
              borderBottom: "1px dotted #bbf7d0",
              paddingBottom: 5,
            }}
          >
            <span style={{ color: "#166534", fontWeight: 600, minWidth: 160 }}>{label}:</span>
            <span
              style={{
                color: label === "Gate Pass ID" ? "#15803d" : "#1e293b",
                fontWeight: label === "Gate Pass ID" ? 800 : 400,
                fontFamily: label === "Gate Pass ID" ? "monospace" : "inherit",
                fontSize: label === "Gate Pass ID" ? 15 : 13,
              }}
            >
              {value}
            </span>
          </div>
        ))}
      </div>

      {/* Footer note */}
      <div
        style={{
          background: "#dcfce7",
          padding: "8px 18px",
          fontSize: 11,
          color: "#166534",
          borderTop: "1px solid #86efac",
        }}
      >
        ⚠️ Present this gate-pass at the farm/pickup point. Valid for one-time use only.
      </div>
    </div>
  );
}

/**
 * Protected Wholesaler Dashboard.
 *
 * Card-based hub interface displaying 4 main Wholesaler features:
 *  1. Reverse Demand RFQ / Post Requirement
 *  2. Forward Contract & Pre-Booking
 *  3. Multi-Farm Cluster Aggregation
 *  4. Flexible Logistics Switch
 */
export default function BuyerDashboard() {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { registerSectionActions, unregisterSectionActions, setCurrentSelection } = useVoiceContext();
  const [verifying, setVerifying] = useState(Boolean(getToken()));
  const [selectedFeature, setSelectedFeature] = useState(null);
  const activeSectionRef = useRef(null);

  // ── Geospatial discovery state ────────────────────────────────────────────
  const [lng, setLng] = useState(user?.coordinates?.[0]?.toString?.() ?? "");
  const [lat, setLat] = useState(user?.coordinates?.[1]?.toString?.() ?? "");
  const [radiusKm, setRadiusKm] = useState(50);
  const [grades, setGrades] = useState([]);
  const [slab, setSlab] = useState("");
  const [minQty, setMinQty] = useState("");
  const [maxQty, setMaxQty] = useState("");
  const [crop, setCrop] = useState("");
  const [sort, setSort] = useState("distance");
  const [listings, setListings] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");

  // ── Reverse Demand RFQ state ──────────────────────────────────────────────
  const [rfqForm, setRfqForm] = useState({
    cropName: "",
    variety: "",
    quantitySlab: "s_100_500",
    targetQuantity: "",
    unit: "quintal",
    qualityGrades: ["A", "premium"],
    maxPricePerUnit: "",
    radiusKm: 50,
    description: "",
    location: user?.coordinates ? `${user.coordinates[0]}, ${user.coordinates[1]}` : "",
    requiredDate: "",
  });
  const [broadcastLoading, setBroadcastLoading] = useState(false);
  const [broadcastMsg, setBroadcastMsg] = useState("");
  const [broadcastError, setBroadcastError] = useState("");
  const [rfqs, setRfqs] = useState([]);

  useEffect(() => {
    if (user?.coordinates && !rfqForm.location) {
      setRfqForm((prev) => ({
        ...prev,
        location: `${user.coordinates[0]}, ${user.coordinates[1]}`,
      }));
    }
  }, [user]);

  // ── RFQ Offers state ──────────────────────────────────────────────────────
  const [offersMap, setOffersMap] = useState({}); // { rfqId: [offers] }
  const [offersLoading, setOffersLoading] = useState({}); // { rfqId: bool }
  const [offersExpanded, setOffersExpanded] = useState({}); // { rfqId: bool }

  // ── Forward Contract state ────────────────────────────────────────────────
  const [contractForm, setContractForm] = useState({
    sellerId: "",
    cropName: "",
    variety: "",
    quantity: "",
    unit: "quintal",
    unitPrice: "",
    qualityGrade: "A",
    escrowPercent: 15,
    harvestDate: "",
    expectedDeliveryStart: "",
    expectedDeliveryEnd: "",
    notes: "",
  });
  const [escrowPreview, setEscrowPreview] = useState(null);
  const [contractLoading, setContractLoading] = useState(false);
  const [contractMsg, setContractMsg] = useState("");
  const [contractError, setContractError] = useState("");
  const [contracts, setContracts] = useState([]);

  // ── Cluster Aggregation state ──────────────────────────────────────────────
  const [clusterForm, setClusterForm] = useState({
    cropName: "",
    items: [], // { listingId, quantity, unitPrice }
    deliveryAddress: "",
    preferredDeliveryDate: "",
    notes: "",
  });
  const [clusterLoading, setClusterLoading] = useState(false);
  const [clusterMsg, setClusterMsg] = useState("");
  const [clusterError, setClusterError] = useState("");
  const [clusters, setClusters] = useState([]);
  const [selectedClusterCrop, setSelectedClusterCrop] = useState("");

  // ── Logistics Switch state ────────────────────────────────────────────────
  const [logisticsPanelId, setLogisticsPanelId] = useState(null);
  const [logisticsLoading, setLogisticsLoading] = useState({});
  const [logisticsError, setLogisticsError] = useState({});
  const [logisticsMsg, setLogisticsMsg] = useState({});
  const [gatePasses, setGatePasses] = useState({});
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [activePaymentDetails, setActivePaymentDetails] = useState(null);

  function handleCardClick(featureId) {
    if (selectedFeature === featureId) {
      setSelectedFeature(null);
    } else {
      setSelectedFeature(featureId);
      setTimeout(() => {
        if (activeSectionRef.current) {
          activeSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 50);
    }
  }

  useEffect(() => {
    if (!getToken()) {
      setVerifying(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        if (cancelled) return;
        if (res.status === 401) {
          logout();
          navigate("/buyer/login", { replace: true });
          return;
        }
        setVerifying(false);
      } catch {
        if (!cancelled) setVerifying(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [logout, navigate]);

  // Load my RFQs, contracts, and clusters once verified.
  useEffect(() => {
    if (verifying || !getToken()) return;
    let stale = false;
    (async () => {
      const resRfq = await listRfqs();
      if (!stale && resRfq.ok) setRfqs(resRfq.data.rfqs || []);
      const resContract = await listContracts();
      if (!stale && resContract.ok) setContracts(resContract.data.contracts || []);
      const resCluster = await listClusters();
      if (!stale && resCluster.ok) setClusters(resCluster.data.clusters || []);
    })();
    return () => {
      stale = true;
    };
  }, [verifying]);

  // Auto-run produce discovery search on initial load once verified
  useEffect(() => {
    if (!verifying && getToken()) {
      runSearch();
    }
  }, [verifying]);

  const runSearch = useCallback(async () => {
    setSearchLoading(true);
    setSearchError("");
    const params = { lng, lat, radiusKm, sort };
    if (grades.length > 0) params.grade = grades;
    if (slab) {
      const def = QUANTITY_SLABS.find((s) => s.key === slab);
      if (def) {
        if (def.min) params.minQty = def.min;
        if (def.max) params.maxQty = def.max;
      }
    } else {
      if (minQty) params.minQty = minQty;
      if (maxQty) params.maxQty = maxQty;
    }
    if (crop) params.crop = crop;
    const res = await searchListings(params);
    setSearchLoading(false);
    if (res.ok) {
      setListings(res.data.listings || []);
    } else {
      setListings([]);
      setSearchError(t("wsFacingError"));
    }
  }, [lng, lat, radiusKm, grades, slab, minQty, maxQty, crop, sort, t]);

  const toggleGrade = (g) => {
    setGrades((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  };

  const handleSelectListing = useCallback((item) => {
    if (!item) return;
    setCurrentSelection({
      type: "produce",
      id: item.id || item._id,
      title: `${item.cropName || "Produce"} ${item.variety ? `(${item.variety})` : ""}`.trim(),
      raw: item,
    });
    const harvest = item.harvestDate ? item.harvestDate.slice(0, 10) : "";
    setContractForm((f) => ({
      ...f,
      sellerId: item.sellerId || item.farmerName || item._id,
      cropName: item.cropName,
      variety: item.variety || "",
      quantity: String(item.quantity || ""),
      unit: item.unit || "kg",
      unitPrice: String(item.price || ""),
      qualityGrade: item.qualityGrade || "A",
      harvestDate: harvest,
      expectedDeliveryStart: harvest || f.expectedDeliveryStart,
      expectedDeliveryEnd: harvest ? (() => { const d = new Date(harvest); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10); })() : f.expectedDeliveryEnd,
    }));
  }, [setCurrentSelection]);

  useEffect(() => {
    registerSectionActions("marketplace", {
      onSearch: (q) => {
        let cropVal = "";
        if (typeof q === "string") cropVal = q;
        else if (q && typeof q === "object") cropVal = q.crop || q.cropName || (q.query !== "crops" ? q.query : "") || "";
        setCrop(cropVal);
        setTimeout(() => runSearch(), 50);
      },
      onSort: (sortField) => {
        if (sortField === "cheapest" || sortField === "price_asc") setSort("price_asc");
        else if (sortField === "highest" || sortField === "price_desc") setSort("price_desc");
        else setSort("distance");
        setTimeout(() => runSearch(), 50);
      },
      onFilter: (filterCriteria) => {
        if (filterCriteria.crop) setCrop(filterCriteria.crop);
        if (filterCriteria.slab) setSlab(filterCriteria.slab);
        setTimeout(() => runSearch(), 50);
      },
      onSelect: (itemOrQuery) => {
        if (typeof itemOrQuery === "object" && itemOrQuery) {
          handleSelectListing(itemOrQuery);
          return;
        }
        const queryStr = String(itemOrQuery || "").toLowerCase();
        const found = listings.find((l) => 
          (l.cropName && l.cropName.toLowerCase().includes(queryStr)) ||
          (l.variety && l.variety.toLowerCase().includes(queryStr))
        ) || listings[0];
        if (found) {
          handleSelectListing(found);
        }
      },
      onBook: (item) => {
        if (item) handleSelectListing(item);
        const contractFormEl = document.getElementById("contract-form-section");
        if (contractFormEl) contractFormEl.scrollIntoView({ behavior: "smooth" });
      },
      onOpen: (sub) => {
        if (["rfq", "contract", "cluster", "logistics"].includes(sub)) {
          setSelectedFeature(sub);
        }
      }
    });

    return () => {
      unregisterSectionActions("marketplace");
    };
  }, [registerSectionActions, unregisterSectionActions, runSearch, listings, handleSelectListing]);

  // ── RFQ handlers ──────────────────────────────────────────────────────────
  const updateRfq = (field, value) => {
    setRfqForm((f) => ({ ...f, [field]: value }));
    setBroadcastError("");
    setBroadcastMsg("");
  };

  async function handleBroadcast(e) {
    e.preventDefault();
    setBroadcastError("");
    setBroadcastMsg("");

    let loc = null;
    if (typeof rfqForm.location === "string" && rfqForm.location.trim()) {
      const parts = rfqForm.location.split(",").map((s) => Number(s.trim()));
      if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
        // Normalize [lng, lat]: in India, lng is ~68-98, lat is ~8-38
        if (parts[0] < 45 && parts[1] > 50) {
          loc = [parts[1], parts[0]];
        } else {
          loc = [parts[0], parts[1]];
        }
      }
    }
    if (!loc) {
      if (Array.isArray(user?.coordinates) && user.coordinates.length === 2 && (user.coordinates[0] !== 0 || user.coordinates[1] !== 0)) {
        loc = user.coordinates;
      } else {
        loc = [77.1724, 28.7087];
      }
    }

    setBroadcastLoading(true);
    const res = await createRfq({
      cropName: rfqForm.cropName,
      variety: rfqForm.variety,
      quantitySlab: rfqForm.quantitySlab,
      targetQuantity: Number(rfqForm.targetQuantity),
      unit: rfqForm.unit,
      qualityGrades: rfqForm.qualityGrades,
      maxPricePerUnit: Number(rfqForm.maxPricePerUnit),
      radiusKm: Number(rfqForm.radiusKm) || 50,
      description: rfqForm.description,
      location: loc,
      locationLabel: user?.location || "Wholesaler Mandi Terminal",
      requiredDate: rfqForm.requiredDate || undefined,
    });
    setBroadcastLoading(false);
    if (res.ok) {
      setBroadcastMsg(t("wsRfqSuccess"));
      setRfqs((prev) => [res.data.rfq, ...prev]);
      setRfqForm((f) => ({
        ...f,
        cropName: "",
        variety: "",
        targetQuantity: "",
        maxPricePerUnit: "",
        description: "",
        requiredDate: "",
      }));
    } else {
      setBroadcastError(res.data?.message || t("wsRfqError"));
    }
  }

  // ── Contract handlers ─────────────────────────────────────────────────────
  const updateContract = (field, value) => {
    setContractForm((f) => ({ ...f, [field]: value }));
    setContractError("");
    setContractMsg("");
    if (["quantity", "unitPrice", "escrowPercent"].includes(field)) {
      setEscrowPreview(null);
    }
  };

  async function handlePreviewEscrow() {
    const value = Number(contractForm.quantity) * Number(contractForm.unitPrice);
    if (!Number.isFinite(value) || value <= 0) {
      setContractError(t("wsContractError"));
      setEscrowPreview(null);
      return;
    }
    const res = await previewEscrow(value, contractForm.escrowPercent);
    if (res.ok) {
      setEscrowPreview(res.data);
    } else {
      setContractError(res.data.message || t("wsContractError"));
      setEscrowPreview(null);
    }
  }

  async function handleCreateContract(e) {
    e.preventDefault();
    setContractError("");
    setContractMsg("");
    setContractLoading(true);
    const res = await createContract({
      sellerId: contractForm.sellerId,
      cropName: contractForm.cropName,
      variety: contractForm.variety,
      quantity: Number(contractForm.quantity),
      unit: contractForm.unit,
      unitPrice: Number(contractForm.unitPrice),
      qualityGrade: contractForm.qualityGrade,
      escrowPercent: Number(contractForm.escrowPercent),
      harvestDate: contractForm.harvestDate || undefined,
      expectedDeliveryStart: contractForm.expectedDeliveryStart,
      expectedDeliveryEnd: contractForm.expectedDeliveryEnd,
      notes: contractForm.notes,
    });
    setContractLoading(false);
    if (res.ok) {
      setContractMsg(t("wsContractSuccess"));
      setContracts((prev) => [res.data.contract, ...prev]);
      setContractForm((f) => ({
        ...f,
        sellerId: "",
        cropName: "",
        quantity: "",
        unitPrice: "",
        harvestDate: "",
        expectedDeliveryStart: "",
        expectedDeliveryEnd: "",
        notes: "",
      }));
      setEscrowPreview(null);
    } else {
      setContractError(res.data.message || t("wsContractError"));
    }
  }

  function handlePayEscrow(id) {
    const c = contracts.find((item) => item.id === id || item._id === id);
    if (!c) return;
    const advanceAmount = c.escrowAdvance || Math.ceil((c.contractValue || 0) * ((c.escrowPercent || 15) / 100));
    setActivePaymentDetails({
      title: `Forward Contract 15% Advance (${c.contractNumber || "Contract"})`,
      description: `${c.cropName} (${c.quantity} ${c.unit}) · Advance Escrow Payment`,
      contractId: c.id || c._id,
      paymentType: "FORWARD_CONTRACT_ADVANCE",
      amount: advanceAmount,
      user: { name: user?.name, email: user?.email, phone: user?.phone },
    });
    setPaymentModalOpen(true);
  }

  const handlePaymentSuccess = async () => {
    setPaymentModalOpen(false);
    const resContract = await listContracts();
    if (resContract.ok) setContracts(resContract.data.contracts || []);
    setContractMsg(t("wsContractSuccess") || "Advance escrow payment successfully verified and recorded!");
  };

  // ── Cluster Aggregation handlers ─────────────────────────────────────────────
  const updateCluster = (field, value) => {
    setClusterForm((f) => ({ ...f, [field]: value }));
    setClusterError("");
    setClusterMsg("");
  };

  const updateClusterItem = (index, field, value) => {
    setClusterForm((f) => {
      const newItems = [...f.items];
      newItems[index] = { ...newItems[index], [field]: value };
      return { ...f, items: newItems };
    });
    setClusterError("");
    setClusterMsg("");
  };

  const addClusterItem = (listing) => {
    const listingId = String(listing.id || listing._id);
    setClusterForm((f) => {
      if (f.items.some((item) => String(item.listingId) === listingId)) return f;
      return {
        ...f,
        items: [
          ...f.items,
          {
            listingId,
            quantity: String(listing.quantity),
            unitPrice: String(listing.price),
          },
        ],
        cropName: f.cropName || listing.cropName,
      };
    });
  };

  const removeClusterItem = (index) => {
    setClusterForm((f) => ({
      ...f,
      items: f.items.filter((_, i) => i !== index),
    }));
  };

  const clearClusterForm = () => {
    setClusterForm({
      cropName: "",
      items: [],
      deliveryAddress: "",
      preferredDeliveryDate: "",
      notes: "",
    });
  };

  async function handleCreateCluster(e) {
    e.preventDefault();
    setClusterError("");
    setClusterMsg("");
    if (clusterForm.items.length === 0) {
      setClusterError("Select at least one farmer listing.");
      return;
    }
    setClusterLoading(true);
    const res = await createCluster({
      cropName: clusterForm.cropName,
      items: clusterForm.items.map((item) => ({
        listingId: item.listingId,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
      })),
      deliveryAddress: clusterForm.deliveryAddress,
      preferredDeliveryDate: clusterForm.preferredDeliveryDate || undefined,
      notes: clusterForm.notes,
    });
    setClusterLoading(false);
    if (res.ok) {
      setClusterMsg(t("wsClusterSuccess") || "Cluster purchase created successfully.");
      setClusters((prev) => [res.data.cluster, ...prev]);
      clearClusterForm();
      setSelectedClusterCrop("");
    } else {
      setClusterError(res.data.message || t("wsClusterError") || "Could not create cluster purchase.");
    }
  }

  // ── Logistics Switch handler ──────────────────────────────────────────────
  async function handleSelectLogistics(contractId, logisticsMode, pickupLocation, pickupDateTime) {
    setLogisticsLoading((prev) => ({ ...prev, [contractId]: true }));
    setLogisticsError((prev) => ({ ...prev, [contractId]: "" }));
    setLogisticsMsg((prev) => ({ ...prev, [contractId]: "" }));

    const payload = { logisticsMode };
    if (pickupLocation) payload.pickupLocation = pickupLocation;
    if (pickupDateTime) payload.pickupDateTime = pickupDateTime;

    const res = await selectLogistics(contractId, payload);
    setLogisticsLoading((prev) => ({ ...prev, [contractId]: false }));

    if (res.ok) {
      setContracts((prev) =>
        prev.map((c) => (c.id === contractId ? { ...c, ...res.data.contract } : c))
      );
      setLogisticsMsg((prev) => ({ ...prev, [contractId]: res.data.message }));
      if (logisticsMode === "SELF_PICKUP" && res.data.gatePass) {
        setGatePasses((prev) => ({ ...prev, [contractId]: res.data.gatePass }));
      }
      setLogisticsPanelId(null);
    } else if (res.status === 409) {
      if (res.data.contract) {
        setContracts((prev) =>
          prev.map((c) => (c.id === contractId ? { ...c, ...res.data.contract } : c))
        );
      }
      setLogisticsError((prev) => ({ ...prev, [contractId]: res.data.message }));
    } else {
      setLogisticsError((prev) => ({ ...prev, [contractId]: res.data.message || "Error selecting logistics. Please try again." }));
    }
  }

  // ── Offer handlers ────────────────────────────────────────────────────────
  async function toggleOffers(rfqId) {
    if (offersExpanded[rfqId]) {
      setOffersExpanded((prev) => ({ ...prev, [rfqId]: false }));
      return;
    }
    setOffersExpanded((prev) => ({ ...prev, [rfqId]: true }));
    if (!offersMap[rfqId]) {
      setOffersLoading((prev) => ({ ...prev, [rfqId]: true }));
      const res = await listRfqOffers(rfqId);
      setOffersLoading((prev) => ({ ...prev, [rfqId]: false }));
      if (res.ok) {
        setOffersMap((prev) => ({ ...prev, [rfqId]: res.data.offers || [] }));
      }
    }
  }

  async function handleOfferAction(rfqId, offerId, status) {
    const res = await updateRfqOfferStatus(rfqId, offerId, status);
    if (res.ok) {
      setOffersMap((prev) => ({
        ...prev,
        [rfqId]: (prev[rfqId] || []).map((o) =>
          o.id === offerId ? { ...o, status } : o
        ),
      }));
    }
  }

  if (!getToken()) {
    return <Navigate to="/buyer/login" replace />;
  }

  const hasBuyerRole = user?.role === "wholesaler" || user?.role === "buyer" || (Array.isArray(user?.roles) && (user.roles.includes("wholesaler") || user.roles.includes("buyer")));
  if (user && !hasBuyerRole) {
    return <Navigate to="/buyer/login" replace />;
  }

  if (verifying) {
    return (
      <section className="auth-page page-section">
        <div className="auth-card">{t("submitting")}</div>
      </section>
    );
  }

  function handleLogout() {
    logout();
    navigate("/buyer/login", { replace: true });
  }

  const features = WHOLESALER_FEATURE_DEFS.map((f) => ({
    ...f,
    title: (t(f.titleKey) && t(f.titleKey) !== f.titleKey) ? t(f.titleKey) : (f.titleFallback || f.titleKey),
    desc: (t(f.descKey) && t(f.descKey) !== f.descKey) ? t(f.descKey) : (f.descFallback || f.descKey),
    tag: (t(f.tagKey) && t(f.tagKey) !== f.tagKey) ? t(f.tagKey) : (f.tagFallback || f.tagKey),
  }));
  const activeFeatureObj = features.find((f) => f.id === selectedFeature);

  return (
    <section className="page-section">
      <div className="dashboard-header">
        <span className="entry-icon" aria-hidden="true">
          {"\u{1F3EA}"}
        </span>
        <h1>{t("buyerDashboardTitle")}</h1>
        <p className="entry-desc">
          {t("loggedInAs")}: <strong>{user.name}</strong> ({t("roleBuyer")})
        </p>
      </div>

      {/* Wholesaler identity */}
      <div className="dashboard-welcome">
        <span className="dashboard-welcome-title">
          {t("buyerWelcome", { name: user.name })}
        </span>
        <span className="dashboard-welcome-date">
          <strong>{t("buyerBusinessLabel")}:</strong>{" "}
          {user.wholesalerProfile?.businessName || user.businessName || "—"}
          {/* Verification badge */}
          {user.wholesalerProfile?.verificationStatus === "VERIFIED" ? (
            <span
              id="verified-badge"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                marginLeft: 8,
                padding: "2px 10px",
                borderRadius: 20,
                background: "linear-gradient(135deg, #059669, #10b981)",
                color: "#fff",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 0.5,
                verticalAlign: "middle",
              }}
            >
              ✓ Verified
            </span>
          ) : user.wholesalerProfile?.verificationStatus === "REJECTED" ? (
            <span
              id="rejected-badge"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                marginLeft: 8,
                padding: "2px 10px",
                borderRadius: 20,
                background: "linear-gradient(135deg, #dc2626, #ef4444)",
                color: "#fff",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 0.5,
                verticalAlign: "middle",
              }}
            >
              ✕ Verification Rejected
            </span>
          ) : user.wholesalerProfile ? (
            <span
              id="pending-badge"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                marginLeft: 8,
                padding: "2px 10px",
                borderRadius: 20,
                background: "linear-gradient(135deg, #d97706, #f59e0b)",
                color: "#fff",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 0.5,
                verticalAlign: "middle",
              }}
            >
              ⏳ Verification Pending
            </span>
          ) : null}
          {" "}&middot;{" "}
          <strong>{t("buyerLocationLabel")}:</strong> {user.location || "—"}
        </span>
      </div>

      {/* ═══════════════════════════════════════════════════
          VIEW 1: Main Page — Feature Cards Grid Only
         ═══════════════════════════════════════════════════ */}
      {!selectedFeature ? (
        <section className="dash-section logistics-features-section" id="wholesaler-features-hub">
          <div className="dash-section-head">
            <span className="dash-section-icon" aria-hidden="true">
              {"\uD83D\uDEE0\uFE0F"}
            </span>
            <div>
              <h2>{t("wholesalerHubTitle")}</h2>
              <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                {t("wholesalerHubSubtitle")}
              </p>
            </div>
          </div>

          <div className="logistics-features-grid">
            {features.map((feat) => (
              <div
                key={feat.id}
                id={`card-feature-${feat.id}`}
                role="button"
                tabIndex={0}
                className="logistics-feature-card"
                onClick={() => handleCardClick(feat.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleCardClick(feat.id);
                  }
                }}
              >
                <div className="logistics-card-top">
                  <div className="logistics-card-icon-wrap" aria-hidden="true">
                    {feat.icon}
                  </div>
                  <span className="logistics-card-tag">{feat.tag}</span>
                </div>

                <h3 className="logistics-card-title">{feat.title}</h3>
                <p className="logistics-card-desc">{feat.desc}</p>

                <div className="logistics-card-action">
                  <span>{t("openFeature")}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        /* ═══════════════════════════════════════════════════
           VIEW 2: Selected Feature — Dedicated Page/Section
           ═══════════════════════════════════════════════════ */
        <div ref={activeSectionRef} id="wholesaler-active-view" className="logistics-detail-container" style={{ marginTop: "24px" }}>
          <div className="logistics-detail-header">
            <div className="logistics-detail-title-wrap">
              <span style={{ fontSize: "1.8rem" }} aria-hidden="true">
                {activeFeatureObj?.icon}
              </span>
              <div>
                <h2>{activeFeatureObj?.title}</h2>
                <span className="dash-row-sub">{activeFeatureObj?.desc}</span>
              </div>
            </div>
            <button
              type="button"
              id="btn-back-to-wholesaler-hub"
              className="btn btn-outline logistics-back-btn"
              onClick={() => setSelectedFeature(null)}
            >
              {t("backToWholesalerHub")}
            </button>
          </div>

          <div className="logistics-detail-content">
            {/* ─────────────────────────────────────────────────────────────
                1. Reverse Demand RFQ / Post Requirement
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "rfq" && (
              <>
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">
                      {"\u{1F4DD}"}
                    </span>
                    <h2>{t("wsRfqTitle")}</h2>
                  </div>
                  <p className="dash-note">{t("wsRfqSubtitle")}</p>

                  {broadcastMsg && <div className="form-ok">{broadcastMsg}</div>}
                  {broadcastError && <div className="form-error">{broadcastError}</div>}

                  <form className="dash-form" onSubmit={handleBroadcast}>
                    <div className="dash-grid dash-grid-filters">
                      <label className="field">
                        <span className="field-label">{t("wsRfqCrop")}</span>
                        <input
                          type="text"
                          className="field-input"
                          value={rfqForm.cropName}
                          onChange={(e) => updateRfq("cropName", e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Variety</span>
                        <input
                          type="text"
                          className="field-input"
                          value={rfqForm.variety}
                          onChange={(e) => updateRfq("variety", e.target.value)}
                          placeholder="e.g. Basmati, Hybrid Red"
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsRfqSlab")}</span>
                        <select
                          className="field-input"
                          value={rfqForm.quantitySlab}
                          onChange={(e) => updateRfq("quantitySlab", e.target.value)}
                        >
                          <option value="s_10_50">{t("wsRfqSlab10_50")}</option>
                          <option value="s_50_100">{t("wsRfqSlab50_100")}</option>
                          <option value="s_100_500">{t("wsRfqSlab100_500")}</option>
                          <option value="s_500_plus">{t("wsRfqSlab500")}</option>
                        </select>
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsRfqTargetQty")}</span>
                        <input
                          type="number"
                          className="field-input"
                          value={rfqForm.targetQuantity}
                          onChange={(e) => updateRfq("targetQuantity", e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsRfqUnit")}</span>
                        <select
                          className="field-input"
                          value={rfqForm.unit}
                          onChange={(e) => updateRfq("unit", e.target.value)}
                        >
                          <option value="kg">kg</option>
                          <option value="quintal">quintal</option>
                          <option value="tonne">tonne</option>
                        </select>
                      </label>
                    </div>

                    <div className="dash-grid dash-grid-filters">
                      <div className="field">
                        <span className="field-label">{t("wsRfqGrades")}</span>
                        <div className="ws-chip-row">
                          {GRADES.map((g) => (
                            <button
                              type="button"
                              key={g}
                              className={`ws-chip ${rfqForm.qualityGrades.includes(g) ? "ws-chip-on" : ""}`}
                              onClick={() => {
                                const next = rfqForm.qualityGrades.includes(g)
                                  ? rfqForm.qualityGrades.filter((x) => x !== g)
                                  : [...rfqForm.qualityGrades, g];
                                updateRfq("qualityGrades", next);
                              }}
                            >
                              {gradeLabel(t, g)}
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="field">
                        <span className="field-label">{t("wsRfqMaxPrice")}</span>
                        <input
                          type="number"
                          className="field-input"
                          value={rfqForm.maxPricePerUnit}
                          onChange={(e) => updateRfq("maxPricePerUnit", e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsRfqRadius")}</span>
                        <input
                          type="number"
                          className="field-input"
                          value={rfqForm.radiusKm}
                          onChange={(e) => updateRfq("radiusKm", e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsRfqLocation")}</span>
                        <input
                          type="text"
                          className="field-input"
                          value={rfqForm.location}
                          onChange={(e) => updateRfq("location", e.target.value)}
                          placeholder="lng, lat (e.g. 77.17, 28.70)"
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Required Date</span>
                        <input
                          type="date"
                          className="field-input"
                          value={rfqForm.requiredDate}
                          onChange={(e) => updateRfq("requiredDate", e.target.value)}
                        />
                      </label>
                    </div>

                    <label className="field">
                      <span className="field-label">{t("wsRfqDescription")}</span>
                      <textarea
                        className="field-input"
                        rows="2"
                        value={rfqForm.description}
                        onChange={(e) => updateRfq("description", e.target.value)}
                      />
                    </label>

                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={broadcastLoading}
                    >
                      {broadcastLoading ? t("submitting") : t("wsRfqSubmit")}
                    </button>
                  </form>
                </section>

                {/* My Broadcast RFQs */}
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">
                      {"\u{1F4E6}"}
                    </span>
                    <h2>{t("wsRfqSectionTitle")}</h2>
                  </div>
                  <div className="dash-list">
                    {rfqs.length === 0 ? (
                      <p className="dash-empty">{t("wsRfqEmpty")}</p>
                    ) : (
                      rfqs.map((rfq) => (
                        <div key={rfq.id} style={{ marginBottom: "12px" }}>
                          <div className="dash-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                              <span className="dash-row-main">
                                <strong>{rfq.cropName}</strong>
                                {rfq.variety ? <em style={{ marginLeft: 6, fontSize: 13, color: "#64748b" }}>({rfq.variety})</em> : null}
                                <span className="dash-row-sub">
                                  {rfq.rfqNumber} &middot; {rfq.targetQuantity} {rfq.unit} &middot;{" "}
                                  {t(rfq.quantitySlab === "s_10_50" ? "wsRfqSlab10_50" : rfq.quantitySlab === "s_50_100" ? "wsRfqSlab50_100" : rfq.quantitySlab === "s_100_500" ? "wsRfqSlab100_500" : "wsRfqSlab500")} &middot;{" "}
                                  {t("wsRfqWithin", { radius: rfq.radiusKm })} &middot; Max {formatINR(rfq.maxPricePerUnit)}/{rfq.unit}
                                  {rfq.requiredDate ? <span> &middot; By {new Date(rfq.requiredDate).toLocaleDateString()}</span> : null}
                                </span>
                              </span>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                <span className={`dash-badge dash-badge-${rfq.status}`}>
                                  {t(RFQ_STATUS_KEY[rfq.status] || "wsRfqStatusOpen")}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  style={{ fontSize: "11px", padding: "4px 10px" }}
                                  onClick={() => toggleOffers(rfq.id)}
                                >
                                  {offersExpanded[rfq.id] ? "Hide Offers" : "View Offers"}
                                </button>
                              </div>
                            </div>

                            {/* Offers panel */}
                            {offersExpanded[rfq.id] && (
                              <div style={{ marginTop: "12px", paddingTop: "12px", borderTop: "1px dashed #e2e8f0" }}>
                                {offersLoading[rfq.id] ? (
                                  <p style={{ fontSize: 13, color: "#64748b" }}>{t("submitting")}</p>
                                ) : (offersMap[rfq.id] || []).length === 0 ? (
                                  <p style={{ fontSize: 13, color: "#64748b" }}>No offers received yet.</p>
                                ) : (
                                  <div style={{ display: "grid", gap: "8px" }}>
                                    {(offersMap[rfq.id] || []).map((offer) => (
                                      <div
                                        key={offer.id}
                                        style={{
                                          display: "flex",
                                          justifyContent: "space-between",
                                          alignItems: "center",
                                          background: "#f8fafc",
                                          border: "1px solid #e2e8f0",
                                          borderRadius: "8px",
                                          padding: "10px 14px",
                                          flexWrap: "wrap",
                                          gap: "8px",
                                        }}
                                      >
                                        <div style={{ fontSize: 13, flex: 1, minWidth: 260 }}>
                                          <div style={{ marginBottom: 4 }}>
                                            <strong style={{ color: "#1e293b", fontSize: 14 }}>
                                              👨‍🌾 {offer.farmerId?.name || offer.farmerName || "Farmer"}
                                            </strong>
                                            {offer.farmerId?.mobile ? (
                                              <span style={{ color: "#64748b", marginLeft: 6, fontSize: 12 }}>
                                                ({offer.farmerId.mobile})
                                              </span>
                                            ) : null}
                                            <span style={{ marginLeft: 8, color: "#0f766e", fontWeight: 600 }}>
                                              🌾 {offer.crop || rfq.cropName}
                                            </span>
                                          </div>
                                          <div style={{ color: "#334155" }}>
                                            <span><strong>Offered Price:</strong> {formatINR(offer.offeredPrice || offer.offeredPricePerUnit)}/{offer.unit || rfq.unit}</span>
                                            <span style={{ marginLeft: 10 }}><strong>Offered Quantity:</strong> {offer.offeredQuantity} {offer.unit || rfq.unit}</span>
                                            {offer.qualityGrade ? <span style={{ marginLeft: 10 }}>Grade: {offer.qualityGrade}</span> : null}
                                          </div>
                                          {(offer.message || offer.notes) ? (
                                            <div style={{ color: "#475569", marginTop: 4, fontStyle: "italic", fontSize: 12 }}>
                                              <strong>Message:</strong> "{offer.message || offer.notes}"
                                            </div>
                                          ) : null}
                                          <div style={{ color: "#94a3b8", fontSize: 11, marginTop: 4 }}>
                                            <span>Date: {offer.createdAt ? new Date(offer.createdAt).toLocaleDateString() : "—"}</span>
                                            {offer.deliveryDate ? <span style={{ marginLeft: 10 }}>Deliver by: {new Date(offer.deliveryDate).toLocaleDateString()}</span> : null}
                                          </div>
                                        </div>
                                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                          <span className={`dash-badge dash-badge-${offer.status}`} style={{ fontSize: 11 }}>
                                            {offer.status}
                                          </span>
                                          {offer.status === "pending" && (
                                            <>
                                              <button
                                                type="button"
                                                className="btn btn-primary"
                                                style={{ fontSize: 11, padding: "4px 10px" }}
                                                onClick={() => handleOfferAction(rfq.id, offer.id, "accepted")}
                                              >
                                                Accept
                                              </button>
                                              <button
                                                type="button"
                                                className="btn btn-outline btn-sm"
                                                style={{ fontSize: 11, padding: "4px 10px" }}
                                                onClick={() => handleOfferAction(rfq.id, offer.id, "rejected")}
                                              >
                                                Reject
                                              </button>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </>
            )}

            {/* ─────────────────────────────────────────────────────────────
                2. Forward Contract & Pre-Booking
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "contract" && (
              <>
                {/* Produce Discovery Section */}
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">
                      {"\u{1F50D}"}
                    </span>
                    <h2>{t("wsDiscoverTitle")}</h2>
                  </div>
                  <p className="dash-note">{t("wsDiscoverDesc")}</p>

                  <div className="dash-grid dash-grid-filters">
                    <label className="field">
                      <span className="field-label">{t("wsLatLabel")}</span>
                      <input
                        type="number"
                        className="field-input"
                        value={lat}
                        onChange={(e) => setLat(e.target.value)}
                        placeholder="20.50"
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">{t("wsLngLabel")}</span>
                      <input
                        type="number"
                        className="field-input"
                        value={lng}
                        onChange={(e) => setLng(e.target.value)}
                        placeholder="85.80"
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">{t("wsRadiusLabel")} ({t("wsRadiusKm")})</span>
                      <input
                        type="number"
                        className="field-input"
                        min="1"
                        max="500"
                        value={radiusKm}
                        onChange={(e) => setRadiusKm(e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="dash-grid dash-grid-filters">
                    <div className="field">
                      <span className="field-label">{t("wsGradeLabel")}</span>
                      <div className="ws-chip-row">
                        {GRADES.map((g) => (
                          <button
                            type="button"
                            key={g}
                            className={`ws-chip ${grades.includes(g) ? "ws-chip-on" : ""}`}
                            onClick={() => toggleGrade(g)}
                          >
                            {gradeLabel(t, g)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="field">
                      <span className="field-label">{t("wsQtySlabLabel")}</span>
                      <select
                        className="field-input"
                        value={slab}
                        onChange={(e) => {
                          setSlab(e.target.value);
                          setMinQty("");
                          setMaxQty("");
                        }}
                      >
                        {QUANTITY_SLABS.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.key ? t(s.labelKey) : t("wsQtySlabAny")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span className="field-label">{t("wsCropFilter")}</span>
                      <input
                        type="text"
                        className="field-input"
                        value={crop}
                        onChange={(e) => setCrop(e.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">{t("wsSortLabel")}</span>
                      <select
                        className="field-input"
                        value={sort}
                        onChange={(e) => setSort(e.target.value)}
                      >
                        <option value="distance">{t("wsSortDistance")}</option>
                        <option value="price_asc">{t("wsSortPriceAsc")}</option>
                        <option value="price_desc">{t("wsSortPriceDesc")}</option>
                      </select>
                    </label>
                  </div>

                  <div className="dash-grid dash-grid-filters">
                    <label className="field">
                      <span className="field-label">{t("wsQtyMinLabel", { unit: contractForm.unit || "q" })}</span>
                      <input
                        type="number"
                        className="field-input"
                        value={minQty}
                        disabled={Boolean(slab)}
                        onChange={(e) => setMinQty(e.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">{t("wsQtyMaxLabel", { unit: contractForm.unit || "q" })}</span>
                      <input
                        type="number"
                        className="field-input"
                        value={maxQty}
                        disabled={Boolean(slab)}
                        onChange={(e) => setMaxQty(e.target.value)}
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={runSearch}
                    disabled={searchLoading}
                  >
                    {searchLoading ? t("wsSearching") : t("wsSearchBtn")}
                  </button>

                  {searchError && <div className="form-error">{searchError}</div>}

                  <div className="dash-list" style={{ marginTop: "16px", display: "grid", gap: "12px" }}>
                    {listings.length === 0 && !searchLoading ? (
                      <p className="dash-empty">{t("wsNoListings")}</p>
                    ) : (
                      listings.map((item) => (
                        <div
                          className="dash-row"
                          key={item.id || item._id}
                          style={{
                            background: "#ffffff",
                            border: "1px solid #e2e8f0",
                            borderRadius: "10px",
                            padding: "16px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: "12px",
                          }}
                        >
                          <div style={{ flex: 1, minWidth: "240px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                              <strong style={{ fontSize: "17px", color: "#1e293b" }}>
                                🌱 {item.cropName} {item.variety ? `(${item.variety})` : ""}
                              </strong>
                              <span
                                style={{
                                  background: "#dcfce7",
                                  color: "#166534",
                                  border: "1px solid #86efac",
                                  padding: "2px 8px",
                                  borderRadius: "12px",
                                  fontSize: "11px",
                                  fontWeight: "700",
                                }}
                              >
                                {gradeLabel(t, item.qualityGrade) || item.qualityGrade}
                              </span>
                              <span
                                style={{
                                  background: "#eff6ff",
                                  color: "#1d4ed8",
                                  border: "1px solid #bfdbfe",
                                  padding: "2px 8px",
                                  borderRadius: "12px",
                                  fontSize: "11px",
                                  fontWeight: "700",
                                }}
                              >
                                📍 {item.distanceKm ? `${item.distanceKm} km away` : item.locationName || "Nearby"}
                              </span>
                            </div>

                            <div style={{ fontSize: "13px", color: "#64748b", marginTop: "6px", lineHeight: "1.4" }}>
                              <span>👨‍🌾 <strong>Farmer:</strong> {item.farmerName || item.sellerId || "Verified Farmer"}</span>
                              <span style={{ marginLeft: "12px" }}>📦 <strong>Qty Available:</strong> {item.quantity} {item.unit || "kg"}</span>
                            </div>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                            <div style={{ textAlign: "right" }}>
                              <span style={{ fontSize: "20px", fontWeight: "800", color: "#15803d", display: "block" }}>
                                {formatINR(item.price)}
                              </span>
                              <span style={{ fontSize: "11px", color: "#64748b", textTransform: "lowercase" }}>
                                per {item.unit || "kg"}
                              </span>
                            </div>

                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ fontSize: "12px", padding: "8px 14px", whiteSpace: "nowrap" }}
                              onClick={() => {
                                const harvest = item.harvestDate ? item.harvestDate.slice(0, 10) : "";
                                setContractForm((f) => ({
                                  ...f,
                                  sellerId: item.sellerId || item.farmerName || item._id,
                                  cropName: item.cropName,
                                  variety: item.variety || "",
                                  quantity: String(item.quantity),
                                  unit: item.unit || "kg",
                                  unitPrice: String(item.price),
                                  qualityGrade: item.qualityGrade || "A",
                                  harvestDate: harvest,
                                  expectedDeliveryStart: harvest || f.expectedDeliveryStart,
                                  expectedDeliveryEnd: harvest ? (() => { const d = new Date(harvest); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10); })() : f.expectedDeliveryEnd,
                                }));
                                const contractFormEl = document.getElementById("contract-form-section");
                                if (contractFormEl) contractFormEl.scrollIntoView({ behavior: "smooth" });
                              }}
                            >
                              📝 Pre-Book Contract
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                {/* Forward Contract Form */}
                <section className="dash-section" id="contract-form-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">
                      {"\u{1F4B0}"}
                    </span>
                    <h2>{t("wsContractTitle")}</h2>
                  </div>
                  <p className="dash-note">{t("wsContractSubtitle")}</p>

                  {contractMsg && <div className="form-ok">{contractMsg}</div>}
                  {contractError && <div className="form-error">{contractError}</div>}

                  <form className="dash-form" onSubmit={handleCreateContract}>
                    <div className="dash-grid dash-grid-filters">
                      <label className="field">
                        <span className="field-label">{t("wsContractSeller")}</span>
                        <input
                          type="text"
                          className="field-input"
                          value={contractForm.sellerId}
                          onChange={(e) => updateContract("sellerId", e.target.value)}
                          placeholder="Farmer ID / Name"
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsContractCrop")}</span>
                        <input
                          type="text"
                          className="field-input"
                          value={contractForm.cropName}
                          onChange={(e) => updateContract("cropName", e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Variety</span>
                        <input
                          type="text"
                          className="field-input"
                          value={contractForm.variety}
                          onChange={(e) => updateContract("variety", e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsContractGrade")}</span>
                        <select
                          className="field-input"
                          value={contractForm.qualityGrade}
                          onChange={(e) => updateContract("qualityGrade", e.target.value)}
                        >
                          {GRADES.map((g) => (
                            <option key={g} value={g}>
                              {gradeLabel(t, g)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="dash-grid dash-grid-filters">
                      <label className="field">
                        <span className="field-label">{t("wsContractQty")}</span>
                        <input
                          type="number"
                          className="field-input"
                          value={contractForm.quantity}
                          onChange={(e) => updateContract("quantity", e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsContractUnit")}</span>
                        <select
                          className="field-input"
                          value={contractForm.unit}
                          onChange={(e) => updateContract("unit", e.target.value)}
                        >
                          <option value="kg">kg</option>
                          <option value="quintal">quintal</option>
                          <option value="tonne">tonne</option>
                        </select>
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsContractUnitPrice")}</span>
                        <input
                          type="number"
                          className="field-input"
                          value={contractForm.unitPrice}
                          onChange={(e) => updateContract("unitPrice", e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsContractEscrowPercent")}</span>
                        <input
                          type="number"
                          className="field-input"
                          value={contractForm.escrowPercent}
                          min="0"
                          max="100"
                          onChange={(e) => updateContract("escrowPercent", e.target.value)}
                        />
                      </label>
                    </div>

                    <div className="dash-grid dash-grid-filters">
                      <label className="field">
                        <span className="field-label">{t("wsContractHarvestDate") || "Expected Harvest Date"}</span>
                        <input
                          type="date"
                          className="field-input"
                          value={contractForm.harvestDate}
                          onChange={(e) => {
                            const hd = e.target.value;
                            updateContract("harvestDate", hd);
                            if (hd && !contractForm.expectedDeliveryStart) {
                              const end = new Date(hd);
                              end.setDate(end.getDate() + 7);
                              setContractForm((f) => ({
                                ...f,
                                harvestDate: hd,
                                expectedDeliveryStart: hd,
                                expectedDeliveryEnd: end.toISOString().slice(0, 10),
                              }));
                            }
                          }}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsContractStart")}</span>
                        <input
                          type="date"
                          className="field-input"
                          value={contractForm.expectedDeliveryStart}
                          onChange={(e) => updateContract("expectedDeliveryStart", e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsContractEnd")}</span>
                        <input
                          type="date"
                          className="field-input"
                          value={contractForm.expectedDeliveryEnd}
                          onChange={(e) => updateContract("expectedDeliveryEnd", e.target.value)}
                          required
                        />
                      </label>
                      <label className="field" style={{ alignSelf: "end" }}>
                        <span className="field-label">&nbsp;</span>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={handlePreviewEscrow}
                        >
                          {t("wsContractPreview")}
                        </button>
                      </label>
                    </div>

                    {escrowPreview && (
                      <div className="ws-escrow-box">
                        <p>
                          <strong>{t("wsContractValue")}:</strong>{" "}
                          {formatINR(escrowPreview.value)}
                        </p>
                        <p>
                          <strong>{t("wsContractEscrow")}:</strong>{" "}
                          {formatINR(escrowPreview.escrowAdvance)}{" "}
                          <span className="dash-row-sub">
                            ({escrowPreview.escrowPercent}%)
                          </span>
                        </p>
                      </div>
                    )}

                    <label className="field">
                      <span className="field-label">{t("wsRfqDescription")}</span>
                      <textarea
                        className="field-input"
                        rows="2"
                        value={contractForm.notes}
                        onChange={(e) => updateContract("notes", e.target.value)}
                        placeholder="Any special contract notes or specifications..."
                      />
                    </label>

                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={contractLoading}
                    >
                      {contractLoading ? t("submitting") : t("wsContractSubmit")}
                    </button>
                  </form>
                </section>

                {/* My Forward Contracts List */}
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">
                      {"\u{1F4E7}"}
                    </span>
                    <h2>{t("wsContractListTitle")}</h2>
                  </div>
                  <div className="dash-list">
                    {contracts.length === 0 ? (
                      <p className="dash-empty">{t("wsContractEmpty")}</p>
                    ) : (
                      contracts.map((c) => (
                        <div key={c.id} style={{ marginBottom: "12px" }}>
                          <div className="dash-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                              <span className="dash-row-main">
                                <strong>{c.contractNumber}</strong>
                                <span className="dash-row-sub">
                                  {c.cropName} &middot; {c.quantity} {c.unit} &middot;{" "}
                                  {t("wsContractValueLabel", { amount: formatINR(c.contractValue) })} &middot;{" "}
                                  {t("wsContractAdvancePaid", { amount: formatINR(c.escrowAdvance) })}
                                </span>
                              </span>
                              <span className="dash-row-side">
                                <span className={`dash-badge dash-badge-${c.status}`}>
                                  {t(CONTRACT_STATUS_KEY[c.status] || "wsContractStatusDraft")}
                                </span>
                                {c.status === "draft" && (
                                  <button
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    onClick={() => handlePayEscrow(c.id)}
                                    disabled={contractLoading}
                                  >
                                    {t("wsContractPayEscrow")}
                                  </button>
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </>
            )}

            {/* ─────────────────────────────────────────────────────────────
                3. Multi-Farm Cluster Aggregation
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "cluster" && (
              <>
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">
                      {"\u{1F4E6}"}
                    </span>
                    <h2>{t("wsClusterTitle") || "Multi-Farm Cluster Aggregation"}</h2>
                  </div>
                  <p className="dash-note">{t("wsClusterDesc") || "Pool produce from multiple farmers into one consolidated purchase."}</p>

                  {clusterMsg && <div className="form-ok">{clusterMsg}</div>}
                  {clusterError && <div className="form-error">{clusterError}</div>}

                  <form className="dash-form" onSubmit={handleCreateCluster}>
                    {/* Step 1: Select Crop */}
                    <div className="dash-grid dash-grid-filters">
                      <label className="field">
                        <span className="field-label">{t("wsClusterCrop") || "Target Crop Name"}</span>
                        <input
                          type="text"
                          className="field-input"
                          value={clusterForm.cropName}
                          onChange={(e) => updateCluster("cropName", e.target.value)}
                          placeholder={t("wsClusterCropPlaceholder") || "e.g. Onion, Wheat, Tomato"}
                          required
                        />
                      </label>
                    </div>

                    {/* Step 2: Select Farmers from Listings */}
                    <div className="dash-grid dash-grid-filters">
                      <label className="field">
                        <span className="field-label">{t("wsClusterFilterCrop") || "Filter listings by crop"}</span>
                        <input
                          type="text"
                          className="field-input"
                          value={selectedClusterCrop}
                          onChange={(e) => setSelectedClusterCrop(e.target.value)}
                          placeholder={t("wsClusterFilterPlaceholder") || "Type crop name to filter..."}
                        />
                      </label>
                    </div>

                    <div style={{ marginTop: 12, marginBottom: 12 }}>
                      <p style={{ fontSize: 13, color: "#666", marginBottom: 8 }}>
                        {t("wsClusterAvailable") || "Available farmer listings:"}
                      </p>
                      <div style={{ maxHeight: 280, overflow: "auto", border: "1px solid #e2e8f0", borderRadius: 8 }}>
                        {listings.length === 0 ? (
                          <p style={{ padding: 16, color: "#888", margin: 0 }}>{t("wsClusterNoListings") || "No listings found. Search for produce first."}</p>
                        ) : (
                          (() => {
                            const seen = new Set();
                            const uniqueListings = listings.filter((l) => {
                              const lid = String(l.id || l._id);
                              if (!lid || seen.has(lid)) return false;
                              seen.add(lid);
                              return true;
                            });
                            return uniqueListings
                              .filter(
                                (l) =>
                                  l.status === "available" &&
                                  (!selectedClusterCrop || l.cropName.toLowerCase().includes(selectedClusterCrop.toLowerCase()))
                              )
                              .map((listing) => {
                                const listingId = String(listing.id || listing._id);
                                const alreadySelected = clusterForm.items.some((item) => String(item.listingId) === listingId);
                                const farmerName = listing.farmerName || listing.sellerName || "Unknown Farmer";
                                const locationLabel = listing.locationLabel || listing.location || "Unknown location";
                                const distanceStr = listing.distanceKm ? ` · ${listing.distanceKm} km` : "";
                                return (
                                  <div
                                    key={listingId}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      padding: "10px 14px",
                                      borderBottom: "1px solid #f1f5f9",
                                      background: alreadySelected ? "#f0fdf4" : "#fff",
                                    }}
                                  >
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                        <strong style={{ fontSize: 14, color: "#1e293b" }}>
                                          {listing.cropName}
                                          {listing.variety ? <span style={{ fontWeight: 400, color: "#64748b" }}> ({listing.variety})</span> : null}
                                        </strong>
                                        <span
                                          style={{
                                            background: "#eff6ff",
                                            color: "#1d4ed8",
                                            border: "1px solid #bfdbfe",
                                            padding: "2px 8px",
                                            borderRadius: 12,
                                            fontSize: 11,
                                            fontWeight: 700,
                                          }}
                                        >
                                          {listing.qualityGrade}
                                        </span>
                                      </div>
                                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 4, lineHeight: 1.4 }}>
                                        <span>📦 {listing.quantity} {listing.unit}</span>
                                        <span style={{ marginLeft: 12 }}>💰 ₹{Number(listing.price).toLocaleString("en-IN")}/{listing.unit}</span>
                                        <span style={{ marginLeft: 12 }}>👨‍🌾 {farmerName}</span>
                                        <span style={{ marginLeft: 12 }}>📍 {locationLabel}{distanceStr}</span>
                                      </div>
                                    </div>
                                    {alreadySelected ? (
                                      <button
                                        type="button"
                                        className="btn btn-outline btn-sm"
                                        style={{ fontSize: 12, padding: "4px 12px", color: "#d32f2f", borderColor: "#d32f2f" }}
                                        onClick={() => removeClusterItem(clusterForm.items.findIndex((i) => String(i.listingId) === listingId))}
                                      >
                                        {t("wsClusterRemove") || "Remove"}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        style={{ fontSize: 12, padding: "4px 12px" }}
                                        onClick={() => addClusterItem(listing)}
                                      >
                                        {t("wsClusterAdd") || "Add to Cluster"}
                                      </button>
                                    )}
                                  </div>
                                );
                              });
                          })()
                        )}
                      </div>
                    </div>

                    {/* Step 3: Selected Farmers Summary & Quantity/Price Override */}
                    {clusterForm.items.length > 0 && (
                      <div style={{ marginTop: 16, padding: 16, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8 }}>
                        <h3 style={{ margin: "0 0 12px", fontSize: 15, color: "#1e293b" }}>
                          {t("wsClusterSelected") || "Selected Farmers"} ({clusterForm.items.length})
                        </h3>
                        <div style={{ display: "grid", gap: 12 }}>
                          {clusterForm.items.map((item, idx) => {
                            const listing = listings.find((l) => String(l.id || l._id) === String(item.listingId));
                            const farmerName = listing?.farmerName || listing?.sellerName || "Unknown Farmer";
                            const locationLabel = listing?.locationLabel || listing?.location || "Unknown location";
                            const availableQty = listing?.quantity || 0;
                            const availableUnit = listing?.unit || "kg";
                            const lineTotal = Number(item.quantity) * Number(item.unitPrice);
                            return (
                              <div
                                key={item.listingId}
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                                  gap: 12,
                                  padding: 12,
                                  background: "#fff",
                                  border: "1px solid #e2e8f0",
                                  borderRadius: 8,
                                }}
                              >
                                <div style={{ gridColumn: "1 / -1", fontWeight: 600, color: "#1e293b", borderBottom: "1px solid #e2e8f0", paddingBottom: 8 }}>
                                  👨‍🌾 {farmerName} · 📍 {locationLabel} · 🌾 {listing?.cropName || clusterForm.cropName}{listing?.variety ? ` (${listing.variety})` : ""}
                                </div>
                                <div>
                                  <label style={{ fontSize: 11, color: "#888", display: "block", marginBottom: 4 }}>
                                    {t("wsClusterQty") || "Quantity"} ({availableUnit})
                                  </label>
                                  <input
                                    type="number"
                                    className="field-input"
                                    value={item.quantity}
                                    onChange={(e) => updateClusterItem(idx, "quantity", e.target.value)}
                                    min="0.01"
                                    max={availableQty}
                                    step="0.01"
                                    style={{ fontSize: 13 }}
                                  />
                                </div>
                                <div>
                                  <label style={{ fontSize: 11, color: "#888", display: "block", marginBottom: 4 }}>
                                    {t("wsClusterUnitPrice") || "Unit Price (₹)"}
                                  </label>
                                  <input
                                    type="number"
                                    className="field-input"
                                    value={item.unitPrice}
                                    onChange={(e) => updateClusterItem(idx, "unitPrice", e.target.value)}
                                    min="0"
                                    step="0.01"
                                    style={{ fontSize: 13 }}
                                  />
                                </div>
                                <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
                                  <div style={{ flex: 1 }}>
                                    <label style={{ fontSize: 11, color: "#888", display: "block", marginBottom: 4 }}>
                                      {t("wsClusterLineTotal") || "Line Total"}
                                    </label>
                                    <div style={{ fontSize: 16, fontWeight: 700, color: "#16a34a" }}>
                                      ₹{Number(lineTotal).toLocaleString("en-IN")}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    style={{ fontSize: 11, padding: "4px 10px", color: "#d32f2f", borderColor: "#d32f2f" }}
                                    onClick={() => removeClusterItem(idx)}
                                  >
                                    {t("wsClusterRemove") || "Remove"}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Cluster Totals */}
                        <div style={{ marginTop: 16, paddingTop: 12, borderTop: "2px solid #e2e8f0" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                            <div>
                              <div style={{ fontSize: 13, color: "#666" }}>
                                {t("wsClusterTotalQty") || "Total Quantity"}:{" "}
                                <strong>{clusterForm.items.reduce((sum, i) => sum + Number(i.quantity || 0), 0).toLocaleString("en-IN")} {clusterForm.items[0]?.unit || "kg"}</strong>
                              </div>
                              <div style={{ fontSize: 13, color: "#666" }}>
                                {t("wsClusterTotalValue") || "Total Value"}:{" "}
                                <strong>₹{clusterForm.items.reduce((sum, i) => sum + Number(i.quantity || 0) * Number(i.unitPrice || 0), 0).toLocaleString("en-IN")}</strong>
                              </div>
                              <div style={{ fontSize: 13, color: "#888", marginTop: 4 }}>
                                {t("wsClusterEscrowNote") || "15% escrow advance will be calculated on submission."}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Step 4: Delivery & Notes */}
                    <div className="dash-grid dash-grid-filters" style={{ marginTop: 16 }}>
                      <label className="field">
                        <span className="field-label">{t("wsClusterDeliveryAddr") || "Delivery Address (optional)"}</span>
                        <input
                          type="text"
                          className="field-input"
                          value={clusterForm.deliveryAddress}
                          onChange={(e) => updateCluster("deliveryAddress", e.target.value)}
                          placeholder="Delivery address / landmark"
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t("wsClusterDeliveryDate") || "Preferred Delivery Date (optional)"}</span>
                        <input
                          type="date"
                          className="field-input"
                          value={clusterForm.preferredDeliveryDate}
                          onChange={(e) => updateCluster("preferredDeliveryDate", e.target.value)}
                        />
                      </label>
                    </div>

                    <label className="field">
                      <span className="field-label">{t("wsClusterNotes") || "Notes (optional)"}</span>
                      <textarea
                        className="field-input"
                        rows="2"
                        value={clusterForm.notes}
                        onChange={(e) => updateCluster("notes", e.target.value)}
                        placeholder="Any special instructions..."
                      />
                    </label>

                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={clusterLoading || clusterForm.items.length === 0}
                    >
                      {clusterLoading ? t("submitting") : (t("wsClusterSubmit") || "Create Cluster Purchase")}
                    </button>
                  </form>
                </section>

                {/* My Cluster Purchases */}
                <section className="dash-section">
                  <div className="dash-section-head">
                    <span className="dash-section-icon" aria-hidden="true">
                      {"\u{1F4CB}"}
                    </span>
                    <h2>{t("wsClusterListTitle") || "My Cluster Purchases"}</h2>
                  </div>
                  <div className="dash-list">
                    {clusters.length === 0 ? (
                      <p className="dash-empty">{t("wsClusterEmpty") || "No cluster purchases created yet."}</p>
                    ) : (
                      clusters.map((c) => (
                        <div key={c.id} style={{ marginBottom: "12px" }}>
                          <div className="dash-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                              <span className="dash-row-main">
                                <strong>{c.clusterNumber}</strong>
                                <span className="dash-row-sub">
                                  {c.cropName} · {c.items.length} farmer{c.items.length > 1 ? "s" : ""} · {t("wsClusterTotalQty") || "Total"}: {c.totalQuantity.toLocaleString("en-IN")} {c.unit} · {t("wsClusterTotalValue") || "Value"}: ₹{c.totalValue.toLocaleString("en-IN")}
                                </span>
                              </span>
                              <span className="dash-row-side">
                                <span className={`dash-badge dash-badge-${c.status}`}>
                                  {c.status.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())}
                                </span>
                                {c.status === "draft" && (
                                  <button
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    onClick={() => updateClusterStatus(c.id, { status: "confirmed" })}
                                    disabled={clusterLoading}
                                  >
                                    {t("wsClusterConfirm") || "Confirm"}
                                  </button>
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </>
            )}

            {/* ─────────────────────────────────────────────────────────────
                4. Flexible Logistics Switch
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "logistics" && (
              <section className="dash-section">
                <div className="dash-section-head">
                  <span className="dash-section-icon" aria-hidden="true">
                    {"\u{1F69A}"}
                  </span>
                  <div>
                    <h2>Flexible Logistics Switch</h2>
                    <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                      Choose between Platform-Managed Logistics dispatch or Self-Pickup with instant digital QR gate-pass generation.
                    </p>
                  </div>
                </div>

                <div
                  style={{
                    background: "linear-gradient(135deg, #f0fdf4 0%, #e0f2fe 100%)",
                    border: "1px solid #bae6fd",
                    borderRadius: "12px",
                    padding: "16px 20px",
                    marginBottom: "20px",
                    display: "flex",
                    alignItems: "center",
                    gap: "14px",
                  }}
                >
                  <span style={{ fontSize: "2rem" }}>🚚</span>
                  <div style={{ fontSize: "13px", color: "#1e293b", lineHeight: "1.5" }}>
                    <strong>Automated vs Self-Pickup Fulfillment:</strong> For all confirmed or in-progress forward contracts, you can select whether our logistics network picks up and delivers the produce, or generate an authorized digital gate pass for your own vehicles.
                  </div>
                </div>

                <div className="dash-list">
                  {contracts.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "32px 16px", background: "#f8fafc", borderRadius: "10px", border: "1px dashed #cbd5e1" }}>
                      <p style={{ fontSize: "15px", color: "#64748b", margin: "0 0 12px" }}>
                        No active contracts available for logistics allocation yet.
                      </p>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setSelectedFeature("contract")}
                      >
                        Go to Forward Contracts &amp; Pre-Booking →
                      </button>
                    </div>
                  ) : (
                    contracts.map((c) => (
                      <div key={c.id} style={{ marginBottom: "16px" }}>
                        <div className="dash-row" style={{ flexDirection: "column", alignItems: "stretch", padding: "18px", border: "1.5px solid #e2e8f0" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                            <span className="dash-row-main">
                              <strong style={{ fontSize: "16px" }}>{c.contractNumber}</strong>
                              <span className="dash-row-sub" style={{ fontSize: "13px", marginTop: "4px" }}>
                                🌾 {c.cropName} &middot; 📦 {c.quantity} {c.unit} &middot;{" "}
                                💰 {t("wsContractValueLabel", { amount: formatINR(c.contractValue) })}
                              </span>
                            </span>
                            <span className="dash-row-side" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <span className={`dash-badge dash-badge-${c.status}`}>
                                {t(CONTRACT_STATUS_KEY[c.status] || "wsContractStatusDraft")}
                              </span>
                              {/* Logistics Switch button */}
                              {["active", "escrow_paid", "in_progress", "awaiting_delivery"].includes(c.status) &&
                                !c.logisticsMode && (
                                  <button
                                    id={`logistics-btn-${c.id}`}
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() =>
                                      setLogisticsPanelId((prev) => (prev === c.id ? null : c.id))
                                    }
                                  >
                                    🚚 Select Logistics
                                  </button>
                                )}
                              {/* Already-set badge */}
                              {c.logisticsMode === "PLATFORM" && (
                                <span
                                  className="dash-badge"
                                  style={{ background: "#dbeafe", color: "#1d4ed8", fontWeight: 700 }}
                                >
                                  🚚 Platform Logistics
                                </span>
                              )}
                              {c.logisticsMode === "SELF_PICKUP" && (
                                <span
                                  className="dash-badge"
                                  style={{ background: "#dcfce7", color: "#166534", fontWeight: 700 }}
                                >
                                  🧑‍💼 Self-Pickup
                                </span>
                              )}
                            </span>
                          </div>

                          {/* Per-contract error/success */}
                          {logisticsError[c.id] && (
                            <div className="form-error" style={{ marginTop: 8, fontSize: 13 }}>
                              {logisticsError[c.id]}
                            </div>
                          )}
                          {logisticsMsg[c.id] && (
                            <div className="form-ok" style={{ marginTop: 8, fontSize: 13 }}>
                              {logisticsMsg[c.id]}
                            </div>
                          )}

                          {/* ── Logistics Selection Panel ───────────────────────── */}
                          {logisticsPanelId === c.id && !c.logisticsMode && (
                            <LogisticsPanel
                              contract={c}
                              loading={logisticsLoading[c.id]}
                              onSelect={handleSelectLogistics}
                              onClose={() => setLogisticsPanelId(null)}
                            />
                          )}

                          {/* ── Gate-Pass Display ───────────────────────────────── */}
                          {c.logisticsMode === "SELF_PICKUP" && (c.gatePass || gatePasses[c.id]) && (
                            <GatePassCard
                              gatePass={c.gatePass || gatePasses[c.id]}
                              contract={c}
                              user={user}
                            />
                          )}

                          {/* ── Platform Logistics Status ───────────────────────── */}
                          {c.logisticsMode === "PLATFORM" && (
                            <div
                              style={{
                                marginTop: 12,
                                padding: "12px 16px",
                                background: "#eff6ff",
                                border: "1px solid #bfdbfe",
                                borderRadius: 8,
                                fontSize: 13,
                                color: "#1d4ed8",
                                display: "flex",
                                alignItems: "center",
                                gap: 10,
                              }}
                            >
                              <span style={{ fontSize: 20 }}>🚚</span>
                              <span>
                                <strong>Logistics Assigned &amp; Dispatched</strong> — Platform is managing shipment fulfillment.
                                {c.shipmentId && (
                                  <span style={{ marginLeft: 8, color: "#374151", fontWeight: 600 }}>
                                    Shipment ID: {typeof c.shipmentId === "object" ? c.shipmentId.toString() : c.shipmentId}
                                  </span>
                                )}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* ─────────────────────────────────────────────────────────────
                5. Dedicated Escrow & Advance Payments Hub
               ───────────────────────────────────────────────────────────── */}
            {selectedFeature === "payments" && (
              <section className="dash-section" id="wholesaler-payments-view">
                <div className="dash-section-head">
                  <span className="dash-section-icon" aria-hidden="true">
                    💳
                  </span>
                  <div>
                    <h2>Forward Contract Escrow &amp; Advance Payments</h2>
                    <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                      Review active contracts and securely pay the mandatory 15% advance via Razorpay Test Gateway.
                    </p>
                  </div>
                </div>

                <div
                  style={{
                    background: "linear-gradient(135deg, #f0fdf4 0%, #e0f2fe 100%)",
                    border: "1px solid #bae6fd",
                    borderRadius: "12px",
                    padding: "16px 20px",
                    marginBottom: "20px",
                    display: "flex",
                    alignItems: "center",
                    gap: "14px",
                  }}
                >
                  <span style={{ fontSize: "2rem" }}>🛡️</span>
                  <div style={{ fontSize: "13px", color: "#1e293b", lineHeight: "1.5" }}>
                    <strong>Cryptographic Escrow Protection:</strong> When you pay the 15% pre-booking advance, funds are cryptographically locked and recorded in MongoDB, protecting both buyer allocation and farmer harvest commitment.
                  </div>
                </div>

                <div className="dash-list">
                  {contracts.length === 0 ? (
                    <p className="dash-empty">No contracts found. Create a forward contract first.</p>
                  ) : (
                    contracts.map((c) => {
                      const totalVal = Number(c.contractValue || c.unitPrice * c.quantity || 0);
                      const advance = Number(c.escrowAdvance || Math.ceil(totalVal * 0.15));
                      const isPaid = c.status === "escrow_paid" || c.status === "active" || c.paidAdvance;
                      return (
                        <div key={c.id || c._id} style={{ marginBottom: "16px" }}>
                          <div className="dash-row" style={{ flexDirection: "column", alignItems: "stretch", padding: "18px", border: "1.5px solid #e2e8f0" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                              <span className="dash-row-main">
                                <strong style={{ fontSize: "16px" }}>{c.contractNumber || c.id}</strong>
                                <span className="dash-row-sub" style={{ fontSize: "13px", marginTop: "4px" }}>
                                  🌾 {c.cropName} &middot; 📦 {c.quantity} {c.unit} &middot; Total Value: <strong>{formatINR(totalVal)}</strong>
                                </span>
                              </span>
                              <span className="dash-row-side" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                <div style={{ textAlign: "right", marginRight: 6 }}>
                                  <span style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", display: "block" }}>15% Advance</span>
                                  <strong style={{ fontSize: "16px", color: "#16a34a" }}>{formatINR(advance)}</strong>
                                </div>
                                {isPaid ? (
                                  <span className="dash-badge" style={{ background: "#dcfce7", color: "#166534", fontWeight: 700, padding: "6px 12px" }}>
                                    ✓ 15% Advance Paid
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    style={{ background: "#16a34a", borderColor: "#16a34a", fontWeight: 700 }}
                                    onClick={() => handlePayEscrow(c.id || c._id)}
                                  >
                                    💳 Pay 15% Advance ({formatINR(advance)})
                                  </button>
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* Footer Actions */}
      <div className="entry-actions" style={{ marginTop: "28px" }}>
        <Link to="/" className="btn btn-outline">
          {t("backToHome")}
        </Link>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleLogout}
        >
          {t("logout")}
        </button>
      </div>

      <RazorpayPaymentModal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        paymentDetails={activePaymentDetails}
        onSuccess={handlePaymentSuccess}
        onFail={(err) => setContractError(err)}
      />
    </section>
  );
}
