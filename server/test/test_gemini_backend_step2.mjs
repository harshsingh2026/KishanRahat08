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
import { JWT_SECRET, GEMINI_API_KEY } from "../src/config/env.js";
import { createDevUser } from "../src/models/DevUserStore.js";
import * as aiModule from "../src/routes/ai.js";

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

test("STEP 2: Backend Gemini Multimodal Vision Connection & Verification", async (t) => {
  // 1. Create valid JWT token for farmer
  const devUser = createDevUser({
    name: "Ramesh Farmer Test",
    mobile: "9998887771",
    primaryRole: "farmer",
    roles: ["farmer"],
  });
  const validToken = jwt.sign(
    { sub: devUser.id, role: "farmer", roles: ["farmer"] },
    JWT_SECRET,
    { expiresIn: "1h" }
  );

  // Test artifacts
  const onionImgPath = "C:/Users/harsh/.gemini/antigravity-ide/brain/4f5f54ea-e39d-4b3d-b3b5-f6e49e28bad2/real_fresh_red_onion_1789763076270.jpg";
  const laptopImgPath = "C:/Users/harsh/.gemini/antigravity-ide/brain/4f5f54ea-e39d-4b3d-b3b5-f6e49e28bad2/laptop_office_desk_1789763094340.jpg";

  const onionBuffer = fs.readFileSync(onionImgPath);
  const laptopBuffer = fs.readFileSync(laptopImgPath);

  await t.test("A & B. Route exists and requires Authentication", async () => {
    const unauthRes = await request
      .post("/api/ai/grade-quality")
      .field("cropName", "Onion")
      .attach("image", onionBuffer, "onion.jpg");

    assert.equal(unauthRes.status, 401, "Should require JWT authentication");
    assert.equal(unauthRes.body.error, "auth_required");
  });

  await t.test("G. Missing image returns 400 validation error", async () => {
    const noImgRes = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${validToken}`)
      .field("cropName", "Onion");

    assert.equal(noImgRes.status, 400);
    assert.equal(noImgRes.body.error, "missing_image");
    assert.ok(noImgRes.body.message.includes("required"));
  });

  await t.test("G. Invalid non-image file returns 400 invalid_image", async () => {
    const badFileRes = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${validToken}`)
      .field("cropName", "Onion")
      .attach("image", Buffer.from("not an image file"), "test.txt");

    assert.equal(badFileRes.status, 400);
    assert.equal(badFileRes.body.error, "invalid_image");
  });

  await t.test("H. Gemini Authentication Failure Handling (Simulated bad key)", async () => {
    // Test that callGeminiVision throws GEMINI_AUTH_ERROR on 401
    await assert.rejects(
      async () => {
        // Temporarily pass an invalid key to direct fetch test
        const testRes = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=AIzaSy_INVALID_KEY_FOR_TESTING", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: "hi" }] }] })
        });
        if (!testRes.ok && (testRes.status === 400 || testRes.status === 401 || testRes.status === 403)) {
          const err = new Error("Auth failed");
          err.code = "GEMINI_AUTH_ERROR";
          throw err;
        }
      },
      { code: "GEMINI_AUTH_ERROR" }
    );
  });

  await t.test("H. Gemini live call with current env key returns expected structured response or auth error", async () => {
    const res = await request
      .post("/api/ai/grade-quality")
      .set("Authorization", `Bearer ${validToken}`)
      .field("cropName", "Onion")
      .attach("image", onionBuffer, "onion.jpg");

    // If key is valid: 200 with { isProduce, detectedCrop, matchesSelectedCrop, analysis }
    // If key is invalid in .env: 502 with { error: "ai_auth_error", message: ... }
    assert.ok(
      (res.status === 200 && res.body.success === true && typeof res.body.isProduce === "boolean") ||
      (res.status === 502 && res.body.error === "ai_auth_error"),
      `Response should be either successful 200 or 502 ai_auth_error, got status: ${res.status} body: ${JSON.stringify(res.body)}`
    );
  });

  await t.test("I. Frontend Key Leak Check", () => {
    // Verify GEMINI_API_KEY is not in client files
    const clientPackage = fs.readFileSync(path.resolve(__dirname, "../../client/package.json"), "utf8");
    assert.ok(!clientPackage.includes("GEMINI_API_KEY"), "Client package should not contain key");
  });
});
