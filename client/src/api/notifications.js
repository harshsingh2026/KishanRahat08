import { getToken } from "./auth.js";

const BASE_URL = "/api/notifications";

export async function sendWhatsAppAlert({ recipientMobile, orderId, otp, message }) {
  const token = getToken();
  try {
    const res = await fetch(`${BASE_URL}/send-whatsapp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ recipientMobile, orderId, otp, message }),
    });
    const data = await res.json();
    return { ok: res.ok, data };
  } catch (err) {
    const cleanMobile = (recipientMobile || "9876543210").replace(/[^0-9]/g, "");
    const formatted = cleanMobile.length === 10 ? `91${cleanMobile}` : cleanMobile;
    const textMsg = message || `KishanRahat Update: Order #${orderId || "ORD-1038"} Delivery OTP is ${otp || "4829"}.`;
    const whatsappUrl = `https://wa.me/${formatted}?text=${encodeURIComponent(textMsg)}`;
    const smsUrl = `sms:+${formatted}?body=${encodeURIComponent(textMsg)}`;
    return { ok: false, data: { whatsappUrl, smsUrl } };
  }
}
