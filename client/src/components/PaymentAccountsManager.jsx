import React, { useState, useEffect, useCallback } from "react";
import {
  getPaymentAccounts,
  addPaymentAccount,
  updatePaymentAccount,
  deletePaymentAccount,
  setPrimaryPaymentAccount,
} from "../api/payments.js";

const POPULAR_BANKS = [
  "State Bank of India (SBI)",
  "HDFC Bank",
  "ICICI Bank",
  "Punjab National Bank (PNB)",
  "Bank of Baroda",
  "Canara Bank",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Union Bank of India",
  "Bank of India",
  "Central Bank of India",
  "Indian Bank",
  "IDBI Bank",
  "IndusInd Bank",
  "Yes Bank",
  "Federal Bank",
];

const POPULAR_UPI_HANDLES = [
  "@okhdfcbank",
  "@okaxis",
  "@oksbi",
  "@okicici",
  "@paytm",
  "@ybl",
  "@ibl",
  "@apl",
  "@postbank",
];

export default function PaymentAccountsManager({ userRole = "farmer" }) {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [filterType, setFilterType] = useState("ALL"); // ALL | bank_account | upi

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [addAccountType, setAddAccountType] = useState("bank_account"); // bank_account | upi
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);

  // Bank Form State
  const [holderName, setHolderName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [confirmAccountNumber, setConfirmAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [branchName, setBranchName] = useState("");
  const [isPrimary, setIsPrimary] = useState(false);

  // UPI Form State
  const [upiId, setUpiId] = useState("");

  // Edit Form State
  const [editHolderName, setEditHolderName] = useState("");
  const [editBankName, setEditBankName] = useState("");
  const [editBranchName, setEditBranchName] = useState("");

  // Validation errors
  const [formErrors, setFormErrors] = useState({});

  const clearMessages = () => {
    setErrorMessage("");
    setSuccessMessage("");
  };

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    clearMessages();
    try {
      const res = await getPaymentAccounts();
      if (res.ok && res.data?.success) {
        setAccounts(res.data.accounts || []);
      } else {
        const msg = res.data?.message || "Failed to load payment accounts.";
        // If not authenticated or network issue
        if (res.status === 401) {
          setErrorMessage("Please log in to manage your settlement accounts.");
        } else {
          setErrorMessage(msg);
        }
      }
    } catch (err) {
      setErrorMessage("Network error while loading payment accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const resetForm = () => {
    setHolderName("");
    setBankName("");
    setAccountNumber("");
    setConfirmAccountNumber("");
    setIfscCode("");
    setBranchName("");
    setUpiId("");
    setIsPrimary(accounts.length === 0);
    setFormErrors({});
  };

  const openAddModal = (type = "bank_account") => {
    clearMessages();
    resetForm();
    setAddAccountType(type);
    setShowAddModal(true);
  };

  const openEditModal = (acc) => {
    clearMessages();
    setEditingAccount(acc);
    setEditHolderName(acc.accountHolderName || "");
    setEditBankName(acc.bankName || "");
    setEditBranchName(acc.branchName || "");
    setFormErrors({});
    setShowEditModal(true);
  };

  const validateAddForm = () => {
    const errors = {};
    if (!holderName.trim()) {
      errors.holderName = "Account holder name is required.";
    }

    if (addAccountType === "bank_account") {
      if (!bankName.trim()) {
        errors.bankName = "Bank name is required.";
      }
      const cleanAcc = accountNumber.trim();
      if (!cleanAcc) {
        errors.accountNumber = "Account number is required.";
      } else if (!/^\d{9,18}$/.test(cleanAcc)) {
        errors.accountNumber = "Account number must be between 9 and 18 digits.";
      }

      if (cleanAcc !== confirmAccountNumber.trim()) {
        errors.confirmAccountNumber = "Account numbers do not match.";
      }

      const cleanIfsc = ifscCode.trim().toUpperCase();
      if (!cleanIfsc) {
        errors.ifscCode = "IFSC code is required.";
      } else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
        errors.ifscCode = "Invalid IFSC format. Example: SBIN0001234 (11 characters, 5th char is 0).";
      }
    } else if (addAccountType === "upi") {
      const cleanUpi = upiId.trim().toLowerCase();
      if (!cleanUpi) {
        errors.upiId = "UPI ID is required.";
      } else if (!/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z0-9.\-_]{2,64}$/.test(cleanUpi)) {
        errors.upiId = "Invalid UPI ID format. Example: farmer@oksbi or 9876543210@paytm.";
      }
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    if (!validateAddForm()) return;

    setActionLoading(true);
    clearMessages();

    const payload = {
      accountType: addAccountType,
      accountHolderName: holderName.trim(),
      isPrimary: isPrimary || accounts.length === 0,
    };

    if (addAccountType === "bank_account") {
      payload.bankName = bankName.trim();
      payload.accountNumber = accountNumber.trim();
      payload.ifscCode = ifscCode.trim().toUpperCase();
      payload.branchName = branchName.trim();
    } else {
      payload.upiId = upiId.trim().toLowerCase();
    }

    try {
      const res = await addPaymentAccount(payload);
      if (res.ok && res.data?.success) {
        setSuccessMessage(
          addAccountType === "bank_account"
            ? `Bank Account (${res.data.account?.maskedAccountNumber || "saved"}) added securely.`
            : `UPI ID (${res.data.account?.maskedUpiId || payload.upiId}) added securely.`
        );
        setShowAddModal(false);
        resetForm();
        await loadAccounts();
      } else {
        setErrorMessage(res.data?.message || "Failed to save payment account.");
      }
    } catch (err) {
      setErrorMessage("Network error while adding payment account.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateAccount = async (e) => {
    e.preventDefault();
    if (!editingAccount) return;

    if (!editHolderName.trim()) {
      setFormErrors({ editHolderName: "Holder name cannot be empty." });
      return;
    }

    setActionLoading(true);
    clearMessages();

    const payload = {
      accountHolderName: editHolderName.trim(),
      bankName: editBankName.trim(),
      branchName: editBranchName.trim(),
    };

    try {
      const res = await updatePaymentAccount(editingAccount._id || editingAccount.id, payload);
      if (res.ok && res.data?.success) {
        setSuccessMessage("Payment account details updated successfully.");
        setShowEditModal(false);
        setEditingAccount(null);
        await loadAccounts();
      } else {
        setErrorMessage(res.data?.message || "Failed to update account details.");
      }
    } catch (err) {
      setErrorMessage("Network error while updating payment account.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteAccount = async (id) => {
    setActionLoading(true);
    clearMessages();
    try {
      const res = await deletePaymentAccount(id);
      if (res.ok && res.data?.success) {
        setSuccessMessage("Payment account removed successfully.");
        setShowDeleteConfirm(null);
        await loadAccounts();
      } else {
        setErrorMessage(res.data?.message || "Failed to remove payment account.");
      }
    } catch (err) {
      setErrorMessage("Network error while removing payment account.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleSetPrimary = async (id) => {
    setActionLoading(true);
    clearMessages();
    try {
      const res = await setPrimaryPaymentAccount(id);
      if (res.ok && res.data?.success) {
        setSuccessMessage("Primary settlement account updated.");
        await loadAccounts();
      } else {
        setErrorMessage(res.data?.message || "Failed to set as primary account.");
      }
    } catch (err) {
      setErrorMessage("Network error while updating primary account.");
    } finally {
      setActionLoading(false);
    }
  };

  const filteredAccounts = accounts.filter((acc) => {
    if (filterType === "ALL") return true;
    return acc.accountType === filterType;
  });

  const roleLabel =
    userRole === "buyer"
      ? "Buyer & Wholesaler Settlement Methods"
      : userRole === "logistics"
      ? "Logistics Transporter Payout Accounts"
      : "Farmer & Producer Payout Accounts";

  return (
    <div
      className="payment-accounts-manager"
      style={{
        background: "#ffffff",
        borderRadius: 16,
        border: "1px solid #e2e8f0",
        padding: "24px",
        boxShadow: "0 4px 18px rgba(0,0,0,0.04)",
        fontFamily: "system-ui, -apple-system, sans-serif",
        color: "#1e293b",
      }}
    >
      {/* Header Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 16,
          borderBottom: "1px solid #f1f5f9",
          paddingBottom: 18,
          marginBottom: 20,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 24 }}>💳</span>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#0f172a" }}>
              Payment Accounts &amp; Payout Methods
            </h2>
          </div>
          <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 13, maxWidth: 620 }}>
            {roleLabel}. Add bank accounts and UPI IDs to receive advance payments, order settlements,
            and logistics dispatches. All sensitive financial details are encrypted and masked.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => openAddModal("bank_account")}
            style={{
              background: "#059669",
              color: "#ffffff",
              border: "none",
              borderRadius: 8,
              padding: "9px 16px",
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
              boxShadow: "0 2px 6px rgba(5,150,105,0.25)",
            }}
          >
            <span>🏦</span> Add Bank Account
          </button>
          <button
            type="button"
            onClick={() => openAddModal("upi")}
            style={{
              background: "#6366f1",
              color: "#ffffff",
              border: "none",
              borderRadius: 8,
              padding: "9px 16px",
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
              boxShadow: "0 2px 6px rgba(99,102,241,0.25)",
            }}
          >
            <span>📱</span> Add UPI ID
          </button>
          <button
            type="button"
            onClick={loadAccounts}
            disabled={loading}
            style={{
              background: "#f8fafc",
              color: "#475569",
              border: "1px solid #cbd5e1",
              borderRadius: 8,
              padding: "9px 14px",
              fontWeight: 600,
              fontSize: 13,
              cursor: loading ? "not-allowed" : "pointer",
            }}
            title="Refresh accounts list"
          >
            {loading ? "⌛" : "🔄"}
          </button>
        </div>
      </div>

      {/* Notifications / Alerts */}
      {errorMessage && (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            padding: "12px 16px",
            borderRadius: 8,
            marginBottom: 16,
            fontSize: 13,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>⚠️ {errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage("")}
            style={{ background: "transparent", border: "none", color: "#991b1b", cursor: "pointer", fontWeight: 800 }}
          >
            ✕
          </button>
        </div>
      )}

      {successMessage && (
        <div
          style={{
            background: "#f0fdf4",
            border: "1px solid #bbf7d0",
            color: "#166534",
            padding: "12px 16px",
            borderRadius: 8,
            marginBottom: 16,
            fontSize: 13,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>✅ {successMessage}</span>
          <button
            type="button"
            onClick={() => setSuccessMessage("")}
            style={{ background: "transparent", border: "none", color: "#166534", cursor: "pointer", fontWeight: 800 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {[
          { key: "ALL", label: `All Methods (${accounts.length})` },
          {
            key: "bank_account",
            label: `Bank Accounts (${accounts.filter((a) => a.accountType === "bank_account").length})`,
          },
          { key: "upi", label: `UPI Handles (${accounts.filter((a) => a.accountType === "upi").length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilterType(tab.key)}
            style={{
              padding: "6px 14px",
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 700,
              border: filterType === tab.key ? "1.5px solid #0f172a" : "1px solid #e2e8f0",
              background: filterType === tab.key ? "#0f172a" : "#f8fafc",
              color: filterType === tab.key ? "#ffffff" : "#475569",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Loading state */}
      {loading && (
        <div style={{ padding: "36px 0", textAlign: "center", color: "#64748b", fontSize: 14 }}>
          <span>🔄 Loading secure payment methods...</span>
        </div>
      )}

      {/* Empty state */}
      {!loading && filteredAccounts.length === 0 && (
        <div
          style={{
            border: "2px dashed #e2e8f0",
            borderRadius: 12,
            padding: "40px 20px",
            textAlign: "center",
            background: "#fafafa",
          }}
        >
          <div style={{ fontSize: 36, marginBottom: 8 }}>🏦</div>
          <h3 style={{ margin: "0 0 6px", fontSize: 16, color: "#1e293b", fontWeight: 700 }}>
            No {filterType === "bank_account" ? "Bank Accounts" : filterType === "upi" ? "UPI IDs" : "Payment Methods"} Added
          </h3>
          <p style={{ margin: "0 0 16px", color: "#64748b", fontSize: 13, maxWidth: 460, marginLeft: "auto", marginRight: "auto" }}>
            Add your verified bank account or UPI ID to enable automated settlements, advance payouts, and marketplace direct transactions.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
            <button
              type="button"
              onClick={() => openAddModal("bank_account")}
              style={{
                background: "#059669",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                padding: "8px 16px",
                fontWeight: 600,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              + Add Bank Account
            </button>
            <button
              type="button"
              onClick={() => openAddModal("upi")}
              style={{
                background: "#6366f1",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                padding: "8px 16px",
                fontWeight: 600,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              + Add UPI ID
            </button>
          </div>
        </div>
      )}

      {/* Accounts List Grid */}
      {!loading && filteredAccounts.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
            gap: 16,
          }}
        >
          {filteredAccounts.map((acc) => {
            const isBank = acc.accountType === "bank_account";
            const isPrimaryAcc = acc.isPrimary;
            const isVerified = acc.isVerified || acc.verificationStatus === "verified";

            return (
              <div
                key={acc._id || acc.id}
                style={{
                  borderRadius: 14,
                  border: isPrimaryAcc
                    ? "2px solid #059669"
                    : "1px solid #e2e8f0",
                  background: isBank
                    ? "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)"
                    : "linear-gradient(135deg, #312e81 0%, #4338ca 100%)",
                  color: "#ffffff",
                  padding: "20px",
                  position: "relative",
                  boxShadow: isPrimaryAcc
                    ? "0 6px 20px rgba(5,150,105,0.18)"
                    : "0 4px 12px rgba(0,0,0,0.06)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  minHeight: 200,
                }}
              >
                {/* Top Row: Type & Badges */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 20 }}>{isBank ? "🏦" : "⚡"}</span>
                      <div>
                        <span style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.8, fontWeight: 700 }}>
                          {isBank ? "Bank Account" : "UPI Handle"}
                        </span>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "#f8fafc" }}>
                          {isBank ? acc.bankName || "Commercial Bank" : "Instant UPI"}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                      {isPrimaryAcc && (
                        <span
                          style={{
                            background: "#10b981",
                            color: "#ffffff",
                            fontSize: 10,
                            fontWeight: 800,
                            padding: "3px 8px",
                            borderRadius: 12,
                            textTransform: "uppercase",
                            letterSpacing: "0.05em",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                          }}
                        >
                          ★ Primary
                        </span>
                      )}
                      <span
                        style={{
                          background: isVerified ? "rgba(16,185,129,0.2)" : "rgba(255,255,255,0.15)",
                          color: isVerified ? "#34d399" : "#e2e8f0",
                          border: isVerified ? "1px solid #10b981" : "1px solid rgba(255,255,255,0.25)",
                          fontSize: 10,
                          fontWeight: 600,
                          padding: "2px 7px",
                          borderRadius: 10,
                        }}
                      >
                        {isVerified ? "✓ Verified" : "Unverified"}
                      </span>
                    </div>
                  </div>

                  {/* Masked Identifier / Account Number */}
                  <div style={{ margin: "14px 0 10px" }}>
                    {isBank ? (
                      <div>
                        <div style={{ fontSize: 11, opacity: 0.75, letterSpacing: "0.05em" }}>ACCOUNT NUMBER</div>
                        <div
                          style={{
                            fontSize: 18,
                            fontWeight: 700,
                            letterSpacing: "0.15em",
                            fontFamily: "Courier, monospace",
                            color: "#67e8f9",
                            marginTop: 2,
                          }}
                        >
                          {acc.maskedAccountNumber || `•••• •••• ${acc.accountNumberLast4 || "••••"}`}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div style={{ fontSize: 11, opacity: 0.75, letterSpacing: "0.05em" }}>VIRTUAL PAYMENT ADDRESS (VPA)</div>
                        <div
                          style={{
                            fontSize: 16,
                            fontWeight: 700,
                            letterSpacing: "0.05em",
                            color: "#a5b4fc",
                            marginTop: 2,
                          }}
                        >
                          {acc.maskedUpiId || acc.upiId}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Metadata Row */}
                  <div style={{ display: "grid", gridTemplateColumns: isBank ? "1fr 1fr" : "1fr", gap: 8, fontSize: 12, opacity: 0.9 }}>
                    <div>
                      <span style={{ fontSize: 10, opacity: 0.7, textTransform: "uppercase" }}>Holder Name</span>
                      <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {acc.accountHolderName || "—"}
                      </div>
                    </div>
                    {isBank && (
                      <div>
                        <span style={{ fontSize: 10, opacity: 0.7, textTransform: "uppercase" }}>IFSC Code</span>
                        <div style={{ fontWeight: 700, letterSpacing: "0.05em", color: "#fef08a" }}>
                          {acc.ifscCode || "—"}
                        </div>
                      </div>
                    )}
                  </div>

                  {isBank && acc.branchName && (
                    <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>
                      Branch: {acc.branchName}
                    </div>
                  )}
                </div>

                {/* Bottom Action Buttons */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    borderTop: "1px solid rgba(255,255,255,0.15)",
                    paddingTop: 12,
                    marginTop: 14,
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    {!isPrimaryAcc ? (
                      <button
                        type="button"
                        onClick={() => handleSetPrimary(acc._id || acc.id)}
                        disabled={actionLoading}
                        style={{
                          background: "rgba(255,255,255,0.12)",
                          border: "1px solid rgba(255,255,255,0.3)",
                          color: "#ffffff",
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "4px 10px",
                          borderRadius: 6,
                          cursor: "pointer",
                        }}
                      >
                        ⭐ Set Primary
                      </button>
                    ) : (
                      <span style={{ fontSize: 11, color: "#6ee7b7", fontWeight: 700 }}>
                        ✓ Default Settlement
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => openEditModal(acc)}
                      disabled={actionLoading}
                      style={{
                        background: "rgba(255,255,255,0.1)",
                        border: "1px solid rgba(255,255,255,0.2)",
                        color: "#ffffff",
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "4px 8px",
                        borderRadius: 6,
                        cursor: "pointer",
                      }}
                      title="Edit Account Information"
                    >
                      ✏️ Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDeleteConfirm(acc._id || acc.id)}
                      disabled={actionLoading}
                      style={{
                        background: "rgba(239,68,68,0.2)",
                        border: "1px solid rgba(239,68,68,0.4)",
                        color: "#fca5a5",
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "4px 8px",
                        borderRadius: 6,
                        cursor: "pointer",
                      }}
                      title="Remove Account"
                    >
                      🗑️ Remove
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Security note footer */}
      <div
        style={{
          marginTop: 24,
          padding: "12px 16px",
          background: "#f8fafc",
          borderRadius: 8,
          border: "1px solid #e2e8f0",
          fontSize: 12,
          color: "#64748b",
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <span style={{ fontSize: 16 }}>🔒</span>
        <span>
          <strong>Zero-Exposure Security:</strong> Your full bank account numbers and payment secrets
          are encrypted in database storage and never transmitted unmasked. Only you have access to manage your settlement methods.
        </span>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          ADD ACCOUNT MODAL
         ───────────────────────────────────────────────────────────── */}
      {showAddModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 16,
            backdropFilter: "blur(4px)",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: 16,
              width: "100%",
              maxWidth: 500,
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
              padding: 24,
              maxHeight: "90vh",
              overflowY: "auto",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 22 }}>{addAccountType === "bank_account" ? "🏦" : "📱"}</span>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
                  {addAccountType === "bank_account" ? "Add Bank Account" : "Add UPI ID"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#64748b" }}
              >
                ✕
              </button>
            </div>

            {/* Account Type Selector tabs */}
            <div style={{ display: "flex", gap: 8, marginBottom: 18, background: "#f1f5f9", padding: 4, borderRadius: 10 }}>
              <button
                type="button"
                onClick={() => {
                  setAddAccountType("bank_account");
                  setFormErrors({});
                }}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 8,
                  border: "none",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                  background: addAccountType === "bank_account" ? "#ffffff" : "transparent",
                  color: addAccountType === "bank_account" ? "#0f172a" : "#64748b",
                  boxShadow: addAccountType === "bank_account" ? "0 2px 4px rgba(0,0,0,0.06)" : "none",
                }}
              >
                🏦 Bank Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddAccountType("upi");
                  setFormErrors({});
                }}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 8,
                  border: "none",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                  background: addAccountType === "upi" ? "#ffffff" : "transparent",
                  color: addAccountType === "upi" ? "#0f172a" : "#64748b",
                  boxShadow: addAccountType === "upi" ? "0 2px 4px rgba(0,0,0,0.06)" : "none",
                }}
              >
                ⚡ UPI ID
              </button>
            </div>

            <form onSubmit={handleCreateAccount} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* Account Holder Name */}
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                  Account Holder Name *
                </label>
                <input
                  type="text"
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  required
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: formErrors.holderName ? "1.5px solid #ef4444" : "1px solid #cbd5e1",
                    fontSize: 14,
                    boxSizing: "border-box",
                  }}
                />
                {formErrors.holderName && (
                  <span style={{ fontSize: 11, color: "#ef4444", marginTop: 2, display: "block" }}>
                    {formErrors.holderName}
                  </span>
                )}
              </div>

              {/* BANK SPECIFIC FIELDS */}
              {addAccountType === "bank_account" && (
                <>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      Bank Name *
                    </label>
                    <input
                      type="text"
                      list="bankSuggestions"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. State Bank of India"
                      required
                      style={{
                        width: "100%",
                        padding: "9px 12px",
                        borderRadius: 8,
                        border: formErrors.bankName ? "1.5px solid #ef4444" : "1px solid #cbd5e1",
                        fontSize: 14,
                        boxSizing: "border-box",
                      }}
                    />
                    <datalist id="bankSuggestions">
                      {POPULAR_BANKS.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                    {formErrors.bankName && (
                      <span style={{ fontSize: 11, color: "#ef4444", marginTop: 2, display: "block" }}>
                        {formErrors.bankName}
                      </span>
                    )}
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      Account Number * (9 to 18 digits)
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))}
                      placeholder="Enter full bank account number"
                      maxLength={18}
                      required
                      style={{
                        width: "100%",
                        padding: "9px 12px",
                        borderRadius: 8,
                        border: formErrors.accountNumber ? "1.5px solid #ef4444" : "1px solid #cbd5e1",
                        fontSize: 14,
                        boxSizing: "border-box",
                        fontFamily: "monospace",
                      }}
                    />
                    {formErrors.accountNumber && (
                      <span style={{ fontSize: 11, color: "#ef4444", marginTop: 2, display: "block" }}>
                        {formErrors.accountNumber}
                      </span>
                    )}
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      Confirm Account Number *
                    </label>
                    <input
                      type="text"
                      value={confirmAccountNumber}
                      onChange={(e) => setConfirmAccountNumber(e.target.value.replace(/\D/g, ""))}
                      placeholder="Re-enter bank account number"
                      maxLength={18}
                      required
                      style={{
                        width: "100%",
                        padding: "9px 12px",
                        borderRadius: 8,
                        border: formErrors.confirmAccountNumber ? "1.5px solid #ef4444" : "1px solid #cbd5e1",
                        fontSize: 14,
                        boxSizing: "border-box",
                        fontFamily: "monospace",
                      }}
                    />
                    {formErrors.confirmAccountNumber && (
                      <span style={{ fontSize: 11, color: "#ef4444", marginTop: 2, display: "block" }}>
                        {formErrors.confirmAccountNumber}
                      </span>
                    )}
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                        IFSC Code * (11 chars)
                      </label>
                      <input
                        type="text"
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                        placeholder="e.g. SBIN0001234"
                        maxLength={11}
                        required
                        style={{
                          width: "100%",
                          padding: "9px 12px",
                          borderRadius: 8,
                          border: formErrors.ifscCode ? "1.5px solid #ef4444" : "1px solid #cbd5e1",
                          fontSize: 14,
                          boxSizing: "border-box",
                          textTransform: "uppercase",
                          fontFamily: "monospace",
                        }}
                      />
                      {formErrors.ifscCode && (
                        <span style={{ fontSize: 11, color: "#ef4444", marginTop: 2, display: "block" }}>
                          {formErrors.ifscCode}
                        </span>
                      )}
                    </div>

                    <div>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                        Branch Name (Optional)
                      </label>
                      <input
                        type="text"
                        value={branchName}
                        onChange={(e) => setBranchName(e.target.value)}
                        placeholder="e.g. Main Branch"
                        style={{
                          width: "100%",
                          padding: "9px 12px",
                          borderRadius: 8,
                          border: "1px solid #cbd5e1",
                          fontSize: 14,
                          boxSizing: "border-box",
                        }}
                      />
                    </div>
                  </div>
                </>
              )}

              {/* UPI SPECIFIC FIELDS */}
              {addAccountType === "upi" && (
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                    Virtual Payment Address (UPI ID) *
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value.trim().toLowerCase())}
                    placeholder="e.g. 9876543210@paytm or name@oksbi"
                    required
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 8,
                      border: formErrors.upiId ? "1.5px solid #ef4444" : "1px solid #cbd5e1",
                      fontSize: 14,
                      boxSizing: "border-box",
                    }}
                  />
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    <span style={{ fontSize: 11, color: "#64748b" }}>Suggestions:</span>
                    {POPULAR_UPI_HANDLES.map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => {
                          const base = upiId.split("@")[0] || "user";
                          setUpiId(`${base}${h}`);
                        }}
                        style={{
                          background: "#f1f5f9",
                          border: "1px solid #e2e8f0",
                          borderRadius: 4,
                          fontSize: 10,
                          padding: "2px 6px",
                          cursor: "pointer",
                          color: "#475569",
                        }}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                  {formErrors.upiId && (
                    <span style={{ fontSize: 11, color: "#ef4444", marginTop: 2, display: "block" }}>
                      {formErrors.upiId}
                    </span>
                  )}
                </div>
              )}

              {/* Set Primary Checkbox */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                <input
                  type="checkbox"
                  id="isPrimaryCheckbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  style={{ width: 16, height: 16, cursor: "pointer" }}
                />
                <label htmlFor="isPrimaryCheckbox" style={{ fontSize: 13, color: "#334155", cursor: "pointer", fontWeight: 600 }}>
                  Set as default / primary settlement account
                </label>
              </div>

              {/* Modal Actions */}
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 12 }}>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  disabled={actionLoading}
                  style={{
                    background: "#f1f5f9",
                    border: "1px solid #cbd5e1",
                    color: "#475569",
                    padding: "9px 16px",
                    borderRadius: 8,
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  style={{
                    background: addAccountType === "bank_account" ? "#059669" : "#6366f1",
                    color: "#ffffff",
                    border: "none",
                    padding: "9px 18px",
                    borderRadius: 8,
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: actionLoading ? "not-allowed" : "pointer",
                  }}
                >
                  {actionLoading ? "Saving..." : "Save Securely"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          EDIT ACCOUNT MODAL
         ───────────────────────────────────────────────────────────── */}
      {showEditModal && editingAccount && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 16,
            backdropFilter: "blur(4px)",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: 16,
              width: "100%",
              maxWidth: 460,
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
              padding: 24,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
                ✏️ Edit Account Details
              </h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#64748b" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUpdateAccount} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                  Account Holder Name *
                </label>
                <input
                  type="text"
                  value={editHolderName}
                  onChange={(e) => setEditHolderName(e.target.value)}
                  required
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: formErrors.editHolderName ? "1.5px solid #ef4444" : "1px solid #cbd5e1",
                    fontSize: 14,
                    boxSizing: "border-box",
                  }}
                />
              </div>

              {editingAccount.accountType === "bank_account" && (
                <>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      Bank Name
                    </label>
                    <input
                      type="text"
                      value={editBankName}
                      onChange={(e) => setEditBankName(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "9px 12px",
                        borderRadius: 8,
                        border: "1px solid #cbd5e1",
                        fontSize: 14,
                        boxSizing: "border-box",
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      Branch Name
                    </label>
                    <input
                      type="text"
                      value={editBranchName}
                      onChange={(e) => setEditBranchName(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "9px 12px",
                        borderRadius: 8,
                        border: "1px solid #cbd5e1",
                        fontSize: 14,
                        boxSizing: "border-box",
                      }}
                    />
                  </div>
                </>
              )}

              <div style={{ fontSize: 12, color: "#64748b", background: "#f8fafc", padding: 10, borderRadius: 8 }}>
                ℹ️ For security reasons, the underlying account number or UPI ID cannot be changed. To use a different account number, remove this account and add a new one.
              </div>

              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  disabled={actionLoading}
                  style={{
                    background: "#f1f5f9",
                    border: "1px solid #cbd5e1",
                    color: "#475569",
                    padding: "8px 14px",
                    borderRadius: 8,
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  style={{
                    background: "#059669",
                    color: "#ffffff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: 8,
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: actionLoading ? "not-allowed" : "pointer",
                  }}
                >
                  {actionLoading ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          DELETE CONFIRM MODAL
         ───────────────────────────────────────────────────────────── */}
      {showDeleteConfirm && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 16,
            backdropFilter: "blur(4px)",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: 16,
              width: "100%",
              maxWidth: 420,
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
              padding: 24,
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 36, marginBottom: 8 }}>🗑️</div>
            <h3 style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
              Remove Payment Account?
            </h3>
            <p style={{ color: "#64748b", fontSize: 13, margin: "0 0 20px" }}>
              Are you sure you want to remove this payment method? It will no longer be available for settlement payouts.
            </p>

            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(null)}
                disabled={actionLoading}
                style={{
                  background: "#f1f5f9",
                  border: "1px solid #cbd5e1",
                  color: "#475569",
                  padding: "9px 18px",
                  borderRadius: 8,
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteAccount(showDeleteConfirm)}
                disabled={actionLoading}
                style={{
                  background: "#dc2626",
                  color: "#ffffff",
                  border: "none",
                  padding: "9px 18px",
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: actionLoading ? "not-allowed" : "pointer",
                }}
              >
                {actionLoading ? "Removing..." : "Yes, Remove"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
