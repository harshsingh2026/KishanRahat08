import { useState, useEffect, useRef } from "react";
import {
  fetchNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  subscribeToNotificationStream,
} from "../api/notifications.js";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import {
  notificationVoiceAnnouncer,
  isVoiceNotificationEnabled,
  setVoiceNotificationEnabled,
} from "../utils/notificationVoiceAnnouncer.js";

function formatTimeAgo(dateString) {
  if (!dateString) return "Recently";
  const date = new Date(dateString);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 172800) return "Yesterday";
  return date.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
}

export default function FarmerNotificationsDropdown({ onSelectFeature }) {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("all"); // "all" | "unread"
  const [isFullModalOpen, setIsFullModalOpen] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(isVoiceNotificationEnabled);

  const containerRef = useRef(null);
  const buttonRef = useRef(null);

  // Set user ID on voice announcer
  useEffect(() => {
    if (user?._id || user?.id) {
      notificationVoiceAnnouncer.setUserId(user._id || user.id);
    }
  }, [user]);

  // Load notifications from API and seed historical records
  const loadNotifications = async () => {
    try {
      const res = await fetchNotifications();
      if (res.ok && res.data?.success) {
        const list = res.data.data.notifications || [];
        setNotifications(list);
        setUnreadCount(res.data.data.unreadCount || 0);

        // Seed existing notifications so historical ones are not spoken upon page load/refresh
        notificationVoiceAnnouncer.seedInitialNotifications(list, user?._id || user?.id);
      }
    } catch (_) {}
  };

  const handleToggleVoice = (e) => {
    e.stopPropagation();
    const nextState = !voiceEnabled;
    setVoiceEnabled(nextState);
    setVoiceNotificationEnabled(nextState);
    if (!nextState) {
      notificationVoiceAnnouncer.stop();
    }
  };

  useEffect(() => {
    // Initial fetch
    loadNotifications();

    // 1. Listen for real-time notification events broadcasted globally
    const handleIncomingNotif = (event) => {
      const newNotif = event.detail;
      if (!newNotif) return;
      const newId = String(newNotif._id || newNotif.id || "");

      setNotifications((prev) => {
        const exists = prev.some((n) => String(n._id || n.id || "") === newId);
        if (exists) return prev;
        return [newNotif, ...prev];
      });

      if (!newNotif.isRead) {
        setUnreadCount((prev) => prev + 1);
      }
    };

    window.addEventListener("kisanrahat_notification_received", handleIncomingNotif);

    // 2. Safe background poll interval (every 30s) as resilience fallback
    const interval = setInterval(loadNotifications, 30000);

    return () => {
      window.removeEventListener("kisanrahat_notification_received", handleIncomingNotif);
      clearInterval(interval);
    };
  }, [language, user]);

  // Handle outside click & Escape key
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === "Escape") {
        setIsOpen(false);
        setIsFullModalOpen(false);
      }
    }

    if (isOpen || isFullModalOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, isFullModalOpen]);

  const handleToggle = (e) => {
    e.stopPropagation();
    setIsOpen((prev) => !prev);
  };

  const handleMarkAsRead = async (e, id) => {
    e.stopPropagation();
    setNotifications((prev) =>
      prev.map((n) => (n._id === id || n.id === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    await markNotificationAsRead(id);
  };

  const handleMarkAllRead = async (e) => {
    e.stopPropagation();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    await markAllNotificationsAsRead();
  };

  const handleNotificationClick = async (notif) => {
    const id = notif._id || notif.id;
    if (!notif.isRead) {
      setNotifications((prev) =>
        prev.map((n) => (n._id === id || n.id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      markNotificationAsRead(id);
    }

    setIsOpen(false);
    setIsFullModalOpen(false);

    if (notif.targetFeature && onSelectFeature) {
      if (notif.targetFeature === "complaint") {
        // Dispatch open complaint tracker
        window.dispatchEvent(new CustomEvent("openFarmerComplaintTracker"));
      } else {
        onSelectFeature(notif.targetFeature);
      }
    }

    // Trigger Voice Assistant to open, announce the clicked notification, and keep open for interaction
    window.dispatchEvent(
      new CustomEvent("kisanrahat_speak_notification", {
        detail: { notification: notif },
      })
    );
  };

  const displayedNotifications = filter === "unread"
    ? notifications.filter((n) => !n.isRead)
    : notifications;

  return (
    <div ref={containerRef} className="kr-farmer-notifications-wrapper">
      {/* 🔔 Premium Notification Trigger Button */}
      <button
        ref={buttonRef}
        type="button"
        id="btn-farmer-notifications"
        className={`kr-farmer-notif-btn ${isOpen ? "active" : ""}`}
        onClick={handleToggle}
        title="Notifications"
        aria-label="Farmer Notifications"
        aria-haspopup="true"
        aria-expanded={isOpen}
      >
        <span className="kr-notif-bell-icon" aria-hidden="true">🔔</span>
        {unreadCount > 0 && (
          <span id="farmer-notif-badge" className="kr-farmer-notif-badge">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div
          id="farmer-notifications-dropdown"
          className="kr-farmer-notif-dropdown"
          role="region"
          aria-label="Notifications panel"
        >
          {/* Header */}
          <div className="kr-notif-header">
            <div className="kr-notif-header-title">
              <span className="kr-notif-header-heading">Notifications</span>
              {unreadCount > 0 && (
                <span className="kr-notif-unread-pill">{unreadCount} New</span>
              )}
            </div>
            <div className="kr-notif-header-actions">
              <button
                type="button"
                id="btn-toggle-voice-notifications"
                className={`kr-notif-voice-toggle-btn ${voiceEnabled ? "voice-on" : "voice-off"}`}
                onClick={handleToggleVoice}
                title={voiceEnabled ? "🔊 Voice Notifications: ON (Click to mute)" : "🔇 Voice Notifications: OFF (Click to turn ON)"}
                aria-label="Toggle voice notifications"
                aria-pressed={voiceEnabled}
              >
                <span className="kr-notif-voice-icon">{voiceEnabled ? "🔊" : "🔇"}</span>
                <span className="kr-notif-voice-text">{voiceEnabled ? "Voice ON" : "Voice OFF"}</span>
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  id="btn-mark-all-notifications-read"
                  className="kr-notif-mark-all-btn"
                  onClick={handleMarkAllRead}
                  title="Mark all notifications as read"
                >
                  Mark all read
                </button>
              )}
            </div>
          </div>

          {/* Filter Bar */}
          <div className="kr-notif-filters">
            <button
              type="button"
              id="btn-notif-filter-all"
              className={`kr-notif-filter-tab ${filter === "all" ? "active" : ""}`}
              onClick={() => setFilter("all")}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              id="btn-notif-filter-unread"
              className={`kr-notif-filter-tab ${filter === "unread" ? "active" : ""}`}
              onClick={() => setFilter("unread")}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {/* Notification Items List */}
          <div className="kr-notif-list">
            {displayedNotifications.length === 0 ? (
              <div className="kr-notif-empty">
                <span className="kr-notif-empty-icon">🎉</span>
                <p className="kr-notif-empty-text">
                  {filter === "unread" ? "You're all caught up! No unread notifications." : "No notifications yet."}
                </p>
              </div>
            ) : (
              displayedNotifications.slice(0, 6).map((notif) => {
                const id = notif._id || notif.id;
                return (
                  <div
                    key={id}
                    className={`kr-notif-item ${notif.isRead ? "read" : "unread"}`}
                    onClick={() => handleNotificationClick(notif)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        handleNotificationClick(notif);
                      }
                    }}
                  >
                    <div className="kr-notif-item-icon-wrap">
                      <span className="kr-notif-item-icon">{notif.icon || "🔔"}</span>
                    </div>
                    <div className="kr-notif-item-content">
                      <div className="kr-notif-item-title-row">
                        <strong className="kr-notif-item-title">{notif.title}</strong>
                        {!notif.isRead && <span className="kr-notif-dot" title="Unread" />}
                      </div>
                      <p className="kr-notif-item-message">{notif.message}</p>
                      <div className="kr-notif-item-footer">
                        <span className="kr-notif-item-time">{formatTimeAgo(notif.createdAt)}</span>
                        {!notif.isRead && (
                          <button
                            type="button"
                            className="kr-notif-item-read-btn"
                            onClick={(e) => handleMarkAsRead(e, id)}
                            title="Mark as read"
                          >
                            ✓ Mark read
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer: View All */}
          {notifications.length > 0 && (
            <div className="kr-notif-footer">
              <button
                type="button"
                id="btn-view-all-notifications"
                className="kr-notif-view-all-btn"
                onClick={() => {
                  setIsOpen(false);
                  setIsFullModalOpen(true);
                }}
              >
                View All Notifications ({notifications.length}) →
              </button>
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          Full Notifications Modal (View All History)
         ───────────────────────────────────────────────────────────────────────────── */}
      {isFullModalOpen && (
        <div
          className="kr-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsFullModalOpen(false);
          }}
          role="presentation"
        >
          <div
            className="kr-complaint-modal kr-notif-full-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kr-notif-modal-title"
          >
            <div className="kr-complaint-modal-header">
              <div className="kr-complaint-modal-title-wrap">
                <span className="kr-complaint-header-icon">🔔</span>
                <div>
                  <h2 id="kr-notif-modal-title" className="kr-complaint-modal-title">
                    All Farmer Notifications
                  </h2>
                  <p className="kr-complaint-modal-subtitle">
                    Full history of your orders, contracts, payouts, inspections, and platform alerts.
                  </p>
                </div>
              </div>
              <button
                type="button"
                id="btn-close-notif-modal"
                className="kr-complaint-close-btn"
                onClick={() => setIsFullModalOpen(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="kr-notif-modal-actions-bar">
              <span style={{ fontSize: "0.88rem", fontWeight: 600, color: "#334155" }}>
                Total: {notifications.length} ({unreadCount} unread)
              </span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  id="btn-modal-mark-all-read"
                  className="btn btn-outline btn-sm"
                  onClick={handleMarkAllRead}
                >
                  Mark All as Read
                </button>
              )}
            </div>

            <div className="kr-notif-modal-list">
              {notifications.length === 0 ? (
                <div className="kr-notif-empty" style={{ padding: "40px" }}>
                  <span className="kr-notif-empty-icon">📭</span>
                  <p className="kr-notif-empty-text">No notifications recorded yet.</p>
                </div>
              ) : (
                notifications.map((notif) => {
                  const id = notif._id || notif.id;
                  return (
                    <div
                      key={id}
                      className={`kr-notif-item ${notif.isRead ? "read" : "unread"}`}
                      onClick={() => handleNotificationClick(notif)}
                    >
                      <div className="kr-notif-item-icon-wrap">
                        <span className="kr-notif-item-icon">{notif.icon || "🔔"}</span>
                      </div>
                      <div className="kr-notif-item-content">
                        <div className="kr-notif-item-title-row">
                          <strong className="kr-notif-item-title">{notif.title}</strong>
                          <span style={{ fontSize: "0.78rem", color: "#64748b" }}>
                            {formatTimeAgo(notif.createdAt)}
                          </span>
                        </div>
                        <p className="kr-notif-item-message">{notif.message}</p>
                        <div className="kr-notif-item-footer">
                          <span style={{ fontSize: "0.75rem", color: "#166534", fontWeight: 600 }}>
                            {notif.targetFeature ? `👉 Click to open ${notif.targetFeature}` : ""}
                          </span>
                          {!notif.isRead && (
                            <button
                              type="button"
                              className="kr-notif-item-read-btn"
                              onClick={(e) => handleMarkAsRead(e, id)}
                            >
                              ✓ Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
