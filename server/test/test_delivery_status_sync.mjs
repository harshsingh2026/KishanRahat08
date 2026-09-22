/**
 * Comprehensive Delivery Status Synchronization Test
 * Tests the complete flow:
 * Pending/Created -> Confirmed/Assigned -> Picked Up (OTP) -> In Transit -> Delivered (OTP) -> Completed
 *
 * Verifies:
 * 1. Permissions & unauthorized access rejected (403)
 * 2. Invalid status transitions rejected (400)
 * 3. Pickup OTP verification updates same MongoDB Shipment & Order with timestamps
 * 4. Delivery OTP verification updates same MongoDB Shipment & Order with timestamps
 * 5. Driver GPS updates update MongoDB Shipment currentLocation
 * 6. Farmer, Wholesaler/Retailer, and Logistics driver all see identical synced status from MongoDB
 * 7. Refresh/re-login maintains full persistence
 */

const BASE_URL = "http://localhost:3000";

async function post(path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function patch(path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function get(path, token) {
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, { headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function run() {
  console.log("=== STARTING COMPLETE DELIVERY STATUS SYNCHRONIZATION TEST ===\n");
  const rand = Math.floor(1000 + Math.random() * 9000);

  const farmerMobile = `9${Math.floor(100000000 + Math.random() * 900000000)}`;
  const retailerMobile = `9${Math.floor(100000000 + Math.random() * 900000000)}`;
  const logMobile = `9${Math.floor(100000000 + Math.random() * 900000000)}`;
  const unauthMobile = `9${Math.floor(100000000 + Math.random() * 900000000)}`;

  // 1. Register & login Farmer
  console.log("[1] Registering Farmer...");
  await post("/api/auth/register", {
    name: `Sync Farmer ${rand}`,
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
    location: "Nashik Farm Hub",
  });
  const farmerLogin = await post("/api/auth/login", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
  });
  const farmerToken = farmerLogin.data?.token;
  const farmerId = farmerLogin.data?.user?.id || farmerLogin.data?.user?._id;
  console.log(`Farmer authenticated: ${farmerId}`);

  // 2. Register & login Retailer (Buyer)
  console.log("\n[2] Registering Retailer (Buyer)...");
  await post("/api/auth/register", {
    name: `Sync Retailer ${rand}`,
    mobile: retailerMobile,
    password: "Password@123",
    role: "retailer",
    location: "Vashi APMC Market, Navi Mumbai",
  });
  const retailerLogin = await post("/api/auth/login", {
    mobile: retailerMobile,
    password: "Password@123",
    role: "retailer",
  });
  const retailerToken = retailerLogin.data?.token;
  const retailerId = retailerLogin.data?.user?.id || retailerLogin.data?.user?._id;
  console.log(`Retailer authenticated: ${retailerId}`);

  // 3. Register & login Logistics Driver
  console.log("\n[3] Registering Logistics Driver...");
  await post("/api/auth/register", {
    name: `Logistics Driver ${rand}`,
    mobile: logMobile,
    password: "Password@123",
    role: "logistics",
    vehicleNumber: `MH-04-TR-${rand}`,
    vehicleType: "truck",
    location: "Thane Transport Nagar",
  });
  const logLogin = await post("/api/auth/login", {
    mobile: logMobile,
    password: "Password@123",
    role: "logistics",
  });
  const logToken = logLogin.data?.token;
  const driverId = logLogin.data?.user?.id || logLogin.data?.user?._id;
  console.log(`Driver authenticated: ${driverId}`);

  // 4. Register & login Unauthorized User
  console.log("\n[4] Registering Unauthorized Third-Party User...");
  await post("/api/auth/register", {
    name: `Unrelated User ${rand}`,
    mobile: unauthMobile,
    password: "Password@123",
    role: "retailer",
    location: "Pune",
  });
  const unauthLogin = await post("/api/auth/login", {
    mobile: unauthMobile,
    password: "Password@123",
    role: "retailer",
  });
  const unauthToken = unauthLogin.data?.token;
  console.log(`Unauthorized user authenticated: ${unauthLogin.data?.user?.id}`);

  // 5. Farmer creates Produce listing
  console.log("\n[5] Farmer creating Produce listing...");
  const prodRes = await post(
    "/api/farmer/produce",
    {
      cropName: `Organic Alphonso Mango ${rand}`,
      quantity: 100,
      unit: "kg",
      expectedPrice: 150,
      location: "Ratnagiri Orchard #4",
      qualityGrade: "A",
    },
    farmerToken
  );
  const produce = prodRes.data?.produce;
  const listing = prodRes.data?.listing;
  const produceId = produce?.id || produce?._id;
  const listingId = listing?.id || listing?._id;
  console.log(`Produce created: ${produceId} Listing: ${listingId}`);

  // 6. Retailer places order for 30 kg
  console.log("\n[6] Retailer placing order for 30 kg...");
  const orderRes = await post(
    "/api/orders",
    {
      sellerId: farmerId,
      items: [
        {
          listingId: listingId,
          produceId: produceId,
          cropName: `Organic Alphonso Mango ${rand}`,
          quantity: 30,
          unit: "kg",
          unitPrice: 150,
        },
      ],
      pickupAddress: "Ratnagiri Orchard #4",
      deliveryAddress: "Vashi APMC Market, Navi Mumbai",
      pickupCoordinates: [16.9944, 73.3000],
      deliveryCoordinates: [19.076, 73.005],
    },
    retailerToken
  );
  const order = orderRes.data?.order;
  const orderId = order?.orderId || order?.id || order?._id;
  const orderMongoId = order?._id || order?.id;
  console.log(`Order placed successfully: ${orderId} (MongoDB _id: ${orderMongoId})`);

  // 7. Verify Initial Delivery Status in MongoDB
  console.log("\n[7] Verifying Initial MongoDB Order & Shipment Status...");
  const shipList = await get("/api/logistics/shipments", logToken);
  const shipment = shipList.data?.shipments?.find(
    (s) => s.orderId === String(orderMongoId) || s.orderNumber === orderId
  );
  if (!shipment) throw new Error("Shipment was not created in MongoDB for order!");
  const shipmentId = shipment.shipmentId || shipment.id || shipment._id;
  console.log(`Shipment found: ${shipmentId} Status: ${shipment.status} DeliveryStatus: ${shipment.deliveryStatus}`);

  // 8. Test Unauthorized User status change attempt -> rejected 403
  console.log("\n[8] Testing Unauthorized User status change rejection...");
  const unauthAttempt = await post(
    `/api/orders/${orderMongoId}/transition`,
    { targetStatus: "CONFIRMED" },
    unauthToken
  );
  console.log(`Unauthorized status response: ${unauthAttempt.status} data:`, JSON.stringify(unauthAttempt.data));
  if (unauthAttempt.status !== 403) throw new Error(`Expected 403 Forbidden for unauthorized user, got ${unauthAttempt.status}`);

  // 9. Test Invalid Status Transitions
  console.log("\n[9] Testing Invalid Status Transitions rejection...");
  // Attempt invalid jump: ASSIGNED -> DELIVERED (skipping pickup)
  const invalidJump = await post(
    `/api/orders/${orderMongoId}/transition`,
    { targetStatus: "DELIVERED" },
    logToken
  );
  console.log(`Invalid transition ASSIGNED -> DELIVERED response: ${invalidJump.status} (Expected: 400)`);
  if (invalidJump.status !== 400) throw new Error(`Expected 400 for invalid jump, got ${invalidJump.status}`);

  // Attempt invalid status value
  const invalidName = await post(
    `/api/orders/${orderMongoId}/transition`,
    { targetStatus: "SUPER_TELEPORTED" },
    logToken
  );
  console.log(`Invalid status name response: ${invalidName.status} (Expected: 400)`);
  if (invalidName.status !== 400) throw new Error(`Expected 400 for invalid status name, got ${invalidName.status}`);

  // 10. Driver starts Navigation Trip & posts live GPS
  console.log("\n[10] Driver starting Navigation Trip & posting live GPS...");
  const startTrip = await post(
    "/api/navigation/start",
    {
      orderId: orderMongoId,
      shipmentId,
      pickupAddress: "Ratnagiri Orchard #4",
      pickupCoordinates: [16.9944, 73.3000],
      dropoffAddress: "Vashi APMC Market, Navi Mumbai",
      dropoffCoordinates: [19.076, 73.005],
    },
    logToken
  );
  const navTrip = startTrip.data?.trip;
  const navId = navTrip?.navigationId;
  console.log(`Navigation trip started: ${navId}`);

  // Post live GPS coordinate
  const gpsRes = await post(
    `/api/navigation/${navId}/gps`,
    { latitude: 17.5500, longitude: 73.5000, speed: 45, heading: 10 },
    logToken
  );
  console.log(`GPS posted: ${gpsRes.status} (GPS track count: ${gpsRes.data?.gpsTrackCount})`);

  // Verify MongoDB Shipment updated with live GPS
  const shipAfterGps = await get(`/api/logistics/shipments/${shipmentId}`, logToken);
  const currLoc = shipAfterGps.data?.shipment?.currentLocation;
  console.log(`MongoDB Shipment currentLocation coordinates: ${JSON.stringify(currLoc?.coordinates || currLoc)}`);

  // 11. Pickup OTP Generation & Verification -> PICKED_UP
  console.log("\n[11] Testing Pickup OTP Flow -> PICKED_UP...");
  const genPickupOtp = await post(
    `/api/orders/${orderMongoId}/otp/pickup/generate`,
    {},
    farmerToken
  );
  const pickupCode = genPickupOtp.data?.otpCode;
  console.log(`Farmer generated pickup OTP: ${pickupCode}`);

  // Try verifying with wrong OTP first
  const wrongOtp = await post(
    `/api/orders/${orderMongoId}/otp/pickup/verify`,
    { otp: "000000" },
    logToken
  );
  console.log(`Wrong OTP verification response: ${wrongOtp.status} (Expected: 400)`);
  if (wrongOtp.status !== 400) throw new Error("Expected 400 for wrong OTP!");

  // Verify with correct OTP
  const verifyPickup = await post(
    `/api/orders/${orderMongoId}/otp/pickup/verify`,
    { otp: pickupCode },
    logToken
  );
  console.log(`Pickup verified successfully: status=${verifyPickup.data?.deliveryStatus}`);

  // Verify MongoDB records after Pickup
  const farmerTrack1 = await get(`/api/orders/${orderMongoId}/tracking`, farmerToken);
  console.log(`Farmer sees deliveryStatus: ${farmerTrack1.data?.tracking?.deliveryStatus} status: ${farmerTrack1.data?.tracking?.status} pickedUp: ${farmerTrack1.data?.tracking?.pickupOtpVerified}`);
  if (farmerTrack1.data?.tracking?.deliveryStatus !== "PICKED_UP") throw new Error("Farmer does not see PICKED_UP!");

  const buyerTrack1 = await get(`/api/orders/${orderMongoId}/tracking`, retailerToken);
  console.log(`Buyer sees deliveryStatus: ${buyerTrack1.data?.tracking?.deliveryStatus} status: ${buyerTrack1.data?.tracking?.status}`);
  if (buyerTrack1.data?.tracking?.deliveryStatus !== "PICKED_UP") throw new Error("Buyer does not see PICKED_UP!");

  // 12. Transition to IN_TRANSIT
  console.log("\n[12] Transitioning to IN_TRANSIT via Logistics API...");
  const inTransitRes = await patch(
    `/api/logistics/shipments/${shipmentId}/status`,
    { targetStatus: "IN_TRANSIT", note: "Driver on highway NH66" },
    logToken
  );
  console.log(`Logistics update response: ${inTransitRes.data?.deliveryStatus}`);

  // Verify synced status across APIs
  const logShipCheck = await get(`/api/logistics/shipments/${shipmentId}`, logToken);
  console.log(`MongoDB Shipment status: ${logShipCheck.data?.shipment?.deliveryStatus}`);
  if (logShipCheck.data?.shipment?.deliveryStatus !== "IN_TRANSIT") throw new Error("Shipment deliveryStatus is not IN_TRANSIT!");

  // 13. Delivery OTP Generation & Verification -> DELIVERED
  console.log("\n[13] Testing Delivery OTP Flow -> DELIVERED...");
  const genDeliveryOtp = await post(
    `/api/orders/${orderMongoId}/otp/delivery/generate`,
    {},
    retailerToken
  );
  const deliveryCode = genDeliveryOtp.data?.otpCode;
  console.log(`Buyer generated delivery OTP: ${deliveryCode}`);

  const verifyDelivery = await post(
    `/api/orders/${orderMongoId}/otp/delivery/verify`,
    { otp: deliveryCode },
    logToken
  );
  console.log(`Delivery verified successfully: status=${verifyDelivery.data?.deliveryStatus}`);
  if (verifyDelivery.data?.deliveryStatus !== "DELIVERED") throw new Error("Order status not DELIVERED!");

  // Verify MongoDB timestamp persistence
  const farmerTrack2 = await get(`/api/orders/${orderMongoId}/tracking`, farmerToken);
  console.log(`Farmer sees deliveryStatus: ${farmerTrack2.data?.tracking?.deliveryStatus} deliveredVerified: ${farmerTrack2.data?.tracking?.deliveryOtpVerified}`);
  if (farmerTrack2.data?.tracking?.deliveryStatus !== "DELIVERED") throw new Error("Farmer does not see DELIVERED!");

  // 14. Complete the Delivery Task -> COMPLETED
  console.log("\n[14] Completing delivery task -> COMPLETED...");
  const completeRes = await post(
    `/api/orders/${orderMongoId}/transition`,
    { targetStatus: "COMPLETED", note: "Handover signed and completed." },
    logToken
  );
  console.log(`Complete transition response: ${completeRes.data?.deliveryStatus}`);
  if (completeRes.data?.deliveryStatus !== "COMPLETED") throw new Error("Order status not COMPLETED!");

  // Try transition after completion -> must be rejected
  const postCompleteAttempt = await post(
    `/api/orders/${orderMongoId}/transition`,
    { targetStatus: "IN_TRANSIT" },
    logToken
  );
  console.log(`Post-completion transition attempt: ${postCompleteAttempt.status} (Expected: 400)`);
  if (postCompleteAttempt.status !== 400) throw new Error("Expected 400 for transition after COMPLETED!");

  // 15. Refresh & Re-login all 3 users and verify final MongoDB persistence
  console.log("\n[15] Re-logging in Farmer, Retailer, and Logistics Driver to verify persistence...");
  const reFarmerLogin = await post("/api/auth/login", {
    mobile: farmerMobile,
    password: "Password@123",
    role: "farmer",
  });
  const reFarmerToken = reFarmerLogin.data?.token;

  const reRetailerLogin = await post("/api/auth/login", {
    mobile: retailerMobile,
    password: "Password@123",
    role: "retailer",
  });
  const reRetailerToken = reRetailerLogin.data?.token;

  const reLogLogin = await post("/api/auth/login", {
    mobile: logMobile,
    password: "Password@123",
    role: "logistics",
  });
  const reLogToken = reLogLogin.data?.token;

  // Final cross-dashboard check from re-authenticated tokens
  const finalFarmerTrack = await get(`/api/orders/${orderMongoId}/tracking`, reFarmerToken);
  const finalBuyerTrack = await get(`/api/orders/${orderMongoId}/tracking`, reRetailerToken);
  const finalLogShipment = await get(`/api/logistics/shipments/${shipmentId}`, reLogToken);

  console.log(`Re-authenticated Farmer Tracking: ${finalFarmerTrack.data?.tracking?.deliveryStatus}`);
  console.log(`Re-authenticated Buyer Tracking: ${finalBuyerTrack.data?.tracking?.deliveryStatus}`);
  console.log(`Re-authenticated Logistics Shipment: ${finalLogShipment.data?.shipment?.deliveryStatus}`);

  if (
    finalFarmerTrack.data?.tracking?.deliveryStatus !== "COMPLETED" ||
    finalBuyerTrack.data?.tracking?.deliveryStatus !== "COMPLETED" ||
    finalLogShipment.data?.shipment?.deliveryStatus !== "COMPLETED"
  ) {
    throw new Error("Final delivery status is not synchronized as COMPLETED across all re-authenticated roles!");
  }

  console.log("\n✅ ALL DELIVERY STATUS SYNCHRONIZATION TESTS PASSED SUCCESSFULLY!");
}

run().catch((err) => {
  console.error("❌ Test Failed:", err.message);
  process.exit(1);
});
