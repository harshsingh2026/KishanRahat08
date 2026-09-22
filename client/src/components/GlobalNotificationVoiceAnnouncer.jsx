import { useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";
import { fetchNotifications, subscribeToNotificationStream } from "../api/notifications.js";
import { notificationVoiceAnnouncer } from "../utils/notificationVoiceAnnouncer.js";

/**
 * GlobalNotificationVoiceAnnouncer
 *
 * Runs transparently for any logged-in user (Farmer, Bulk Buyer, Logistics, Retailer, Admin).
 * 1. Seeds historical notifications upon login/mount strictly ONCE.
 * 2. Connects to real-time SSE stream for instant push notification voice announcements.
 * 3. Speaks new notifications automatically using the active user language and existing TTS.
 * 4. Dispatches window events so UI notification badges update instantly.
 */
export default function GlobalNotificationVoiceAnnouncer() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const hasSeededRef = useRef(false);
  const activeUserRef = useRef(null);

  useEffect(() => {
    const userId = user?._id || user?.id;
    if (!userId) {
      activeUserRef.current = null;
      hasSeededRef.current = false;
      notificationVoiceAnnouncer.stop();
      return;
    }

    const uStr = String(userId);
    if (activeUserRef.current !== uStr) {
      activeUserRef.current = uStr;
      hasSeededRef.current = false;
      notificationVoiceAnnouncer.setUserId(userId);
    }

    let isSubscribed = true;

    // 1. Initial fetch to seed historical notifications ONCE
    const seedNotifications = async () => {
      try {
        const res = await fetchNotifications();
        if (isSubscribed && res.ok && res.data?.success) {
          const list = res.data.data.notifications || [];
          if (!hasSeededRef.current) {
            notificationVoiceAnnouncer.seedInitialNotifications(list, userId);
            hasSeededRef.current = true;
          } else {
            // Already seeded previously: process any newly unread/unannounced
            notificationVoiceAnnouncer.enqueueNewNotifications(list, language || "hi");
          }
        }
      } catch (_) {}
    };

    seedNotifications();

    // 2. Real-time Live SSE Stream Subscription
    const unsubscribe = subscribeToNotificationStream((newNotif) => {
      if (!isSubscribed || !newNotif) return;

      // Broadcast custom DOM event for any open UI components
      window.dispatchEvent(
        new CustomEvent("kisanrahat_notification_received", {
          detail: newNotif,
        })
      );

      // Automatically speak new notification in user's active language
      notificationVoiceAnnouncer.announceRealtimeNotification(newNotif, language || "hi");
    });

    // 3. Fallback background poll every 30 seconds
    const pollInterval = setInterval(async () => {
      if (!isSubscribed) return;
      try {
        const res = await fetchNotifications();
        if (isSubscribed && res.ok && res.data?.success) {
          const list = res.data.data.notifications || [];
          notificationVoiceAnnouncer.enqueueNewNotifications(list, language || "hi");
        }
      } catch (_) {}
    }, 30000);

    return () => {
      isSubscribed = false;
      unsubscribe();
      clearInterval(pollInterval);
    };
  }, [user?._id, user?.id, language]);

  return null;
}
