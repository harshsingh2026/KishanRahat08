import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { connectDB, stopReconnectLoop } from "../src/config/db.js";
import { JWT_SECRET } from "../src/config/env.js";
import User from "../src/models/User.js";
import Produce from "../src/models/Produce.js";
import InspectionBooking from "../src/models/InspectionBooking.js";

function makeToken(user) {
  return jwt.sign(
    {
      sub: String(user._id || user.id),
      mobile: user.mobile,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: "1d" }
  );
}

async function request(path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  return new Promise((resolve, reject) => {
    const req = {
      method,
      url: path,
      headers,
      body: body || {},
    };

    // Use Express app directly via superagent/custom dispatch or node http server
    // Since Express app is available, let's spin up an ephemeral test server port:
    if (!global.__testServer) {
      const srv = app.listen(0, () => {
        global.__testServer = srv;
        const port = srv.address().port;
        global.__testBaseUrl = `http://127.0.0.1:${port}`;
        doFetch();
      });
    } else {
      doFetch();
    }

    async function doFetch() {
      try {
        const res = await fetch(`${global.__testBaseUrl}${path}`, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
        });
        const data = await res.json().catch(() => ({}));
        resolve({ status: res.status, ok: res.ok, data });
      } catch (err) {
        reject(err);
      }
    }
  });
}

async function run() {
  console.log("▶ Starting Live Crop Inspection WebRTC & Signaling Test Suite...");
  await connectDB();

  // Clean up any prior test records
  await User.deleteMany({ mobile: { $in: ["9999900001", "9999900002", "9999900003"] } });
  await Produce.deleteMany({ cropName: "Test WebRTC Wheat" });
  await InspectionBooking.deleteMany({ cropName: "Test WebRTC Wheat" });

  // 1. Create Farmer, Buyer, and Unauthorized User
  const farmer = await User.create({
    name: "Ramesh Farmer",
    mobile: "9999900001",
    role: "farmer",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuuNOPQRSTUVWXYZ1234567890",
    location: "Karnal, Haryana",
  });
  const buyer = await User.create({
    name: "Suresh Wholesaler",
    mobile: "9999900002",
    role: "wholesaler",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuuNOPQRSTUVWXYZ1234567890",
    location: "Delhi Mandi",
  });
  const stranger = await User.create({
    name: "Unauthorized User",
    mobile: "9999900003",
    role: "retailer",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuuNOPQRSTUVWXYZ1234567890",
  });

  const farmerToken = makeToken(farmer);
  const buyerToken = makeToken(buyer);
  const strangerToken = makeToken(stranger);

  console.log("  ✓ Test users created: Farmer, Buyer, Stranger");

  // 2. Create Produce
  const produce = await Produce.create({
    farmerId: farmer._id,
    cropName: "Test WebRTC Wheat",
    variety: "Sharbati",
    quantity: 500,
    unit: "kg",
    expectedPrice: 3200,
    qualityGrade: "A",
    location: "Karnal, Haryana",
  });

  console.log("  ✓ Produce listing created:", produce._id);

  // 3. Buyer books inspection slot
  // Determine an active slot window for testing
  const now = new Date();
  const currentHours = now.getHours();
  let slotName = "Morning (08:00 - 12:00)";
  if (currentHours >= 12 && currentHours < 16) slotName = "Afternoon (12:00 - 16:00)";
  else if (currentHours >= 16 && currentHours < 20) slotName = "Evening (16:00 - 20:00)";
  else if (currentHours >= 20 || currentHours < 8) slotName = "Night (20:00 - 24:00)";

  const bookRes = await request("/api/inspections/book", {
    method: "POST",
    token: buyerToken,
    body: {
      produceId: String(produce._id),
      bookingDate: now.toISOString(),
      startTime: slotName,
      callType: "video",
      notes: "Need to verify moisture content & grain size via video call.",
    },
  });

  assert.strictEqual(bookRes.status, 201, `Booking should succeed: ${JSON.stringify(bookRes.data)}`);
  const bookingId = bookRes.data.booking.id;
  assert.ok(bookingId, "Booking should have an ID");
  console.log("  ✓ Buyer booked inspection slot successfully:", bookingId);

  // 4. Farmer confirms booking
  const confirmRes = await request(`/api/inspections/${bookingId}/status`, {
    method: "PATCH",
    token: farmerToken,
    body: { status: "confirm" },
  });
  assert.strictEqual(confirmRes.status, 200, "Farmer confirmation should succeed");
  assert.strictEqual(confirmRes.data.booking.status, "confirmed");
  console.log("  ✓ Farmer confirmed inspection booking");

  // 5. Unauthorized user is blocked from joining
  const strangerJoinRes = await request(`/api/inspections/${bookingId}/join`, {
    method: "POST",
    token: strangerToken,
  });
  assert.strictEqual(strangerJoinRes.status, 403, "Stranger must be forbidden from joining");
  console.log("  ✓ Security check: Unauthorized user rejected with 403 Forbidden");

  // 6. Authorized Farmer joins room
  const farmerJoinRes = await request(`/api/inspections/${bookingId}/join`, {
    method: "POST",
    token: farmerToken,
  });
  assert.strictEqual(farmerJoinRes.status, 200, `Farmer join should succeed: ${JSON.stringify(farmerJoinRes.data)}`);
  assert.strictEqual(farmerJoinRes.data.booking.status, "in_progress");
  console.log("  ✓ Farmer joined room via bookingId, status transitioned to in_progress");

  // 7. Authorized Buyer joins room
  const buyerJoinRes = await request(`/api/inspections/${bookingId}/join`, {
    method: "POST",
    token: buyerToken,
  });
  assert.strictEqual(buyerJoinRes.status, 200, "Buyer join should succeed");
  console.log("  ✓ Buyer joined the SAME room via bookingId");

  // 8. Signaling exchange: Farmer sends SDP Offer
  const sdpOffer = { type: "offer", sdp: "v=0\r\no=farmer 12345 2 IN IP4 127.0.0.1\r\ns=LiveInspection\r\nt=0 0\r\n" };
  const offerSendRes = await request(`/api/inspections/${bookingId}/signal`, {
    method: "POST",
    token: farmerToken,
    body: { type: "offer", payload: sdpOffer },
  });
  assert.strictEqual(offerSendRes.status, 200, "Sending offer should succeed");

  // 9. Buyer polls and receives Farmer's SDP Offer
  const buyerPollRes1 = await request(`/api/inspections/${bookingId}/signal`, {
    method: "GET",
    token: buyerToken,
  });
  assert.strictEqual(buyerPollRes1.status, 200, "Buyer poll should succeed");
  const offerMsg = buyerPollRes1.data.messages.find((m) => m.type === "offer");
  assert.ok(offerMsg, "Buyer must receive the SDP offer");
  assert.strictEqual(offerMsg.payload.sdp, sdpOffer.sdp);
  console.log("  ✓ SDP Offer sent by Farmer and received by Buyer");

  // 10. Buyer sends SDP Answer
  const sdpAnswer = { type: "answer", sdp: "v=0\r\no=buyer 67890 2 IN IP4 127.0.0.1\r\ns=LiveInspectionAnswer\r\nt=0 0\r\n" };
  const answerSendRes = await request(`/api/inspections/${bookingId}/signal`, {
    method: "POST",
    token: buyerToken,
    body: { type: "answer", payload: sdpAnswer },
  });
  assert.strictEqual(answerSendRes.status, 200, "Sending answer should succeed");

  // 11. Farmer polls and receives Buyer's SDP Answer
  const farmerPollRes1 = await request(`/api/inspections/${bookingId}/signal`, {
    method: "GET",
    token: farmerToken,
  });
  assert.strictEqual(farmerPollRes1.status, 200, "Farmer poll should succeed");
  const answerMsg = farmerPollRes1.data.messages.find((m) => m.type === "answer");
  assert.ok(answerMsg, "Farmer must receive the SDP answer");
  assert.strictEqual(answerMsg.payload.sdp, sdpAnswer.sdp);
  console.log("  ✓ SDP Answer sent by Buyer and received by Farmer");

  // 12. Exchange ICE candidates both ways
  const farmerCandidate = { candidate: "candidate:1 1 UDP 2130706431 192.168.1.100 50000 typ host", sdpMid: "0", sdpMLineIndex: 0 };
  const buyerCandidate = { candidate: "candidate:2 1 UDP 2130706431 192.168.1.101 50002 typ host", sdpMid: "0", sdpMLineIndex: 0 };

  await request(`/api/inspections/${bookingId}/signal`, {
    method: "POST",
    token: farmerToken,
    body: { type: "candidate", payload: farmerCandidate },
  });

  await request(`/api/inspections/${bookingId}/signal`, {
    method: "POST",
    token: buyerToken,
    body: { type: "candidate", payload: buyerCandidate },
  });

  const buyerPollRes2 = await request(`/api/inspections/${bookingId}/signal`, {
    method: "GET",
    token: buyerToken,
  });
  const receivedFarmerCand = buyerPollRes2.data.messages.find((m) => m.type === "candidate");
  assert.ok(receivedFarmerCand, "Buyer must receive Farmer ICE candidate");
  assert.strictEqual(receivedFarmerCand.payload.candidate, farmerCandidate.candidate);

  const farmerPollRes2 = await request(`/api/inspections/${bookingId}/signal`, {
    method: "GET",
    token: farmerToken,
  });
  const receivedBuyerCand = farmerPollRes2.data.messages.find((m) => m.type === "candidate");
  assert.ok(receivedBuyerCand, "Farmer must receive Buyer ICE candidate");
  assert.strictEqual(receivedBuyerCand.payload.candidate, buyerCandidate.candidate);
  console.log("  ✓ ICE candidates exchanged successfully in both directions");

  // 13. End video call & verify status transitions to completed
  const endRes = await request(`/api/inspections/${bookingId}/end`, {
    method: "POST",
    token: buyerToken,
  });
  assert.strictEqual(endRes.status, 200, "End call should succeed");
  assert.strictEqual(endRes.data.booking.status, "completed");
  assert.ok(endRes.data.booking.completedAt, "completedAt must be populated");
  console.log("  ✓ Video Inspection call ended successfully, booking marked 'completed' in MongoDB");

  // 14. Audio-Only Call Inspection Test
  console.log("\n▶ Testing Audio-Only Call Booking & Signaling...");
  const audioBookRes = await request("/api/inspections/book", {
    method: "POST",
    token: buyerToken,
    body: {
      produceId: String(produce._id),
      bookingDate: now.toISOString(),
      startTime: slotName,
      callType: "audio",
      notes: "Audio-only verification of harvest schedule.",
    },
  });
  assert.strictEqual(audioBookRes.status, 201, "Audio booking should succeed");
  const audioBookingId = audioBookRes.data.booking.id;
  assert.strictEqual(audioBookRes.data.booking.callType, "audio");

  await request(`/api/inspections/${audioBookingId}/status`, {
    method: "PATCH",
    token: farmerToken,
    body: { status: "confirm" },
  });

  await request(`/api/inspections/${audioBookingId}/join`, { method: "POST", token: farmerToken });
  await request(`/api/inspections/${audioBookingId}/join`, { method: "POST", token: buyerToken });

  // Buyer signals peer_joined
  await request(`/api/inspections/${audioBookingId}/signal`, {
    method: "POST",
    token: buyerToken,
    body: { type: "peer_joined" },
  });

  const farmerPollAudio = await request(`/api/inspections/${audioBookingId}/signal`, {
    method: "GET",
    token: farmerToken,
  });
  const peerJoinedMsg = farmerPollAudio.data.messages.find((m) => m.type === "peer_joined");
  assert.ok(peerJoinedMsg, "Farmer must receive peer_joined notification");

  // Farmer sends audio-only offer
  const audioOffer = { type: "offer", sdp: "v=0\r\nm=audio 50000 RTP/AVP 111\r\n" };
  await request(`/api/inspections/${audioBookingId}/signal`, {
    method: "POST",
    token: farmerToken,
    body: { type: "offer", payload: audioOffer },
  });

  // Buyer sends audio-only answer
  const audioAnswer = { type: "answer", sdp: "v=0\r\nm=audio 50002 RTP/AVP 111\r\n" };
  await request(`/api/inspections/${audioBookingId}/signal`, {
    method: "POST",
    token: buyerToken,
    body: { type: "answer", payload: audioAnswer },
  });

  // Verification of offer/answer receipt
  const buyerAudioPoll = await request(`/api/inspections/${audioBookingId}/signal`, { method: "GET", token: buyerToken });
  assert.ok(buyerAudioPoll.data.messages.find(m => m.type === "offer"));

  const farmerAudioPoll = await request(`/api/inspections/${audioBookingId}/signal`, { method: "GET", token: farmerToken });
  assert.ok(farmerAudioPoll.data.messages.find(m => m.type === "answer"));

  await request(`/api/inspections/${audioBookingId}/end`, { method: "POST", token: farmerToken });
  console.log("  ✓ Audio-Only Live Inspection booking, joining, peer_joined & signaling verified successfully!");

  // Clean up test server & DB connection
  if (global.__testServer) {
    global.__testServer.close();
  }
  stopReconnectLoop();
  await mongoose.disconnect();
  console.log("\n🎉 ALL LIVE CROP INSPECTION WEBRTC & SIGNALING TESTS PASSED!");
}

run().catch((err) => {
  console.error("❌ Test Failed:", err);
  if (global.__testServer) global.__testServer.close();
  process.exit(1);
});
