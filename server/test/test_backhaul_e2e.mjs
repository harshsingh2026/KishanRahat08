import { test } from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import mongoose from "mongoose";
import app from "../src/app.js";
import { connectDB } from "../src/config/db.js";
import BackhaulTruck from "../src/models/BackhaulTruck.js";
import BackhaulRequest from "../src/models/BackhaulRequest.js";
import BackhaulAssignment from "../src/models/BackhaulAssignment.js";

const request = supertest(app);

function randomMobile() {
  return `9${String(Math.floor(100000000 + Math.random() * 899999999))}`;
}

test("Return-Load / Backhaul Matching Engine - Complete End-to-End Verification", async () => {
  await connectDB();

  // Clean test artifacts
  const testTag = `TEST_${Date.now()}`;
  const driverMobile = randomMobile();
  const supplierMobile = randomMobile();
  const password = "password123";

  // Register Driver (Logistics user)
  const regDriverRes = await request.post("/api/auth/register").send({
    name: `Driver Ramesh ${testTag}`,
    mobile: driverMobile,
    password,
    role: "logistics",
    location: "Mumbai, Maharashtra",
    vehicleNumber: "MH12AB9988",
    vehicleType: "truck",
  });
  assert.equal(regDriverRes.status, 201, "Driver registration must succeed");

  // Login Driver
  const loginDriverRes = await request.post("/api/auth/login").send({
    mobile: driverMobile,
    password,
    role: "logistics",
  });
  assert.equal(loginDriverRes.status, 200, "Driver login must succeed");
  const driverToken = loginDriverRes.body.token;
  const driverId = loginDriverRes.body.user.id || loginDriverRes.body.user._id;

  // Register Supplier (Agri Supplies / Wholesaler)
  const regSupplierRes = await request.post("/api/auth/register").send({
    name: `Supplier AgroFert ${testTag}`,
    mobile: supplierMobile,
    password,
    role: "wholesaler",
    location: "Mumbai, Maharashtra",
    businessName: "AgroFert Traders",
  });
  assert.equal(regSupplierRes.status, 201, "Supplier registration must succeed");

  // Login Supplier
  const loginSupplierRes = await request.post("/api/auth/login").send({
    mobile: supplierMobile,
    password,
    role: "wholesaler",
  });
  assert.equal(loginSupplierRes.status, 200, "Supplier login must succeed");
  const supplierToken = loginSupplierRes.body.token;
  const supplierId = loginSupplierRes.body.user.id || loginSupplierRes.body.user._id;

  console.log("Registered driver & supplier successfully.");

  // STEP 1: Create a real return trip in MongoDB
  const tripRes = await request
    .post("/api/backhaul/trucks")
    .set("Authorization", `Bearer ${driverToken}`)
    .send({
      origin: "Mumbai",
      destination: "Nashik",
      totalCapacityKg: 1000,
      vehicleNumber: "MH12AB9988",
      vehicleType: "truck",
      departureDateTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    });

  assert.equal(tripRes.status, 201, "Trip creation must succeed");
  assert.equal(tripRes.body.success, true);
  const createdTruck = tripRes.body.truck;
  const truckId = createdTruck.id || createdTruck._id;
  assert.ok(truckId, "Trip must have a valid ID");
  assert.equal(createdTruck.remainingCapacityKg, 1000, "Initial remaining capacity must equal 1000 kg");
  console.log(`STEP 1 PASSED: Created return trip ${truckId} (Mumbai -> Nashik, 1000 kg)`);

  // Verify in MongoDB directly
  const truckDoc = await BackhaulTruck.findById(truckId);
  assert.ok(truckDoc, "Truck document must exist in MongoDB BackhaulTruck collection");
  assert.equal(truckDoc.status, "OPEN");

  // STEP 2: Create a real supplier load request in MongoDB
  const reqRes = await request
    .post("/api/backhaul/requests")
    .set("Authorization", `Bearer ${supplierToken}`)
    .send({
      materialType: "Fertilizer",
      weightKg: 400,
      pickupLocation: "Mumbai",
      deliveryDestination: "Nashik",
      requiredDateTime: new Date().toISOString(),
      requiredVehicleType: "truck",
    });

  assert.equal(reqRes.status, 201, "Supply load request must succeed");
  assert.equal(reqRes.body.success, true);
  const createdRequest = reqRes.body.request;
  const requestId = createdRequest.id || createdRequest._id;
  assert.ok(requestId, "Request must have a valid ID");
  assert.equal(createdRequest.weightKg, 400);
  console.log(`STEP 2 PASSED: Created load request ${requestId} (Fertilizer, 400 kg, Mumbai -> Nashik)`);

  // Verify in MongoDB directly
  const reqDoc = await BackhaulRequest.findById(requestId);
  assert.ok(reqDoc, "Request document must exist in MongoDB BackhaulRequest collection");
  assert.equal(reqDoc.status, "OPEN");

  // STEP 3: Verify compatible match appears via Backend Matching Engine
  const matchRes = await request
    .post("/api/backhaul/match")
    .set("Authorization", `Bearer ${driverToken}`)
    .send({ tripId: truckId });

  assert.equal(matchRes.status, 200, "Matching engine must return 200");
  assert.equal(matchRes.body.success, true);
  assert.ok(matchRes.body.matches.length >= 1, "Must find at least 1 match");

  const match = matchRes.body.matches.find((m) => m.requestId === requestId);
  assert.ok(match, "Engine must match our created request with the return truck");
  assert.equal(match.materialType, "Fertilizer");
  assert.equal(match.quantityKg, 400);
  assert.ok(match.distanceKm > 100 && match.distanceKm < 250, `Distance should be realistic highway distance (${match.distanceKm} km)`);
  assert.ok(match.matchScore >= 70, `Match score should be high (${match.matchScore}%)`);
  console.log(`STEP 3 PASSED: Match found with real distance ${match.distanceKm} km and score ${match.matchScore}%`);

  // STEP 4 & 5: Accept the match and verify MongoDB assignment is created
  const assignRes = await request
    .post("/api/backhaul/assign")
    .set("Authorization", `Bearer ${driverToken}`)
    .send({
      tripId: truckId,
      requestId: requestId,
    });

  assert.equal(assignRes.status, 201, "Assigning match must return 201 Created");
  assert.equal(assignRes.body.success, true);
  const assignment = assignRes.body.assignment;
  assert.ok(assignment.assignmentId, "Assignment must have an assignmentId");
  assert.equal(assignment.status, "ACCEPTED");
  assert.equal(assignment.assignedWeightKg, 400);
  assert.equal(assignment.materialType, "Fertilizer");

  // Verify MongoDB assignment record directly
  const assignmentDoc = await BackhaulAssignment.findOne({
    tripId: truckId,
    requestId: requestId,
  });
  assert.ok(assignmentDoc, "BackhaulAssignment must exist in MongoDB");
  assert.equal(assignmentDoc.status, "ACCEPTED");
  console.log(`STEP 4 & 5 PASSED: Match accepted & BackhaulAssignment saved in MongoDB: ${assignmentDoc.assignmentId}`);

  // STEP 6: Verify vehicle capacity decreases in MongoDB
  const updatedTruckDoc = await BackhaulTruck.findById(truckId);
  assert.equal(
    updatedTruckDoc.remainingCapacityKg,
    600,
    "Truck remaining capacity must atomically decrease from 1000 kg to 600 kg"
  );
  assert.equal(updatedTruckDoc.status, "partially_booked");

  const updatedReqDoc = await BackhaulRequest.findById(requestId);
  assert.equal(updatedReqDoc.status, "ACCEPTED");
  assert.equal(updatedReqDoc.assignedTruckId, String(truckId));
  console.log(`STEP 6 PASSED: Vehicle remaining capacity successfully reduced to ${updatedTruckDoc.remainingCapacityKg} kg`);

  // STEP 7: Try overbooking -> must be blocked
  // Create another load request of 700 kg (only 600 kg remaining on truck)
  const heavyReqRes = await request
    .post("/api/backhaul/requests")
    .set("Authorization", `Bearer ${supplierToken}`)
    .send({
      materialType: "Seeds",
      weightKg: 700,
      pickupLocation: "Mumbai",
      deliveryDestination: "Nashik",
      requiredDateTime: new Date().toISOString(),
      requiredVehicleType: "truck",
    });
  assert.equal(heavyReqRes.status, 201);
  const heavyRequestId = heavyReqRes.body.request.id;

  // Attempt to assign 700 kg load to truck with 600 kg remaining
  const overbookRes = await request
    .post("/api/backhaul/assign")
    .set("Authorization", `Bearer ${driverToken}`)
    .send({
      tripId: truckId,
      requestId: heavyRequestId,
    });

  assert.equal(overbookRes.status, 400, "Overbooking must return 400 Bad Request");
  assert.equal(overbookRes.body.error, "overbooking_prevented");
  console.log("STEP 7 PASSED: Overbooking attempt was strictly blocked with 'overbooking_prevented'");

  // Verify capacity was NOT deducted
  const truckAfterOverbook = await BackhaulTruck.findById(truckId);
  assert.equal(truckAfterOverbook.remainingCapacityKg, 600, "Capacity must remain 600 kg");

  // STEP 8: Try incompatible route/capacity -> must not match
  // Load for Delhi -> Agra route
  const incompatibleReqRes = await request
    .post("/api/backhaul/requests")
    .set("Authorization", `Bearer ${supplierToken}`)
    .send({
      materialType: "Agri Supplies",
      weightKg: 200,
      pickupLocation: "Delhi",
      deliveryDestination: "Agra",
      requiredDateTime: new Date().toISOString(),
      requiredVehicleType: "truck",
    });
  assert.equal(incompatibleReqRes.status, 201);
  const incompRequestId = incompatibleReqRes.body.request.id;

  // Run matching for our Mumbai -> Nashik truck
  const matchIncompatRes = await request
    .post("/api/backhaul/match")
    .set("Authorization", `Bearer ${driverToken}`)
    .send({ tripId: truckId });

  const foundIncompat = matchIncompatRes.body.matches.some((m) => m.requestId === incompRequestId);
  assert.equal(foundIncompat, false, "Incompatible Delhi -> Agra request must NOT match Mumbai -> Nashik truck");
  console.log("STEP 8 PASSED: Incompatible route correctly rejected by matching engine");

  // STEP 9: Refresh/relogin -> data must persist
  const myTripsRes = await request
    .get("/api/backhaul/my-trips")
    .set("Authorization", `Bearer ${driverToken}`);
  assert.equal(myTripsRes.status, 200);
  const persistedTrip = myTripsRes.body.trips.find((t) => t.id === truckId || t._id === truckId);
  assert.ok(persistedTrip, "Driver's trip must persist across sessions");
  assert.equal(persistedTrip.remainingCapacityKg, 600);

  const assignmentsListRes = await request
    .get("/api/backhaul/assignments")
    .set("Authorization", `Bearer ${driverToken}`);
  assert.equal(assignmentsListRes.status, 200);
  const persistedAssignment = assignmentsListRes.body.assignments.find((a) => a.tripId === truckId);
  assert.ok(persistedAssignment, "Backhaul assignment must persist in assignments list");
  console.log("STEP 9 PASSED: Data successfully persisted across queries and relogin tokens");

  // STEP 10: Verify status changes correctly (ACCEPTED -> IN_TRANSIT -> DELIVERED)
  const inTransitRes = await request
    .patch(`/api/backhaul/assignments/${assignment.assignmentId}/status`)
    .set("Authorization", `Bearer ${driverToken}`)
    .send({ status: "IN_TRANSIT" });

  assert.equal(inTransitRes.status, 200);
  assert.equal(inTransitRes.body.assignment.status, "IN_TRANSIT");

  // Verify MongoDB documents updated
  const inTransitTruck = await BackhaulTruck.findById(truckId);
  assert.equal(inTransitTruck.status, "IN_TRANSIT");
  const inTransitReq = await BackhaulRequest.findById(requestId);
  assert.equal(inTransitReq.status, "IN_TRANSIT");

  // Advance to DELIVERED
  const deliveredRes = await request
    .patch(`/api/backhaul/assignments/${assignment.assignmentId}/status`)
    .set("Authorization", `Bearer ${driverToken}`)
    .send({ status: "DELIVERED" });

  assert.equal(deliveredRes.status, 200);
  assert.equal(deliveredRes.body.assignment.status, "DELIVERED");

  // Verify MongoDB documents updated to DELIVERED
  const deliveredTruck = await BackhaulTruck.findById(truckId);
  assert.equal(deliveredTruck.status, "DELIVERED");
  const deliveredReq = await BackhaulRequest.findById(requestId);
  assert.equal(deliveredReq.status, "DELIVERED");
  console.log("STEP 10 PASSED: Lifecycle state progression (ACCEPTED -> IN_TRANSIT -> DELIVERED) verified in MongoDB");

  // Also verify CANCELLED scenario restores capacity atomically
  // Create a 2nd trip & request to test cancellation capacity restoration
  const trip2Res = await request
    .post("/api/backhaul/trucks")
    .set("Authorization", `Bearer ${driverToken}`)
    .send({
      origin: "Pune",
      destination: "Solapur",
      totalCapacityKg: 800,
      vehicleNumber: "MH14XY1234",
      vehicleType: "truck",
      departureDateTime: new Date().toISOString(),
    });
  const truck2Id = trip2Res.body.truck.id;

  const req2Res = await request
    .post("/api/backhaul/requests")
    .set("Authorization", `Bearer ${supplierToken}`)
    .send({
      materialType: "FMCG",
      weightKg: 350,
      pickupLocation: "Pune",
      deliveryDestination: "Solapur",
      requiredDateTime: new Date().toISOString(),
      requiredVehicleType: "truck",
    });
  const req2Id = req2Res.body.request.id;

  const assign2Res = await request
    .post("/api/backhaul/assign")
    .set("Authorization", `Bearer ${driverToken}`)
    .send({ tripId: truck2Id, requestId: req2Id });
  assert.equal(assign2Res.status, 201);
  const truck2Mid = await BackhaulTruck.findById(truck2Id);
  assert.equal(truck2Mid.remainingCapacityKg, 450);

  // Now cancel the assignment
  const cancelRes = await request
    .patch(`/api/backhaul/assignments/${assign2Res.body.assignment.assignmentId}/status`)
    .set("Authorization", `Bearer ${driverToken}`)
    .send({ status: "CANCELLED", cancellationReason: "Load rescheduled" });
  assert.equal(cancelRes.status, 200);

  // Verify capacity restored back to 800 kg
  const truck2Restored = await BackhaulTruck.findById(truck2Id);
  assert.equal(truck2Restored.remainingCapacityKg, 800, "Cancelled assignment must restore truck capacity back to 800 kg");
  console.log("BONUS VERIFICATION PASSED: Cancellation restores vehicle capacity atomically in MongoDB");

  // Disconnect MongoDB cleanly
  await mongoose.disconnect();
  console.log("✅ ALL 10 RETURN-LOAD / BACKHAUL MATCHING ENGINE REQUIREMENTS VERIFIED SUCCESSFULLY!");
});
