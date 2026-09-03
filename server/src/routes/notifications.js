import { Router } from "express";
import { authenticate } from "../middleware/auth.js";

const router = Router();

/**
 * Format clean Indian mobile number into international format +91...
 */
function formatInternationalMobile(mobile) {
  const clean = String(mobile || "").replace(/[^0-9]/g, "");
  if (clean.length === 10) return `91${clean}`;
  if (clean.length === 12 && clean.startsWith("91")) return clean;
  return `91${clean}`;
}

// POST /api/notifications/send-whatsapp
router.post("/send-whatsapp", authenticate, (req, res) => {
  const { recipientMobile, message, orderId, otp } = req.body || {};
  const mobile = formatInternationalMobile(recipientMobile || "9876543210");
  
  const textMsg = message || `KishanRahat Update: Your delivery OTP for Order #${orderId || "ORD-1038"} is ${otp || "4829"}. Please share with logistics driver upon arrival.`;
  const encodedText = encodeURIComponent(textMsg);
  
  const whatsappUrl = `https://wa.me/${mobile}?text=${encodedText}`;
  const smsUrl = `sms:+${mobile}?body=${encodedText}`;

  return res.json({
    success: true,
    channel: "whatsapp",
    whatsappUrl,
    smsUrl,
    message: `WhatsApp alert generated for +${mobile}`,
  });
});

// POST /api/notifications/send-sms
router.post("/send-sms", authenticate, (req, res) => {
  const { recipientMobile, message, orderId, otp } = req.body || {};
  const mobile = formatInternationalMobile(recipientMobile || "9876543210");
  
  const textMsg = message || `KishanRahat Alert: Order #${orderId || "ORD-1038"} Pickup OTP is ${otp || "4829"}.`;
  const encodedText = encodeURIComponent(textMsg);
  const smsUrl = `sms:+${mobile}?body=${encodedText}`;

  return res.json({
    success: true,
    channel: "sms",
    smsUrl,
    message: `SMS fallback ready for +${mobile}`,
  });
});

export default router;
