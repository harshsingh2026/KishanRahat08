const BASE = "http://localhost:3000";
async function api(path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

// Demo farmer "Chandan" — the account most SIH demos use
const login = await api("/api/auth/login", { method: "POST", body: { mobile: "8825326369", password: "password123", role: "farmer" } });
console.log("Demo farmer login ok:", login.ok, "status:", login.status);
console.log("  user.id:", login.data.user?.id, "| _id:", login.data.user?._id, "| primaryRole:", login.data.user?.primaryRole, "| roles:", JSON.stringify(login.data.user?.roles));
const token = login.data.token;

// Existing listings BEFORE publish
const before = await api("/api/farmer/produce", { token });
console.log("\nExisting listings count:", before.data.count);
for (const p of before.data.produce.slice(0, 5)) console.log("  -", p.cropName, "| farmerId:", p.farmerId, "| id:", p.id || p._id);

// Publish one
const created = await api("/api/farmer/produce", { method: "POST", token, body: {
  cropName: "Onion", variety: "Nasik Standard", quantity: 60, unit: "quintal",
  expectedPrice: 1100, qualityGrade: "A", harvestDate: "2026-09-05",
  availability: "Ready to Sell", location: "Ranchi Hub Farm 3",
  additionalNotes: "Dried and packed, ready for immediate dispatch.",
} });
console.log("\nPublish status:", created.status, "| success:", created.data.success, "| dup:", created.data.isDuplicate);
console.log("  produce.id:", created.data.produce?.id || created.data.produce?._id, "| farmerId:", created.data.produce?.farmerId);
const pid = String(created.data.produce?.id || created.data.produce?._id || "");

// After publish
const after = await api("/api/farmer/produce", { token });
const found = after.data.produce.find((p) => String(p.id || p._id) === pid);
console.log("\nAfter publish count:", after.data.count, "| new listing present in farmer GET:", Boolean(found));

// Wholesaler visibility
const wlogin = await api("/api/auth/login", { method: "POST", body: { mobile: "9899000003", password: "password123", role: "wholesaler" } });
const vis = await api("/api/buyers/farmer-produce", { token: wlogin.data.token });
const visFound = vis.data.produce.find((p) => String(p.produceId || p.id || p._id) === pid);
console.log("\nWholesaler sees new listing:", Boolean(visFound));
if (visFound) console.log("  WS view:", visFound.cropName, "|", visFound.quantity, visFound.unit, "| price:", visFound.price, "| farmerId:", visFound.farmerId, "| notes:", JSON.stringify(visFound.additionalNotes), "| availability:", visFound.availability);