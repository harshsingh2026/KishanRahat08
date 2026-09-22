import { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import {
  getInspection,
  joinInspection,
  sendSignal,
  pollSignals,
  endInspection,
} from "../api/inspections.js";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
  ],
};

const POLL_INTERVAL_MS = 1000;

export default function LiveInspectionCall() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useLanguage();

  const [booking, setBooking] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [phase, setPhase] = useState("loading");
  const [statusText, setStatusText] = useState("");
  const [activeCallType, setActiveCallType] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);
  const [callDuration, setCallDuration] = useState(0);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const pollTimerRef = useRef(null);
  const endingRef = useRef(false);
  const pendingCandidatesRef = useRef([]);
  const seenSignalIdsRef = useRef(new Set());
  const durationTimerRef = useRef(null);
  const signalProcessingQueue = useRef(Promise.resolve());
  const callStartedRef = useRef(false);

  // Stable refs so callbacks never close over stale state
  const bookingRef = useRef(null);
  const phaseRef = useRef("loading");

  useEffect(() => { bookingRef.current = booking; }, [booking]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  // ─── Load booking ──────────────────────────────────────────────────────────
  useEffect(() => {
    let stale = false;
    (async () => {
      const res = await getInspection(id);
      if (stale) return;
      if (!res.ok) {
        setLoadError(res.data?.message || "Could not load this inspection. Please make sure you are logged in.");
        setPhase("error");
        return;
      }
      const b = res.data.booking;
      setBooking(b);
      bookingRef.current = b;
      if (b.status === "cancelled" || b.status === "rejected") {
        setLoadError(b.status === "cancelled" ? "This inspection was cancelled." : "This inspection was rejected.");
        setPhase("error");
        return;
      }
      if (b.status === "completed") {
        setPhase("ended");
        return;
      }
      if (b.phase !== "open") {
        setLoadError(
          b.phase === "upcoming"
            ? "This inspection is scheduled. The join window opens 15 minutes before the slot."
            : "This inspection window has passed."
        );
        setPhase("error");
        return;
      }
      setPhase("waiting");
    })();
    return () => { stale = true; };
  }, [id]);

  // ─── Cleanup ───────────────────────────────────────────────────────────────
  const cleanup = useCallback(() => {
    if (pollTimerRef.current) { clearInterval(pollTimerRef.current); pollTimerRef.current = null; }
    if (durationTimerRef.current) { clearInterval(durationTimerRef.current); durationTimerRef.current = null; }
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.close();
      } catch (_) {}
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => { try { tr.stop(); } catch (_) {} });
      localStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => { endingRef.current = true; cleanup(); };
  }, [cleanup]);

  const sendSignalSafe = useCallback(async (type, payload) => {
    try { await sendSignal(id, type, payload); } catch (_) {}
  }, [id]);

  const markLive = useCallback(() => {
    if (!durationTimerRef.current) {
      setCallDuration(0);
      durationTimerRef.current = setInterval(() => setCallDuration((d) => d + 1), 1000);
    }
    setRemoteConnected(true);
    setPhase("live");
    phaseRef.current = "live";
    setStatusText("");
  }, []);

  // ─── Signal handler (uses bookingRef to avoid stale closure) ──────────────
  const handleIncoming = useCallback(async (message) => {
    const pc = pcRef.current;
    if (!pc || endingRef.current) return;
    const b = bookingRef.current;

    if (message.type === "peer_joined") {
      // Farmer sends fresh offer when buyer joins
      if (b?.viewer?.isFarmer) {
        try {
          if (pc.signalingState === "have-local-offer") {
            try { await pc.setLocalDescription({ type: "rollback" }); } catch (_) {}
          }
          if (pc.signalingState === "stable") {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await sendSignalSafe("offer", { type: offer.type, sdp: offer.sdp });
            console.log("[WebRTC] Farmer -> offer sent");
          }
        } catch (err) {
          console.error("[WebRTC] Farmer offer error:", err.message);
        }
      }
    } else if (message.type === "offer") {
      try {
        if (pc.signalingState !== "stable") {
          try { await pc.setLocalDescription({ type: "rollback" }); } catch (_) {}
        }
        await pc.setRemoteDescription(new RTCSessionDescription(message.payload));
        for (const cand of pendingCandidatesRef.current) {
          try { await pc.addIceCandidate(new RTCIceCandidate(cand)); } catch (_) {}
        }
        pendingCandidatesRef.current = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignalSafe("answer", { type: answer.type, sdp: answer.sdp });
        console.log("[WebRTC] Buyer -> answer sent");
        setStatusText("CONNECTING");
      } catch (err) {
        console.error("[WebRTC] Offer error:", err.message);
      }
    } else if (message.type === "answer") {
      try {
        if (pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(new RTCSessionDescription(message.payload));
          for (const cand of pendingCandidatesRef.current) {
            try { await pc.addIceCandidate(new RTCIceCandidate(cand)); } catch (_) {}
          }
          pendingCandidatesRef.current = [];
          console.log("[WebRTC] Farmer applied answer");
        }
      } catch (err) {
        console.error("[WebRTC] Answer error:", err.message);
      }
    } else if (message.type === "candidate") {
      const cand = message.payload;
      if (!cand || !cand.candidate) return;
      if (pc.remoteDescription?.type) {
        try { await pc.addIceCandidate(new RTCIceCandidate(cand)); } catch (_) {}
      } else {
        pendingCandidatesRef.current.push(cand);
      }
    } else if (message.type === "end") {
      if (!endingRef.current) {
        endingRef.current = true;
        cleanup();
        setPhase("ended");
        setRemoteConnected(false);
        setBooking((prev) => prev ? { ...prev, status: "completed" } : prev);
      }
    }
  }, [cleanup, sendSignalSafe]);

  const processSignal = useCallback((msg) => {
    signalProcessingQueue.current = signalProcessingQueue.current
      .then(() => handleIncoming(msg))
      .catch((err) => console.error("[WebRTC] queue error:", err));
  }, [handleIncoming]);

  // ─── Start call ────────────────────────────────────────────────────────────
  const startCall = useCallback(async (b) => {
    if (!b) return;
    setPhase("connecting");
    setStatusText("REQUESTING_MEDIA");

    const wantVideo = b.callType === "video";
    let stream = null;
    let audioFallback = false;

    try {
      stream = await navigator.mediaDevices.getUserMedia(
        wantVideo ? { video: true, audio: true } : { audio: true }
      );
      setActiveCallType(wantVideo ? "video" : "audio");
    } catch (err) {
      const isPerm = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      const isNotFound = err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError";
      if (wantVideo) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          setActiveCallType("audio");
          audioFallback = true;
        } catch (_) {
          setLoadError(
            (isPerm ? "Camera and microphone access was denied. " : isNotFound ? "Camera/microphone not found. " : "") +
            "Please allow access in browser settings and try again."
          );
          setPhase("error");
          return;
        }
      } else {
        setLoadError(
          (isPerm ? "Microphone access was denied. " : isNotFound ? "Microphone not found. " : "") +
          "Please allow microphone access and try again."
        );
        setPhase("error");
        return;
      }
    }

    localStreamRef.current = stream;
    if (localVideoRef.current) localVideoRef.current.srcObject = stream;
    setCameraOn(stream.getVideoTracks().length > 0);
    setMicOn(stream.getAudioTracks().length > 0);
    pendingCandidatesRef.current = [];
    seenSignalIdsRef.current = new Set();

    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcRef.current = pc;
    stream.getTracks().forEach((track) => { try { pc.addTrack(track, stream); } catch (_) {} });

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignalSafe("candidate", {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
          usernameFragment: event.candidate.usernameFragment,
        }).catch(() => {});
      }
    };

    pc.ontrack = (event) => {
      console.log("[WebRTC] Remote track:", event.track.kind);
      if (remoteVideoRef.current) {
        const ms = event.streams?.[0] || null;
        if (ms) {
          remoteVideoRef.current.srcObject = ms;
        } else {
          if (remoteVideoRef.current.srcObject instanceof MediaStream) {
            remoteVideoRef.current.srcObject.addTrack(event.track);
          } else {
            remoteVideoRef.current.srcObject = new MediaStream([event.track]);
          }
        }
        remoteVideoRef.current.play().catch(() => {});
      }
      markLive();
    };

    const onConnChange = () => {
      const cs = pc.connectionState;
      const is = pc.iceConnectionState;
      console.log("[WebRTC] conn=" + cs + " ice=" + is);
      if (cs === "connected" || is === "connected" || is === "completed") {
        markLive();
      } else if (cs === "failed" || is === "failed") {
        if (phaseRef.current === "live" || phaseRef.current === "connecting") {
          setStatusText("CONNECTION_FAILED");
        }
      } else if (cs === "disconnected" || is === "disconnected") {
        if (phaseRef.current === "live") setStatusText("CONNECTION_DROPPED");
      }
    };
    pc.onconnectionstatechange = onConnChange;
    pc.oniceconnectionstatechange = onConnChange;

    // Join server session (validates slot window + ownership)
    const joinRes = await joinInspection(id);
    if (!joinRes.ok) {
      setLoadError(joinRes.data?.message || "Could not join this inspection session.");
      setPhase("error");
      cleanup();
      return;
    }

    const updated = { ...b, ...(joinRes.data.booking || {}) };
    setBooking(updated);
    bookingRef.current = updated;
    setPhase("connecting");
    setStatusText("CONNECTING");

    console.log("[WebRTC] Joined. isFarmer=" + updated.viewer?.isFarmer + " isBuyer=" + updated.viewer?.isBuyer);

    // Buyer sends peer_joined so farmer knows to create offer
    if (updated.viewer?.isBuyer) {
      await sendSignalSafe("peer_joined", {});
      console.log("[WebRTC] Buyer sent peer_joined");
    }
    // Farmer waits for peer_joined in handleIncoming before sending offer

    // Start polling
    const seen = seenSignalIdsRef.current;
    pollTimerRef.current = setInterval(async () => {
      if (endingRef.current) return;
      try {
        const pollRes = await pollSignals(id);
        if (!pollRes?.ok || !pollRes.data) return;
        for (const msg of pollRes.data.messages || []) {
          if (!msg.id || seen.has(msg.id)) continue;
          seen.add(msg.id);
          if (phaseRef.current !== "error" && phaseRef.current !== "ended") {
            processSignal(msg);
          }
        }
      } catch (_) {}
    }, POLL_INTERVAL_MS);

    if (audioFallback) setStatusText("AUDIO_FALLBACK");
  }, [cleanup, id, markLive, processSignal, sendSignalSafe]);

  // Trigger startCall once when booking loads and phase is "waiting"
  useEffect(() => {
    if (booking && phase === "waiting" && !callStartedRef.current) {
      callStartedRef.current = true;
      startCall(booking);
    }
  }, [booking, phase, startCall]);

  const toggleCamera = () => {
    const next = !cameraOn;
    (localStreamRef.current?.getVideoTracks() || []).forEach((tr) => { tr.enabled = next; });
    setCameraOn(next);
  };

  const toggleMic = () => {
    const next = !micOn;
    (localStreamRef.current?.getAudioTracks() || []).forEach((tr) => { tr.enabled = next; });
    setMicOn(next);
  };

  const hangUp = async (notifyPeer = true) => {
    if (endingRef.current) return;
    endingRef.current = true;
    cleanup();
    setPhase("ended");
    setRemoteConnected(false);
    if (notifyPeer) try { await sendSignalSafe("end", {}); } catch (_) {}
    try { await endInspection(id); } catch (_) {}
    setBooking((prev) => prev ? { ...prev, status: "completed" } : prev);
  };

  // ─── Error screen ──────────────────────────────────────────────────────────
  if (phase === "error") {
    return (
      <section className="dash-section" style={{ maxWidth: "560px", margin: "0 auto" }}>
        <div style={{ textAlign: "center", padding: "24px 8px" }}>
          <span style={{ fontSize: "2.5rem" }}>🎥</span>
          <h2 style={{ margin: "12px 0 8px 0", color: "#be123c" }}>{t("inspCallErrorTitle") || "Call Error"}</h2>
          <p style={{ color: "#475569", fontSize: "0.95rem" }}>{loadError}</p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16, flexWrap: "wrap" }}>
            <Link to="/farmer/inspections" className="btn btn-outline" style={{ textDecoration: "none" }}>
              ← {t("inspBackToBookings") || "Back to Bookings"}
            </Link>
            <button type="button" className="btn btn-primary" onClick={() => navigate(-1)}>
              {t("inspGoBack") || "Go Back"}
            </button>
          </div>
        </div>
      </section>
    );
  }

  // ─── Ended screen ──────────────────────────────────────────────────────────
  if (phase === "ended") {
    return (
      <section className="dash-section" style={{ maxWidth: "560px", margin: "0 auto" }}>
        <div style={{ textAlign: "center", padding: "24px 8px" }}>
          <span style={{ fontSize: "2.5rem" }}>✅</span>
          <h2 style={{ margin: "12px 0 8px 0", color: "#15803d" }}>{t("inspCallEndedTitle") || "Call Ended"}</h2>
          <p style={{ color: "#475569", fontSize: "0.95rem" }}>
            {booking?.status === "completed" ? t("inspCallCompletedMsg") : t("inspCallEndedMsg")}
          </p>
          {booking?.status === "completed" && (
            <p style={{ color: "#166534", background: "#dcfce7", borderRadius: 8, padding: "10px 14px", fontSize: "0.9rem" }}>
              ✓ {t("inspStatusCompleted") || "Inspection Completed"}
            </p>
          )}
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16, flexWrap: "wrap" }}>
            <Link
              to={booking?.viewer?.isFarmer ? "/farmer/inspections" : "/buyer/inspections"}
              className="btn btn-primary"
              style={{ textDecoration: "none" }}
            >
              {t("inspBackToBookings") || "Back to Bookings"}
            </Link>
            <button type="button" className="btn btn-outline" onClick={() => navigate(-1)}>
              {t("inspGoBack") || "Go Back"}
            </button>
          </div>
          <p style={{ marginTop: 18, fontSize: "0.85rem", color: "#64748b" }}>
            {t("inspContinueAfterNote")}
          </p>
        </div>
      </section>
    );
  }

  // ─── Loading screen ────────────────────────────────────────────────────────
  if (phase === "loading") {
    return (
      <section className="dash-section" style={{ maxWidth: "560px", margin: "0 auto", textAlign: "center", padding: "40px 16px" }}>
        <span style={{ fontSize: "2rem" }}>⏳</span>
        <p style={{ color: "#64748b", marginTop: 12 }}>Loading inspection...</p>
      </section>
    );
  }

  const fmtDur = (s) => {
    const m = Math.floor(s / 60);
    const ss = s % 60;
    return String(m).padStart(2, "0") + ":" + String(ss).padStart(2, "0");
  };

  const isConnecting = phase === "connecting" || phase === "waiting";
  const peerLabel = booking?.viewer?.isFarmer
    ? (booking?.buyerName || "Buyer")
    : (booking?.farmerName || "Farmer");

  // ─── Live call UI ──────────────────────────────────────────────────────────
  return (
    <section className="dash-section" style={{ maxWidth: "860px", margin: "0 auto" }}>
      <div style={{ marginBottom: 12 }}>
        <Link
          to={booking?.viewer?.isFarmer ? "/farmer/inspections" : "/buyer/inspections"}
          className="back-link"
        >
          <span aria-hidden="true">←</span> {t("inspBackToBookings") || "Back to Bookings"}
        </Link>
      </div>

      <div style={{ background: "linear-gradient(135deg,#0f172a 0%,#1e293b 100%)", borderRadius: 16, overflow: "hidden" }}>
        {/* Header bar */}
        <div style={{ padding: "14px 18px", borderBottom: "1px solid #334155", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 22 }}>{activeCallType === "audio" ? "📞" : "🎥"}</span>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ color: "#fff", fontWeight: 800, fontSize: 15 }}>
              {booking?.cropName || t("inspLiveInspection") || "Live Inspection"} — Live Inspection
            </div>
            <div style={{ color: "#94a3b8", fontSize: 12 }}>{peerLabel}</div>
          </div>
          <span style={{
            background: phase === "live" ? "#dcfce7" : "#334155",
            color: phase === "live" ? "#166534" : "#cbd5e1",
            padding: "3px 12px", borderRadius: 20, fontSize: 12, fontWeight: 700,
          }}>
            {phase === "live" ? "● LIVE" : isConnecting ? "⟳ Connecting…" : t("inspConnecting") || "Connecting"}
          </span>
          {phase === "live" && (
            <span style={{ color: "#a5b4fc", fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
              ⏱ {fmtDur(callDuration)}
            </span>
          )}
        </div>

        {/* Video area */}
        <div style={{ position: "relative", minHeight: 340, background: "#020617", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {/* Remote video (full) */}
          <video ref={remoteVideoRef} autoPlay playsInline muted={false}
            style={{ width: "100%", maxHeight: 420, objectFit: "contain", display: "block", background: remoteConnected ? "#111827" : "#0a0f1e" }} />

          {/* Waiting overlay */}
          {!remoteConnected && (
            <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "0 20px" }}>
              <div>
                <span style={{ fontSize: "2.5rem", display: "block" }}>{activeCallType === "audio" ? "📞" : "🎥"}</span>
                <p style={{ fontSize: "1rem", color: "#94a3b8", marginTop: 8, fontWeight: 600 }}>
                  {isConnecting ? (t("inspWaitingForPeer") || "Waiting for peer…") : t("inspConnecting") || "Connecting…"}
                </p>
                {isConnecting && (
                  <p style={{ fontSize: "0.82rem", color: "#64748b", marginTop: 4 }}>
                    Waiting for {peerLabel} to connect…
                  </p>
                )}
                {statusText === "AUDIO_FALLBACK" && (
                  <p style={{ fontSize: "0.85rem", color: "#fbbf24", marginTop: 8 }}>
                    📷 Camera unavailable — using audio-only call.
                  </p>
                )}
                {statusText === "CONNECTION_FAILED" && (
                  <p style={{ fontSize: "0.85rem", color: "#f87171", marginTop: 8 }}>
                    ⚠️ Connection failed. Check network and rejoin.
                  </p>
                )}
                {statusText === "CONNECTION_DROPPED" && (
                  <p style={{ fontSize: "0.85rem", color: "#fbbf24", marginTop: 8 }}>
                    ⚠️ Connection dropped. Reconnecting…
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Local preview (PiP) */}
          <div style={{ position: "absolute", right: 12, bottom: 12, width: 150, background: "#0f172a", borderRadius: 10, overflow: "hidden", border: "2px solid #334155" }}>
            <video ref={localVideoRef} autoPlay playsInline muted
              style={{ width: "100%", display: activeCallType === "video" ? "block" : "none" }} />
            {activeCallType === "audio" && (
              <div style={{ height: 84, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26 }}>🎙️</div>
            )}
            {!activeCallType && (
              <div style={{ height: 84, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, color: "#64748b" }}>⏳</div>
            )}
          </div>
        </div>

        {/* Audio fallback banner */}
        {statusText === "AUDIO_FALLBACK" && activeCallType === "audio" && (
          <div style={{ background: "#fef3c7", color: "#92400e", padding: "8px 16px", fontSize: 12.5 }}>
            📷 {t("inspAudioFallbackNote") || "Camera unavailable — audio-only mode active."}
          </div>
        )}

        {/* Controls */}
        <div style={{ padding: "12px 16px", display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", background: "#0f172a" }}>
          <button id="insp-mic-toggle" type="button" onClick={toggleMic}
            disabled={!localStreamRef.current}
            style={ctrlBtn(micOn, "#22c55e", "#16a34a")}>
            {micOn ? "🎤 " : "🔇 "}{micOn ? (t("inspMicOn") || "Mic On") : (t("inspMicOff") || "Mic Off")}
          </button>
          {activeCallType === "video" && (
            <button id="insp-cam-toggle" type="button" onClick={toggleCamera}
              disabled={!localStreamRef.current}
              style={ctrlBtn(cameraOn, "#3b82f6", "#2563eb")}>
              {cameraOn ? "📷 " : "🚫 "}{cameraOn ? (t("inspCamOn") || "Cam On") : (t("inspCamOff") || "Cam Off")}
            </button>
          )}
          <button id="insp-hangup" type="button" onClick={() => hangUp(true)}
            disabled={phase === "error" || phase === "ended"}
            style={ctrlBtn(true, "#ef4444", "#dc2626")}>
            📵 {t("inspEndCall") || "End Call"}
          </button>
        </div>
      </div>

      {/* Booking info */}
      <div style={{ marginTop: 14, background: "#f1f5f9", borderRadius: 10, padding: "12px 14px", fontSize: "0.85rem", color: "#475569", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        {booking?.qualityGrade && (
          <span>🏅 {t("inspAiGradeLabel") || "AI Grade"}: <strong>Grade {booking.qualityGrade}</strong>
            <span style={{ fontSize: "0.8rem", color: "#64748b" }}> ({t("inspGradeSeparateNote") || "separate from inspection"})</span>
          </span>
        )}
        {booking && (
          <span style={{ marginLeft: "auto", fontSize: "0.8rem", color: "#94a3b8" }}>
            Booking #{(booking.id || booking._id || "").slice(-6).toUpperCase()}
          </span>
        )}
      </div>
    </section>
  );
}

function ctrlBtn(enabled, onBg, offBg) {
  return {
    flex: "0 1 auto", minWidth: 120, padding: "10px 16px", borderRadius: 10, border: "none",
    background: enabled ? onBg : "#475569", color: "#fff", fontWeight: 700, fontSize: 13,
    cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
  };
}
