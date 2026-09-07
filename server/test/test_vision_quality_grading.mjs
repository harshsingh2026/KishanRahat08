import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import cv2 from "node:child_process";
import mongoose from "mongoose";
import app from "../src/app.js";
import User from "../src/models/User.js";

const request = supertest(app);

// Avoid real Atlas connections: pin mongoose to a fabricated "ready" state and
// stub the User model so the auth middleware resolves users from the in-memory
// DevUserStore (mirrors agent_dispatch.test.js). Without this, every request
// tries MongoDB Atlas (unreachable here), fails after 8s, and arms an endless
// 5-30s reconnect timer that keeps the test process alive.
before(() => {
  Object.defineProperty(mongoose.connection, "readyState", {
    configurable: true,
    value: 1,
  });
  User.findById = async () => null;
});

after(() => {
  delete mongoose.connection.readyState;
});

// The real grade-quality route enforces a 500ms per-user cooldown; pace the
// requests so the suite tests the engine, not the rate limiter.
const sleep = (ms = 550) => new Promise((resolve) => setTimeout(resolve, ms));

// Helper to generate synthetic test crop images in memory using python/cv2
function generateTestImageBuffer(script) {
  const result = cv2.spawnSync("py", ["-c", script], {
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`Failed to generate test image: ${result.stderr.toString()}`);
  }
  return Buffer.from(result.stdout.toString().trim(), "base64");
}

const CROPS = [
  "Tomato", "Wheat", "Rice/Paddy", "Onion", "Potato",
  "Sugarcane", "Cotton", "Soybean", "Gram/Chana", "Maize",
  "Mango", "Banana", "Garlic", "Ginger", "Turmeric", "Chilli", "Mustard"
];

// Python scripts to generate authentic botanical images for each crop
const CROP_GENERATORS = {
  "Tomato": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.circle(img, (150, 150), 90, (225, 35, 25), -1) # rich red
cv2.circle(img, (150, 65), 18, (35, 160, 45), -1)  # green stem calyx
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Wheat": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
np.random.seed(10)
for _ in range(350):
    x = int(np.random.normal(150, 40))
    y = int(np.random.normal(150, 40))
    if 40 < x < 260 and 40 < y < 260:
        angle = np.random.randint(0, 180)
        cv2.ellipse(img, (x, y), (6, 12), angle, 0, 360, (215, 175, 95), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Rice/Paddy": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
np.random.seed(20)
for _ in range(350):
    x = int(np.random.normal(150, 40))
    y = int(np.random.normal(150, 40))
    if 40 < x < 260 and 40 < y < 260:
        angle = np.random.randint(0, 180)
        cv2.ellipse(img, (x, y), (5, 11), angle, 0, 360, (220, 190, 110), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Onion": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.circle(img, (150, 150), 85, (165, 45, 95), -1) # purplish red onion skin
cv2.circle(img, (150, 68), 12, (180, 140, 70), -1) # dry papery top
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Potato": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.ellipse(img, (150, 150), (95, 75), 15, 0, 360, (175, 135, 85), -1) # earthy tan
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Sugarcane": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
# Stalk cylinders
cv2.rectangle(img, (120, 30), (180, 270), (75, 160, 55), -1) # green fibrous stalk
cv2.line(img, (120, 110), (180, 110), (120, 140, 60), 4)    # node
cv2.line(img, (120, 190), (180, 190), (120, 140, 60), 4)    # node
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Cotton": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
# White fluffy bolls with brown calyx
cv2.circle(img, (130, 140), 40, (250, 250, 248), -1)
cv2.circle(img, (170, 140), 40, (250, 250, 248), -1)
cv2.circle(img, (150, 175), 40, (250, 250, 248), -1)
cv2.ellipse(img, (150, 215), (25, 12), 0, 0, 360, (110, 75, 35), -1) # calyx
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Soybean": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
np.random.seed(30)
for _ in range(250):
    x = int(np.random.normal(150, 45))
    y = int(np.random.normal(150, 45))
    if 40 < x < 260 and 40 < y < 260:
        cv2.circle(img, (x, y), 13, (225, 205, 145), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Gram/Chana": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
np.random.seed(40)
for _ in range(250):
    x = int(np.random.normal(150, 45))
    y = int(np.random.normal(150, 45))
    if 40 < x < 260 and 40 < y < 260:
        cv2.circle(img, (x, y), 12, (155, 105, 55), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Maize": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.ellipse(img, (150, 150), (60, 105), 0, 0, 360, (245, 200, 30), -1) # yellow corn cob
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Mango": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.ellipse(img, (150, 150), (65, 95), 25, 0, 360, (240, 170, 30), -1) # rich golden mango
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Banana": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.ellipse(img, (150, 150), (45, 110), 30, 0, 360, (245, 220, 35), -1) # bright yellow banana
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Garlic": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
# Papery white bulb
cv2.circle(img, (150, 150), 75, (235, 230, 220), -1)
cv2.circle(img, (150, 78), 10, (190, 180, 160), -1) # stem
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Ginger": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
# Knobby tan rhizome
cv2.ellipse(img, (140, 150), (45, 80), 20, 0, 360, (180, 140, 90), -1)
cv2.circle(img, (185, 125), 28, (175, 135, 85), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Turmeric": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
# Vibrant deep golden orange rhizome
cv2.ellipse(img, (150, 150), (45, 85), 25, 0, 360, (235, 140, 20), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Chilli": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
# Slender emerald green chilli
cv2.ellipse(img, (150, 150), (25, 95), 15, 0, 360, (40, 165, 45), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`,
  "Mustard": `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
np.random.seed(50)
for _ in range(350):
    x = int(np.random.normal(150, 45))
    y = int(np.random.normal(150, 45))
    if 40 < x < 260 and 40 < y < 260:
        cv2.circle(img, (x, y), 6, (85, 45, 25), -1)
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`
};

import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../src/config/env.js";
import { createDevUser } from "../src/models/DevUserStore.js";

test("Vision AI Quality Inspection - Comprehensive Verification", async () => {
  // Create in-memory test user and sign valid JWT token
  const devUser = createDevUser({
    name: "Ramesh Farmer",
    mobile: "9899000999",
    primaryRole: "farmer",
    roles: ["farmer"],
  });
  const token = jwt.sign(
    { sub: devUser.id, role: "farmer", roles: ["farmer"] },
    JWT_SECRET,
    { expiresIn: "1h" }
  );
  assert.ok(token, "JWT token must be generated");

  console.log("------------------------------------------------------------");
  console.log("TEST 1: Good image of EACH of the 17 listed crops in the app");
  console.log("------------------------------------------------------------");
  for (const crop of CROPS) {
    const pyScript = CROP_GENERATORS[crop];
    assert.ok(pyScript, `Generator must exist for crop ${crop}`);
    const imgBuffer = generateTestImageBuffer(pyScript);

    const res = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${token}`)
      .field("cropName", crop)
      .attach("image", imgBuffer, "test_crop.jpg");

    assert.equal(res.status, 200, `Grading endpoint must return 200 for ${crop}`);
    assert.equal(res.body.success, true);
    assert.equal(res.body.crop, crop);
    assert.ok(["Grade A", "Grade B"].includes(res.body.grade), `Clean ${crop} must receive Grade A or B (got: ${res.body.grade})`);
    assert.ok(res.body.score >= 70, `${crop} score must be >= 70 (got: ${res.body.score})`);
    assert.ok(res.body.analysis, "Analysis must be populated");
    console.log(`  ✓ ${crop}: Grade = ${res.body.grade}, Score = ${res.body.score}`);
    await sleep();
  }

  console.log("------------------------------------------------------------");
  console.log("TEST 2: Damaged crop detection (Cuts, Bruises, Rot, Mold)");
  console.log("------------------------------------------------------------");
  // Severe rot/mold tomato image
  const damagedTomatoScript = `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.circle(img, (150, 150), 90, (220, 30, 25), -1) # red body
cv2.circle(img, (150, 150), 55, (25, 20, 15), -1)  # dark necrotic rot
cv2.circle(img, (130, 160), 30, (150, 150, 150), -1) # fungal mold patch
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`;
  const damagedBuf = generateTestImageBuffer(damagedTomatoScript);
  const damagedRes = await request
    .post("/api/ai/grade-quality")
    .set("Authorization", `Bearer ${token}`)
    .field("cropName", "Tomato")
    .attach("image", damagedBuf, "damaged_tomato.jpg");

  assert.equal(damagedRes.status, 200);
  assert.equal(damagedRes.body.success, true);
  assert.equal(damagedRes.body.grade, "Rejected", "Rot/mold tomato must be Rejected");
  assert.ok(damagedRes.body.score < 50, "Rejected score must be < 50");
  assert.ok(damagedRes.body.defects.toLowerCase().includes("rot") || damagedRes.body.defects.toLowerCase().includes("mold"), "Defects must mention rot or mold");
  console.log(`  ✓ Damaged Tomato: Grade = ${damagedRes.body.grade}, Score = ${damagedRes.body.score}, Defects = ${damagedRes.body.defects}`);
  await sleep();

  console.log("------------------------------------------------------------");
  console.log("TEST 3: Different-quality crop images (Grade A vs Grade B/C)");
  console.log("------------------------------------------------------------");
  // Slight cosmetic blemish (Grade B/C)
  const minorBlemishScript = `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.circle(img, (150, 150), 90, (220, 30, 25), -1) # red body
cv2.circle(img, (125, 130), 22, (120, 60, 35), -1) # cosmetic blemish
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`;
  const blemishBuf = generateTestImageBuffer(minorBlemishScript);
  const blemishRes = await request
    .post("/api/ai/grade-quality")
    .set("Authorization", `Bearer ${token}`)
    .field("cropName", "Tomato")
    .attach("image", blemishBuf, "blemish_tomato.jpg");

  assert.equal(blemishRes.status, 200);
  assert.ok(["Grade B", "Grade C"].includes(blemishRes.body.grade), "Blemished tomato should be Grade B or C");
  console.log(`  ✓ Minor Blemish Tomato: Grade = ${blemishRes.body.grade}, Score = ${blemishRes.body.score}`);
  await sleep();

  console.log("------------------------------------------------------------");
  console.log("TEST 4: Non-crop objects & Person -> MUST REJECT");
  console.log("------------------------------------------------------------");
  // 4a. Human portrait image
  const personScript = `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.ellipse(img, (150, 150), (60, 90), 0, 0, 360, (220, 160, 130), -1) # skin tone face
cv2.circle(img, (130, 120), 8, (40, 30, 20), -1) # eye
cv2.circle(img, (170, 120), 8, (40, 30, 20), -1) # eye
cv2.ellipse(img, (150, 180), (25, 8), 0, 0, 360, (180, 50, 50), -1) # lips
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`;
  const personBuf = generateTestImageBuffer(personScript);
  const personRes = await request
    .post("/api/ai/grade-quality")
    .set("Authorization", `Bearer ${token}`)
    .field("cropName", "Tomato")
    .attach("image", personBuf, "person.jpg");

  assert.equal(personRes.status, 200);
  assert.equal(personRes.body.error_code, "invalid_crop_image", "Person image must be flagged as invalid_crop_image");
  assert.equal(personRes.body.message, "Please select a suitable crop/produce image.", "Must return exact error message");
  console.log(`  ✓ Person/Portrait Rejected: "${personRes.body.message}"`);
  await sleep();

  // 4b. Random electronics / laptop / grid lines
  const laptopScript = `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 50
for i in range(20, 280, 15):
    cv2.line(img, (20, i), (280, i), (200, 200, 200), 2)
    cv2.line(img, (i, 20), (i, 280), (200, 200, 200), 2)
_, b = cv2.imencode('.jpg', img)
print(base64.b64encode(b).decode('utf-8'))
`;
  const laptopBuf = generateTestImageBuffer(laptopScript);
  const laptopRes = await request
    .post("/api/ai/grade-quality")
    .set("Authorization", `Bearer ${token}`)
    .field("cropName", "Wheat")
    .attach("image", laptopBuf, "laptop.jpg");

  assert.equal(laptopRes.status, 200);
  assert.equal(laptopRes.body.error_code, "invalid_crop_image");
  assert.equal(laptopRes.body.message, "Please select a suitable crop/produce image.");
  console.log(`  ✓ Electronics / Grid Object Rejected: "${laptopRes.body.message}"`);
  await sleep();

  // 4c. Wrong crop mismatch (Potato uploaded when Tomato selected)
  const potatoBuf = generateTestImageBuffer(CROP_GENERATORS["Potato"]);
  const wrongCropRes = await request
    .post("/api/ai/grade-quality")
    .set("Authorization", `Bearer ${token}`)
    .field("cropName", "Tomato")
    .attach("image", potatoBuf, "potato_as_tomato.jpg");

  assert.equal(wrongCropRes.status, 200);
  assert.equal(wrongCropRes.body.error_code, "invalid_crop_image");
  assert.equal(wrongCropRes.body.message, "Please select a suitable crop/produce image.");
  console.log(`  ✓ Wrong Crop (Potato uploaded for Tomato) Rejected: "${wrongCropRes.body.message}"`);
  await sleep();

  console.log("------------------------------------------------------------");
  console.log("TEST 5: Image A -> Image B -> Result dynamically changes");
  console.log("------------------------------------------------------------");
  // First upload clean potato
  const potatoCleanRes = await request
    .post("/api/ai/grade-quality")
    .set("Authorization", `Bearer ${token}`)
    .field("cropName", "Potato")
    .attach("image", potatoBuf, "potato_clean.jpg");

  assert.equal(potatoCleanRes.body.grade, "Grade A");
  const cleanScore = potatoCleanRes.body.score;
  console.log(`  Step 1: Clean Potato -> Grade ${potatoCleanRes.body.grade}, Score = ${cleanScore}`);
  await sleep();

  // Second upload damaged potato
  const damagedPotatoScript = `
import cv2, numpy as np, base64
img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
cv2.ellipse(img, (150, 150), (95, 75), 15, 0, 360, (175, 135, 85), -1) # potato tan
cv2.circle(img, (130, 135), 25, (50, 30, 20), -1)                      # deep black rot cut
_, b = cv2.imencode('.jpg', cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
print(base64.b64encode(b).decode('utf-8'))
`;
  const damagedPotatoBuf = generateTestImageBuffer(damagedPotatoScript);
  const potatoDamagedRes = await request
    .post("/api/ai/grade-quality")
    .set("Authorization", `Bearer ${token}`)
    .field("cropName", "Potato")
    .attach("image", damagedPotatoBuf, "potato_damaged.jpg");

  assert.notEqual(potatoDamagedRes.body.score, cleanScore, "Score must dynamically change based on image B pixels");
  assert.ok(potatoDamagedRes.body.score < cleanScore, "Damaged score must be strictly lower than clean score");
  console.log(`  Step 2: Damaged Potato -> Grade ${potatoDamagedRes.body.grade}, Score = ${potatoDamagedRes.body.score} (Changed from ${cleanScore})`);

  console.log("------------------------------------------------------------");
  console.log("✅ ALL VISION AI QUALITY INSPECTION TESTS PASSED!");
  console.log("------------------------------------------------------------");
});
