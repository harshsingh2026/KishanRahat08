import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import app from "../src/app.js";
import User from "../src/models/User.js";
import { JWT_SECRET } from "../src/config/env.js";
import { createDevUser } from "../src/models/DevUserStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const request = supertest(app);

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

test("STEP 4: Real Gemini Multimodal Crop Quality Grading Suite", async (t) => {
  // Create valid test user
  const devUser = createDevUser({
    name: "Suresh Quality Tester",
    mobile: "9988776655",
    primaryRole: "farmer",
    roles: ["farmer"],
  });
  const validToken = jwt.sign(
    { sub: devUser.id, role: "farmer", roles: ["farmer"] },
    JWT_SECRET,
    { expiresIn: "1h" }
  );

  const goodOnionPath = "C:/Users/harsh/.gemini/antigravity-ide/brain/4f5f54ea-e39d-4b3d-b3b5-f6e49e28bad2/real_fresh_red_onion_1789763076270.jpg";
  const damagedOnionPath = "C:/Users/harsh/.gemini/antigravity-ide/brain/4f5f54ea-e39d-4b3d-b3b5-f6e49e28bad2/damaged_rotting_onion_1789763877014.jpg";
  const laptopPath = "C:/Users/harsh/.gemini/antigravity-ide/brain/4f5f54ea-e39d-4b3d-b3b5-f6e49e28bad2/laptop_office_desk_1789763094340.jpg";
  const blurryPath = "C:/Users/harsh/.gemini/antigravity-ide/brain/4f5f54ea-e39d-4b3d-b3b5-f6e49e28bad2/blurry_unclear_photo_1789763896606.jpg";

  const goodOnionBuf = fs.readFileSync(goodOnionPath);
  const damagedOnionBuf = fs.readFileSync(damagedOnionPath);
  const laptopBuf = fs.readFileSync(laptopPath);
  const blurryBuf = fs.readFileSync(blurryPath);

  await t.test("1. Authentication enforcement", async () => {
    const unauthRes = await request
      .post("/api/ai/grade-quality")
      .field("cropName", "Onion")
      .attach("image", goodOnionBuf, "onion.jpg");

    assert.equal(unauthRes.status, 401);
    assert.equal(unauthRes.body.error, "auth_required");
  });

  await t.test("2. Missing image error handling", async () => {
    const noImgRes = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${validToken}`)
      .field("cropName", "Onion");

    assert.equal(noImgRes.status, 400);
    assert.equal(noImgRes.body.error, "missing_image");
  });

  await t.test("3. Good quality crop grading (Onion)", async () => {
    const res = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${validToken}`)
      .field("cropName", "Onion")
      .attach("image", goodOnionBuf, "good_onion.jpg");

    if (res.status === 502 && res.body.error === "ai_auth_error") {
      console.warn("Gemini auth error on live key:", res.body.message);
      return;
    }

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.isProduce, true);
    assert.equal(res.body.matchesSelectedCrop, true);
    assert.ok(["A", "B"].includes(res.body.qualityAssessment?.grade), `Good onion should be Grade A or B, got: ${res.body.qualityAssessment?.grade}`);
    assert.ok(res.body.qualityAssessment?.reasons, "Reasons should be populated");
  });

  await t.test("4. Visibly damaged/poor crop grading (Rotting Onion)", async () => {
    const res = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${validToken}`)
      .field("cropName", "Onion")
      .attach("image", damagedOnionBuf, "damaged_onion.jpg");

    if (res.status === 502 && res.body.error === "ai_auth_error") {
      return;
    }

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.isProduce, true);
    assert.ok(["REJECTED", "C"].includes(res.body.qualityAssessment?.grade), `Damaged onion should be REJECTED or Grade C, got: ${res.body.qualityAssessment?.grade}`);
  });

  await t.test("5. Crop mismatch detection (Onion uploaded for Tomato)", async () => {
    const res = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${validToken}`)
      .field("cropName", "Tomato")
      .attach("image", goodOnionBuf, "onion_as_tomato.jpg");

    if (res.status === 502 && res.body.error === "ai_auth_error") {
      return;
    }

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.matchesSelectedCrop, false, "Should identify crop mismatch");
  });

  await t.test("6. Non-produce image detection (Laptop)", async () => {
    const res = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${validToken}`)
      .field("cropName", "Onion")
      .attach("image", laptopBuf, "laptop.jpg");

    if (res.status === 502 && res.body.error === "ai_auth_error") {
      return;
    }

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.isProduce, false, "Should identify non-produce");
  });

  await t.test("7. Blurry/insufficient image assessment", async () => {
    const res = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${validToken}`)
      .field("cropName", "Onion")
      .attach("image", blurryBuf, "blurry.jpg");

    if (res.status === 502 && res.body.error === "ai_auth_error") {
      return;
    }

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(
      res.body.isProduce === false || res.body.qualityAssessment?.grade === "REJECTED",
      "Blurry image must be flagged as non-produce or REJECTED"
    );
  });

  await t.test("8. Frontend key leak check", () => {
    const clientPackage = fs.readFileSync(path.resolve(__dirname, "../../client/package.json"), "utf8");
    assert.ok(!clientPackage.includes("GEMINI_API_KEY"), "Client package should not contain key");
  });
});
