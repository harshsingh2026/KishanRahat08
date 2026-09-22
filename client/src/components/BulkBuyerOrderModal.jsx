import { useState } from "react";
import { placeOrder } from "../api/wholesaler.js";

export default function BulkBuyerOrderModal({ produce, onClose, onOrderSuccess }) {
  if (!produce) return null;

  const produceId = produce.produceId || produce.id || produce._id;
  const farmerId = produce.farmerId?._id || produce.farmerId || produce.sellerId?._id || produce.sellerId;
  const initialPrice = Number(produce.price ?? produce.expectedPrice ?? 0);
  const maxAvailable = Number(produce.quantity ?? 1);
  const unit = produce.unit || "kg";
  const cropName = produce.cropName || "Produce";

  const [quantity, setQuantity] = useState(String(maxAvailable));
  const [unitPrice, setUnitPrice] = useState(String(initialPrice));
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successOrder, setSuccessOrder] = useState(null);

  const numQty = Number(quantity) || 0;
  const numPrice = Number(unitPrice) || 0;
  const totalAmount = Math.max(0, numQty * numPrice);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (numQty <= 0) {
      setError("Please enter a valid quantity greater than 0.");
      return;
    }
    if (numQty > maxAvailable) {
      setError(`Quantity cannot exceed available stock (${maxAvailable} ${unit}).`);
      return;
    }
    if (numPrice < 0) {
      setError("Price cannot be negative.");
      return;
    }

    setLoading(true);
    const payload = {
      produceId,
      farmerId,
      sellerId: farmerId,
      crop: cropName,
      cropName,
      quantity: numQty,
      unit,
      price: numPrice,
      unitPrice: numPrice,
      totalAmount,
      deliveryAddress: deliveryAddress.trim() || undefined,
      notes: notes.trim() || undefined,
      status: "ORDER_REQUESTED",
    };

    const res = await placeOrder(payload);
    setLoading(false);

    if (res.ok && res.data) {
      const order = res.data.order || res.data;
      setSuccessOrder({
        orderId: res.data.orderId || order.orderNumber || order.id || order._id,
        status: order.status || "ORDER_REQUESTED",
        crop: order.crop || cropName,
        quantity: numQty,
        unit,
        totalAmount,
        createdAt: order.createdAt || new Date().toISOString(),
      });
      if (typeof onOrderSuccess === "function") {
        onOrderSuccess(order);
      }
    } else {
      setError(res.data?.message || "Failed to place order request. Please try again.");
    }
  }

  return (
    <div
      id="bulk-buyer-order-modal-backdrop"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(5px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1100,
        padding: "16px",
      }}
      onClick={onClose}
    >
      <div
        id="bulk-buyer-order-modal-card"
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          maxWidth: "520px",
          width: "100%",
          padding: "24px",
          boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
          maxHeight: "90vh",
          overflowY: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
          <div>
            <span
              style={{
                fontSize: "0.75rem",
                textTransform: "uppercase",
                letterSpacing: "1px",
                fontWeight: 800,
                color: "#16a34a",
                display: "block",
                marginBottom: "4px",
              }}
            >
              Bulk Buyer Marketplace Purchase
            </span>
            <h2 style={{ margin: 0, fontSize: "1.4rem", color: "#0f172a", display: "flex", alignItems: "center", gap: "8px" }}>
              🛒 Place Order Request
            </h2>
          </div>
          <button
            type="button"
            id="btn-close-order-modal"
            className="btn btn-outline btn-sm"
            onClick={onClose}
            style={{ borderRadius: "50%", width: "32px", height: "32px", padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            ✕
          </button>
        </div>

        {/* Success View */}
        {successOrder ? (
          <div id="order-success-view" style={{ textAlign: "center", padding: "16px 8px" }}>
            <div
              style={{
                width: "64px",
                height: "64px",
                borderRadius: "50%",
                background: "#dcfce7",
                color: "#16a34a",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "32px",
                margin: "0 auto 16px auto",
              }}
            >
              ✓
            </div>
            <h3 style={{ fontSize: "1.25rem", color: "#0f172a", marginBottom: "6px" }}>
              Order Request Submitted!
            </h3>
            <p style={{ color: "#64748b", fontSize: "0.9rem", marginBottom: "16px" }}>
              Your order request has been created in MongoDB and sent to the farmer.
            </p>

            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                padding: "16px",
                textAlign: "left",
                marginBottom: "20px",
                display: "grid",
                gap: "8px",
                fontSize: "0.88rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #edf2f7", paddingBottom: "6px" }}>
                <span style={{ color: "#64748b" }}>Order Reference ID:</span>
                <strong style={{ color: "#0f172a", fontFamily: "monospace" }}>{successOrder.orderId}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #edf2f7", paddingBottom: "6px" }}>
                <span style={{ color: "#64748b" }}>Initial Status:</span>
                <span
                  className="dash-badge"
                  style={{ background: "#dcfce7", color: "#166534", fontWeight: 700, padding: "2px 8px" }}
                >
                  {successOrder.status}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #edf2f7", paddingBottom: "6px" }}>
                <span style={{ color: "#64748b" }}>Crop &amp; Quantity:</span>
                <strong>{successOrder.crop} — {successOrder.quantity} {successOrder.unit}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#64748b" }}>Total Amount:</span>
                <strong style={{ color: "#16a34a", fontSize: "1.05rem" }}>
                  ₹{Number(successOrder.totalAmount).toLocaleString("en-IN")}
                </strong>
              </div>
            </div>

            <button
              type="button"
              id="btn-done-order-modal"
              className="btn btn-primary"
              style={{ width: "100%", padding: "10px 0" }}
              onClick={onClose}
            >
              Done / Return to Marketplace
            </button>
          </div>
        ) : (
          /* Order Form */
          <form id="form-bulk-buyer-order" onSubmit={handleSubmit}>
            {/* Produce Summary Card */}
            <div
              style={{
                background: "linear-gradient(135deg, #f0fdf4 0%, #f8fafc 100%)",
                border: "1px solid #bbf7d0",
                borderRadius: "12px",
                padding: "14px",
                marginBottom: "16px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <strong style={{ fontSize: "1.1rem", color: "#166534" }}>
                  🌾 {cropName} {produce.variety ? `(${produce.variety})` : ""}
                </strong>
                <span style={{ fontSize: "0.78rem", background: "#dcfce7", color: "#166534", padding: "2px 8px", borderRadius: "10px", fontWeight: 700 }}>
                  Grade {produce.qualityGrade || "B"}
                </span>
              </div>
              <div style={{ fontSize: "0.82rem", color: "#475569", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
                <div>👨‍🌾 Farmer: <strong>{produce.farmerName || "Verified Farmer"}</strong></div>
                <div>📍 Location: <strong>{produce.location || "Farm Direct"}</strong></div>
                <div>📦 Available: <strong>{maxAvailable} {unit}</strong></div>
                <div>💰 Listing Price: <strong>₹{initialPrice}/{unit}</strong></div>
              </div>
            </div>

            {error && (
              <div className="form-error" style={{ marginBottom: "14px", fontSize: "0.85rem" }}>
                ⚠️ {error}
              </div>
            )}

            {/* Quantity Input */}
            <div style={{ marginBottom: "14px" }}>
              <label className="field" style={{ margin: 0 }}>
                <span className="field-label" style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Purchase Quantity ({unit}) *</span>
                  <span style={{ color: "#64748b", fontWeight: 400, fontSize: "0.8rem" }}>
                    Max: {maxAvailable} {unit}
                  </span>
                </span>
                <input
                  type="number"
                  id="input-order-quantity"
                  className="field-input"
                  min="0.01"
                  max={maxAvailable}
                  step="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                />
              </label>
            </div>

            {/* Unit Price Input */}
            <div style={{ marginBottom: "14px" }}>
              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Agreed / Selected Price (₹ per {unit}) *</span>
                <input
                  type="number"
                  id="input-order-unit-price"
                  className="field-input"
                  min="0"
                  step="0.01"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  required
                />
              </label>
            </div>

            {/* Total Amount Computed Display */}
            <div
              style={{
                background: "#f1f5f9",
                border: "1px solid #cbd5e1",
                borderRadius: "10px",
                padding: "12px 14px",
                marginBottom: "14px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span style={{ fontSize: "0.9rem", color: "#475569", fontWeight: 600 }}>
                Computed Total Amount:
              </span>
              <strong style={{ fontSize: "1.25rem", color: "#166534" }}>
                ₹{totalAmount.toLocaleString("en-IN")}
              </strong>
            </div>

            {/* Delivery Address */}
            <div style={{ marginBottom: "14px" }}>
              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Receiving Facility / Delivery Address</span>
                <input
                  type="text"
                  id="input-order-delivery-address"
                  className="field-input"
                  placeholder="e.g. Mandi Shed 4, APMC Yard / Warehouse"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                />
              </label>
            </div>

            {/* Special Instructions / Notes */}
            <div style={{ marginBottom: "18px" }}>
              <label className="field" style={{ margin: 0 }}>
                <span className="field-label">Order Notes / Requirements (Optional)</span>
                <textarea
                  id="input-order-notes"
                  className="field-input"
                  rows="2"
                  placeholder="Any specific packing, loading or scheduling notes..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>
            </div>

            {/* Submit & Cancel Buttons */}
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                type="submit"
                id="btn-submit-order-request"
                className="btn btn-primary"
                disabled={loading || numQty <= 0 || numQty > maxAvailable}
                style={{
                  flex: 1,
                  padding: "12px",
                  fontSize: "0.95rem",
                  fontWeight: 700,
                  background: "linear-gradient(135deg, #16a34a, #15803d)",
                  border: "none",
                }}
              >
                {loading ? "Creating Order in MongoDB..." : "✓ Confirm & Place Order Request"}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
