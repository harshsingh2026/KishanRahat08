import { useState, useEffect, useCallback } from "react";
import { getToken } from "../api/auth.js";
import { useLanguage } from "../context/LanguageContext.jsx";

function StarRating({ value, onChange, readOnly = false }) {
  const stars = [1, 2, 3, 4, 5];
  return (
    <div className="wre-star-picker" role="radiogroup">
      {stars.map((star) => (
        <button
          key={star}
          type="button"
          className="wre-star-btn"
          disabled={readOnly}
          onClick={() => !readOnly && onChange && onChange(star)}
          style={{ opacity: star <= value ? 1 : 0.25, cursor: readOnly ? "default" : "pointer" }}
        >
          ⭐
        </button>
      ))}
    </div>
  );
}

export default function WholesalerReputationEngine({ wholesalerId = "dev_user_1788281929711_230", orders = [] }) {
  const { t } = useLanguage();
  const [reputation, setReputation] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loadingReputation, setLoadingReputation] = useState(false);

  // Rating Form State
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [overallRating, setOverallRating] = useState(5);
  const [fairPricingRating, setFairPricingRating] = useState(5);
  const [orderAccuracyRating, setOrderAccuracyRating] = useState(5);
  const [fulfillmentRating, setFulfillmentRating] = useState(5);
  const [reviewText, setReviewText] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [formMsg, setFormMsg] = useState("");

  const loadReputation = useCallback(async () => {
    const token = getToken();
    if (!token || !wholesalerId) return;
    setLoadingReputation(true);
    try {
      const res = await fetch(`/api/wholesalers/${wholesalerId}/reputation`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setReputation(data.reputation);
        setReviews(data.reviews || []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingReputation(false);
    }
  }, [wholesalerId]);

  useEffect(() => {
    loadReputation();
  }, [loadReputation]);

  // Set default selected order if available
  useEffect(() => {
    if (orders && orders.length > 0 && !selectedOrderId) {
      const firstId = orders[0].id || orders[0].orderNumber || orders[0]._id;
      if (firstId) setSelectedOrderId(String(firstId));
    }
  }, [orders, selectedOrderId]);

  async function handleReviewSubmit(e) {
    e.preventDefault();
    setFormErr("");
    setFormMsg("");

    if (!selectedOrderId) {
      setFormErr("Please select an order to submit a rating.");
      return;
    }

    setSubmitting(true);
    const token = getToken();

    try {
      const res = await fetch(`/api/wholesalers/${wholesalerId}/reviews`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId: selectedOrderId,
          overallRating,
          fairPricingRating,
          orderAccuracyRating,
          fulfillmentRating,
          reviewText: reviewText.trim(),
        }),
      });

      const data = await res.json();
      setSubmitting(false);

      if (res.ok && data.success) {
        setFormMsg("? Wholesaler rating submitted! Public reputation recalculated.");
        setReviewText("");
        setReputation(data.reputation);
        loadReputation();
      } else {
        setFormErr(data.message || "Failed to submit review.");
      }
    } catch {
      setSubmitting(false);
      setFormErr("Network error submitting review.");
    }
  }

  return (
    <div className="wre-box" id="wholesaler-reputation-engine">
      <div className="wre-header">
        <span style={{ fontSize: 24 }}>⭐</span>
        <h3>{t("wreTitle")}</h3>
      </div>

      {/* Wholesaler Score Card */}
      {loadingReputation && <p style={{ fontSize: 13, color: "#64748b" }}>{t("loading") || "Loading..."}</p>}

      {reputation && (
        <div className="wre-score-card">
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#6b21a8", textTransform: "uppercase" }}>
              {t("wreTrustScore")}
            </div>
            <div className="wre-big-score">
              ⭐ {reputation.averageOverall > 0 ? reputation.averageOverall.toFixed(1) : "N/A"}
              <span style={{ fontSize: 14, color: "#4c1d95", fontWeight: 600 }}>/ 5.0</span>
            </div>
            <div style={{ fontSize: 12, color: "#5b21b6", marginTop: 2 }}>
              {t("wreSubtitle")}
            </div>
          </div>

          <div className="wre-breakdown-grid">
            <div className="wre-breakdown-item">
              <span style={{ color: "#64748b" }}>💰 {t("featRetFairpriceTitle")}:</span>
              <br />
              <strong>{reputation.averageFairPricing > 0 ? `${reputation.averageFairPricing}/5` : "N/A"}</strong>
            </div>
            <div className="wre-breakdown-item">
              <span style={{ color: "#64748b" }}>📦 {t("wrePunctuality")}:</span>
              <br />
              <strong>{reputation.averageOrderAccuracy > 0 ? `${reputation.averageOrderAccuracy}/5` : "N/A"}</strong>
            </div>
            <div className="wre-breakdown-item">
              <span style={{ color: "#64748b" }}>🤝 {t("wreFulfillmentRate")}:</span>
              <br />
              <strong>{reputation.averageFulfillment > 0 ? `${reputation.averageFulfillment}/5` : "N/A"}</strong>
            </div>
          </div>
        </div>
      )}

      {/* Submit Rating Form */}
      <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 14, padding: 16 }}>
        <h4 style={{ fontSize: 15, fontWeight: 800, color: "#1e293b", margin: "0 0 10px 0" }}>
          ? Rate Your Purchase Experience
        </h4>

        {orders.length === 0 ? (
          <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>
            ?? You must have a completed or placed order with a wholesaler to submit a rating.
          </p>
        ) : (
          <form onSubmit={handleReviewSubmit}>
            <div style={{ marginBottom: 12 }}>
              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Select Order to Rate</span>
                <select
                  id="select-order-to-rate"
                  className="field-input"
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  required
                >
                  <option value="">-- Choose Order --</option>
                  {orders.map((o, idx) => (
                    <option key={o.id || o.orderNumber || idx} value={o.id || o.orderNumber}>
                      Order {o.orderNumber || o.id} ({o.items ? o.items.map((i) => i.cropName).join(", ") : "Purchase"}) - {o.status || "completed"}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 12 }}>
              <div>
                <span className="field-label">Overall Rating</span>
                <StarRating value={overallRating} onChange={setOverallRating} />
              </div>
              <div>
                <span className="field-label">??? Fair Pricing (1-5)</span>
                <StarRating value={fairPricingRating} onChange={setFairPricingRating} />
              </div>
              <div>
                <span className="field-label">?? Order Accuracy (1-5)</span>
                <StarRating value={orderAccuracyRating} onChange={setOrderAccuracyRating} />
              </div>
              <div>
                <span className="field-label">?? Fulfillment (1-5)</span>
                <StarRating value={fulfillmentRating} onChange={setFulfillmentRating} />
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Review / Feedback (optional)</span>
                <input
                  id="review-text-input"
                  type="text"
                  className="field-input"
                  placeholder="Share details about price fairness, quality, and delivery speed..."
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                />
              </label>
            </div>

            {formErr && <div className="form-error" style={{ marginBottom: 10 }}>{formErr}</div>}
            {formMsg && <div className="form-ok" style={{ marginBottom: 10 }}>{formMsg}</div>}

            <button
              id="btn-submit-wholesaler-rating"
              type="submit"
              className="btn btn-primary"
              style={{ padding: "9px 20px", fontWeight: 700, fontSize: 14 }}
              disabled={submitting}
            >
              {submitting ? "Submitting Rating..." : "? Submit Wholesaler Rating"}
            </button>
          </form>
        )}
      </div>

      {/* Public Reviews Feed */}
      <div style={{ marginTop: 20 }}>
        <h4 style={{ fontSize: 15, fontWeight: 700, color: "#334155", marginBottom: 8 }}>
          ?? Public Ratings & Reviews ({reviews.length})
        </h4>

        {reviews.length === 0 && (
          <p style={{ fontSize: 13, color: "#94a3b8" }}>No reviews submitted for this wholesaler yet. Be the first to rate!</p>
        )}

        {reviews.map((rev) => (
          <div key={rev.id || rev._id} className="wre-review-card" id={`review-card-${rev.id || rev._id}`}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>{rev.buyerName}</strong>
              <StarRating value={rev.overallRating} readOnly />
            </div>
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
              Fair Pricing: {rev.fairPricingRating}/5 &middot; Accuracy: {rev.orderAccuracyRating}/5 &middot; Fulfillment: {rev.fulfillmentRating}/5 &middot; {new Date(rev.createdAt).toLocaleDateString("en-IN")}
            </div>
            {rev.reviewText && (
              <p style={{ fontSize: 13, color: "#334155", marginTop: 6, margin: "6px 0 0 0" }}>
                "{rev.reviewText}"
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
