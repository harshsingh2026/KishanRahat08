import http from "http";

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(`http://localhost:3000/api${path}`, options, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });
    req.on("error", reject);
    if (options.body) {
      req.write(JSON.stringify(options.body));
    }
    req.end();
  });
}

async function runLiveHttpTests() {
  console.log("Testing live HTTP /api/payments endpoints...");

  // 1. GET /api/payments/config
  const configRes = await request("/payments/config");
  console.log("1. /api/payments/config:", configRes.status, configRes.data);
  if (configRes.status !== 200 || !configRes.data.data?.keyId) {
    throw new Error("Failed config endpoint");
  }

  // 2. Unauthorized check for protected payment routes
  const unauthRes = await request("/payments/my-payments");
  console.log("2. /api/payments/my-payments (Unauthenticated):", unauthRes.status, unauthRes.data);
  if (unauthRes.status !== 401) {
    throw new Error("Protected endpoint did not reject unauthenticated request");
  }

  // 3. Unauthorized create-order
  const unauthCreate = await request("/payments/create-order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: { paymentType: "MARKETPLACE_ORDER" },
  });
  console.log("3. /api/payments/create-order (Unauthenticated):", unauthCreate.status);
  if (unauthCreate.status !== 401) {
    throw new Error("create-order did not reject unauthenticated request");
  }

  console.log("✅ All Live HTTP security & config tests PASSED!");
}

runLiveHttpTests().catch((err) => {
  console.error("❌ Live HTTP test error:", err);
  process.exit(1);
});
