import { useState, useRef, useEffect } from "react";
import { submitComplaint, getMyComplaints, getComplaintStatus } from "../api/complaints.js";
import { useAuth } from "../context/AuthContext.jsx";

const COMPLAINT_CATEGORIES = [
  "Order Problem",
  "Payment Problem",
  "Pickup Problem",
  "Delivery Problem",
  "Product/Quality Problem",
  "Account/Login Problem",
  "Technical Problem",
  "Other",
];

const STATUS_STEPS = ["Submitted", "Under Review", "In Progress", "Resolved"];

export default function RaiseComplaintModal({ isOpen, onClose, initialTab = "raise" }) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState(initialTab); // "raise" | "track"

  // Form State
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [orderId, setOrderId] = useState("");
  const [attachment, setAttachment] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submittedComplaint, setSubmittedComplaint] = useState(null);

  // Tracking List State
  const [myComplaints, setMyComplaints] = useState([]);
  const [loadingComplaints, setLoadingComplaints] = useState(false);
  const [searchId, setSearchId] = useState("");
  const [searchedComplaint, setSearchedComplaint] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [isSearching, setIsSearching] = useState(false);

  const modalRef = useRef(null);
  const fileInputRef = useRef(null);

  // Close on Escape
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Load complaints when track tab is active
  useEffect(() => {
    if (isOpen && activeTab === "track") {
      loadMyComplaints();
    }
  }, [isOpen, activeTab]);

  // Reset modal state on open
  useEffect(() => {
    if (isOpen) {
      setError("");
      setSearchError("");
      setSearchedComplaint(null);
    }
  }, [isOpen]);

  const loadMyComplaints = async () => {
    setLoadingComplaints(true);
    try {
      const res = await getMyComplaints();
      if (res.ok && Array.isArray(res.data?.complaints)) {
        setMyComplaints(res.data.complaints);
      } else {
        setMyComplaints([]);
      }
    } catch {
      setMyComplaints([]);
    } finally {
      setLoadingComplaints(false);
    }
  };

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      setError("Attachment size cannot exceed 25MB.");
      return;
    }

    setAttachment(file);
    setError("");

    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = (ev) => setAttachmentPreview(ev.target.result);
      reader.readAsDataURL(file);
    } else {
      setAttachmentPreview(null);
    }
  };

  const removeAttachment = () => {
    setAttachment(null);
    setAttachmentPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!category) {
      setError("Please select a complaint category.");
      return;
    }

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setError("Please provide a description of your complaint.");
      return;
    }

    if (trimmedDesc.length < 5) {
      setError("Description must be at least 5 characters long.");
      return;
    }

    setLoading(true);

    try {
      const res = await submitComplaint({
        category,
        description: trimmedDesc,
        orderId: orderId.trim(),
        file: attachment,
      });

      if (!res.ok) {
        setError(res.data?.message || "Failed to submit complaint. Please check your inputs.");
        setLoading(false);
        return;
      }

      setSubmittedComplaint(res.data.complaint);
      setCategory("");
      setDescription("");
      setOrderId("");
      setAttachment(null);
      setAttachmentPreview(null);
      loadMyComplaints(); // Refresh tracking list
    } catch (err) {
      setError("An unexpected error occurred while submitting your complaint.");
    } finally {
      setLoading(false);
    }
  };

  const handleSearchComplaint = async (e) => {
    e.preventDefault();
    const query = searchId.trim();
    if (!query) return;

    setIsSearching(true);
    setSearchError("");
    setSearchedComplaint(null);

    try {
      const res = await getComplaintStatus(query);
      if (res.ok && res.data?.complaint) {
        setSearchedComplaint(res.data.complaint);
      } else {
        setSearchError(res.data?.message || "No complaint found with this ID.");
      }
    } catch {
      setSearchError("Failed to lookup complaint status.");
    } finally {
      setIsSearching(false);
    }
  };

  const getStatusClass = (status) => {
    const s = String(status || "").toLowerCase();
    if (s.includes("resolved")) return "kr-status-resolved";
    if (s.includes("progress")) return "kr-status-in-progress";
    if (s.includes("review")) return "kr-status-under-review";
    if (s.includes("reopened")) return "kr-status-reopened";
    if (s.includes("closed")) return "kr-status-closed";
    return "kr-status-submitted";
  };

  const renderProgressTracker = (status) => {
    const s = String(status || "").toLowerCase();
    let currentIdx = 0;
    if (s.includes("review")) currentIdx = 1;
    else if (s.includes("progress")) currentIdx = 2;
    else if (s.includes("resolved") || s.includes("closed")) currentIdx = 3;

    return (
      <div className="kr-timeline-tracker">
        {STATUS_STEPS.map((step, idx) => {
          const isDone = idx <= currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <div
              key={step}
              className={`kr-timeline-step ${isDone ? "completed" : ""} ${isCurrent ? "current" : ""}`}
            >
              <div className="kr-timeline-dot">
                {isDone ? (idx < currentIdx ? "✓" : "●") : idx + 1}
              </div>
              <span className="kr-timeline-label">{step}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className="kr-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        ref={modalRef}
        className="kr-complaint-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="kr-complaint-modal-title"
      >
        {/* Header */}
        <div className="kr-complaint-modal-header">
          <div className="kr-complaint-modal-title-wrap">
            <span className="kr-complaint-header-icon">📢</span>
            <div>
              <h2 id="kr-complaint-modal-title" className="kr-complaint-modal-title">
                Customer Support & Complaints
              </h2>
              <p className="kr-complaint-modal-subtitle">
                Resolve issues, track statuses, and view official support responses.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="kr-complaint-close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="kr-modal-tabs">
          <button
            type="button"
            className={`kr-modal-tab-btn ${activeTab === "raise" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("raise");
              setSubmittedComplaint(null);
            }}
          >
            📢 Raise New Complaint
          </button>
          <button
            type="button"
            className={`kr-modal-tab-btn ${activeTab === "track" ? "active" : ""}`}
            onClick={() => setActiveTab("track")}
          >
            📋 Track My Complaints
            {myComplaints.length > 0 && (
              <span className="kr-tab-badge">{myComplaints.length}</span>
            )}
          </button>
        </div>

        {/* Modal Body */}
        <div className="kr-complaint-modal-body">
          {activeTab === "raise" ? (
            submittedComplaint ? (
              /* Submission Success Receipt */
              <div className="kr-complaint-receipt" role="status" aria-live="polite">
                <div className="kr-complaint-receipt-badge-wrap">
                  <span className="kr-complaint-receipt-check">✓</span>
                </div>
                <h3 className="kr-complaint-receipt-title">Complaint Successfully Logged</h3>
                <p className="kr-complaint-receipt-msg">
                  Your complaint has been registered in the database. Our support resolution team will review your case.
                </p>

                <div className="kr-complaint-receipt-details">
                  <div className="kr-receipt-row">
                    <span className="kr-receipt-label">Complaint ID:</span>
                    <span className="kr-receipt-value kr-receipt-id" id="submitted-complaint-id">
                      {submittedComplaint.complaintId || submittedComplaint.id}
                    </span>
                  </div>

                  <div className="kr-receipt-row">
                    <span className="kr-receipt-label">Current Status:</span>
                    <span className={`kr-receipt-value ${getStatusClass(submittedComplaint.status)}`} id="submitted-complaint-status">
                      {submittedComplaint.status || "Submitted"}
                    </span>
                  </div>

                  <div className="kr-receipt-row">
                    <span className="kr-receipt-label">Category:</span>
                    <span className="kr-receipt-value">
                      {submittedComplaint.category}
                    </span>
                  </div>

                  {submittedComplaint.orderId && (
                    <div className="kr-receipt-row">
                      <span className="kr-receipt-label">Order ID:</span>
                      <span className="kr-receipt-value">{submittedComplaint.orderId}</span>
                    </div>
                  )}

                  <div className="kr-receipt-row">
                    <span className="kr-receipt-label">Submitted Date:</span>
                    <span className="kr-receipt-value">
                      {new Date(submittedComplaint.createdAt || Date.now()).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>
                </div>

                <div className="kr-complaint-receipt-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setActiveTab("track")}
                  >
                    View in Tracking List →
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setSubmittedComplaint(null)}
                  >
                    Raise Another Complaint
                  </button>
                </div>
              </div>
            ) : (
              /* Complaint Submission Form */
              <form onSubmit={handleSubmit} className="kr-complaint-form" noValidate>
                {error && (
                  <div className="kr-form-error-banner" role="alert">
                    <span className="kr-error-icon">⚠️</span>
                    <span>{error}</span>
                  </div>
                )}

                {/* Category */}
                <div className="kr-form-group">
                  <label htmlFor="complaint-category" className="kr-form-label">
                    Complaint Category <span className="kr-required">*</span>
                  </label>
                  <select
                    id="complaint-category"
                    name="category"
                    className="kr-form-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    required
                  >
                    <option value="">-- Select a Category --</option>
                    {COMPLAINT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Order ID (Optional) */}
                <div className="kr-form-group">
                  <label htmlFor="complaint-order-id" className="kr-form-label">
                    Order ID <span className="kr-optional">(optional)</span>
                  </label>
                  <input
                    type="text"
                    id="complaint-order-id"
                    name="orderId"
                    className="kr-form-input"
                    placeholder="e.g. ORD-1726849302 or Leave empty"
                    value={orderId}
                    onChange={(e) => setOrderId(e.target.value)}
                  />
                </div>

                {/* Description */}
                <div className="kr-form-group">
                  <label htmlFor="complaint-description" className="kr-form-label">
                    Description <span className="kr-required">*</span>
                  </label>
                  <textarea
                    id="complaint-description"
                    name="description"
                    className="kr-form-textarea"
                    rows={4}
                    placeholder="Please describe what happened in detail so we can resolve it quickly..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    required
                  />
                  <div className="kr-char-count">
                    {description.length}/2000 characters
                  </div>
                </div>

                {/* Photo / File Attachment (Optional) */}
                <div className="kr-form-group">
                  <label className="kr-form-label">
                    Photo / File Attachment <span className="kr-optional">(optional)</span>
                  </label>
                  <div className="kr-file-upload-box">
                    <input
                      ref={fileInputRef}
                      type="file"
                      id="complaint-file"
                      className="kr-file-input"
                      accept="image/*,.pdf,.doc,.docx"
                      onChange={handleFileChange}
                    />
                    <label htmlFor="complaint-file" className="kr-file-upload-label">
                      <span>📎 Choose Photo / Document</span>
                      <small>Supports PNG, JPG, PDF (Max 25MB)</small>
                    </label>
                  </div>

                  {attachment && (
                    <div className="kr-attachment-preview-chip">
                      {attachmentPreview ? (
                        <img
                          src={attachmentPreview}
                          alt="Attachment preview"
                          className="kr-attachment-thumb"
                        />
                      ) : (
                        <span className="kr-attachment-icon">📄</span>
                      )}
                      <span className="kr-attachment-name">{attachment.name}</span>
                      <button
                        type="button"
                        className="kr-attachment-remove-btn"
                        onClick={removeAttachment}
                        title="Remove attachment"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>

                {/* Submit Actions */}
                <div className="kr-complaint-form-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={onClose}
                    disabled={loading}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    id="btn-submit-complaint"
                    className="btn btn-primary kr-submit-complaint-btn"
                    disabled={loading}
                  >
                    {loading ? (
                      <>
                        <span className="kr-spinner" /> Submitting...
                      </>
                    ) : (
                      "Submit Complaint"
                    )}
                  </button>
                </div>
              </form>
            )
          ) : (
            /* Complaint Tracking Tab */
            <div className="kr-tracking-container">
              {/* Quick Search Bar */}
              <form onSubmit={handleSearchComplaint} className="kr-tracking-search-bar">
                <input
                  type="text"
                  placeholder="Search by Complaint ID (e.g. CMP-20260920-XXXX)"
                  value={searchId}
                  onChange={(e) => setSearchId(e.target.value)}
                  className="kr-form-input kr-search-input"
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSearching || !searchId.trim()}
                >
                  {isSearching ? "Searching..." : "Track"}
                </button>
              </form>

              {searchError && (
                <div className="kr-form-error-banner" style={{ marginBottom: "12px" }}>
                  <span>⚠️ {searchError}</span>
                </div>
              )}

              {/* Searched Single Complaint View */}
              {searchedComplaint && (
                <div className="kr-complaint-card searched-card">
                  <div className="kr-complaint-card-header">
                    <div className="kr-card-id-wrap">
                      <span className="kr-card-id">{searchedComplaint.complaintId || searchedComplaint.id}</span>
                      <span className="kr-card-category">{searchedComplaint.category}</span>
                    </div>
                    <span className={`kr-status-pill ${getStatusClass(searchedComplaint.status)}`}>
                      {searchedComplaint.status || "Submitted"}
                    </span>
                  </div>

                  {renderProgressTracker(searchedComplaint.status)}

                  <p className="kr-complaint-card-desc">{searchedComplaint.description}</p>

                  {searchedComplaint.supportResponse && (
                    <div className="kr-support-response-box">
                      <strong className="kr-support-response-title">🎧 Support Response:</strong>
                      <p>{searchedComplaint.supportResponse}</p>
                    </div>
                  )}

                  <div className="kr-card-timestamps">
                    <span>
                      📅 <strong>Submitted:</strong>{" "}
                      {new Date(searchedComplaint.createdAt || Date.now()).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                    <span>
                      🕒 <strong>Last Updated:</strong>{" "}
                      {new Date(searchedComplaint.updatedAt || searchedComplaint.createdAt || Date.now()).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>
              )}

              {/* List of User's Complaints */}
              <div className="kr-complaints-list-section">
                <div className="kr-list-header">
                  <h3 className="kr-list-title">My Registered Complaints</h3>
                  <button
                    type="button"
                    className="kr-refresh-btn"
                    onClick={loadMyComplaints}
                    disabled={loadingComplaints}
                    title="Refresh complaints"
                  >
                    🔄 Refresh
                  </button>
                </div>

                {loadingComplaints ? (
                  <div className="kr-loading-state">
                    <span className="kr-spinner" style={{ borderColor: "#15803d", borderTopColor: "transparent" }} />
                    <p>Loading your complaints...</p>
                  </div>
                ) : myComplaints.length === 0 ? (
                  <div className="kr-empty-state">
                    <span className="kr-empty-icon">📭</span>
                    <h4>No Complaints Found</h4>
                    <p>You haven't submitted any complaints under this account yet.</p>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setActiveTab("raise")}
                    >
                      + Raise a Complaint
                    </button>
                  </div>
                ) : (
                  <div className="kr-complaints-list">
                    {myComplaints.map((item) => (
                      <div key={item.id || item.complaintId} className="kr-complaint-card">
                        <div className="kr-complaint-card-header">
                          <div className="kr-card-id-wrap">
                            <span className="kr-card-id">{item.complaintId || item.id}</span>
                            <span className="kr-card-category">{item.category}</span>
                          </div>
                          <span className={`kr-status-pill ${getStatusClass(item.status)}`}>
                            {item.status || "Submitted"}
                          </span>
                        </div>

                        {renderProgressTracker(item.status)}

                        <p className="kr-complaint-card-desc">{item.description}</p>

                        {item.supportResponse && (
                          <div className="kr-support-response-box">
                            <strong className="kr-support-response-title">🎧 Support Response:</strong>
                            <p>{item.supportResponse}</p>
                          </div>
                        )}

                        <div className="kr-card-timestamps">
                          <span>
                            📅 <strong>Date:</strong>{" "}
                            {new Date(item.createdAt || Date.now()).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                          <span>
                            🕒 <strong>Updated:</strong>{" "}
                            {new Date(item.updatedAt || item.createdAt || Date.now()).toLocaleTimeString("en-IN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
