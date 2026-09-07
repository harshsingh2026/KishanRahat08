import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../src/config/env.js";
import { createDevUser } from "../src/models/DevUserStore.js";
import { spawnSync } from "child_process";

// 1. Register or login a test user via the API to get a valid JWT
const API_BASE = "http://127.0.0.1:3000";
const mobile = "9876543210";
const password = "password123";

let token = "";
try {
  const regRes = await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: "farmer",
      name: "Inspector Tester",
      mobile,
      password,
      location: "Pune APMC",
      preferredLanguage: "en",
    }),
  });
  const regData = await regRes.json();
  token = regData.token;
} catch (e) {}

if (!token) {
  const loginRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile, password }),
  });
  const loginData = await loginRes.json();
  token = loginData.token;
}

if (!token) {
  console.error("Could not obtain auth token from server.");
  process.exit(1);
}

console.log("Successfully authenticated with server API.");

// 2. Generate the simulated test image buffers using Python script
const pyGen = spawnSync("py", ["-c", `
import sys, os
sys.path.insert(0, ${JSON.stringify(import.meta.dirname)})
from test_grading_sim import make_test_tomato, make_test_potato, make_test_onion, make_test_mango, make_test_damaged, make_test_blurry
import base64

samples = {
    "Good Tomato": (make_test_tomato(), "Tomato"),
    "Good Potato": (make_test_potato(), "Potato"),
    "Good Onion": (make_test_onion(), "Onion"),
    "Good Mango": (make_test_mango(), "Mango"),
    "Damaged Produce": (make_test_damaged(), "Tomato"),
    "Blurry Image": (make_test_blurry(), "Tomato")
}

import json
out = {k: [base64.b64encode(v[0]).decode('ascii'), v[1]] for k, v in samples.items()}
print(json.dumps(out))
`], { maxBuffer: 20 * 1024 * 1024 });

if (pyGen.error || pyGen.status !== 0) {
  console.error("Failed to generate test images:", pyGen.stderr?.toString());
  process.exit(1);
}

const sampleData = JSON.parse(pyGen.stdout.toString().trim());

// 3. Test each sample against the live API endpoint http://localhost:3000/api/ai/grade-quality
const API_URL = "http://localhost:3000/api/ai/grade-quality";

async function runTests() {
  console.log("\n========================================================");
  console.log("  AI QUALITY GRADING VERIFICATION SUITE");
  console.log("========================================================\n");

  const results = [];

  for (const [name, [b64, crop]] of Object.entries(sampleData)) {
    const buffer = Buffer.from(b64, "base64");
    const formData = new FormData();
    formData.append("cropName", crop);
    const blob = new Blob([buffer], { type: "image/jpeg" });
    formData.append("image", blob, `${crop.toLowerCase()}.jpg`);

    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await res.json();
      console.log(`[TEST] ${name} (${crop}):`);
      console.log(`       Status:     ${res.status}`);
      console.log(`       Grade:      ${data.grade}`);
      console.log(`       Score:      ${data.score}/100`);
      console.log(`       Approved:   ${data.approved}`);
      console.log(`       Defects:    ${data.defects}`);
      console.log(`       Freshness:  ${data.freshness}`);
      console.log(`       Analysis:   ${data.analysis}`);
      console.log("--------------------------------------------------------");

      let passed = false;
      if (name.startsWith("Good")) {
        passed = (data.grade === "Grade A" || data.grade === "Grade B") && data.approved === true;
      } else if (name.startsWith("Damaged")) {
        passed = (data.grade === "Rejected" || data.grade === "Grade C") && (data.grade === "Rejected" ? data.approved === false : true);
      } else if (name.startsWith("Blurry")) {
        passed = data.grade === "Unable to assess reliably" && data.approved === false;
      }

      results.push({ name, grade: data.grade, score: data.score, passed });
    } catch (err) {
      console.error(`Error testing ${name}:`, err.message);
      results.push({ name, passed: false, error: err.message });
    }

    // Wait 3.2 seconds between tests to respect the RATE_LIMIT_COOLDOWN_MS
    await new Promise((resolve) => setTimeout(resolve, 3200));
  }

  console.log("\n========================================================");
  console.log("  FINAL RESULTS SUMMARY:");
  console.log("========================================================");
  let allPassed = true;
  for (const r of results) {
    const mark = r.passed ? "PASS" : "FAIL";
    if (!r.passed) allPassed = false;
    console.log(`  - ${r.name.padEnd(20)}: ${r.grade?.padEnd(28)} [${mark}]`);
  }
  console.log("========================================================");
  console.log(`OVERALL STATUS: ${allPassed ? "PASS" : "FAIL"}\n`);

  if (!allPassed) process.exit(1);
}

runTests();
