import fs from "fs";
import mongoose from "mongoose";

const BASE = "http://localhost:3000";
const rootEnv = fs.readFileSync(new URL("../.env", import.meta.url), "utf-8"); // not used; kept for clarity
const MONGODB_URI = (rootEnv.match(/^MONGODB_URI=(.+)$/m) || [])[1]?.trim();

async function api(path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method, headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

const rand = Math.floor(100000 + Math.random() * 900000);

// 1. Farmer A register+login
const fa = `${8991}${rand.toString().slice(0, 6)}`;
await api("/api/auth/register", { method: "POST", body: { mobile: fa, password: "Password@123", role: "farmer", name: `Farmer A ${rand}`, location: "Varanasi, Uttar Pradesh" } });
const loginA = await api("/api/auth/login", { method: "POST", body: { mobile: fa, password: "Password@123", role: "farmer" } });
const tokenA = loginA.data.token;
console.log("Farmer A id:", loginA.data.user.id || loginA.data.user._id);

// 2. Farmer B register+login
const fb = `${8992}${rand.toString().slice(0, 6)}`;
await api("/api/auth/register", { method: "POST", body: { mobile: fb, password: "Password@123", role: "farmer", name: `Farmer B ${rand}`, location: "Nashik, Maharashtra" } });
const loginB = await api("/api/auth/login", { method: "POST", body: { mobile: fb, password: "Password@123", role: "farmer" } });
const tokenB = loginB.data.token;
console.log("Farmer B id:", loginB.data.user.id || loginB.data.user._id);

// 3. Wholesaler register+login
const wm = `${8993}${rand.toString().slice(0, 6)}`;
await api("/api/auth/register", { method: "POST", body: { mobile: wm, password: "Password@123", role: "wholesaler", name: `WS ${rand}`, businessName: `Biz ${rand}`, location: "Varanasi Mandi" } });
const loginW = await api("/api/auth/login", { method: "POST", body: { mobile: wm, password: "Password@123", role: "wholesaler" } });
const tokenW = loginW.data.token;

// 4. Farmer A publishes Onion listing EXACTLY like the client (incl images + availability + notes)
const smallImg = "data:image/jpeg;base64," + "A".repeat(3000);
const onion = await api("/api/farmer/produce", {
  method: "POST", token: tokenA,
  body: {
    cropName: "Onion", variety: "Nasik Red", quantity: 50, unit: "quintal",
    expectedPrice: 1200, qualityGrade: "A",
    harvestDate: "2026-09-01", availability: "Ready to Sell",
    location: "Varanasi Farm Cluster 4", images: [smallImg],
    additionalNotes: "Packed fresh, no pesticide residue.",
  },
});
console.log("Publish Onion status:", onion.status, "success:", onion.data.success, "| id:", onion.data.produce?.id || onion.data.produce?._id, "| duplicate:", onion.data.isDuplicate);
console.log("Publish Onion response detail:", JSON.stringify(onion.data).slice(0, 400));

// 5. Farmer A publishes a second listing (Tomato)
const tomato = await api("/api/farmer/produce", {
  method: "POST", token: tokenA,
  body: { cropName: "Tomato", variety: "Desi", quantity: 30, unit: "quintal", expectedPrice: 900, qualityGrade: "B", harvestDate: "2026-09-10", availability: "Coming Soon", location: "Varanasi Cluster 9" },
});
console.log("Publish Tomato status:", tomato.status, "| id:", tomato.data.produce?.id || tomato.data.produce?._id);

// 6. Farmer A list
const listA = await api("/api/farmer/produce", { token: tokenA });
console.log("Farmer A list count:", listA.data.count);
for (const p of listA.data.produce) console.log("  -", p.cropName, "|", p.quantity, p.unit, "| availability:", p.availability, "| id:", p.id || p._id);

// 7. Wholesaler visibility
for (const mode of ["ALL", "BULK"]) {
  const vis = await api(`/api/buyers/farmer-produce?mode=${mode}`, { token: tokenW });
  console.log(`Wholesaler mode=${mode} count:`, vis.data.count);
  for (const p of vis.data.produce) console.log("   HW:", p.cropName, "|", p.quantity, p.unit, "| price", p.price, "| farmerId", p.farmerId);
}

// 8. Ownership: Farmer B tries to DELETE Farmer A's Onion listing -> must 404
const onionId = String(onion.data.produce?.id || onion.data.produce?._id || "");
if (onionId) {
  const delB = await api(`/api/farmer/produce/${onionId}`, { method: "DELETE", token: tokenB });
  console.log("Farmer B delete Farmer A listing -> status:", delB.status, JSON.stringify(delB.data));
  const delA = await api(`/api/farmer/produce/${onionId}`, { method: "DELETE", token: tokenA });
  console.log("Farmer A delete own listing -> status:", delA.status);
}

console.log("\nDONE. Produce id preserved for reuse:", onionId);
console.log("FARMER_A_ID=" + (loginA.data.user.id || loginA.data.user._id));
console.log("FARMER_B_ID=" + (loginB.data.user.id || loginB.data.user._id));
console.log("ONION_ID=" + onionId);
console.log("TOKEN_A=" + tokenA.slice(0, 30) + "...");
console.log("TOKEN_W=" + tokenW.slice(0, 30) + "...");