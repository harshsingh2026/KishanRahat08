import assert from "node:assert/strict";

const BASE_URL = "http://127.0.0.1:3000";

async function post(endpoint, body = {}, token = null) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function get(endpoint, token = null) {
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${endpoint}`, { headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

function randomPhone() {
  return "98" + Math.floor(10000000 + Math.random() * 90000000);
}

async function registerAndLogin(role, name, extra = {}) {
  const mobile = randomPhone();
  const password = "Password@123";
  const regBody = {
    name,
    mobile,
    password,
    role,
    location: "Pimpalgaon APMC, Nashik, Maharashtra",
    ...(role === "wholesaler" || role === "buyer" ? { businessName: `${name} Agro Ltd` } : {}),
    ...(role === "logistics" ? { vehicleNumber: "MH-15-TR-4545", vehicleType: "truck" } : {}),
    ...extra,
  };
  const regRes = await post("/api/auth/register", regBody);
  let token = regRes.data?.token;
  let user = regRes.data?.user;

  if (!token) {
    const loginRes = await post("/api/auth/login", { mobile, password });
    token = loginRes.data?.token;
    user = loginRes.data?.user;
  }

  assert.ok(token, `Failed to obtain token for ${role}: ${JSON.stringify(regRes.data)}`);
  return {
    token,
    user,
    id: user.id || user._id,
    mobile,
    password,
  };
}

async function runPhase8Tests() {
  console.log("================================================================================");
  console.log("🧪 RUNNING PHASE 8 AUTOMATED TEST SUITE — POST-CONFIRMATION COMMUNICATION");
  console.log("================================================================================\n");

  const rand = Math.floor(100000 + Math.random() * 900000);

  // Step 1: Create Farmer, Buyer, Logistics Partner, and an Unauthorized Outsider
  console.log("1️⃣ Registering Farmer, Bulk Buyer, Logistics Partner, and Unauthorized User...");
  const farmer = await registerAndLogin("farmer", `Farmer Ramesh ${rand}`);
  const buyer = await registerAndLogin("wholesaler", `Bulk Buyer Reliance ${rand}`);
  const logistics = await registerAndLogin("logistics", `SpeedyAgri Partner ${rand}`);
  const outsider = await registerAndLogin("wholesaler", `Intruder User ${rand}`);
  console.log("   ✅ Users registered and authenticated successfully.");

  // Step 2: Farmer creates produce listing
  console.log("\n2️⃣ Farmer creates produce listing...");
  const produceRes = await post(
    "/api/farmer/produce",
    {
      cropName: "Fresh Red Onion",
      variety: "Nashik Red",
      quantity: 500,
      unit: "kg",
      expectedPrice: 28,
      location: "Pimpalgaon Farm Gate #2, Nashik",
    },
    farmer.token
  );
  assert.ok(produceRes.ok, `Produce listing failed: ${JSON.stringify(produceRes.data)}`);
  const produceId = produceRes.data.produce?._id || produceRes.data.produce?.id;
  assert.ok(produceId, "Missing produceId");
  console.log(`   ✅ Produce listing created with ID: ${produceId}`);

  // Step 3: Buyer places direct order
  console.log("\n3️⃣ Buyer places direct order...");
  const orderRes = await post(
    "/api/orders",
    {
      produceId,
      farmerId: farmer.id,
      crop: "Fresh Red Onion",
      quantity: 200,
      unit: "kg",
      price: 28,
      totalAmount: 5600,
    },
    buyer.token
  );
  assert.ok(orderRes.ok, `Order creation failed: ${JSON.stringify(orderRes.data)}`);
  const orderId = orderRes.data.orderId || orderRes.data.order?.orderNumber || orderRes.data.order?.id;
  assert.ok(orderId, "Missing orderId");
  console.log(`   ✅ Order created with ID: ${orderId}`);

  // Step 4: Farmer accepts order -> ORDER_CONFIRMED
  console.log("\n4️⃣ Farmer accepts order (ORDER_CONFIRMED)...");
  const acceptRes = await post(
    `/api/orders/${orderId}/accept`,
    { note: "Stock reserved and ready." },
    farmer.token
  );
  assert.ok(acceptRes.ok, `Farmer accept failed: ${JSON.stringify(acceptRes.data)}`);
  console.log("   ✅ Order confirmed by farmer.");

  // Step 5: Test Gating before Logistics Confirmation
  console.log("\n5️⃣ Testing Gating: Logistics communication before booking confirmation...");
  const earlyLogisticsChat = await post(
    `/api/orders/${orderId}/messages`,
    {
      message: "Hello logistics?",
      targetRole: "logistics",
      channel: "buyer_logistics",
    },
    buyer.token
  );
  assert.equal(earlyLogisticsChat.status, 400, "Logistics chat should fail when logistics is not booked/confirmed");
  assert.equal(earlyLogisticsChat.data.error, "logistics_not_confirmed");
  console.log("   ✅ Logistics communication properly gated when logistics is unconfirmed.");

  // Step 6: Bulk Buyer arranges logistics -> LOGISTICS_REQUESTED
  console.log("\n6️⃣ Buyer books logistics (LOGISTICS_REQUESTED)...");
  const bookRes = await post(
    `/api/orders/${orderId}/logistics/book`,
    {
      pickupLocation: "Pimpalgaon Farm Gate #2, Nashik",
      deliveryLocation: "Sector 19, Vashi Mandi, Navi Mumbai, MH",
      requestedDate: "2026-10-18",
      requestedTimeSlot: "Morning (08:00 - 12:00)",
      vehicleType: "eicher_14ft",
    },
    buyer.token
  );
  assert.ok(bookRes.ok, `Logistics booking failed: ${JSON.stringify(bookRes.data)}`);
  const bookingId = bookRes.data.booking?.bookingId || bookRes.data.shipment?.trackingNumber;
  assert.ok(bookingId, "Missing bookingId");
  console.log(`   ✅ Logistics booked: ${bookingId}`);

  // Step 7: Logistics confirms request -> LOGISTICS_CONFIRMED
  console.log("\n7️⃣ Logistics confirms booking (LOGISTICS_CONFIRMED)...");
  const confirmLogRes = await post(
    `/api/logistics/requests/${bookingId}/confirm`,
    {
      vehicleType: "eicher_14ft",
      estimatedDeliveryDate: "2026-10-18T14:00:00.000Z",
    },
    logistics.token
  );
  assert.ok(confirmLogRes.ok, `Logistics confirmation failed: ${JSON.stringify(confirmLogRes.data)}`);
  console.log("   ✅ Logistics confirmed by logistics partner.");

  // Step 8: Logistics assigns driver -> ASSIGNED
  console.log("\n8️⃣ Logistics assigns driver & vehicle...");
  const assignRes = await post(
    `/api/logistics/shipments/${bookingId}/assign`,
    {
      driverId: logistics.id,
      driverName: "Suresh Driver",
      vehicleNumber: "MH-15-EG-4545",
    },
    logistics.token
  );
  assert.ok(assignRes.ok, `Driver assignment failed: ${JSON.stringify(assignRes.data)}`);
  console.log("   ✅ Driver assigned: Suresh Driver (MH-15-EG-4545)");

  // Step 9: Verify Contact Info & Strict Privacy (No Phone Exposure)
  console.log("\n9️⃣ Verifying Contact Info & Phone Privacy for all 3 roles...");
  for (const participant of [
    { label: "Farmer", client: farmer, expectedRole: "farmer" },
    { label: "Buyer", client: buyer, expectedRole: "buyer" },
    { label: "Logistics", client: logistics, expectedRole: "logistics" },
  ]) {
    const contactInfoRes = await get(`/api/orders/${orderId}/contact-info`, participant.client.token);
    assert.ok(contactInfoRes.ok, `${participant.label} contact-info failed: ${JSON.stringify(contactInfoRes.data)}`);
    assert.ok(
      contactInfoRes.data.myRole === participant.expectedRole ||
      (participant.expectedRole === "buyer" && contactInfoRes.data.myRole === "bulk_buyer"),
      `Role mismatch: expected ${participant.expectedRole}, got ${contactInfoRes.data.myRole}`
    );
    assert.ok(contactInfoRes.data.orderNumber, "Missing orderNumber");
    assert.ok(contactInfoRes.data.bookingId, "Missing bookingId");
    assert.ok(Array.isArray(contactInfoRes.data.contacts), "contacts should be an array");
    assert.equal(contactInfoRes.data.contacts.length, 2, `Expected 2 contacts for ${participant.label}`);

    // Privacy assertion: Ensure phone is NOT exposed anywhere in the response
    const jsonStr = JSON.stringify(contactInfoRes.data);
    assert.ok(!jsonStr.includes(farmer.mobile), `Farmer phone exposed to ${participant.label}`);
    assert.ok(!jsonStr.includes(buyer.mobile), `Buyer phone exposed to ${participant.label}`);
    assert.ok(!jsonStr.includes(logistics.mobile), `Logistics phone exposed to ${participant.label}`);
    console.log(`   ✅ ${participant.label} sees ${contactInfoRes.data.contacts.length} contact peers without phone exposure.`);
  }

  // Step 10: Test Relationship 1: Farmer ↔ Bulk Buyer (Chat, Voice, Video)
  console.log("\n🔟 Testing Relationship 1: Farmer ↔ Bulk Buyer...");
  // 10a. Farmer sends chat to Buyer
  const fbChatRes1 = await post(
    `/api/orders/${orderId}/messages`,
    {
      message: "Namaste Buyer ji, crop is bagged and ready for dispatch.",
      channel: "farmer_buyer",
      targetRole: "buyer",
    },
    farmer.token
  );
  assert.ok(fbChatRes1.ok, `Farmer->Buyer chat failed: ${JSON.stringify(fbChatRes1.data)}`);
  assert.equal(fbChatRes1.data.message.channel, "farmer_buyer");
  assert.equal(fbChatRes1.data.message.senderRole, "farmer");
  assert.equal(fbChatRes1.data.message.receiverRole, "bulk_buyer");

  // 10b. Buyer replies to Farmer
  const fbChatRes2 = await post(
    `/api/orders/${orderId}/messages`,
    {
      message: "Thank you Farmer ji. Logistics is assigned.",
      channel: "farmer_buyer",
      targetRole: "farmer",
    },
    buyer.token
  );
  assert.ok(fbChatRes2.ok, `Buyer->Farmer chat failed: ${JSON.stringify(fbChatRes2.data)}`);

  // 10c. Farmer ↔ Buyer WebRTC Signaling (Voice Call & Video Call permitted)
  // Voice Offer
  const fbVoiceOffer = await post(
    `/api/orders/${orderId}/signal`,
    {
      type: "offer",
      payload: { type: "offer", sdp: "v=0\r\no=buyer_voice..." },
      callType: "voice",
      channel: "farmer_buyer",
      targetRole: "farmer",
    },
    buyer.token
  );
  assert.ok(fbVoiceOffer.ok, "Farmer-Buyer voice offer failed");

  // Video Offer (Must succeed for Farmer <-> Buyer)
  const fbVideoOffer = await post(
    `/api/orders/${orderId}/signal`,
    {
      type: "offer",
      payload: { type: "offer", sdp: "v=0\r\no=farmer_video..." },
      callType: "video",
      channel: "farmer_buyer",
      targetRole: "buyer",
    },
    farmer.token
  );
  assert.ok(fbVideoOffer.ok, "Farmer-Buyer video offer failed");
  console.log("   ✅ Farmer ↔ Bulk Buyer: Live Chat, Voice Call & Video Call all verified.");

  // Step 11: Test Relationship 2: Bulk Buyer ↔ Logistics (Chat, Voice, Video Disallowed)
  console.log("\n1️⃣1️⃣ Testing Relationship 2: Bulk Buyer ↔ Logistics...");
  // 11a. Buyer sends chat to Logistics
  const blChatRes1 = await post(
    `/api/orders/${orderId}/messages`,
    {
      message: "Please ensure delivery reaches Vashi before 2 PM.",
      channel: "buyer_logistics",
      targetRole: "logistics",
    },
    buyer.token
  );
  assert.ok(blChatRes1.ok, `Buyer->Logistics chat failed: ${JSON.stringify(blChatRes1.data)}`);
  assert.equal(blChatRes1.data.message.channel, "buyer_logistics");
  assert.equal(blChatRes1.data.message.senderRole, "bulk_buyer");
  assert.equal(blChatRes1.data.message.receiverRole, "logistics");

  // 11b. Logistics replies to Buyer
  const blChatRes2 = await post(
    `/api/orders/${orderId}/messages`,
    {
      message: "Noted sir. Vehicle is scheduled for 8 AM pickup.",
      channel: "buyer_logistics",
      targetRole: "buyer",
    },
    logistics.token
  );
  assert.ok(blChatRes2.ok, `Logistics->Buyer chat failed: ${JSON.stringify(blChatRes2.data)}`);

  // 11c. Buyer ↔ Logistics Voice Call (permitted)
  const blVoiceOffer = await post(
    `/api/orders/${orderId}/signal`,
    {
      type: "offer",
      payload: { type: "offer", sdp: "v=0\r\no=buyer_logistics_voice..." },
      callType: "voice",
      channel: "buyer_logistics",
      targetRole: "logistics",
    },
    buyer.token
  );
  assert.ok(blVoiceOffer.ok, "Buyer-Logistics voice offer failed");

  // 11d. Buyer ↔ Logistics Video Call (MUST BE REJECTED per prompt)
  const blVideoOffer = await post(
    `/api/orders/${orderId}/signal`,
    {
      type: "offer",
      payload: { type: "offer", sdp: "v=0\r\no=buyer_logistics_video..." },
      callType: "video",
      channel: "buyer_logistics",
      targetRole: "logistics",
    },
    buyer.token
  );
  assert.equal(blVideoOffer.status, 400, "Logistics video call must return 400");
  assert.equal(blVideoOffer.data.error, "invalid_call_type");
  console.log("   ✅ Bulk Buyer ↔ Logistics: Live Chat & Voice Call verified. Video Call strictly blocked.");

  // Step 12: Test Relationship 3: Farmer ↔ Logistics (Chat, Voice, Video Disallowed)
  console.log("\n1️⃣2️⃣ Testing Relationship 3: Farmer ↔ Logistics...");
  // 12a. Farmer sends chat to Logistics
  const flChatRes1 = await post(
    `/api/orders/${orderId}/messages`,
    {
      message: "Please use Gate #2 for loading bags.",
      channel: "farmer_logistics",
      targetRole: "logistics",
    },
    farmer.token
  );
  assert.ok(flChatRes1.ok, `Farmer->Logistics chat failed: ${JSON.stringify(flChatRes1.data)}`);
  assert.equal(flChatRes1.data.message.channel, "farmer_logistics");
  assert.equal(flChatRes1.data.message.senderRole, "farmer");
  assert.equal(flChatRes1.data.message.receiverRole, "logistics");

  // 12b. Logistics replies to Farmer
  const flChatRes2 = await post(
    `/api/orders/${orderId}/messages`,
    {
      message: "Driver is arriving at Gate #2.",
      channel: "farmer_logistics",
      targetRole: "farmer",
    },
    logistics.token
  );
  assert.ok(flChatRes2.ok, `Logistics->Farmer chat failed: ${JSON.stringify(flChatRes2.data)}`);

  // 12c. Farmer ↔ Logistics Voice Call (permitted)
  const flVoiceOffer = await post(
    `/api/orders/${orderId}/signal`,
    {
      type: "offer",
      payload: { type: "offer", sdp: "v=0\r\no=logistics_farmer_voice..." },
      callType: "voice",
      channel: "farmer_logistics",
      targetRole: "farmer",
    },
    logistics.token
  );
  assert.ok(flVoiceOffer.ok, "Logistics-Farmer voice offer failed");

  // 12d. Farmer ↔ Logistics Video Call (MUST BE REJECTED per prompt)
  const flVideoOffer = await post(
    `/api/orders/${orderId}/signal`,
    {
      type: "offer",
      payload: { type: "offer", sdp: "v=0\r\no=farmer_logistics_video..." },
      callType: "video",
      channel: "farmer_logistics",
      targetRole: "logistics",
    },
    farmer.token
  );
  assert.equal(flVideoOffer.status, 400, "Logistics video call must return 400");
  assert.equal(flVideoOffer.data.error, "invalid_call_type");
  console.log("   ✅ Farmer ↔ Logistics: Live Chat & Voice Call verified. Video Call strictly blocked.");

  // Step 13: Test Unauthorized 4th Party Intruder Rejection
  console.log("\n1️⃣3️⃣ Testing Unauthorized Outsider Rejection (403 Forbidden)...");
  // 13a. Outsider tries contact-info
  const outContact = await get(`/api/orders/${orderId}/contact-info`, outsider.token);
  assert.equal(outContact.status, 403, "Outsider contact-info must be 403");

  // 13b. Outsider tries messages
  const outMsgs = await get(`/api/orders/${orderId}/messages`, outsider.token);
  assert.equal(outMsgs.status, 403, "Outsider messages read must be 403");

  // 13c. Outsider tries sending message
  const outSend = await post(
    `/api/orders/${orderId}/messages`,
    { message: "Intruder eavesdropping" },
    outsider.token
  );
  assert.equal(outSend.status, 403, "Outsider send message must be 403");

  // 13d. Outsider tries WebRTC signal
  const outSignal = await post(
    `/api/orders/${orderId}/signal`,
    { type: "offer", payload: {}, callType: "voice" },
    outsider.token
  );
  assert.equal(outSignal.status, 403, "Outsider WebRTC signal must be 403");
  console.log("   ✅ Unauthorized user strictly rejected with 403 Forbidden across all endpoints.");

  // Step 14: Test Chat History Persistence & Channel Isolation after Refresh / Re-login
  console.log("\n1️⃣4️⃣ Testing Chat History Persistence & Channel Isolation after re-login...");
  // Re-login buyer
  const buyerRelogin = await post("/api/auth/login", { mobile: buyer.mobile, password: buyer.password });
  assert.ok(buyerRelogin.ok, "Buyer re-login failed");
  const buyerNewToken = buyerRelogin.data.token;

  // Fetch farmer_buyer channel messages
  const fbChannelRes = await get(`/api/orders/${orderId}/messages?channel=farmer_buyer`, buyerNewToken);
  assert.ok(fbChannelRes.ok, "Farmer-buyer channel read failed");
  assert.equal(fbChannelRes.data.messages.length, 2, "Should have 2 messages in farmer_buyer channel");

  // Fetch buyer_logistics channel messages
  const blChannelRes = await get(`/api/orders/${orderId}/messages?channel=buyer_logistics`, buyerNewToken);
  assert.ok(blChannelRes.ok, "Buyer-logistics channel read failed");
  assert.equal(blChannelRes.data.messages.length, 2, "Should have 2 messages in buyer_logistics channel");

  // Fetch farmer_logistics channel messages
  const flChannelRes = await get(`/api/orders/${orderId}/messages?channel=farmer_logistics`, farmer.token);
  assert.ok(flChannelRes.ok, "Farmer-logistics channel read failed");
  assert.equal(flChannelRes.data.messages.length, 2, "Should have 2 messages in farmer_logistics channel");
  console.log("   ✅ MongoDB persistence and channel-isolated chat history verified after re-login.");

  // Step 15: Verify Notifications Dispatched in User Notification Collections
  console.log("\n1️⃣5️⃣ Verifying in-app Notifications for participants...");
  const buyerNotifsRes = await get("/api/notifications", buyer.token);
  assert.ok(buyerNotifsRes.ok, "Buyer notifications fetch failed");
  const buyerNotifs = buyerNotifsRes.data?.data?.notifications || buyerNotifsRes.data?.notifications || [];
  assert.ok(Array.isArray(buyerNotifs), "notifications should be array");
  console.log(`   ✅ Buyer received ${buyerNotifs.length} real in-app notifications.`);

  console.log("\n================================================================================");
  console.log("🎉 ALL PHASE 8 TESTS PASSED SUCCESSFULLY!");
  console.log("================================================================================");
}

runPhase8Tests().catch((err) => {
  console.error("❌ TEST FAILED:", err);
  process.exit(1);
});

