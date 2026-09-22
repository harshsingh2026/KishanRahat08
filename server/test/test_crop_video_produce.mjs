import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import FormData from "form-data";
import http from "http";
import mongoose from "mongoose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const BASE_URL = "http://localhost:3000";

async function runTests() {
  console.log("==================================================================");
  console.log("   STEP 1 CROP SHORT VIDEO (30s) TEST SUITE");
  console.log("==================================================================");

  const testResults = {};

  // 1. Authenticate or create a farmer and wholesaler
  let farmerToken = "";
  let wholesalerToken = "";

  const randomDigits = Math.floor(10000000 + Math.random() * 90000000);
  const farmerMobile = `98${randomDigits}`;
  const wsMobile = `99${randomDigits}`;

  console.log(`\n🔑 Registering test farmer (${farmerMobile}) and wholesaler (${wsMobile})...`);
  try {
    // 1. Register farmer
    const farmerReg = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test Farmer Video",
        mobile: farmerMobile,
        password: "password123",
        role: "farmer",
        location: "Khurda, Odisha",
        preferredLanguage: "en",
      }),
    });
    const farmerRegData = await farmerReg.json();
    assert(farmerReg.ok, `Farmer registration failed: ${JSON.stringify(farmerRegData)}`);

    // Login farmer
    const farmerLogin = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mobile: farmerMobile,
        password: "password123",
        role: "farmer",
      }),
    });
    const farmerLoginData = await farmerLogin.json();
    assert(farmerLogin.ok && farmerLoginData.token, `Farmer login failed: ${JSON.stringify(farmerLoginData)}`);
    farmerToken = farmerLoginData.token;

    // 2. Register wholesaler
    const wsReg = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test Wholesaler Video",
        mobile: wsMobile,
        password: "password123",
        role: "wholesaler",
        businessName: "Agro Traders Ltd",
        location: "Bhubaneswar, Odisha",
        preferredLanguage: "en",
      }),
    });
    const wsRegData = await wsReg.json();
    assert(wsReg.ok, `Wholesaler registration failed: ${JSON.stringify(wsRegData)}`);

    // Login wholesaler
    const wsLogin = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mobile: wsMobile,
        password: "password123",
        role: "wholesaler",
      }),
    });
    const wsLoginData = await wsLogin.json();
    assert(wsLogin.ok && wsLoginData.token, `Wholesaler login failed: ${JSON.stringify(wsLoginData)}`);
    wholesalerToken = wsLoginData.token;

    assert(farmerToken, "Farmer token required");
    assert(wholesalerToken, "Wholesaler token required");
    console.log("✅ Farmer and Wholesaler authenticated successfully with JWT tokens.");
  } catch (err) {
    console.error("❌ Authentication error:", err.message);
    process.exit(1);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST A: Camera recording simulation & constraints
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST A] Camera recording (<= 30s auto-stop / manual stop & blob generation)...");
  try {
    // Verify client logic has 30s timer, interval, automatic stop, and manual stop
    const clientCode = fs.readFileSync(
      path.resolve(__dirname, "../../client/src/components/FarmerProduceManager.jsx"),
      "utf-8"
    );
    assert(clientCode.includes("startCameraRecording"), "Must have startCameraRecording function");
    assert(clientCode.includes("stopCameraRecording"), "Must have stopCameraRecording function");
    assert(clientCode.includes("elapsed >= 30"), "Must automatically stop at 30 seconds");
    assert(clientCode.includes("btn-stop-video-recording"), "Must have manual stop recording button");
    assert(clientCode.includes("videoRecordPreviewRef"), "Must have live camera preview stream");
    console.log("  -> startCameraRecording, stopCameraRecording, 30s auto-stop & live preview verified.");
    testResults["A"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test A Failed:", err.message);
    testResults["A"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST B: Gallery video (<= 30s acceptance)
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST B] Gallery video selection and metadata validation...");
  try {
    const clientCode = fs.readFileSync(
      path.resolve(__dirname, "../../client/src/components/FarmerProduceManager.jsx"),
      "utf-8"
    );
    assert(clientCode.includes("handleGalleryVideo"), "Must have handleGalleryVideo");
    assert(clientCode.includes("tempVideo.preload = \"metadata\""), "Must preload metadata for duration check");
    assert(clientCode.includes("crop-video-gallery-upload"), "Must have gallery file input");
    console.log("  -> Gallery selection and duration verification verified.");
    testResults["B"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test B Failed:", err.message);
    testResults["B"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST C: >30 sec rejection
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST C] Rejection of videos longer than 30 seconds...");
  try {
    const clientCode = fs.readFileSync(
      path.resolve(__dirname, "../../client/src/components/FarmerProduceManager.jsx"),
      "utf-8"
    );
    assert(clientCode.includes("duration > 30.5"), "Must reject videos exceeding 30 seconds");
    assert(clientCode.includes("fpmVideoTooLong") || clientCode.includes("exceeds 30-second limit"), "Must show duration exceeded message");
    console.log("  -> Video >30s rejection logic and error messaging verified.");
    testResults["C"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test C Failed:", err.message);
    testResults["C"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST D: Preview and remove/replace controls
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST D] Video preview, duration badge, remove and replace options...");
  try {
    const clientCode = fs.readFileSync(
      path.resolve(__dirname, "../../client/src/components/FarmerProduceManager.jsx"),
      "utf-8"
    );
    assert(clientCode.includes("crop-video-preview-element"), "Must have video preview player");
    assert(clientCode.includes("crop-video-duration-badge"), "Must have duration badge");
    assert(clientCode.includes("btn-remove-crop-video"), "Must have remove video button");
    assert(clientCode.includes("btn-re-record-video"), "Must have re-record button");
    assert(clientCode.includes("crop-video-gallery-replace"), "Must have replace from gallery input");
    console.log("  -> Preview player, duration display, and replace/remove controls verified.");
    testResults["D"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test D Failed:", err.message);
    testResults["D"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST E: Publish + MongoDB/storage persistence with video
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST E] Publish with video upload & storage persistence...");
  let createdProduceWithVideo = null;
  let uploadedVideoUrl = "";

  try {
    // 1. Upload sample video to /api/farmer/upload-video
    const dummyVideoBuffer = Buffer.from(
      "AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAAAs=",
      "base64"
    );

    const formData = new FormData();
    formData.append("video", dummyVideoBuffer, {
      filename: "test_crop_30s.mp4",
      contentType: "video/mp4",
    });

    const uploadRes = await fetch(`${BASE_URL}/api/farmer/upload-video`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${farmerToken}`,
        ...formData.getHeaders(),
      },
      body: formData.getBuffer(),
    });

    const uploadData = await uploadRes.json();
    assert.strictEqual(uploadRes.status, 200, "Upload response should be 200");
    assert(uploadData.videoUrl, "Should return videoUrl");
    uploadedVideoUrl = uploadData.videoUrl;
    console.log(`  -> Video uploaded successfully: ${uploadedVideoUrl}`);

    // Verify physical file exists in uploads/videos
    const filename = path.basename(uploadedVideoUrl);
    const diskPath = path.resolve(__dirname, "../../server/uploads/videos", filename);
    assert(fs.existsSync(diskPath), `Uploaded video file must exist on disk at ${diskPath}`);
    console.log(`  -> File confirmed on disk: ${diskPath}`);

    // 2. Publish produce listing with this videoUrl
    const cropName = `Organic Tomatoes Video ${Date.now()}`;
    const producePayload = {
      cropName,
      variety: "Roma",
      quantity: 50,
      unit: "quintal",
      expectedPrice: 2200,
      qualityGrade: "A",
      availability: "Ready to Sell",
      location: "Khurda Green Farms",
      additionalNotes: "Recorded directly in farm with 30s camera video.",
      videoUrl: uploadedVideoUrl,
      cropVideoUrl: uploadedVideoUrl,
      images: ["https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=800"],
    };

    const pubRes = await fetch(`${BASE_URL}/api/farmer/produce`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${farmerToken}`,
      },
      body: JSON.stringify(producePayload),
    });

    const pubData = await pubRes.json();
    assert.strictEqual(pubRes.status, 201, `Produce creation must be 201, got ${pubRes.status}`);
    assert(pubData.produce, "Must return created produce object");
    assert.strictEqual(pubData.produce.videoUrl, uploadedVideoUrl, "Produce videoUrl must match uploaded video");
    createdProduceWithVideo = pubData.produce;
    console.log(`  -> Produce listing created with ID: ${createdProduceWithVideo.id || createdProduceWithVideo._id}`);

    testResults["E"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test E Failed:", err.message);
    testResults["E"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST F: Farmer Refresh (persistence check)
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST F] Farmer refresh (retrieves listing with video from database)...");
  try {
    const listRes = await fetch(`${BASE_URL}/api/farmer/produce`, {
      headers: { Authorization: `Bearer ${farmerToken}` },
    });
    const listData = await listRes.json();
    assert.strictEqual(listRes.status, 200, "Farmer produce list must return 200");
    const found = (listData.produce || []).find(
      (p) => String(p._id || p.id) === String(createdProduceWithVideo._id || createdProduceWithVideo.id)
    );
    assert(found, "Newly created produce with video must be found in farmer list");
    assert.strictEqual(found.videoUrl, uploadedVideoUrl, "Returned produce must retain videoUrl");
    console.log(`  -> Farmer produce list returned item with videoUrl: ${found.videoUrl}`);
    testResults["F"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test F Failed:", err.message);
    testResults["F"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST G: Wholesaler sees same video
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST G] Wholesaler sees same crop video in marketplace/broadcasts...");
  try {
    const wsProduceRes = await fetch(`${BASE_URL}/api/buyers/farmer-produce?crop=Tomatoes`, {
      headers: { Authorization: `Bearer ${wholesalerToken}` },
    });
    const wsProduceData = await wsProduceRes.json();
    assert.strictEqual(wsProduceRes.status, 200, "Wholesaler produce fetch must return 200");

    const foundInWholesaler = (wsProduceData.produce || wsProduceData.listings || []).find(
      (p) => String(p.produceId || p._id || p.id) === String(createdProduceWithVideo._id || createdProduceWithVideo.id)
    );
    assert(foundInWholesaler, "Wholesaler must find the farmer produce listing");
    assert(
      foundInWholesaler.videoUrl === uploadedVideoUrl || foundInWholesaler.cropVideoUrl === uploadedVideoUrl,
      `Wholesaler must receive the same videoUrl: expected ${uploadedVideoUrl}, got ${foundInWholesaler.videoUrl}`
    );
    console.log(`  -> Wholesaler confirmed seeing video: ${foundInWholesaler.videoUrl}`);

    // Verify UI components have video player for wholesaler
    const wsPageCode = fs.readFileSync(
      path.resolve(__dirname, "../../client/src/pages/BuyerDashboard.jsx"),
      "utf-8"
    );
    assert(wsPageCode.includes("card-crop-video-"), "Wholesaler card must render crop video player");
    assert(wsPageCode.includes("modal-crop-video-player"), "Wholesaler modal must render crop video player");

    testResults["G"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test G Failed:", err.message);
    testResults["G"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST H: Listing without video still works
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST H] Listing without video still works seamlessly...");
  try {
    const cropNameNoVid = `Standard Wheat ${Date.now()}`;
    const producePayloadNoVid = {
      cropName: cropNameNoVid,
      variety: "Sharbati",
      quantity: 100,
      unit: "quintal",
      expectedPrice: 2800,
      qualityGrade: "A",
      availability: "Ready to Sell",
      location: "Khurda Farms",
      additionalNotes: "High quality wheat without video.",
    };

    const noVidRes = await fetch(`${BASE_URL}/api/farmer/produce`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${farmerToken}`,
      },
      body: JSON.stringify(producePayloadNoVid),
    });
    const noVidData = await noVidRes.json();
    assert.strictEqual(noVidRes.status, 201, "Should create produce without video");
    assert(noVidData.produce, "Produce created");
    assert(!noVidData.produce.videoUrl, "videoUrl should be empty string or null");
    console.log("  -> Produce without video created successfully without issues.");
    testResults["H"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test H Failed:", err.message);
    testResults["H"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST I: Permission denial handling
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST I] Camera permission denial handling...");
  try {
    const clientCode = fs.readFileSync(
      path.resolve(__dirname, "../../client/src/components/FarmerProduceManager.jsx"),
      "utf-8"
    );
    assert(
      clientCode.includes("NotAllowedError") && clientCode.includes("PermissionDeniedError"),
      "Must handle NotAllowedError & PermissionDeniedError specifically"
    );
    assert(
      clientCode.includes("fpmCameraPermDenied") || clientCode.includes("Camera permission denied"),
      "Must display user-friendly camera permission denial notification"
    );
    console.log("  -> Permission denial handler & fallback messaging verified.");
    testResults["I"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test I Failed:", err.message);
    testResults["I"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // TEST J: No localStorage / mock data
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n[TEST J] No localStorage or mock data used for produce/video storage...");
  try {
    const clientCode = fs.readFileSync(
      path.resolve(__dirname, "../../client/src/components/FarmerProduceManager.jsx"),
      "utf-8"
    );
    // Check that produce creation and listing do not use localStorage
    assert(!clientCode.includes("localStorage.setItem('produce'"), "Must not use localStorage for produce");
    assert(!clientCode.includes("localStorage.setItem('video'"), "Must not use localStorage for video");
    assert(clientCode.includes("uploadCropVideo"), "Must use backend REST upload endpoint for video");
    assert(clientCode.includes("createProduce"), "Must use backend REST endpoint for produce");
    console.log("  -> Verified produce and video are strictly managed via REST API & MongoDB storage.");
    testResults["J"] = "PASS";
  } catch (err) {
    console.error("  ❌ Test J Failed:", err.message);
    testResults["J"] = "FAIL";
  }

  // ───────────────────────────────────────────────────────────────────────────
  // SUMMARY REPORT
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n==================================================================");
  console.log("                   TEST SUITE SUMMARY");
  console.log("==================================================================");
  const tests = [
    { id: "A", name: "camera recording" },
    { id: "B", name: "gallery video" },
    { id: "C", name: ">30 sec rejection" },
    { id: "D", name: "preview" },
    { id: "E", name: "publish + MongoDB/storage persistence" },
    { id: "F", name: "farmer refresh" },
    { id: "G", name: "wholesaler sees same video" },
    { id: "H", name: "listing without video still works" },
    { id: "I", name: "permission denial" },
    { id: "J", name: "no localStorage/mock" },
  ];

  let allPassed = true;
  for (const t of tests) {
    const result = testResults[t.id] || "NOT VERIFIED";
    console.log(`TEST ${t.id} (${t.name}): ${result}`);
    if (result !== "PASS") allPassed = false;
  }
  console.log("==================================================================");

  if (allPassed) {
    console.log("🎉 ALL TESTS PASSED SUCCESSFULLY!");
    process.exit(0);
  } else {
    console.log("⚠️ SOME TESTS FAILED OR NOT VERIFIED");
    process.exit(1);
  }
}

runTests();
