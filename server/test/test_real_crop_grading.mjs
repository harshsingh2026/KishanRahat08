import FormData from "form-data";
import { spawnSync } from "child_process";

function genImg(script, label) {
  const result = spawnSync("py", ["-c", script], { maxBuffer: 10 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(`Failed to generate ${label} image: ${result.stderr.toString()}`);
  }
  return Buffer.from(result.stdout.toString().trim(), "base64");
}

const TOMATO = `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.circle(img, (150, 150), 90, (225, 35, 25), -1)
cv2.circle(img, (150, 65), 18, (35, 160, 45), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`;

const BANANA = `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.ellipse(img, (150, 150), (45, 110), 30, 0, 360, (245, 220, 35), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`;

async function main() {
  console.log("=== Testing AI Quality Inspection ===");

  // Demo accounts accept `password123` via the DevUserStore. When MongoDB is
  // connected, the seed script stores `demo_password_hash` for the same mobile
  // numbers, so accept both to stay robust against DB connection flapping.
  let token = "";
  for (const password of ["password123", "demo_password_hash"]) {
    const loginRes = await fetch("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mobile: "9899000001", password, role: "farmer" }),
    });
    const loginData = await loginRes.json();
    if (loginData.token) {
      token = loginData.token;
      break;
    }
  }
  if (!token) {
    console.error("Authentication failed: no demo farmer token obtained.");
    process.exit(1);
  }
  console.log("Farmer authenticated successfully.\n");

  async function testGrade(cropName, buffer, label) {
    const form = new FormData();
    form.append("cropName", cropName);
    form.append("image", buffer, { filename: "sample.jpg", contentType: "image/jpeg" });

    const res = await fetch("http://localhost:3000/api/ai/grade-quality", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...form.getHeaders(),
      },
      body: form.getBuffer(),
    });

    const data = await res.json();
    console.log(`[TEST: ${label}] Selected Crop: ${cropName}`);
    console.log(`HTTP Status: ${res.status}`);
    console.log(`Grade: ${data.grade} | Score: ${data.score} | Approved: ${data.approved} | Error: ${data.error_code || "none"}`);
    console.log(`Analysis: ${data.analysis}`);
    console.log("--------------------------------------------------");
    return { status: res.status, data };
  }

  const tomatoA = genImg(TOMATO, "Tomato");
  const bananaImg = genImg(BANANA, "Banana");

  let passed = 0;

  // Test 1: Grade A Tomato (clean synthetic tomato)
  const r1 = await testGrade("Tomato", tomatoA, "Grade A Tomato Sample");
  if (r1.status === 200 && r1.data.success && String(r1.data.grade || "").includes("Grade A")) {
    console.log("  PASS: clean tomato graded Grade A");
    passed++;
  } else {
    console.log("  FAIL: expected Grade A");
  }
  await new Promise((r) => setTimeout(r, 2500));

  // Test 2: Mismatched crop (Selected Tomato, uploaded Banana)
  const r2 = await testGrade("Tomato", bananaImg, "Mismatched Crop (Selected Tomato, Uploaded Banana)");
  if (r2.status === 200 && (r2.data.error_code === "invalid_crop_image" || r2.data.approved === false)) {
    console.log("  PASS: mismatch rejected (invalid_crop_image / approved=false)");
    passed++;
  } else {
    console.log("  FAIL: expected invalid_crop_image / approved=false");
  }
  await new Promise((r) => setTimeout(r, 2500));

  // Test 3: Non-produce photo (person) MUST be rejected
  const personScript = `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.ellipse(img, (150, 150), (60, 90), 0, 0, 360, (220, 160, 130), -1)
cv2.circle(img, (130, 120), 8, (40, 30, 20), -1)
cv2.circle(img, (170, 120), 8, (40, 30, 20), -1)
cv2.ellipse(img, (150, 180), (25, 8), 0, 0, 360, (180, 50, 50), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`;
  const personImg = genImg(personScript, "Person");
  const r3 = await testGrade("Tomato", personImg, "Non-Crop Photo (Person)");
  if (r3.status === 200 && (r3.data.error_code === "invalid_crop_image" || r3.data.approved === false)) {
    console.log("  PASS: person photo rejected");
    passed++;
  } else {
    console.log("  FAIL: expected non-produce to be rejected");
  }

  console.log(`\nRESULT: ${passed}/3 scenarios passed`);
  if (passed < 3) process.exit(1);
}

main().catch(console.error);