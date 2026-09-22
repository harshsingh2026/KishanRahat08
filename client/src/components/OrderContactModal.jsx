import { useEffect, useRef, useState, useCallback } from "react";
import {
  fetchOrderContactInfo,
  fetchOrderMessages,
  sendOrderMessage,
  sendOrderSignal,
  pollOrderSignals,
  endOrderCall,
} from "../api/orders.js";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
  ],
};

const SIGNAL_POLL_INTERVAL_MS = 1500;
const CHAT_POLL_INTERVAL_MS = 2500;

export default function OrderContactModal({ orderId, initialTab = "chat", initialTargetRole = null, onClose }) {
  const [activeTab, setActiveTab] = useState(initialTab); // "chat" | "voice" | "video"
  const [contactInfo, setContactInfo] = useState(null);
  const [selectedContactIndex, setSelectedContactIndex] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);

  // Chat State
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const chatBottomRef = useRef(null);

  // WebRTC Call State
  const [callPhase, setCallPhase] = useState("idle"); // "idle" | "requesting" | "connecting" | "live" | "ended" | "error"
  const [callStatusText, setCallStatusText] = useState("");
  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [callError, setCallError] = useState("");

  // Refs for WebRTC
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const pollTimerRef = useRef(null);
  const chatTimerRef = useRef(null);
  const durationTimerRef = useRef(null);
  const endingRef = useRef(false);
  const pendingCandidatesRef = useRef([]);

  // Determine current active peer contact
  const currentContact =
    contactInfo?.contacts && contactInfo.contacts.length > 0
      ? contactInfo.contacts[selectedContactIndex] || contactInfo.contacts[0]
      : contactInfo?.otherParticipant || { role: "Participant", name: "Participant", channels: ["chat", "voice"] };

  const supportsVideo = Array.isArray(currentContact?.channels) && currentContact.channels.includes("video");

  // ─── 1. Load Contact Details ───────────────────────────────────────────────
  useEffect(() => {
    let stale = false;
    setLoading(true);
    setLoadError("");

    (async () => {
      const res = await fetchOrderContactInfo(orderId);
      if (stale) return;
      setLoading(false);
      if (!res.ok) {
        setLoadError(
          res.data?.message || "Contact is only accessible to confirmed order participants."
        );
        return;
      }
      setContactInfo(res.data);

      if (Array.isArray(res.data?.contacts) && res.data.contacts.length > 0) {
        if (initialTargetRole) {
          const matchIdx = res.data.contacts.findIndex(
            (c) => c.role?.toLowerCase() === initialTargetRole?.toLowerCase()
          );
          if (matchIdx !== -1) {
            setSelectedContactIndex(matchIdx);
          }
        }
      }
    })();

    return () => {
      stale = true;
    };
  }, [orderId, initialTargetRole]);

  // Adjust activeTab if switched contact does not support video
  useEffect(() => {
    if (activeTab === "video" && !supportsVideo) {
      setActiveTab("chat");
    }
  }, [activeTab, supportsVideo]);

  // ─── 2. Chat Polling & Management ──────────────────────────────────────────
  const loadChatMessages = useCallback(async () => {
    if (!orderId) return;
    const channel = currentContact?.channel;
    const targetRole = currentContact?.role;
    const res = await fetchOrderMessages(orderId, { channel, targetRole });
    if (res.ok && Array.isArray(res.data?.messages)) {
      setMessages(res.data.messages);
    }
  }, [orderId, currentContact]);

  useEffect(() => {
    if (activeTab === "chat" && !loadError && !loading) {
      loadChatMessages();
      chatTimerRef.current = setInterval(loadChatMessages, CHAT_POLL_INTERVAL_MS);
    }
    return () => {
      if (chatTimerRef.current) {
        clearInterval(chatTimerRef.current);
        chatTimerRef.current = null;
      }
    };
  }, [activeTab, loadError, loading, loadChatMessages, selectedContactIndex]);

  useEffect(() => {
    if (activeTab === "chat") {
      chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, activeTab]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const text = inputMessage.trim();
    if (!text || sendingMsg) return;

    setSendingMsg(true);
    const res = await sendOrderMessage(orderId, text, {
      channel: currentContact?.channel,
      targetRole: currentContact?.role,
    });
    setSendingMsg(false);

    if (res.ok && res.data?.message) {
      setInputMessage("");
      setMessages((prev) => [...prev, res.data.message]);
      setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  };

  // ─── 3. WebRTC Call Cleanup ────────────────────────────────────────────────
  const cleanupCall = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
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
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (_) {}
      });
      localStreamRef.current = null;
    }
    pendingCandidatesRef.current = [];
    endingRef.current = false;
  }, []);

  // Cleanup WebRTC when switching away from call tabs or closing modal
  useEffect(() => {
    if (activeTab === "chat") {
      cleanupCall();
      setCallPhase("idle");
      setCallDuration(0);
      setCallError("");
    }
  }, [activeTab, cleanupCall]);

  useEffect(() => {
    return () => {
      cleanupCall();
    };
  }, [cleanupCall]);

  // ─── 4. WebRTC Signaling Logic ─────────────────────────────────────────────
  const sendSignalSafe = useCallback(
    async (type, payload, callType) => {
      try {
        await sendOrderSignal(orderId, type, payload, callType, {
          channel: currentContact?.channel,
          targetRole: currentContact?.role,
        });
      } catch (_) {}
    },
    [orderId, currentContact]
  );

  const handleIncomingSignal = useCallback(
    async (msg, callType) => {
      const pc = pcRef.current;
      if (!pc || endingRef.current) return;

      if (msg.type === "peer_joined") {
        if (pc.signalingState === "stable") {
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await sendSignalSafe("offer", { type: offer.type, sdp: offer.sdp }, callType);
            setCallStatusText("Connecting with peer...");
          } catch (err) {
            console.error("[WebRTC] Offer error:", err);
          }
        }
      } else if (msg.type === "offer") {
        try {
          if (pc.signalingState !== "stable") {
            try {
              await pc.setLocalDescription({ type: "rollback" });
            } catch (_) {}
          }
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
          for (const cand of pendingCandidatesRef.current) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
            } catch (_) {}
          }
          pendingCandidatesRef.current = [];

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendSignalSafe("answer", { type: answer.type, sdp: answer.sdp }, callType);
          setCallStatusText("Handshake complete. Establishing connection...");
        } catch (err) {
          console.error("[WebRTC] Handle offer error:", err);
        }
      } else if (msg.type === "answer") {
        try {
          if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
            for (const cand of pendingCandidatesRef.current) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
              } catch (_) {}
            }
            pendingCandidatesRef.current = [];
          }
        } catch (err) {
          console.error("[WebRTC] Handle answer error:", err);
        }
      } else if (msg.type === "candidate") {
        const cand = msg.payload;
        if (!cand || !cand.candidate) return;
        if (pc.remoteDescription?.type) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } catch (_) {}
        } else {
          pendingCandidatesRef.current.push(cand);
        }
      } else if (msg.type === "end") {
        endingRef.current = true;
        cleanupCall();
        setCallPhase("ended");
        setCallStatusText("Call ended by other participant.");
      }
    },
    [cleanupCall, sendSignalSafe]
  );

  // ─── 5. Start Call (Voice or Video) ─────────────────────────────────────────
  const startCallSession = useCallback(
    async (callType) => {
      cleanupCall();
      setCallPhase("requesting");
      setCallError("");
      setCallDuration(0);
      setIsMuted(false);
      setIsVideoOff(false);
      setCallStatusText(
        callType === "video" ? "Requesting camera and microphone access..." : "Requesting microphone access..."
      );

      let stream = null;
      try {
        if (callType === "video") {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } else {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
      } catch (err) {
        console.error("Media permission error:", err);
        const isPerm = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
        const isNotFound = err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError";
        setCallError(
          (isPerm ? "Permission denied. " : isNotFound ? "Microphone/Camera device not found. " : "") +
            "Please allow microphone/camera access in browser permissions to place call."
        );
        setCallPhase("error");
        return;
      }

      localStreamRef.current = stream;

      if (callType === "video" && localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignalSafe("candidate", event.candidate, callType);
        }
      };

      pc.ontrack = (event) => {
        const remoteStream = event.streams?.[0] || new MediaStream([event.track]);
        if (callType === "video" && remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === "connected") {
          setCallPhase("live");
          setCallStatusText("");
          if (!durationTimerRef.current) {
            durationTimerRef.current = setInterval(() => setCallDuration((d) => d + 1), 1000);
          }
        } else if (state === "failed" || state === "disconnected") {
          setCallStatusText("Connection issue. Re-establishing...");
        } else if (state === "closed") {
          setCallPhase("ended");
        }
      };

      setCallPhase("connecting");
      setCallStatusText("Waiting for other participant to join...");

      await sendSignalSafe("peer_joined", { timestamp: Date.now() }, callType);

      pollTimerRef.current = setInterval(async () => {
        if (endingRef.current || !pcRef.current) return;
        try {
          const res = await pollOrderSignals(orderId, {
            channel: currentContact?.channel,
            targetRole: currentContact?.role,
          });
          if (res.ok && Array.isArray(res.data?.messages)) {
            for (const msg of res.data.messages) {
              await handleIncomingSignal(msg, callType);
            }
          }
        } catch (_) {}
      }, SIGNAL_POLL_INTERVAL_MS);
    },
    [cleanupCall, currentContact, handleIncomingSignal, orderId, sendSignalSafe]
  );

  const handleEndCall = async () => {
    endingRef.current = true;
    try {
      await sendSignalSafe("end", {}, activeTab);
      await endOrderCall(orderId, { channel: currentContact?.channel });
    } catch (_) {}
    cleanupCall();
    setCallPhase("ended");
    setCallStatusText("Call ended.");
  };

  const toggleMute = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !t.enabled;
        setIsMuted(!t.enabled);
      });
    }
  };

  const toggleVideo = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = !t.enabled;
        setIsVideoOff(!t.enabled);
      });
    }
  };

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-modal-title"
    >
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-emerald-500/20 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white flex items-center justify-between shadow-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white/20 backdrop-blur flex items-center justify-center text-xl font-bold">
              {activeTab === "chat" ? "💬" : activeTab === "voice" ? "📞" : "🎥"}
            </div>
            <div>
              <h2 id="contact-modal-title" className="text-lg font-bold flex items-center gap-2">
                <span>Direct Order Contact</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-800/60 font-mono border border-emerald-300/30">
                  {contactInfo?.orderNumber || `Order #${orderId?.slice(-6)}`}
                </span>
                {contactInfo?.bookingId && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-blue-800/60 font-mono border border-blue-300/30">
                    Booking: {contactInfo.bookingId}
                  </span>
                )}
              </h2>
              <div className="text-xs text-emerald-100 flex items-center gap-2 mt-0.5 flex-wrap">
                <span>{contactInfo?.crop || "Produce"} ({contactInfo?.quantity || ""} {contactInfo?.unit || ""})</span>
                <span>•</span>
                <span className="font-semibold text-emerald-200">
                  Status: {contactInfo?.status || "CONFIRMED"}
                </span>
                {contactInfo?.deliveryStatus && (
                  <>
                    <span>•</span>
                    <span className="font-semibold text-teal-200">
                      Logistics: {contactInfo.deliveryStatus}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white text-lg transition-colors"
            title="Close"
          >
            ✕
          </button>
        </div>

        {/* Privacy Banner */}
        <div className="bg-emerald-50 dark:bg-emerald-950/40 px-6 py-2 border-b border-emerald-200/50 dark:border-emerald-800/40 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2 font-medium">
            <span>🔒</span>
            <span>Secure In-Platform Contact. Phone numbers are protected and never exposed.</span>
          </div>
          <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-200/60 dark:bg-emerald-800/60 rounded text-emerald-900 dark:text-emerald-100">
            {contactInfo?.status || "CONFIRMED"}
          </span>
        </div>

        {/* Multi-Contact Switcher if multiple participants exist */}
        {contactInfo?.contacts && contactInfo.contacts.length > 1 && (
          <div className="bg-slate-200/70 dark:bg-slate-800/90 px-4 py-2 flex items-center gap-2 border-b border-slate-300 dark:border-slate-700">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Communicating with:</span>
            <div className="flex items-center gap-2">
              {contactInfo.contacts.map((c, idx) => {
                const isSelected = selectedContactIndex === idx;
                const icon = c.role === "farmer" ? "🌾" : c.role === "buyer" || c.role === "bulk_buyer" ? "🏢" : "🚚";
                return (
                  <button
                    key={c.role + idx}
                    type="button"
                    onClick={() => {
                      if (selectedContactIndex !== idx) {
                        cleanupCall();
                        setCallPhase("idle");
                        setSelectedContactIndex(idx);
                        setMessages([]);
                      }
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                      isSelected
                        ? "bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-400/40"
                        : "bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    <span>{icon}</span>
                    <span>{c.role?.toUpperCase()}: {c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab Selection */}
        <div className="grid grid-cols-2 sm:grid-cols-3 bg-slate-100 dark:bg-slate-800/80 p-1.5 border-b border-slate-200 dark:border-slate-700">
          <button
            onClick={() => setActiveTab("chat")}
            className={`py-2 px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
              activeTab === "chat"
                ? "bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <span>💬</span>
            <span>Live Chat</span>
          </button>
          <button
            onClick={() => setActiveTab("voice")}
            className={`py-2 px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
              activeTab === "voice"
                ? "bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <span>📞</span>
            <span>Voice Call</span>
          </button>
          {supportsVideo ? (
            <button
              onClick={() => setActiveTab("video")}
              className={`py-2 px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                activeTab === "video"
                  ? "bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <span>🎥</span>
              <span>Video Call</span>
            </button>
          ) : (
            <div className="hidden sm:flex items-center justify-center py-2 px-3 text-xs text-slate-400 italic">
              Video available for Farmer ↔ Buyer only
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto min-h-[360px] p-4 bg-slate-50 dark:bg-slate-900/50 flex flex-col justify-between">
          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 py-12">
              <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
              <p className="text-sm text-slate-500">Verifying order participant permissions...</p>
            </div>
          ) : loadError ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 py-12 text-center px-4">
              <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-900/30 flex items-center justify-center text-rose-600 text-2xl">
                ⚠️
              </div>
              <h3 className="font-bold text-slate-800 dark:text-slate-200">Contact Not Available</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md">{loadError}</p>
            </div>
          ) : activeTab === "chat" ? (
            /* ─── CHAT TAB ─── */
            <div className="flex-1 flex flex-col justify-between h-full">
              <div className="flex-1 overflow-y-auto space-y-3 pr-2 max-h-[340px]">
                {messages.length === 0 ? (
                  <div className="h-48 flex flex-col items-center justify-center text-slate-400 text-center gap-2">
                    <span className="text-3xl">💬</span>
                    <p className="text-sm">No messages yet with {currentContact?.name || "participant"}.</p>
                    <p className="text-xs text-slate-500">
                      Chat is directly linked to this order and preserved securely.
                    </p>
                  </div>
                ) : (
                  messages.map((msg, idx) => {
                    const isMe =
                      (contactInfo?.myRole === "farmer" && msg.senderRole === "farmer") ||
                      (contactInfo?.myRole === "buyer" &&
                        (msg.senderRole === "bulk_buyer" || msg.senderRole === "buyer")) ||
                      (contactInfo?.myRole === "logistics" &&
                        (msg.senderRole === "logistics" || msg.senderRole === "driver"));

                    return (
                      <div
                        key={msg.id || msg._id || idx}
                        className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                      >
                        <div className="flex items-center gap-1.5 mb-1 px-1">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {isMe ? "You" : msg.senderName || currentContact?.name} ({msg.senderRole?.toUpperCase()})
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm shadow-sm leading-relaxed ${
                            isMe
                              ? "bg-emerald-600 text-white rounded-tr-none"
                              : "bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-tl-none"
                          }`}
                        >
                          {msg.message}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatBottomRef} />
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendMessage} className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 flex gap-2">
                <input
                  type="text"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  placeholder={`Message ${currentContact?.name || "participant"} (${currentContact?.role || "participant"})...`}
                  className="flex-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  maxLength={1000}
                />
                <button
                  type="submit"
                  disabled={!inputMessage.trim() || sendingMsg}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-md transition-colors flex items-center gap-1.5"
                >
                  {sendingMsg ? (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <span>Send</span>
                  )}
                </button>
              </form>
            </div>
          ) : activeTab === "voice" ? (
            /* ─── VOICE CALL TAB ─── */
            <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
              <audio ref={remoteAudioRef} autoPlay />
              <div className="relative mb-6">
                <div
                  className={`w-28 h-28 rounded-full flex items-center justify-center text-4xl shadow-xl transition-all ${
                    callPhase === "live"
                      ? "bg-emerald-500 text-white ring-8 ring-emerald-300/40 animate-pulse"
                      : callPhase === "connecting" || callPhase === "requesting"
                      ? "bg-amber-500 text-white ring-8 ring-amber-300/40"
                      : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  📞
                </div>
                {callPhase === "live" && (
                  <span className="absolute bottom-0 right-0 w-6 h-6 bg-emerald-600 border-2 border-white rounded-full flex items-center justify-center text-[10px] text-white font-bold">
                    ✓
                  </span>
                )}
              </div>

              <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                {currentContact?.name || "Participant"}
              </h3>
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1 uppercase tracking-wide">
                {currentContact?.role} • {contactInfo?.crop}
              </p>

              {callPhase === "live" ? (
                <div className="mt-4">
                  <span className="text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {formatTimer(callDuration)}
                  </span>
                  <p className="text-xs text-slate-500 mt-1">Audio Connected (Real WebRTC)</p>
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-3 min-h-[20px]">
                  {callStatusText || "Encrypted direct peer audio call"}
                </p>
              )}

              {callError && (
                <div className="mt-4 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-600 dark:text-rose-400 text-xs max-w-md">
                  {callError}
                </div>
              )}

              {/* Voice Controls */}
              <div className="mt-8 flex items-center gap-4">
                {callPhase === "idle" || callPhase === "ended" || callPhase === "error" ? (
                  <button
                    onClick={() => startCallSession("voice")}
                    className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-lg hover:shadow-xl transition-all flex items-center gap-2"
                  >
                    <span>📞</span>
                    <span>Start Voice Call</span>
                  </button>
                ) : (
                  <>
                    <button
                      onClick={toggleMute}
                      className={`p-3.5 rounded-full border shadow-md transition-all ${
                        isMuted
                          ? "bg-rose-500 text-white border-rose-600"
                          : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100"
                      }`}
                      title={isMuted ? "Unmute Mic" : "Mute Mic"}
                    >
                      {isMuted ? "🔇" : "🎙️"}
                    </button>
                    <button
                      onClick={handleEndCall}
                      className="px-6 py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl shadow-lg transition-all flex items-center gap-2"
                    >
                      <span>🛑</span>
                      <span>End Call</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            /* ─── VIDEO CALL TAB ─── */
            <div className="flex-1 flex flex-col justify-between">
              <div className="relative w-full h-[280px] bg-slate-900 rounded-2xl overflow-hidden shadow-inner flex items-center justify-center">
                {/* Remote Video (Main) */}
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />

                {/* Local Video Preview (Pip) */}
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`absolute top-3 right-3 w-32 h-24 bg-black rounded-xl object-cover border-2 border-white/40 shadow-lg ${
                    isVideoOff ? "hidden" : "block"
                  }`}
                />

                {/* Call Overlay Info */}
                {callPhase === "live" ? (
                  <div className="absolute top-3 left-3 bg-black/60 backdrop-blur px-3 py-1 rounded-lg text-white font-mono text-xs flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
                    <span>{formatTimer(callDuration)}</span>
                  </div>
                ) : (
                  <div className="absolute inset-0 bg-slate-900/80 flex flex-col items-center justify-center p-4 text-center">
                    <div className="text-4xl mb-2">🎥</div>
                    <h4 className="text-white font-bold text-base">
                      {currentContact?.name || "Participant"}
                    </h4>
                    <p className="text-xs text-slate-300 mt-1 max-w-xs">
                      {callStatusText || "Real WebRTC Video Call (HD Camera & Audio)"}
                    </p>
                    {callError && (
                      <p className="text-xs text-rose-400 mt-2 max-w-xs bg-rose-950/60 p-2 rounded border border-rose-800">
                        {callError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Video Controls */}
              <div className="mt-4 pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-center gap-4">
                {callPhase === "idle" || callPhase === "ended" || callPhase === "error" ? (
                  <button
                    onClick={() => startCallSession("video")}
                    className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-lg transition-all flex items-center gap-2"
                  >
                    <span>🎥</span>
                    <span>Start Video Call</span>
                  </button>
                ) : (
                  <>
                    <button
                      onClick={toggleMute}
                      className={`p-3 rounded-xl border shadow transition-all ${
                        isMuted
                          ? "bg-rose-500 text-white border-rose-600"
                          : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600"
                      }`}
                      title={isMuted ? "Unmute Mic" : "Mute Mic"}
                    >
                      {isMuted ? "🔇" : "🎙️"}
                    </button>
                    <button
                      onClick={toggleVideo}
                      className={`p-3 rounded-xl border shadow transition-all ${
                        isVideoOff
                          ? "bg-rose-500 text-white border-rose-600"
                          : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600"
                      }`}
                      title={isVideoOff ? "Turn Video On" : "Turn Video Off"}
                    >
                      {isVideoOff ? "🚫" : "📷"}
                    </button>
                    <button
                      onClick={handleEndCall}
                      className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow transition-all flex items-center gap-2 text-sm"
                    >
                      <span>🛑</span>
                      <span>End Call</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
