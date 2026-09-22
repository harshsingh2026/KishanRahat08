import mongoose from "mongoose";
import Notification from "../models/Notification.js";
import devNotificationStore from "../models/DevNotificationStore.js";

function isDbConnected() {
  return mongoose.connection && mongoose.connection.readyState === 1;
}

// Memory deduplication cache to prevent rapid duplicate notifications (within 4 seconds)
const recentNotificationsCache = new Map();

function getDedupKey(recipientUserId, type, referenceId, title) {
  return `${String(recipientUserId)}_${type}_${referenceId || ""}_${title || ""}`;
}

// Active SSE connections keyed by userId -> Set of response streams
const sseClients = new Map();

/**
 * Register a client for live Server-Sent Events stream
 */
export function addSseClient(userId, res) {
  const uStr = String(userId);
  if (!sseClients.has(uStr)) {
    sseClients.set(uStr, new Set());
  }
  const clientSet = sseClients.get(uStr);
  clientSet.add(res);

  return () => {
    clientSet.delete(res);
    if (clientSet.size === 0) {
      sseClients.delete(uStr);
    }
  };
}

/**
 * Push an event to all active SSE connections for a specific user
 */
export function broadcastToUser(userId, eventName, data) {
  const uStr = String(userId);
  const clientSet = sseClients.get(uStr);
  if (!clientSet || clientSet.size === 0) return 0;

  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  let sentCount = 0;
  for (const clientRes of clientSet) {
    try {
      clientRes.write(payload);
      sentCount++;
    } catch (_) {
      clientSet.delete(clientRes);
    }
  }
  return sentCount;
}

/**
 * Dispatch a notification directly to a specific user/farmer.
 * Every notification MUST have a valid recipientUserId.
 */
export async function dispatchNotification({
  recipientUserId,
  userId,
  userRole = "farmer",
  type = "general",
  title,
  message,
  icon = "🔔",
  targetFeature = "",
  referenceId = "",
  relatedOrderId = "",
  relatedBookingId = "",
  relatedTransactionId = "",
  priority = "normal",
}) {
  const targetUserId = recipientUserId || userId;
  if (!targetUserId) {
    console.warn("[notificationService] Notification skipped: missing recipientUserId.");
    return null;
  }

  const targetUserIdStr = String(targetUserId);
  const now = Date.now();

  // Deduplication check
  const dedupKey = getDedupKey(targetUserIdStr, type, referenceId, title);
  const lastTime = recentNotificationsCache.get(dedupKey);
  if (lastTime && now - lastTime < 4000) {
    // Suppress duplicate trigger within 4 seconds
    return null;
  }
  recentNotificationsCache.set(dedupKey, now);

  // Clean old cache entries
  if (recentNotificationsCache.size > 200) {
    for (const [k, time] of recentNotificationsCache.entries()) {
      if (now - time > 10000) recentNotificationsCache.delete(k);
    }
  }

  const payload = {
    userId: targetUserIdStr,
    recipientUserId: targetUserIdStr,
    userRole,
    type,
    title: String(title || "").trim(),
    message: String(message || "").trim(),
    icon,
    targetFeature,
    referenceId: String(referenceId || ""),
    relatedOrderId: String(relatedOrderId || ""),
    relatedBookingId: String(relatedBookingId || ""),
    relatedTransactionId: String(relatedTransactionId || ""),
    priority,
    isRead: false,
    createdAt: new Date(),
  };

  let savedRecord = null;

  // 1. Try DB insertion
  if (isDbConnected()) {
    try {
      const doc = await Notification.create(payload);
      savedRecord = doc.toObject();
    } catch (dbErr) {
      console.warn("[notificationService] MongoDB insert fallback:", dbErr.message);
    }
  }

  // 2. Also record in DevNotificationStore for offline / dev fallback
  const memDoc = devNotificationStore.create(payload);
  if (!savedRecord) {
    savedRecord = memDoc;
  }

  // 3. Real-time Live SSE Broadcast to Farmer Dashboard
  try {
    broadcastToUser(targetUserIdStr, "notification", savedRecord);
  } catch (sseErr) {
    console.warn("[notificationService] SSE broadcast error:", sseErr.message);
  }

  console.log(`📢 [Notification Dispatched] -> User ${targetUserIdStr} | Type: ${type} | Title: "${title}"`);
  return savedRecord;
}

// ─────────────────────────────────────────────────────────────────────────────
// Specific Domain Event Notification Dispatchers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 1. WHOLESALER / BUYER / RETAILER EVENTS
 */

export async function notifyNewOrder({
  sellerId,
  buyerName = "A buyer",
  orderId,
  orderNumber,
  cropName = "Produce",
  quantity,
  unit = "kg",
  totalAmount,
}) {
  const ordRef = orderNumber || orderId || "ORD";
  const amountStr = totalAmount ? ` valued at ₹${Number(totalAmount).toLocaleString("en-IN")}` : "";
  const qtyStr = quantity ? `${quantity} ${unit}` : "produce";

  return dispatchNotification({
    recipientUserId: sellerId,
    userRole: "farmer",
    type: "order",
    title: `New Order #${ordRef} Received`,
    message: `${buyerName} has placed an order for ${qtyStr} of ${cropName}${amountStr}.`,
    icon: "📦",
    targetFeature: "delivery",
    referenceId: ordRef,
    relatedOrderId: ordRef,
    priority: "high",
  });
}

export async function notifyOrderCancelled({
  sellerId,
  orderId,
  orderNumber,
  reason = "Order was cancelled.",
}) {
  const ordRef = orderNumber || orderId || "ORD";
  return dispatchNotification({
    recipientUserId: sellerId,
    userRole: "farmer",
    type: "order",
    title: `Order #${ordRef} Cancelled`,
    message: `Order #${ordRef} has been cancelled. Reason: ${reason}`,
    icon: "❌",
    targetFeature: "delivery",
    referenceId: ordRef,
    relatedOrderId: ordRef,
    priority: "high",
  });
}

export async function notifyOrderStatusUpdate({
  sellerId,
  orderId,
  orderNumber,
  status,
  deliveryStatus,
  note,
}) {
  const ordRef = orderNumber || orderId || "ORD";
  const statusLabel = deliveryStatus || status || "Updated";
  const isDelivered = statusLabel.toUpperCase() === "DELIVERED" || statusLabel.toUpperCase() === "COMPLETED";

  return dispatchNotification({
    recipientUserId: sellerId,
    userRole: "farmer",
    type: isDelivered ? "delivery" : "order",
    title: isDelivered ? `Order #${ordRef} Delivered` : `Order #${ordRef} Status: ${statusLabel}`,
    message: note || `Order #${ordRef} is now marked as ${statusLabel}.`,
    icon: isDelivered ? "✅" : "📦",
    targetFeature: "delivery",
    referenceId: ordRef,
    relatedOrderId: ordRef,
    priority: isDelivered ? "high" : "normal",
  });
}

export async function notifyPreBookingCreated({
  farmerId,
  buyerName = "Wholesaler Buyer",
  contractId,
  cropName = "Produce",
  quantity,
  unit = "quintal",
  pricePerUnit,
  contractValue,
}) {
  const cId = contractId || "CTR";
  const valueStr = contractValue ? ` (Total ₹${Number(contractValue).toLocaleString("en-IN")})` : "";
  const priceStr = pricePerUnit ? ` at ₹${pricePerUnit}/${unit}` : "";

  return dispatchNotification({
    recipientUserId: farmerId,
    userRole: "farmer",
    type: "contract",
    title: `New Pre-Booking Request ${cId}`,
    message: `${buyerName} requested a pre-booking contract for ${quantity || 50} ${unit} of ${cropName}${priceStr}${valueStr}. Please review in Pre-booking section.`,
    icon: "📝",
    targetFeature: "contracts",
    referenceId: cId,
    relatedBookingId: cId,
    priority: "high",
  });
}

export async function notifyPreBookingStatus({
  farmerId,
  contractId,
  status,
  note,
}) {
  const cId = contractId || "CTR";
  return dispatchNotification({
    recipientUserId: farmerId,
    userRole: "farmer",
    type: "contract",
    title: `Pre-Booking ${cId}: ${status}`,
    message: note || `Pre-booking contract ${cId} is now ${status}. Check details in Pre-booking section.`,
    icon: "📝",
    targetFeature: "contracts",
    referenceId: cId,
    relatedBookingId: cId,
    priority: "normal",
  });
}

export async function notifySlotRequested({
  farmerId,
  buyerName = "Wholesaler",
  produceId,
  cropName = "Produce",
  date,
  startTime,
  endTime,
  notes,
}) {
  const dateStr = date ? new Date(date).toLocaleDateString("en-IN") : "Upcoming date";
  const timeStr = startTime ? ` at ${startTime}${endTime ? ` - ${endTime}` : ""}` : "";

  return dispatchNotification({
    recipientUserId: farmerId,
    userRole: "farmer",
    type: "inspection",
    title: `Video Inspection Slot Requested`,
    message: `${buyerName} selected time slot for ${cropName} on ${dateStr}${timeStr}. ${notes ? `Note: ${notes}` : "Please confirm in live inspections."}`,
    icon: "🎥",
    targetFeature: "inspections",
    referenceId: produceId || "",
    relatedBookingId: produceId || "",
    priority: "high",
  });
}

/**
 * 2. PAYMENT EVENTS
 */

export async function notifyPaymentReceived({
  sellerId,
  amount,
  paymentId,
  orderId,
  contractId,
  paymentType = "order",
}) {
  const amtStr = Number(amount || 0).toLocaleString("en-IN");
  const ref = orderId || contractId || paymentId || "TXN";

  return dispatchNotification({
    recipientUserId: sellerId,
    userRole: "farmer",
    type: "payment",
    title: `Payment Received: ₹${amtStr}`,
    message: `Payment received. ₹${amtStr} has been successfully credited for your ${paymentType === "contract_advance" ? "contract advance" : "order"} #${ref}.`,
    icon: "💳",
    targetFeature: "payments",
    referenceId: ref,
    relatedOrderId: orderId || "",
    relatedTransactionId: paymentId || "",
    priority: "urgent",
  });
}

export async function notifyPaymentFailed({
  sellerId,
  amount,
  paymentId,
  orderId,
  reason = "Transaction failed.",
}) {
  const ref = orderId || paymentId || "TXN";
  return dispatchNotification({
    recipientUserId: sellerId,
    userRole: "farmer",
    type: "payment",
    title: `Payment Failed for Order #${ref}`,
    message: `Payment attempt of ₹${Number(amount || 0).toLocaleString("en-IN")} failed. Reason: ${reason}`,
    icon: "⚠️",
    targetFeature: "payments",
    referenceId: ref,
    relatedOrderId: orderId || "",
    relatedTransactionId: paymentId || "",
    priority: "high",
  });
}

/**
 * 3. LOGISTICS & DELIVERY EVENTS
 */

export async function notifyLogisticsAssigned({
  farmerId,
  orderId,
  trackingNumber,
  partnerName = "Platform Logistics",
  pickupAddress,
}) {
  const ref = trackingNumber || orderId || "LOG";
  return dispatchNotification({
    recipientUserId: farmerId,
    userRole: "farmer",
    type: "pickup",
    title: `Logistics Partner Assigned: ${partnerName}`,
    message: `${partnerName} assigned for Order #${orderId || ref}. Pickup scheduled at your farm location.`,
    icon: "🚚",
    targetFeature: "delivery",
    referenceId: ref,
    relatedOrderId: orderId || "",
    priority: "normal",
  });
}

export async function notifyPickupScheduled({
  farmerId,
  buyerId,
  bulkBuyerId,
  logisticsId,
  orderId,
  orderNumber,
  bookingId,
  trackingNumber,
  pickupLocation,
  scheduledDate,
  timeSlot,
  scheduledTime,
  gatePassId,
}) {
  const ref = bookingId || trackingNumber || orderNumber || orderId || gatePassId || "SCH";
  const dateStr = scheduledDate ? ` for ${new Date(scheduledDate).toLocaleDateString("en-IN")}` : (scheduledTime ? ` for ${scheduledTime}` : "");
  const slotStr = timeSlot ? ` (${timeSlot})` : "";
  const locStr = pickupLocation ? ` at ${pickupLocation}` : "";

  const effectiveBuyerId = bulkBuyerId || buyerId;
  const promises = [];

  // Farmer Notification: "Pickup scheduled."
  if (farmerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: farmerId,
        userRole: "farmer",
        type: "pickup",
        title: "Pickup scheduled.",
        message: `Pickup scheduled for Order #${orderNumber || orderId || ref}${dateStr}${slotStr}${locStr}.`,
        icon: "📅",
        targetFeature: "delivery",
        referenceId: String(ref),
        relatedOrderId: String(orderId || orderNumber || ""),
        relatedBookingId: String(bookingId || trackingNumber || ""),
        priority: "normal",
      })
    );
  }

  // Bulk Buyer Notification: "Pickup scheduled."
  if (effectiveBuyerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: effectiveBuyerId,
        userRole: "bulk_buyer",
        type: "order",
        title: "Pickup scheduled.",
        message: `Pickup scheduled for Order #${orderNumber || orderId || ref}${dateStr}${slotStr}.`,
        icon: "📅",
        targetFeature: "orders",
        referenceId: String(ref),
        relatedOrderId: String(orderId || orderNumber || ""),
        relatedBookingId: String(bookingId || trackingNumber || ""),
        priority: "normal",
      })
    );
  }

  // Logistics Partner Notification: "Pickup task scheduled."
  if (logisticsId) {
    promises.push(
      dispatchNotification({
        recipientUserId: logisticsId,
        userRole: "logistics",
        type: "delivery",
        title: "Pickup task scheduled.",
        message: `Pickup task scheduled for Shipment #${trackingNumber || bookingId || ref}${dateStr}${slotStr}${locStr}.`,
        icon: "🚚",
        targetFeature: "navigation",
        referenceId: String(ref),
        relatedOrderId: String(orderId || orderNumber || ""),
        relatedBookingId: String(bookingId || trackingNumber || ""),
        priority: "normal",
      })
    );
  }

  return Promise.all(promises);
}

export async function notifyPickupOtpGenerated({
  farmerId,
  orderId,
  otp,
}) {
  return dispatchNotification({
    recipientUserId: farmerId,
    userRole: "farmer",
    type: "pickup",
    title: `Pickup OTP: ${otp} for Order #${orderId || "ORD"}`,
    message: `Your pickup verification OTP for Order #${orderId || "ORD"} is ${otp}. Share this with the logistics driver upon arrival.`,
    icon: "🔐",
    targetFeature: "delivery",
    referenceId: orderId || "",
    relatedOrderId: orderId || "",
    priority: "urgent",
  });
}

export async function notifyPickupCompleted({
  farmerId,
  orderId,
  cropName = "Produce",
  quantity,
  unit = "kg",
}) {
  const qtyStr = quantity ? `${quantity} ${unit} of ` : "";
  return dispatchNotification({
    recipientUserId: farmerId,
    userRole: "farmer",
    type: "pickup",
    title: `Produce Picked Up for Order #${orderId || "ORD"}`,
    message: `Logistics driver verified OTP and loaded ${qtyStr}${cropName}. Shipment is now departing.`,
    icon: "🚛",
    targetFeature: "delivery",
    referenceId: orderId || "",
    relatedOrderId: orderId || "",
    priority: "high",
  });
}

export async function notifyInTransit({
  farmerId,
  buyerId,
  bulkBuyerId,
  logisticsId,
  orderId,
  orderNumber,
  bookingId,
  trackingNumber,
  destination = "Buyer Receiving Hub",
}) {
  const ordRef = orderNumber || orderId || "ORD";
  const trackRef = trackingNumber || bookingId || ordRef;
  const effectiveBuyerId = bulkBuyerId || buyerId;
  const promises = [];

  // Farmer: "Your crop has been picked up and is now in transit."
  if (farmerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: farmerId,
        userRole: "farmer",
        type: "delivery",
        title: `Crop In Transit for Order #${ordRef}`,
        message: "Your crop has been picked up and is now in transit.",
        icon: "🚚",
        targetFeature: "delivery",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        relatedBookingId: String(trackRef),
        priority: "high",
      })
    );
  }

  // Bulk Buyer: "Your order is in transit."
  if (effectiveBuyerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: effectiveBuyerId,
        userRole: "buyer",
        type: "order",
        title: `Order #${ordRef} In Transit`,
        message: "Your order is in transit.",
        icon: "🚚",
        targetFeature: "orders",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        relatedBookingId: String(trackRef),
        priority: "normal",
      })
    );
  }

  // Logistics: "Delivery is active."
  if (logisticsId) {
    promises.push(
      dispatchNotification({
        recipientUserId: logisticsId,
        userRole: "logistics",
        type: "delivery",
        title: `Delivery Active: Order #${ordRef}`,
        message: "Delivery is active.",
        icon: "🚛",
        targetFeature: "navigation",
        referenceId: String(trackRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        relatedBookingId: String(trackRef),
        priority: "normal",
      })
    );
  }

  return Promise.all(promises);
}

export async function notifyDeliveryCompleted({
  farmerId,
  buyerId,
  bulkBuyerId,
  logisticsId,
  orderId,
  orderNumber,
  bookingId,
  trackingNumber,
  cropName = "Produce",
  amount,
}) {
  const ordRef = orderNumber || orderId || "ORD";
  const trackRef = trackingNumber || bookingId || ordRef;
  const effectiveBuyerId = bulkBuyerId || buyerId;
  const amtStr = amount ? ` Payout of ₹${Number(amount).toLocaleString("en-IN")} released to escrow.` : "";
  const promises = [];

  // Farmer Notification
  if (farmerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: farmerId,
        userRole: "farmer",
        type: "delivery",
        title: `Order #${ordRef} Delivered Successfully`,
        message: `Logistics confirmed delivery of ${cropName} to buyer.${amtStr}`,
        icon: "🎉",
        targetFeature: "delivery",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        relatedBookingId: String(trackRef),
        priority: "urgent",
      })
    );
  }

  // Bulk Buyer Notification
  if (effectiveBuyerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: effectiveBuyerId,
        userRole: "buyer",
        type: "order",
        title: `Order #${ordRef} Delivered`,
        message: `Your order #${ordRef} has been delivered successfully.`,
        icon: "📦",
        targetFeature: "orders",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        relatedBookingId: String(trackRef),
        priority: "high",
      })
    );
  }

  // Logistics Partner Notification
  if (logisticsId) {
    promises.push(
      dispatchNotification({
        recipientUserId: logisticsId,
        userRole: "logistics",
        type: "delivery",
        title: `Delivery Completed: Order #${ordRef}`,
        message: `Delivery completed successfully for Shipment #${trackRef}.`,
        icon: "✅",
        targetFeature: "navigation",
        referenceId: String(trackRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        relatedBookingId: String(trackRef),
        priority: "normal",
      })
    );
  }

  return Promise.all(promises);
}

/**
 * 3. POST-DELIVERY PAYMENT SETTLEMENT NOTIFICATION (PHASE 14)
 */
export async function notifyPaymentSettled({
  farmerId,
  buyerId,
  logisticsId,
  orderId,
  orderNumber,
  orderTotal,
  advancePaid,
  remainingAmount,
  farmerEarnings,
  logisticsFee,
  transactionReference,
}) {
  const ordRef = orderNumber || orderId || "Order";
  const promises = [];

  // Farmer: Sees earnings settled
  if (farmerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: farmerId,
        userRole: "farmer",
        type: "payment",
        title: `Payment Settled for Order #${ordRef}`,
        message: `Settlement complete! Remaining Payment of ₹${remainingAmount || 0} processed. Total Earnings: ₹${farmerEarnings || orderTotal}. Ref: ${transactionReference}`,
        icon: "💰",
        targetFeature: "earnings",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        priority: "high",
      })
    );
  }

  // Bulk Buyer: Sees post-delivery payment settled
  if (buyerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: buyerId,
        userRole: "buyer",
        type: "payment",
        title: `Order #${ordRef} Settled`,
        message: `Post-delivery Settlement complete for Order #${ordRef}. Order Total: ₹${orderTotal}, Advance Paid: ₹${advancePaid}, Remaining Amount: ₹${remainingAmount}. Ref: ${transactionReference}`,
        icon: "💳",
        targetFeature: "orders",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        priority: "normal",
      })
    );
  }

  // Logistics: Sees logistics fee settled
  if (logisticsId) {
    promises.push(
      dispatchNotification({
        recipientUserId: logisticsId,
        userRole: "logistics",
        type: "payment",
        title: `Logistics Fee Settled: Order #${ordRef}`,
        message: `Logistics fee of ₹${logisticsFee || 0} has been settled. Ref: ${transactionReference}`,
        icon: "🚚",
        targetFeature: "shipment",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        priority: "normal",
      })
    );
  }

  return Promise.allSettled(promises);
}

/**
 * 4. FINAL ORDER COMPLETION NOTIFICATION (PHASE 15)
 */
export async function notifyOrderCompleted({
  farmerId,
  buyerId,
  logisticsId,
  orderId,
  orderNumber,
  cropName,
  orderTotal,
  farmerEarnings,
  transactionReference,
}) {
  const ordRef = orderNumber || orderId || "Order";
  const promises = [];

  // Farmer: Sale Completed
  if (farmerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: farmerId,
        userRole: "farmer",
        type: "order",
        title: `Sale Completed: Order #${ordRef}`,
        message: `Sale completed successfully for ${cropName || "produce"}! Net earnings of ₹${farmerEarnings || orderTotal} settled. Ref: ${transactionReference || "N/A"}`,
        icon: "🎉",
        targetFeature: "earnings",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        priority: "high",
      })
    );
  }

  // Bulk Buyer: Order Completed
  if (buyerId) {
    promises.push(
      dispatchNotification({
        recipientUserId: buyerId,
        userRole: "buyer",
        type: "order",
        title: `Order #${ordRef} Completed`,
        message: `Order #${ordRef} is now fully completed! All deliveries verified and payments settled. Invoice summary available.`,
        icon: "📦",
        targetFeature: "orders",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        priority: "normal",
      })
    );
  }

  // Logistics: Delivery Completed
  if (logisticsId) {
    promises.push(
      dispatchNotification({
        recipientUserId: logisticsId,
        userRole: "logistics",
        type: "delivery",
        title: `Delivery Completed: Order #${ordRef}`,
        message: `Delivery task for Order #${ordRef} completed successfully. Delivery history and payment verified.`,
        icon: "🚚",
        targetFeature: "shipment",
        referenceId: String(ordRef),
        relatedOrderId: String(orderId || orderNumber || ordRef),
        priority: "normal",
      })
    );
  }

  return Promise.allSettled(promises);
}

/**
 * 5. COMPLAINT & SUPPORT EVENTS
 */

export async function notifyComplaintUpdated({
  userId,
  complaintId,
  category,
  status,
  supportResponse,
}) {
  const cId = complaintId || "CMP";
  const msg = supportResponse
    ? `Support team responded: "${supportResponse}"`
    : `Your support request has been updated to ${status}. Please check your complaint section.`;

  return dispatchNotification({
    recipientUserId: userId,
    userRole: "farmer",
    type: "complaint",
    title: `Support Ticket ${cId}: ${status}`,
    message: msg,
    icon: "📢",
    targetFeature: "complaint",
    referenceId: cId,
    priority: "normal",
  });
}

export default {
  dispatchNotification,
  notifyNewOrder,
  notifyOrderCancelled,
  notifyOrderStatusUpdate,
  notifyPreBookingCreated,
  notifyPreBookingStatus,
  notifySlotRequested,
  notifyPaymentReceived,
  notifyPaymentFailed,
  notifyLogisticsAssigned,
  notifyPickupScheduled,
  notifyPickupOtpGenerated,
  notifyPickupCompleted,
  notifyInTransit,
  notifyDeliveryCompleted,
  notifyPaymentSettled,
  notifyOrderCompleted,
  notifyComplaintUpdated,
};
