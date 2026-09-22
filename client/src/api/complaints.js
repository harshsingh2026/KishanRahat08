import { getToken } from "./auth.js";

export async function submitComplaint({ category, description, orderId, file }) {
  const token = getToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let body;
  if (file) {
    const formData = new FormData();
    formData.append("category", category);
    formData.append("description", description);
    if (orderId) formData.append("orderId", orderId);
    formData.append("attachment", file);
    body = formData;
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({
      category,
      description,
      orderId: orderId || "",
    });
  }

  try {
    const res = await fetch("/api/complaints", {
      method: "POST",
      headers,
      body,
    });

    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: {
        error: "network_error",
        message: "Could not reach the server. Please check your network connection.",
      },
    };
  }
}

export async function getMyComplaints() {
  const token = getToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch("/api/complaints/mine", {
      method: "GET",
      headers,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: { error: "network_error", message: "Failed to fetch complaints list." },
    };
  }
}

export async function getComplaintStatus(complaintId) {
  const token = getToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`/api/complaints/${encodeURIComponent(complaintId)}`, {
      method: "GET",
      headers,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: { error: "network_error", message: "Failed to fetch complaint." },
    };
  }
}
