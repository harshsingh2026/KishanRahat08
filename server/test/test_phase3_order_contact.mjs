/**
 * Phase 3 Contact & Communication Verification Test Suite
 *
 * Tests:
 * 1. Pre-requisite status check: Contact blocked before ORDER_CONFIRMED (400)
 * 2. Contact authorization: Unrelated user blocked with 403 Forbidden
 * 3. Privacy: No phone numbers exposed directly in contact-info or messages
 * 4. Chat: Real message creation, MongoDB persistence, order/produce link, history across re-login
 * 5. Voice Call WebRTC signaling: offer -> answer -> ICE candidate exchange -> end call
 * 6. Video Call WebRTC signaling: offer -> answer -> ICE candidate exchange -> end call
 */

const API_BASE = "http://localhost:3000/api";

function randomPhone() {
  return "98" + Math.floor(10000000 + Math.random() * 90000000);
}

async function api(path, opts = {}, token = null) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  let data = {};
  try {
    data = await res.json();
  } catch (_) {}
  return { status: res.status, ok: res.ok, data };
}

async function registerAndLogin(role, name) {
  const mobile = randomPhone();
  const password = "Password@123";
  const regBody = {
    name,
    mobile,
    password,
    role,
    location: "Indore, MP",
    ...(role === "wholesaler" || role === "buyer" ? { businessName: `${name} Ltd` } : {}),
  };
  const regRes = await api("/auth/register", {
    method: "POST",
    body: JSON.stringify(regBody),
  });
  if (!regRes.ok) {
    throw new Error(`Register failed for ${name} (${role}): ${JSON.stringify(regRes.data)}`);
  }
  const loginRes = await api("/auth/login", {
    method: "POST",
    body: JSON.stringify({ mobile, password, role }),
  });
  if (!loginRes.ok) {
    throw new Error(`Login failed for ${name} (${role}): ${JSON.stringify(loginRes.data)}`);
  }
  return {
    user: loginRes.data.user,
    token: loginRes.data.token,
    mobile,
    password,
    role,
  };
}

async function runPhase3Tests() {
  console.log("══════════════════════════════════════════════════════════════");
  console.log("  PHASE 3 VERIFICATION: CONTACT AFTER ORDER CONFIRMATION      ");
  console.log("══════════════════════════════════════════════════════════════\n");

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition, message) {
    totalTests++;
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passedTests++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  // 1. Setup Users
  console.log("1. Setting up authenticated participants...");
  const farmer = await registerAndLogin("farmer", "Farmer Ramesh");
  const buyer = await registerAndLogin("wholesaler", "Buyer Suresh Enterprise");
  const unrelatedUser = await registerAndLogin("wholesaler", "Unrelated Wholesaler Vikram");
  console.log(`   Farmer ID: ${farmer.user.id || farmer.user._id}`);
  console.log(`   Buyer ID:  ${buyer.user.id || buyer.user._id}`);
  console.log(`   Unrelated: ${unrelatedUser.user.id || unrelatedUser.user._id}\n`);

  // 2. Farmer creates Produce listing
  console.log("2. Creating Produce listing...");
  const produceRes = await api(
    "/farmer/produce",
    {
      method: "POST",
      body: JSON.stringify({
        cropName: "Sharbati Wheat",
        variety: "Lokwan-1",
        quantity: 500,
        unit: "kg",
        expectedPrice: 42,
        qualityGrade: "A",
        farmerDeclaredGrade: "A",
        availability: "Ready to Sell",
        location: "Khandwa, MP",
      }),
    },
    farmer.token
  );
  assert(produceRes.status === 201, `Farmer published Produce listing successfully: ${JSON.stringify(produceRes.data)}`);
  const produceId = produceRes.data.produce?._id || produceRes.data.produce?.id;
  assert(Boolean(produceId), `Produce ID returned: ${produceId}`);

  // 3. Buyer places Order Request (Initial status: ORDER_REQUESTED)
  console.log("\n3. Bulk Buyer creates Order Request...");
  const orderReqRes = await api(
    "/orders",
    {
      method: "POST",
      body: JSON.stringify({
        produceId,
        quantity: 150,
        agreedPrice: 42,
        unit: "kg",
        notes: "Urgent shipment required",
      }),
    },
    buyer.token
  );
  assert(orderReqRes.status === 201, "Order created with status ORDER_REQUESTED");
  const orderId = orderReqRes.data.order?.orderNumber || orderReqRes.data.orderId || orderReqRes.data.order?._id;
  assert(Boolean(orderId), `Order ID returned: ${orderId}`);

  // 4. Test: Contact must NOT be available while status is ORDER_REQUESTED
  console.log("\n4. Testing contact rejection before ORDER_CONFIRMED...");
  const preConfirmContact = await api(`/orders/${orderId}/contact-info`, { method: "GET" }, buyer.token);
  assert(
    preConfirmContact.status === 400 && preConfirmContact.data.error === "order_not_confirmed",
    "Contact info blocked when order is still ORDER_REQUESTED (returns 400 order_not_confirmed)"
  );

  const preConfirmMsg = await api(
    `/orders/${orderId}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ message: "Early message attempt" }),
    },
    buyer.token
  );
  assert(
    preConfirmMsg.status === 400 && preConfirmMsg.data.error === "order_not_confirmed",
    "Sending message blocked before order is confirmed"
  );

  // 5. Farmer accepts the order -> ORDER_CONFIRMED
  console.log("\n5. Farmer accepts order (ORDER_REQUESTED -> ORDER_CONFIRMED)...");
  const acceptRes = await api(`/orders/${orderId}/accept`, { method: "POST", body: JSON.stringify({}) }, farmer.token);
  assert(acceptRes.status === 200, "Farmer successfully accepted the order");
  assert(acceptRes.data.status === "ORDER_CONFIRMED", "Order status is now ORDER_CONFIRMED");

  // 6. Test: Privacy & Safe Contact Info (NO phone number exposure)
  console.log("\n6. Testing Contact Info & Privacy Protection...");
  const contactInfoFarmer = await api(`/orders/${orderId}/contact-info`, { method: "GET" }, farmer.token);
  assert(contactInfoFarmer.status === 200, "Farmer fetched contact info successfully");
  assert(
    contactInfoFarmer.data.otherParticipant?.name && contactInfoFarmer.data.otherParticipant?.role,
    "Contact info provides participant name and role"
  );
  assert(
    !contactInfoFarmer.data.otherParticipant?.mobile && !contactInfoFarmer.data.otherParticipant?.phone,
    "PRIVACY CHECK: Raw mobile/phone number is NOT exposed in contact-info payload"
  );

  const contactInfoBuyer = await api(`/orders/${orderId}/contact-info`, { method: "GET" }, buyer.token);
  assert(contactInfoBuyer.status === 200, "Buyer fetched contact info successfully");
  assert(
    !contactInfoBuyer.data.otherParticipant?.mobile && !contactInfoBuyer.data.otherParticipant?.phone,
    "PRIVACY CHECK: Raw mobile/phone number is NOT exposed to buyer"
  );

  // 7. Test: Unauthorized Access Prevention (Security Isolation)
  console.log("\n7. Testing Security Isolation (Unrelated User C blocked)...");
  const unauthContact = await api(`/orders/${orderId}/contact-info`, { method: "GET" }, unrelatedUser.token);
  assert(unauthContact.status === 403, "Unrelated user blocked from contact-info (403 Forbidden)");

  const unauthMsgGet = await api(`/orders/${orderId}/messages`, { method: "GET" }, unrelatedUser.token);
  assert(unauthMsgGet.status === 403, "Unrelated user blocked from reading chat history (403 Forbidden)");

  const unauthMsgPost = await api(
    `/orders/${orderId}/messages`,
    { method: "POST", body: JSON.stringify({ message: "Intruder message" }) },
    unrelatedUser.token
  );
  assert(unauthMsgPost.status === 403, "Unrelated user blocked from posting chat messages (403 Forbidden)");

  const unauthSignal = await api(
    `/orders/${orderId}/signal`,
    { method: "POST", body: JSON.stringify({ type: "offer", payload: { sdp: "mock" } }) },
    unrelatedUser.token
  );
  assert(unauthSignal.status === 403, "Unrelated user blocked from WebRTC signaling (403 Forbidden)");

  // 8. Test: Real Chat & MongoDB Persistence
  console.log("\n8. Testing Chat Persistence and Message Delivery...");
  const msg1 = await api(
    `/orders/${orderId}/messages`,
    { method: "POST", body: JSON.stringify({ message: "Hello Suresh! 150kg wheat is ready in bags." }) },
    farmer.token
  );
  assert(msg1.status === 201, "Farmer posted chat message successfully (201 Created)");
  assert(msg1.data.message?.message === "Hello Suresh! 150kg wheat is ready in bags.", "Message text matches");
  assert(msg1.data.message?.senderRole === "farmer", "Sender role properly attributed");

  const msg2 = await api(
    `/orders/${orderId}/messages`,
    { method: "POST", body: JSON.stringify({ message: "Thank you Ramesh! Transport truck dispatched." }) },
    buyer.token
  );
  assert(msg2.status === 201, "Buyer posted reply chat message successfully");
  assert(msg2.data.message?.senderRole === "bulk_buyer", "Receiver/Buyer role properly attributed");

  // Fetch chat history from buyer side
  const chatHistory1 = await api(`/orders/${orderId}/messages`, { method: "GET" }, buyer.token);
  assert(chatHistory1.status === 200, "Buyer fetched chat history");
  assert(chatHistory1.data.count >= 2, "Both messages present in chat history");

  // Test Refresh / Re-login persistence
  console.log("\n9. Testing Persistence Across Logout / Fresh Login...");
  const reLoginFarmer = await api(
    "/auth/login",
    { method: "POST", body: JSON.stringify({ mobile: farmer.mobile, password: farmer.password, role: farmer.role }) }
  );
  assert(reLoginFarmer.status === 200, "Farmer logged in again (simulating page reload/fresh session)");

  const chatHistoryAfterRelogin = await api(
    `/orders/${orderId}/messages`,
    { method: "GET" },
    reLoginFarmer.data.token
  );
  assert(
    chatHistoryAfterRelogin.status === 200 && chatHistoryAfterRelogin.data.count >= 2,
    "Chat history intact and retrieved from MongoDB after re-login"
  );
  assert(
    chatHistoryAfterRelogin.data.messages[0].message.includes("150kg wheat"),
    "First message contents verified intact"
  );
  assert(
    chatHistoryAfterRelogin.data.messages[1].message.includes("Transport truck"),
    "Second message contents verified intact"
  );

  // 10. Test: WebRTC Voice Call Signaling Flow
  console.log("\n10. Testing WebRTC Voice Call Signaling Exchange...");
  // Step A: Farmer initiates voice call by joining and sending offer
  const voicePeerJoin = await api(
    `/orders/${orderId}/signal`,
    { method: "POST", body: JSON.stringify({ type: "peer_joined", callType: "voice" }) },
    farmer.token
  );
  assert(voicePeerJoin.status === 200, "Voice call peer_joined signaling sent");

  const voiceOfferSdp = { type: "offer", sdp: "v=0\r\no=- 1234 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111" };
  const voiceOffer = await api(
    `/orders/${orderId}/signal`,
    { method: "POST", body: JSON.stringify({ type: "offer", payload: voiceOfferSdp, callType: "voice" }) },
    farmer.token
  );
  assert(voiceOffer.status === 200, "Voice call offer signal sent by Farmer");

  // Step B: Buyer polls signals and receives the voice offer
  const buyerVoiceSignals = await api(`/orders/${orderId}/signal`, { method: "GET" }, buyer.token);
  assert(buyerVoiceSignals.status === 200, "Buyer polled WebRTC signals");
  const receivedOffer = buyerVoiceSignals.data.messages?.find((m) => m.type === "offer");
  assert(Boolean(receivedOffer), "Buyer received Farmer's voice offer via signaling");
  assert(receivedOffer.payload?.type === "offer", "SDP offer payload matches");

  // Step C: Buyer responds with answer
  const voiceAnswerSdp = { type: "answer", sdp: "v=0\r\no=- 5678 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111" };
  const voiceAnswer = await api(
    `/orders/${orderId}/signal`,
    { method: "POST", body: JSON.stringify({ type: "answer", payload: voiceAnswerSdp, callType: "voice" }) },
    buyer.token
  );
  assert(voiceAnswer.status === 200, "Voice call answer signal sent by Buyer");

  // Step D: Farmer polls signals and receives answer
  const farmerVoiceSignals = await api(`/orders/${orderId}/signal`, { method: "GET" }, farmer.token);
  const receivedAnswer = farmerVoiceSignals.data.messages?.find((m) => m.type === "answer");
  assert(Boolean(receivedAnswer), "Farmer received Buyer's voice answer via signaling");

  // Step E: ICE Candidate exchange
  const iceCandidate = { candidate: "candidate:1 1 UDP 2130706431 192.168.1.100 50000 typ host", sdpMid: "0", sdpMLineIndex: 0 };
  const sendIce = await api(
    `/orders/${orderId}/signal`,
    { method: "POST", body: JSON.stringify({ type: "candidate", payload: iceCandidate, callType: "voice" }) },
    farmer.token
  );
  assert(sendIce.status === 200, "Farmer sent ICE candidate");

  const buyerIceCheck = await api(`/orders/${orderId}/signal`, { method: "GET" }, buyer.token);
  const receivedIce = buyerIceCheck.data.messages?.find((m) => m.type === "candidate");
  assert(Boolean(receivedIce), "Buyer received ICE candidate via signaling");

  // Step F: End call
  const endVoice = await api(`/orders/${orderId}/call/end`, { method: "POST" }, farmer.token);
  assert(endVoice.status === 200, "Voice call ended successfully via API");

  // 11. Test: WebRTC Video Call Signaling Flow
  console.log("\n11. Testing WebRTC Video Call Signaling Exchange...");
  const videoOfferSdp = { type: "offer", sdp: "v=0\r\no=- 9999 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96" };
  const videoOffer = await api(
    `/orders/${orderId}/signal`,
    { method: "POST", body: JSON.stringify({ type: "offer", payload: videoOfferSdp, callType: "video" }) },
    buyer.token
  );
  assert(videoOffer.status === 200, "Video call offer signal sent by Buyer");

  const farmerVideoSignals = await api(`/orders/${orderId}/signal`, { method: "GET" }, farmer.token);
  const receivedVideoOffer = farmerVideoSignals.data.messages?.find((m) => m.type === "offer");
  assert(Boolean(receivedVideoOffer), "Farmer received Buyer's video offer via signaling");
  assert(receivedVideoOffer.callType === "video", "Signal callType identified as 'video'");

  const videoAnswerSdp = { type: "answer", sdp: "v=0\r\no=- 8888 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96" };
  const videoAnswer = await api(
    `/orders/${orderId}/signal`,
    { method: "POST", body: JSON.stringify({ type: "answer", payload: videoAnswerSdp, callType: "video" }) },
    farmer.token
  );
  assert(videoAnswer.status === 200, "Video call answer signal sent by Farmer");

  const buyerVideoSignals = await api(`/orders/${orderId}/signal`, { method: "GET" }, buyer.token);
  const receivedVideoAnswer = buyerVideoSignals.data.messages?.find((m) => m.type === "answer");
  assert(Boolean(receivedVideoAnswer), "Buyer received Farmer's video answer via signaling");

  const endVideo = await api(`/orders/${orderId}/call/end`, { method: "POST" }, buyer.token);
  assert(endVideo.status === 200, "Video call ended successfully via API");

  console.log("\n══════════════════════════════════════════════════════════════");
  console.log(`  ALL ${totalTests} PHASE 3 CHECKS PASSED (${passedTests}/${totalTests})`);
  console.log("══════════════════════════════════════════════════════════════\n");
}

runPhase3Tests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
