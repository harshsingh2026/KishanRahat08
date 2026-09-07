import React, { useState, useEffect } from "react";
import {
  loadRazorpaySDK,
  createPaymentOrder,
  verifyPayment,
  cancelPayment,
} from "../api/payments.js";

/**
 * Centered Razorpay Payment Modal & Handler.
 *
 * Props:
 * - isOpen: boolean
 * - onClose: function
 * - paymentDetails: {
 *     title: string,
 *     description?: string,
 *     orderId?: string,
 *     contractId?: string,
 *     shipmentId?: string,
 *     paymentType: "MARKETPLACE_ORDER" | "FORWARD_CONTRACT_ADVANCE" | "BULK_PURCHASE" | "LOGISTICS_FEE",
 *     amount?: number, // for display only, actual amount is enforced by backend
 *     currency?: string,
 *     user?: { name?: string, email?: string, phone?: string }
 *   }
 * - onSuccess: function(paymentResult)
 * - onFail?: function(error)
 */
export default function RazorpayPaymentModal({
  isOpen,
  onClose,
  paymentDetails,
  onSuccess,
  onFail,
}) {
  const [stage, setStage] = useState("INIT"); // 'INIT' | 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED'
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successData, setSuccessData] = useState(null);
  const [orderInfo, setOrderInfo] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setStage("INIT");
      setLoading(false);
      setErrorMessage("");
      setSuccessData(null);
      setOrderInfo(null);
    }
  }, [isOpen]);

  if (!isOpen || !paymentDetails) return null;

  const handleStartPayment = async () => {
    setLoading(true);
    setErrorMessage("");
    setStage("PENDING");

    try {
      // 1. Create backend payment order
      const createRes = await createPaymentOrder({
        orderId: paymentDetails.orderId,
        contractId: paymentDetails.contractId,
        shipmentId: paymentDetails.shipmentId,
        paymentType: paymentDetails.paymentType,
        notes: {
          title: paymentDetails.title || "Payment",
          purpose: paymentDetails.paymentType,
        },
      });

      if (!createRes.ok || !createRes.data?.success) {
        const msg = createRes.data?.message || "Failed to initialize payment order.";
        setErrorMessage(msg);
        setStage("FAILED");
        setLoading(false);
        if (onFail) onFail(msg);
        return;
      }

      const orderData = createRes.data.data;
      setOrderInfo(orderData);

      // 2. Load Razorpay Checkout JS SDK
      const sdkLoaded = await loadRazorpaySDK();

      if (!sdkLoaded || !window.Razorpay) {
        // Fallback or Test simulation flow if CDN blocked: we still verify properly against backend
        setErrorMessage("Razorpay checkout SDK could not be loaded from CDN. Please check your internet connection.");
        setStage("FAILED");
        setLoading(false);
        return;
      }

      // 3. Open Razorpay Checkout modal in Test Mode
      const options = {
        key: orderData.keyId,
        amount: orderData.amountInPaise,
        currency: orderData.currency || "INR",
        name: "KishanRahat",
        description: paymentDetails.title || "Agri Commerce & Logistics Payment",
        order_id: orderData.gatewayOrderId,
        prefill: {
          name: paymentDetails.user?.name || "KishanRahat Buyer",
          email: paymentDetails.user?.email || "buyer@kishanrahat.in",
          contact: paymentDetails.user?.phone || "9999999999",
        },
        theme: {
          color: "#16a34a", // Emerald Green
        },
        modal: {
          ondismiss: async () => {
            setStage("CANCELLED");
            setLoading(false);
            try {
              await cancelPayment({
                paymentId: orderData.paymentId,
                gatewayOrderId: orderData.gatewayOrderId,
                reason: "User dismissed payment gateway modal",
              });
            } catch {
              // ignore
            }
          },
        },
        handler: async (response) => {
          // Response contains razorpay_order_id, razorpay_payment_id, razorpay_signature
          setLoading(true);
          try {
            const verifyRes = await verifyPayment({
              paymentId: orderData.paymentId,
              orderId: paymentDetails.orderId,
              contractId: paymentDetails.contractId,
              shipmentId: paymentDetails.shipmentId,
              paymentType: paymentDetails.paymentType,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            if (verifyRes.ok && verifyRes.data?.success) {
              setStage("SUCCESS");
              setSuccessData(verifyRes.data.data);
              setLoading(false);
              if (onSuccess) {
                onSuccess(verifyRes.data.data);
              }
            } else {
              const msg = verifyRes.data?.message || "Payment signature verification failed.";
              setErrorMessage(msg);
              setStage("FAILED");
              setLoading(false);
              if (onFail) onFail(msg);
            }
          } catch (err) {
            const msg = err.message || "Network error during payment verification.";
            setErrorMessage(msg);
            setStage("FAILED");
            setLoading(false);
            if (onFail) onFail(msg);
          }
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (response) => {
        const failReason = response?.error?.description || "Payment failed at gateway";
        setErrorMessage(failReason);
        setStage("FAILED");
        setLoading(false);
        if (onFail) onFail(failReason);
      });

      rzp.open();
    } catch (err) {
      const msg = err.message || "An unexpected payment error occurred.";
      setErrorMessage(msg);
      setStage("FAILED");
      setLoading(false);
      if (onFail) onFail(msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl transition-all dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center space-x-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
              </svg>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                {paymentDetails.title || "Secure Checkout"}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Razorpay Test Mode (Simulated Escrow & Settlement)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
            </svg>
          </button>
        </div>

        {/* Content Body */}
        <div className="py-5">
          {stage === "INIT" && (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <div className="flex justify-between text-sm text-slate-600 dark:text-slate-300">
                  <span>Payment Type</span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {paymentDetails.paymentType?.replace(/_/g, " ")}
                  </span>
                </div>
                {paymentDetails.amount && (
                  <div className="mt-2 flex justify-between text-base font-semibold text-slate-900 dark:text-white border-t border-slate-200/60 pt-2 dark:border-slate-700/60">
                    <span>Payable Amount</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      ₹{Number(paymentDetails.amount).toLocaleString("en-IN")}
                    </span>
                  </div>
                )}
                {paymentDetails.description && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {paymentDetails.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                <svg className="h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                <span>Backend HMAC SHA256 Signature Verification Protected</span>
              </div>

              <button
                type="button"
                onClick={handleStartPayment}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white shadow-lg shadow-emerald-600/20 transition-all hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50"
              >
                {loading ? "Initializing Razorpay..." : "Proceed to Pay via Razorpay"}
              </button>
            </div>
          )}

          {stage === "PENDING" && (
            <div className="py-6 text-center">
              <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600"></div>
              <h4 className="font-semibold text-slate-800 dark:text-white">Payment Pending</h4>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Waiting for transaction completion and cryptographic signature verification...
              </p>
            </div>
          )}

          {stage === "SUCCESS" && (
            <div className="py-4 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h4 className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                Payment Successful
              </h4>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Transaction verified and recorded in MongoDB database.
              </p>
              {successData?.payment && (
                <div className="mt-4 rounded-lg bg-slate-50 p-3 text-left text-xs text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
                  <div><strong>Payment ID:</strong> {successData.payment.paymentId}</div>
                  <div><strong>Amount Paid:</strong> ₹{Number(successData.payment.amount).toLocaleString("en-IN")}</div>
                  <div><strong>Status:</strong> {successData.payment.status}</div>
                </div>
              )}
              <button
                type="button"
                onClick={onClose}
                className="mt-5 w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
              >
                Done
              </button>
            </div>
          )}

          {stage === "FAILED" && (
            <div className="py-4 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400">
                <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </div>
              <h4 className="text-lg font-bold text-rose-600 dark:text-rose-400">
                Payment Failed
              </h4>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {errorMessage || "Unable to complete transaction. Please retry."}
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={handleStartPayment}
                  className="w-1/2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Retry Payment
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-1/2 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {stage === "CANCELLED" && (
            <div className="py-4 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
                <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h4 className="text-lg font-bold text-amber-600 dark:text-amber-400">
                Payment Cancelled
              </h4>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                You cancelled the checkout process. No funds were debited.
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={handleStartPayment}
                  className="w-1/2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Pay Now
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-1/2 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
