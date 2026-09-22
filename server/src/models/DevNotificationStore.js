/**
 * In-memory fallback store for notifications when MongoDB is disconnected.
 */
class DevNotificationStore {
  constructor() {
    this.notifications = new Map();
  }

  create(data) {
    const id = "notif_" + Date.now() + "_" + Math.random().toString(36).substring(2, 8);
    const userId = String(data.recipientUserId || data.userId || "");
    const item = {
      _id: id,
      id,
      userId,
      recipientUserId: userId,
      userRole: data.userRole || "farmer",
      type: data.type || "general",
      title: data.title || "",
      message: data.message || "",
      icon: data.icon || "🔔",
      targetFeature: data.targetFeature || "",
      referenceId: data.referenceId || "",
      relatedOrderId: data.relatedOrderId || "",
      relatedBookingId: data.relatedBookingId || "",
      relatedTransactionId: data.relatedTransactionId || "",
      priority: data.priority || "normal",
      isRead: Boolean(data.isRead || false),
      readAt: data.readAt || null,
      createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
      updatedAt: new Date(),
    };
    this.notifications.set(id, item);
    return item;
  }

  findByUserId(userId) {
    const uStr = String(userId);
    return Array.from(this.notifications.values())
      .filter((n) => String(n.userId) === uStr || String(n.recipientUserId) === uStr)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  findById(id) {
    return this.notifications.get(String(id)) || null;
  }

  markAsRead(id, userId) {
    const notif = this.findById(id);
    if (!notif) return null;
    if (String(notif.userId) !== String(userId) && String(notif.recipientUserId) !== String(userId)) return null;
    notif.isRead = true;
    notif.readAt = new Date();
    notif.updatedAt = new Date();
    this.notifications.set(String(id), notif);
    return notif;
  }

  markAllAsRead(userId) {
    const uStr = String(userId);
    let count = 0;
    for (const [id, notif] of this.notifications.entries()) {
      if ((String(notif.userId) === uStr || String(notif.recipientUserId) === uStr) && !notif.isRead) {
        notif.isRead = true;
        notif.readAt = new Date();
        notif.updatedAt = new Date();
        this.notifications.set(id, notif);
        count++;
      }
    }
    return count;
  }
}

export const devNotificationStore = new DevNotificationStore();
export default devNotificationStore;
