import { getToken } from "./auth.js";

/**
 * Fetch all notifications and unread count for the authenticated user.
 */
export async function fetchNotifications() {
  const token = getToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch("/api/notifications", {
      method: "GET",
      headers,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: {
        error: "network_error",
        message: "Could not fetch notifications. Please check connection.",
      },
    };
  }
}

/**
 * Mark a single notification as read.
 */
export async function markNotificationAsRead(id) {
  const token = getToken();
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`/api/notifications/${id}/read`, {
      method: "PATCH",
      headers,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: { error: "network_error", message: "Failed to mark as read." },
    };
  }
}

/**
 * Mark all notifications for the authenticated user as read.
 */
export async function markAllNotificationsAsRead() {
  const token = getToken();
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch("/api/notifications/read-all", {
      method: "PATCH",
      headers,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: { error: "network_error", message: "Failed to mark all as read." },
    };
  }
}

/**
 * Subscribe to the real-time notification stream (SSE) for the authenticated user.
 * Calls onNotification whenever a live notification is received from the server.
 * Handles automatic reconnects and cleanup safely.
 */
export function subscribeToNotificationStream(onNotification, onError) {
  const token = getToken();
  if (!token) return () => {};

  // If EventSource is not supported in current environment (e.g., SSR or mock env)
  if (typeof window === "undefined" || typeof window.EventSource === "undefined") {
    return () => {};
  }

  const streamUrl = `/api/notifications/stream?token=${encodeURIComponent(token)}`;
  let eventSource = null;
  let isClosed = false;
  let reconnectTimer = null;

  function connect() {
    if (isClosed) return;
    try {
      eventSource = new EventSource(streamUrl);

      eventSource.addEventListener("notification", (e) => {
        try {
          const notif = JSON.parse(e.data);
          if (notif && onNotification) {
            onNotification(notif);
          }
        } catch (parseErr) {
          console.error("Error parsing notification stream data:", parseErr);
        }
      });

      eventSource.addEventListener("connected", () => {
        // SSE connection successfully established
      });

      eventSource.onerror = (err) => {
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
        if (onError) onError(err);
        // Resilient reconnect after 4 seconds if not unmounted
        if (!isClosed) {
          clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(connect, 4000);
        }
      };
    } catch (err) {
      if (!isClosed) {
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connect, 4000);
      }
    }
  }

  connect();

  return () => {
    isClosed = true;
    clearTimeout(reconnectTimer);
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };
}
