import mongoose from "mongoose";

export const DEV_ORDERS = new Map();
export const DEV_SHIPMENTS = new Map();

export function createDevOrder(data) {
  const objectId = (data._id && mongoose.Types.ObjectId.isValid(data._id))
    ? new mongoose.Types.ObjectId(String(data._id))
    : (data.id && mongoose.Types.ObjectId.isValid(data.id))
      ? new mongoose.Types.ObjectId(String(data.id))
      : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const random = Math.random().toString(36).slice(2, 8).toUpperCase();
  const orderNumber = data.orderNumber || `KR-${dateStr}-${random}`;

  const items = Array.isArray(data.items) ? data.items : [];
  const primaryItem = items[0] || {};
  const order = {
    _id: objectId,
    id: idStr,
    orderId: orderNumber,
    orderNumber,
    buyerId: data.buyerId,
    sellerId: data.sellerId,
    farmerId: data.farmerId || undefined,
    wholesalerId: data.wholesalerId || undefined,
    retailerId: data.retailerId || undefined,
    produceId: data.produceId || primaryItem.produceId || undefined,
    listingId: data.listingId || primaryItem.listingId || undefined,
    crop: data.crop || primaryItem.cropName || "Produce",
    cropName: data.cropName || primaryItem.cropName || "Produce",
    quantity: data.quantity !== undefined ? data.quantity : (primaryItem.quantity || items.reduce((acc, i) => acc + (Number(i.quantity) || 0), 0)),
    unit: data.unit || primaryItem.unit || "kg",
    price: data.price !== undefined ? data.price : (primaryItem.unitPrice || primaryItem.price || 0),
    items,
    subtotal: Number(data.subtotal) || 0,
    deliveryFee: Number(data.deliveryFee) || 0,
    totalAmount: Number(data.totalAmount) || Number(data.subtotal) || 0,
    status: data.status || "confirmed",
    deliveryStatus: data.deliveryStatus || "CREATED",
    pickupAddress: data.pickupAddress || "",
    deliveryAddress: data.deliveryAddress || "",
    deliveryCoordinates: data.deliveryCoordinates || { type: "Point", coordinates: [0, 0] },
    pickupCoordinates: data.pickupCoordinates || [0, 0],
    notes: data.notes || "",
    pickupOtp: data.pickupOtp || null,
    deliveryOtp: data.deliveryOtp || null,
    pickedUp: data.pickedUp || false,
    pickedUpAt: data.pickedUpAt || null,
    delivered: data.delivered || false,
    deliveredAt: data.deliveredAt || null,
    settled: data.settled || false,
    settledAt: data.settledAt || null,
    completed: data.completed || false,
    completedAt: data.completedAt || null,
    advanceAmount: Number(data.advanceAmount) || 0,
    remainingAmount: Number(data.remainingAmount) || 0,
    payment: data.payment || {
      status: "unpaid",
      amount: data.totalAmount || 0,
      advanceAmount: Number(data.advanceAmount) || 0,
      remainingAmount: Number(data.remainingAmount) || 0,
      method: "cash",
      transactionReference: "",
    },
    settlement: data.settlement || {
      status: data.deliveryStatus === "SETTLED" ? "SETTLED" : "pending",
      orderTotal: Number(data.totalAmount) || Number(data.subtotal) || 0,
      advancePaid: Number(data.advanceAmount) || 0,
      remainingAmount: Number(data.remainingAmount) || 0,
      paymentStatus: data.deliveryStatus === "SETTLED" ? "SETTLED" : "pending",
      transactionReference: "",
      farmerEarnings: Number(data.totalAmount || data.subtotal || 0) - (Number(data.deliveryFee) || 0),
      buyerPayment: Number(data.totalAmount) || Number(data.subtotal) || 0,
      logisticsFee: Number(data.deliveryFee) || 0,
      logisticsPaymentStatus: data.deliveryStatus === "SETTLED" ? "SETTLED" : "pending",
      settledAt: data.settledAt || null,
    },
    statusLog: Array.isArray(data.statusLog) ? data.statusLog : [{ status: data.status || "confirmed", note: "Order created." }],
    createdAt: data.createdAt || new Date(),
    updatedAt: data.updatedAt || new Date(),
    toJSON() {
      return { ...this, id: this.id || this._id.toString(), orderId: this.orderNumber || this.id };
    },
  };

  DEV_ORDERS.set(idStr, order);
  DEV_ORDERS.set(orderNumber, order);
  return order;
}

export function findDevOrderById(id) {
  if (!id) return null;
  return DEV_ORDERS.get(String(id)) || null;
}

export function findDevOrdersByBuyer(buyerId) {
  const bId = String(buyerId);
  const result = [];
  const seen = new Set();
  for (const order of DEV_ORDERS.values()) {
    if (!seen.has(order.id) && String(order.buyerId) === bId) {
      seen.add(order.id);
      result.push(order);
    }
  }
  return result;
}

export function findDevOrdersBySeller(sellerId) {
  const sId = String(sellerId);
  const result = [];
  const seen = new Set();
  for (const order of DEV_ORDERS.values()) {
    if (!seen.has(order.id) && String(order.sellerId) === sId) {
      seen.add(order.id);
      result.push(order);
    }
  }
  return result;
}

export function createDevShipment(data) {
  const objectId = (data._id && mongoose.Types.ObjectId.isValid(data._id))
    ? new mongoose.Types.ObjectId(String(data._id))
    : (data.id && mongoose.Types.ObjectId.isValid(data.id))
      ? new mongoose.Types.ObjectId(String(data.id))
      : new mongoose.Types.ObjectId();
  const idStr = objectId.toString();

  const random = Math.random().toString(36).slice(2, 8).toUpperCase();
  const trackingNumber = data.trackingNumber || `SH-${random}`;

  const shipment = {
    _id: objectId,
    id: idStr,
    shipmentId: trackingNumber,
    orderId: data.orderId,
    orderNumber: data.orderNumber || (data.orderId?.orderNumber || ""),
    sellerId: data.sellerId,
    buyerId: data.buyerId,
    farmerId: data.farmerId || undefined,
    wholesalerId: data.wholesalerId || undefined,
    retailerId: data.retailerId || undefined,
    produceId: data.produceId || undefined,
    crop: data.crop || data.cropName || "",
    cropName: data.cropName || data.crop || "",
    quantity: data.quantity !== undefined ? data.quantity : 0,
    unit: data.unit || "kg",
    logisticsPartnerId: data.logisticsPartnerId || null,
    driverName: data.driverName || "",
    vehicleNumber: data.vehicleNumber || "",
    trackingNumber,
    status: data.status || "assigned",
    deliveryStatus: data.deliveryStatus || "ASSIGNED",
    pickedUp: Boolean(data.pickedUp),
    delivered: Boolean(data.delivered),
    pickupAddress: data.pickupAddress || data.pickupLocation || "",
    pickupLocation: data.pickupLocation || data.pickupAddress || "",
    deliveryAddress: data.deliveryAddress || data.deliveryLocation || "",
    deliveryLocation: data.deliveryLocation || data.deliveryAddress || "",
    pickupOtp: data.pickupOtp || "",
    deliveryOtp: data.deliveryOtp || "",
    pickupCoordinates: Array.isArray(data.pickupCoordinates) ? data.pickupCoordinates : [0, 0],
    deliveryCoordinates: Array.isArray(data.deliveryCoordinates) ? data.deliveryCoordinates : [0, 0],
    // Live vehicle GPS position ([lat, lng]) used by the tracking routes to draw
    // the truck marker on the map. Mirrors NavigationTrip.currentLocation.
    currentLocation: data.currentLocation || null,
    scheduledPickupAt: data.scheduledPickupAt || null,
    scheduledDeliveryAt: data.scheduledDeliveryAt || null,
    pickupOtpVerified: Boolean(data.pickupOtpVerified),
    deliveryOtpVerified: Boolean(data.deliveryOtpVerified),
    trackingEvents: Array.isArray(data.trackingEvents)
      ? data.trackingEvents
      : [{ type: "created", status: data.status || "assigned", note: "Shipment created", actor: "system", at: new Date() }],
    createdAt: data.createdAt || new Date(),
    updatedAt: data.updatedAt || new Date(),
    toJSON() {
      return { ...this, id: this.id || this._id.toString(), shipmentId: this.trackingNumber || this.id };
    },
  };

  DEV_SHIPMENTS.set(idStr, shipment);
  DEV_SHIPMENTS.set(trackingNumber, shipment);
  if (data.orderId) {
    DEV_SHIPMENTS.set(`order_${data.orderId}`, shipment);
  }
  return shipment;
}

export function updateDevOrderStatus(orderId, deliveryStatus, note = "", actor = "system") {
  const order = findDevOrderById(orderId);
  const shipment = findDevShipmentByOrderId(orderId);
  if (order) {
    order.deliveryStatus = deliveryStatus;
    order.updatedAt = new Date();
    if (Array.isArray(order.statusLog)) {
      order.statusLog.push({ status: deliveryStatus, note, at: new Date() });
    }
  }
  if (shipment) {
    shipment.deliveryStatus = deliveryStatus;
    shipment.updatedAt = new Date();
    if (deliveryStatus === "PICKED_UP") shipment.pickedUp = true;
    if (deliveryStatus === "DELIVERED" || deliveryStatus === "COMPLETED") shipment.delivered = true;
    if (Array.isArray(shipment.trackingEvents)) {
      shipment.trackingEvents.push({ type: deliveryStatus.toLowerCase(), status: deliveryStatus, note, actor, at: new Date() });
    }
  }
  return { order, shipment };
}

export function findDevShipmentById(id) {
  if (!id) return null;
  return DEV_SHIPMENTS.get(String(id)) || null;
}

export function findDevShipmentByOrderId(orderId) {
  if (!orderId) return null;
  return DEV_SHIPMENTS.get(`order_${orderId}`) || null;
}

export function getAllDevShipments() {
  const result = [];
  const seen = new Set();
  for (const sh of DEV_SHIPMENTS.values()) {
    if (!seen.has(sh.id)) {
      seen.add(sh.id);
      result.push(sh);
    }
  }
  return result;
}

// ----------------------------------------------------------------
// Seed 3 Realistic Logistic Delivery Task Records for Demo/Dashboard
// ----------------------------------------------------------------
export function seedDevOrdersAndShipments() {
  const farmer1 = DEV_USERS.get("9899000001") || { _id: "650000000000000000000001", name: "Ramesh Patel" };
  const farmer2 = DEV_USERS.get("9899000002") || { _id: "650000000000000000000002", name: "Kuldeep Sharma" };
  const wholesaler = DEV_USERS.get("9899000003") || { _id: "650000000000000000000003", name: "Suresh Aggarwal" };
  const retailer = DEV_USERS.get("9899000004") || { _id: "650000000000000000000004", name: "Anita Verma" };
  const logistics = DEV_USERS.get("9899000005") || { _id: "650000000000000000000005", name: "Vikram Singh" };

  // Task 1: Tomato Delivery — 1,000 kg (In Transit / Live GPS)
  const tomatoOrder = createDevOrder({
    _id: "65a000000000000000000001",
    orderNumber: "KR-20260906-TOMATO",
    buyerId: wholesaler._id,
    sellerId: farmer1._id,
    items: [
      {
        cropName: "Tomato",
        variety: "Hybrid Abhinav",
        quantity: 1000,
        unit: "kg",
        unitPrice: 18,
        lineTotal: 18000,
      },
    ],
    subtotal: 18000,
    deliveryFee: 1200,
    totalAmount: 19200,
    status: "confirmed",
    deliveryStatus: "IN_TRANSIT",
    pickupAddress: "Patel Farm Gate, Dindori Road, Nashik, Maharashtra",
    deliveryAddress: "Shed 4, Azadpur APMC Central Hub, North Delhi",
    pickupCoordinates: [19.9975, 73.7898],
    deliveryCoordinates: { type: "Point", coordinates: [77.1724, 28.7087] },
    pickupOtp: "4192",
    deliveryOtp: "8301",
    payment: { status: "escrow", amount: 19200, method: "upi" },
    statusLog: [
      { status: "confirmed", note: "Forward contract confirmed by wholesaler Suresh Aggarwal." },
      { status: "at_pickup", note: "Driver Vikram arrived at Nashik farm gate." },
      { status: "in_transit", note: "1,000 kg Grade-A Tomato dispatched towards Azadpur APMC." },
    ],
  });

  createDevShipment({
    _id: "65b000000000000000000001",
    orderId: tomatoOrder._id,
    sellerId: farmer1._id,
    buyerId: wholesaler._id,
    logisticsPartnerId: logistics._id,
    driverName: "Vikram Singh",
    vehicleNumber: "DL-1LAB-4492",
    trackingNumber: "SH-DEMO-TOMATO",
    status: "in_transit",
    deliveryStatus: "IN_TRANSIT",
    pickedUp: true,
    delivered: false,
    pickupAddress: "Patel Farm Gate, Dindori Road, Nashik, Maharashtra",
    deliveryAddress: "Shed 4, Azadpur APMC Central Hub, North Delhi",
    pickupCoordinates: [19.9975, 73.7898],
    deliveryCoordinates: [28.7087, 77.1724],
    currentLocation: [25.7904, 78.1109],
    trackingEvents: [
      { type: "created", status: "assigned", note: "Shipment task assigned to driver Vikram Singh.", actor: "system", at: new Date(Date.now() - 14400000) },
      { type: "at_pickup", status: "at_pickup", note: "Driver arrived at Nashik farm gate.", actor: "logistics", at: new Date(Date.now() - 10800000) },
      { type: "picked_up", status: "in_transit", note: "1,000 kg Tomato loaded and verified. En route to Delhi.", actor: "logistics", at: new Date(Date.now() - 7200000) },
    ],
  });

  // Task 2: Red Onion Delivery — 2,000 kg (En Route to Pickup)
  const onionOrder = createDevOrder({
    _id: "65a000000000000000000002",
    orderNumber: "KR-20260906-ONION",
    buyerId: wholesaler._id,
    sellerId: farmer1._id,
    items: [
      {
        cropName: "Onion",
        variety: "Nashik Red",
        quantity: 2000,
        unit: "kg",
        unitPrice: 24,
        lineTotal: 48000,
      },
    ],
    subtotal: 48000,
    deliveryFee: 2400,
    totalAmount: 50400,
    status: "confirmed",
    deliveryStatus: "EN_ROUTE_TO_PICKUP",
    pickupAddress: "Lasalgaon APMC Mandi, Nashik, Maharashtra",
    deliveryAddress: "Vashi APMC Central Terminal, Navi Mumbai, Maharashtra",
    pickupCoordinates: [20.1472, 74.2251],
    deliveryCoordinates: { type: "Point", coordinates: [72.9980, 19.0760] },
    pickupOtp: "5824",
    deliveryOtp: "1947",
    payment: { status: "escrow", amount: 50400, method: "upi" },
    statusLog: [
      { status: "confirmed", note: "Order placed for 2,000 kg Nashik Red Onion." },
      { status: "assigned", note: "Logistics vehicle dispatched for mandi collection." },
    ],
  });

  createDevShipment({
    _id: "65b000000000000000000002",
    orderId: onionOrder._id,
    sellerId: farmer1._id,
    buyerId: wholesaler._id,
    logisticsPartnerId: logistics._id,
    driverName: "Vikram Singh",
    vehicleNumber: "DL-1LAB-4492",
    trackingNumber: "SH-DEMO-ONION",
    status: "at_pickup",
    deliveryStatus: "EN_ROUTE_TO_PICKUP",
    pickedUp: false,
    delivered: false,
    pickupAddress: "Lasalgaon APMC Mandi, Nashik, Maharashtra",
    deliveryAddress: "Vashi APMC Central Terminal, Navi Mumbai, Maharashtra",
    pickupCoordinates: [20.1472, 74.2251],
    deliveryCoordinates: [19.0760, 72.9980],
    currentLocation: [20.1083, 74.1532],
    trackingEvents: [
      { type: "created", status: "assigned", note: "Shipment assigned for Lasalgaon mandi pickup.", actor: "system", at: new Date(Date.now() - 3600000) },
      { type: "at_pickup", status: "at_pickup", note: "Driver en route to Lasalgaon pickup terminal.", actor: "logistics", at: new Date(Date.now() - 1800000) },
    ],
  });

  // Task 3: Royal Delicious Apple Delivery — 200 kg (Delivered / Completed)
  const appleOrder = createDevOrder({
    _id: "65a000000000000000000003",
    orderNumber: "ORD-DEMO-APPLE-01",
    buyerId: retailer._id,
    sellerId: farmer2._id,
    items: [
      {
        cropName: "Apple",
        variety: "Royal Delicious",
        quantity: 200,
        unit: "kg",
        unitPrice: 85,
        lineTotal: 17000,
      },
    ],
    subtotal: 17000,
    deliveryFee: 350,
    totalAmount: 17350,
    status: "delivered",
    deliveryStatus: "DELIVERED",
    pickupAddress: "Kotkhai Apple Belt, Shimla, Himachal Pradesh",
    deliveryAddress: "Block D, South Extension Part II, New Delhi",
    pickupCoordinates: [31.1048, 77.1734],
    deliveryCoordinates: { type: "Point", coordinates: [77.2219, 28.5708] },
    pickupOtp: "7712",
    deliveryOtp: "3390",
    payment: { status: "released", amount: 17350, method: "upi" },
    statusLog: [
      { status: "confirmed", note: "Order placed by retailer Anita Verma." },
      { status: "in_transit", note: "Dispatched from Shimla orchard." },
      { status: "delivered", note: "Delivered to South Extension store." },
    ],
  });

  createDevShipment({
    _id: "65b000000000000000000003",
    orderId: appleOrder._id,
    sellerId: farmer2._id,
    buyerId: retailer._id,
    logisticsPartnerId: logistics._id,
    driverName: "Vikram Singh",
    vehicleNumber: "DL-1LAB-4492",
    trackingNumber: "SH-DEMO-APPLE",
    status: "delivered",
    deliveryStatus: "DELIVERED",
    pickedUp: true,
    delivered: true,
    pickupAddress: "Kotkhai Apple Belt, Shimla, Himachal Pradesh",
    deliveryAddress: "Block D, South Extension Part II, New Delhi",
    pickupCoordinates: [31.1048, 77.1734],
    deliveryCoordinates: [28.5708, 77.2219],
    trackingEvents: [
      { type: "created", status: "assigned", note: "Shipment assigned for apple delivery.", actor: "system", at: new Date(Date.now() - 86400000) },
      { type: "picked_up", status: "in_transit", note: "Goods picked up from Shimla.", actor: "logistics", at: new Date(Date.now() - 43200000) },
      { type: "delivered", status: "delivered", note: "Successfully delivered to FreshChoice Mart Delhi.", actor: "logistics", at: new Date(Date.now() - 3600000) },
    ],
  });

  // Demo Farmer (8825326369) active farm-to-hub deliveries so the Farmer
  // Dashboard "Orders & Live Delivery Tracking" section and map are populated.
  const demoFarmer = DEV_USERS.get("8825326369");
  const demoFarmerSeed = () => ({
    _id: (demoFarmer && demoFarmer._id) || "6a9d298274ff2e5b7f463ac3",
    name: (demoFarmer && demoFarmer.name) || "Chandan (Demo User)",
  });

  // Task 4: Paddy Delivery — 1,250 kg (In Transit / Live GPS)
  const paddyOrder = createDevOrder({
    _id: "65a000000000000000000004",
    orderNumber: "KR-20260906-PADDY",
    buyerId: wholesaler._id,
    sellerId: demoFarmerSeed()._id,
    items: [
      {
        cropName: "Paddy",
        variety: "IR-64",
        quantity: 1250,
        unit: "kg",
        unitPrice: 22,
        lineTotal: 27500,
      },
    ],
    subtotal: 27500,
    deliveryFee: 900,
    totalAmount: 28400,
    status: "confirmed",
    deliveryStatus: "IN_TRANSIT",
    pickupAddress: "Demo Farm Gate, Namkum Road, Ranchi, Jharkhand",
    deliveryAddress: "Ranchi Mandi Wholesale Sourcing Point, Jharkhand",
    pickupCoordinates: [23.3401, 85.3062],
    deliveryCoordinates: { type: "Point", coordinates: [85.3096, 23.3441] },
    pickupOtp: {
      code: "6123",
      hashedCode: "seeded",
      generatedAt: new Date(Date.now() - 2700000),
      expiresAt: new Date(Date.now() + 900000),
      attempts: 1,
      maxAttempts: 5,
      status: "verified",
      verified: true,
      verifiedAt: new Date(Date.now() - 1800000),
      verifiedBy: logistics._id,
    },
    deliveryOtp: {
      code: "7815",
      hashedCode: "seeded",
      generatedAt: new Date(Date.now() - 1800000),
      expiresAt: new Date(Date.now() + 900000),
      attempts: 0,
      maxAttempts: 5,
      status: "pending",
      verified: false,
      verifiedAt: null,
      verifiedBy: null,
    },
    payment: { status: "escrow", amount: 28400, method: "upi" },
    statusLog: [
      { status: "confirmed", note: "Auctioned as a forward sale to wholesale buyer." },
      { status: "assigned", note: "Truck JH-01-MX-3020 assigned for farm pickup." },
      { status: "in_transit", note: "Driver en route to Ranchi Mandi hub." },
    ],
  });

  createDevShipment({
    _id: "65b000000000000000000004",
    orderId: paddyOrder._id,
    sellerId: demoFarmerSeed()._id,
    buyerId: wholesaler._id,
    logisticsPartnerId: logistics._id,
    driverName: "Vikram Singh",
    vehicleNumber: "DL-1LAB-4492",
    trackingNumber: "SH-DEMO-PADDY",
    status: "in_transit",
    deliveryStatus: "IN_TRANSIT",
    pickedUp: true,
    delivered: false,
    pickupOtpVerified: true,
    deliveryOtpVerified: false,
    pickupAddress: "Demo Farm Gate, Namkum Road, Ranchi, Jharkhand",
    deliveryAddress: "Ranchi Mandi Wholesale Sourcing Point, Jharkhand",
    pickupCoordinates: [23.3401, 85.3062],
    deliveryCoordinates: [23.3441, 85.3096],
    currentLocation: [23.3325, 85.2801],
    scheduledPickupAt: new Date(Date.now() - 3600000),
    scheduledDeliveryAt: new Date(Date.now() + 50 * 60000),
    trackingEvents: [
      { type: "created", status: "assigned", note: "Shipment assigned for Ranchi mandi delivery.", actor: "system", at: new Date(Date.now() - 3600000) },
      { type: "pickup_otp_verified", status: "in_transit", note: "Pickup OTP verified. Paddy collected from farm.", actor: "logistics", at: new Date(Date.now() - 1800000) },
    ],
  });

  // Task 5: Wheat Delivery — 2,000 kg (En Route to Pickup)
  const wheatOrder = createDevOrder({
    _id: "65a000000000000000000005",
    orderNumber: "KR-20260906-WHEAT",
    buyerId: wholesaler._id,
    sellerId: demoFarmerSeed()._id,
    items: [
      {
        cropName: "Wheat",
        variety: "Lok-1",
        quantity: 2000,
        unit: "kg",
        unitPrice: 21,
        lineTotal: 42000,
      },
    ],
    subtotal: 42000,
    deliveryFee: 1100,
    totalAmount: 43100,
    status: "confirmed",
    deliveryStatus: "EN_ROUTE_TO_PICKUP",
    pickupAddress: "Demo Farm Godown, Bariatu Road, Ranchi, Jharkhand",
    deliveryAddress: "Ranchi Mandi Wholesale Sourcing Point, Jharkhand",
    pickupCoordinates: [23.3552, 85.3248],
    deliveryCoordinates: { type: "Point", coordinates: [85.3096, 23.3441] },
    pickupOtp: null,
    deliveryOtp: null,
    payment: { status: "escrow", amount: 43100, method: "upi" },
    statusLog: [
      { status: "confirmed", note: "Wheat forward sale accepted at farmer's reserve." },
      { status: "assigned", note: "Driver scheduled to collect from farm godown." },
    ],
  });

  createDevShipment({
    _id: "65b000000000000000000005",
    orderId: wheatOrder._id,
    sellerId: demoFarmerSeed()._id,
    buyerId: wholesaler._id,
    logisticsPartnerId: logistics._id,
    driverName: "Vikram Singh",
    vehicleNumber: "JH-01-MX-3020",
    trackingNumber: "SH-DEMO-WHEAT",
    status: "at_pickup",
    deliveryStatus: "EN_ROUTE_TO_PICKUP",
    pickedUp: false,
    delivered: false,
    pickupOtpVerified: false,
    deliveryOtpVerified: false,
    pickupAddress: "Demo Farm Godown, Bariatu Road, Ranchi, Jharkhand",
    deliveryAddress: "Ranchi Mandi Wholesale Sourcing Point, Jharkhand",
    pickupCoordinates: [23.3552, 85.3248],
    deliveryCoordinates: [23.3441, 85.3096],
    currentLocation: [23.3667, 85.3016],
    scheduledPickupAt: new Date(Date.now() + 40 * 60000),
    scheduledDeliveryAt: new Date(Date.now() + 4 * 3600000),
    trackingEvents: [
      { type: "created", status: "assigned", note: "Shipment assigned for farm godown pickup.", actor: "system", at: new Date(Date.now() - 1800000) },
    ],
  });

  // Task 6: Fresh Vegetables Delivery — 450 kg (Out for Delivery, OTP gate ready)
  const vegOrder = createDevOrder({
    _id: "65a000000000000000000006",
    orderNumber: "KR-20260906-VEG",
    buyerId: retailer._id,
    sellerId: demoFarmerSeed()._id,
    items: [
      {
        cropName: "Mixed Vegetables",
        variety: "Seasonal Basket",
        quantity: 450,
        unit: "kg",
        unitPrice: 28,
        lineTotal: 12600,
      },
    ],
    subtotal: 12600,
    deliveryFee: 400,
    totalAmount: 13000,
    status: "confirmed",
    deliveryStatus: "OUT_FOR_DELIVERY",
    pickupAddress: "Demo Farm Packhouse, Hinoo, Ranchi, Jharkhand",
    deliveryAddress: "Chandan Fresh Mart, Lalpur Road, Ranchi, Jharkhand",
    pickupCoordinates: [23.3728, 85.3306],
    deliveryCoordinates: { type: "Point", coordinates: [85.3205, 23.3692] },
    pickupOtp: {
      code: "7306",
      hashedCode: "seeded",
      generatedAt: new Date(Date.now() - 5400000),
      expiresAt: new Date(Date.now() + 900000),
      attempts: 1,
      maxAttempts: 5,
      status: "verified",
      verified: true,
      verifiedAt: new Date(Date.now() - 2700000),
      verifiedBy: logistics._id,
    },
    deliveryOtp: {
      code: "5149",
      hashedCode: "seeded",
      generatedAt: new Date(Date.now() - 900000),
      expiresAt: new Date(Date.now() + 900000),
      attempts: 0,
      maxAttempts: 5,
      status: "pending",
      verified: false,
      verifiedAt: null,
      verifiedBy: null,
    },
    payment: { status: "escrow", amount: 13000, method: "cash" },
    statusLog: [
      { status: "confirmed", note: "Basket order placed by local retailer." },
      { status: "assigned", note: "Delivery van assigned for retail drop." },
      { status: "in_transit", note: "Goods dispatched towards Lalpur retail store." },
      { status: "out_for_delivery", note: "Closing in on the retail drop point." },
    ],
  });

  createDevShipment({
    _id: "65b000000000000000000006",
    orderId: vegOrder._id,
    sellerId: demoFarmerSeed()._id,
    buyerId: retailer._id,
    logisticsPartnerId: logistics._id,
    driverName: "Vikram Singh",
    vehicleNumber: "JH-01-MX-3020",
    trackingNumber: "SH-DEMO-VEG",
    status: "out_for_delivery",
    deliveryStatus: "OUT_FOR_DELIVERY",
    pickedUp: true,
    delivered: false,
    pickupOtpVerified: true,
    deliveryOtpVerified: false,
    pickupAddress: "Demo Farm Packhouse, Hinoo, Ranchi, Jharkhand",
    deliveryAddress: "Chandan Fresh Mart, Lalpur Road, Ranchi, Jharkhand",
    pickupCoordinates: [23.3728, 85.3306],
    deliveryCoordinates: [23.3692, 85.3205],
    currentLocation: [23.3661, 85.3139],
    scheduledPickupAt: new Date(Date.now() - 5400000),
    scheduledDeliveryAt: new Date(Date.now() + 25 * 60000),
    trackingEvents: [
      { type: "created", status: "assigned", note: "Delivery van assigned for retail drop.", actor: "system", at: new Date(Date.now() - 5400000) },
      { type: "pickup_otp_verified", status: "in_transit", note: "Pickup OTP verified at farm packhouse.", actor: "logistics", at: new Date(Date.now() - 2700000) },
      { type: "out_for_delivery", status: "out_for_delivery", note: "Closing in on the Lalpur retail drop point.", actor: "logistics", at: new Date(Date.now() - 900000) },
    ],
  });

  // Task 7: Mustard Seeds Delivery — 300 kg (Completed / Remote OTP delivery)
  const mustardOrder = createDevOrder({
    _id: "65a000000000000000000007",
    orderNumber: "KR-20260906-MUSTARD",
    buyerId: wholesaler._id,
    sellerId: demoFarmerSeed()._id,
    items: [
      {
        cropName: "Mustard Seeds",
        variety: "Pusa Bold",
        quantity: 300,
        unit: "kg",
        unitPrice: 55,
        lineTotal: 16500,
      },
    ],
    subtotal: 16500,
    deliveryFee: 600,
    totalAmount: 17100,
    status: "completed",
    deliveryStatus: "COMPLETED",
    pickupAddress: "Demo Farm Storage, Kanke Road, Ranchi, Jharkhand",
    deliveryAddress: "Ranchi Mandi Wholesale Sourcing Point, Jharkhand",
    pickupCoordinates: [23.4342, 85.3243],
    deliveryCoordinates: { type: "Point", coordinates: [85.3096, 23.3441] },
    pickupOtp: {
      code: "8802",
      hashedCode: "seeded",
      generatedAt: new Date(Date.now() - 172800000),
      expiresAt: new Date(Date.now() - 160200000),
      attempts: 2,
      maxAttempts: 5,
      status: "verified",
      verified: true,
      verifiedAt: new Date(Date.now() - 129600000),
      verifiedBy: logistics._id,
    },
    deliveryOtp: {
      code: "6641",
      hashedCode: "seeded",
      generatedAt: new Date(Date.now() - 129600000),
      expiresAt: new Date(Date.now() - 86400000),
      attempts: 1,
      maxAttempts: 5,
      status: "verified",
      verified: true,
      verifiedAt: new Date(Date.now() - 86400000),
      verifiedBy: logistics._id,
    },
    payment: { status: "released", amount: 17100, method: "upi" },
    statusLog: [
      { status: "confirmed", note: "Mustard seeds accepted into mandi consignment." },
      { status: "assigned", note: "Shipment scheduled for mandi drop." },
      { status: "delivered", note: "Delivered to mandi. Escrow released to farmer." },
    ],
  });

  createDevShipment({
    _id: "65b000000000000000000007",
    orderId: mustardOrder._id,
    sellerId: demoFarmerSeed()._id,
    buyerId: wholesaler._id,
    logisticsPartnerId: logistics._id,
    driverName: "Vikram Singh",
    vehicleNumber: "JH-01-MX-3020",
    trackingNumber: "SH-DEMO-MUSTARD",
    status: "delivered",
    deliveryStatus: "COMPLETED",
    pickedUp: true,
    delivered: true,
    pickupOtpVerified: true,
    deliveryOtpVerified: true,
    pickupAddress: "Demo Farm Storage, Kanke Road, Ranchi, Jharkhand",
    deliveryAddress: "Ranchi Mandi Wholesale Sourcing Point, Jharkhand",
    pickupCoordinates: [23.4342, 85.3243],
    deliveryCoordinates: [23.3441, 85.3096],
    trackingEvents: [
      { type: "created", status: "assigned", note: "Shipment assigned for mandi drop.", actor: "system", at: new Date(Date.now() - 172800000) },
      { type: "pickup_otp_verified", status: "in_transit", note: "Pickup OTP verified at farm storage.", actor: "logistics", at: new Date(Date.now() - 129600000) },
      { type: "delivery_otp_verified", status: "delivered", note: "Delivery OTP verified at mandi. Escrow released.", actor: "logistics", at: new Date(Date.now() - 86400000) },
    ],
  });
}

import { DEV_USERS } from "./DevUserStore.js";

/**
 * Call this AFTER loadDevUsersFromDisk() so that seller/buyer ObjectIds
 * match the persisted accounts rather than the ephemeral import-time seeds.
 * The function uses Map.set (overwrite), so calling it multiple times is
 * idempotent — the same fixed demo record IDs are reused each time.
 */
export function seedDevDemoOrders() {
  seedDevOrdersAndShipments();
}

