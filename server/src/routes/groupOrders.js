import { Router } from "express";
import mongoose from "mongoose";
import GroupOrder from "../models/GroupOrder.js";
import Order from "../models/Order.js";
import Shipment from "../models/Shipment.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();

// Require authentication for all group order endpoints
router.use(authenticate);

// Shared in-memory store for dev/offline resilience
const FALLBACK_GROUP_ORDERS = [
  {
    id: "go_demo_101",
    _id: "go_demo_101",
    mode: "CONSUMER",
    cropName: "Onion",
    variety: "Nasik Red",
    targetQuantity: 100,
    currentQuantity: 72,
    unit: "kg",
    normalPrice: 30,
    groupPrice: 25,
    pickupLocation: "Green Park Community Gate 2, Delhi",
    deliveryDate: new Date(Date.now() + 86400000 * 3).toISOString(),
    creatorId: "dev_user_admin",
    creatorName: "Sharma Family",
    status: "active",
    members: [
      { userId: "dev_user_admin", userName: "Sharma Family", quantity: 8, unitPrice: 25, totalAmount: 200, joinedAt: new Date(Date.now() - 3600000 * 5).toISOString() },
      { userId: "dev_user_m1", userName: "Rajesh Kumar", quantity: 10, unitPrice: 25, totalAmount: 250, joinedAt: new Date(Date.now() - 3600000 * 4).toISOString() },
      { userId: "dev_user_m2", userName: "Pooja Verma", quantity: 7, unitPrice: 25, totalAmount: 175, joinedAt: new Date(Date.now() - 3600000 * 3).toISOString() },
      { userId: "dev_user_m3", userName: "Amit Patel", quantity: 10, unitPrice: 25, totalAmount: 250, joinedAt: new Date(Date.now() - 3600000 * 2).toISOString() },
      { userId: "dev_user_m4", userName: "Sunita Devi", quantity: 8, unitPrice: 25, totalAmount: 200, joinedAt: new Date(Date.now() - 3600000 * 1).toISOString() },
      { userId: "dev_user_m5", userName: "Vikas Singh", quantity: 10, unitPrice: 25, totalAmount: 250, joinedAt: new Date(Date.now() - 1800000).toISOString() },
      { userId: "dev_user_m6", userName: "Anil Gupta", quantity: 9, unitPrice: 25, totalAmount: 225, joinedAt: new Date(Date.now() - 900000).toISOString() },
      { userId: "dev_user_m7", userName: "Neha Roy", quantity: 10, unitPrice: 25, totalAmount: 250, joinedAt: new Date(Date.now() - 300000).toISOString() },
    ],
    orderId: null,
    shipmentId: null,
    createdAt: new Date().toISOString(),
  },
  {
    id: "go_demo_102",
    _id: "go_demo_102",
    mode: "KIRANA",
    cropName: "Potato",
    variety: "Jyoti Large",
    targetQuantity: 500,
    currentQuantity: 380,
    unit: "kg",
    normalPrice: 20,
    groupPrice: 16,
    pickupLocation: "Azadpur Sub-Wholesale Hub, Delhi",
    deliveryDate: new Date(Date.now() + 86400000 * 4).toISOString(),
    creatorId: "dev_user_k1",
    creatorName: "Gupta Kirana Store",
    status: "active",
    members: [
      { userId: "dev_user_k1", userName: "Gupta Kirana Store", quantity: 100, unitPrice: 16, totalAmount: 1600, joinedAt: new Date(Date.now() - 3600000 * 8).toISOString() },
      { userId: "dev_user_k2", userName: " ??????? General Store", quantity: 90, unitPrice: 16, totalAmount: 1440, joinedAt: new Date(Date.now() - 3600000 * 6).toISOString() },
      { userId: "dev_user_k3", userName: "Super Mart Retail", quantity: 100, unitPrice: 16, totalAmount: 1600, joinedAt: new Date(Date.now() - 3600000 * 4).toISOString() },
      { userId: "dev_user_k4", userName: "Verma Traders", quantity: 90, unitPrice: 16, totalAmount: 1440, joinedAt: new Date(Date.now() - 3600000 * 2).toISOString() },
    ],
    orderId: null,
    shipmentId: null,
    createdAt: new Date().toISOString(),
  },
];

// GET /api/group-orders
// List all active / available group orders (filtered optional by mode)
router.get("/", async (req, res) => {
  const { mode, crop } = req.query;

  if (mongoose.connection.readyState === 1) {
    try {
      const filter = {};
      if (mode && ["CONSUMER", "KIRANA"].includes(mode)) filter.mode = mode;
      if (crop) filter.cropName = new RegExp(crop.trim(), "i");
      const dbGroups = await GroupOrder.find(filter).sort({ createdAt: -1 });
      if (dbGroups.length > 0) {
        return res.json({ success: true, count: dbGroups.length, groupOrders: dbGroups });
      }
    } catch (err) {
      console.error("GroupOrder DB list error:", err.message);
    }
  }

  // Fallback / Demo data
  let filtered = [...FALLBACK_GROUP_ORDERS];
  if (mode && ["CONSUMER", "KIRANA"].includes(mode)) {
    filtered = filtered.filter((g) => g.mode === mode);
  }
  if (crop) {
    filtered = filtered.filter((g) => g.cropName.toLowerCase().includes(crop.trim().toLowerCase()));
  }
  return res.json({ success: true, count: filtered.length, groupOrders: filtered });
});

// GET /api/group-orders/:id
router.get("/:id", async (req, res) => {
  const { id } = req.params;
  if (mongoose.connection.readyState === 1) {
    try {
      const group = await GroupOrder.findById(id);
      if (group) return res.json({ success: true, groupOrder: group });
    } catch {
      // ignore
    }
  }

  const found = FALLBACK_GROUP_ORDERS.find((g) => String(g.id || g._id) === String(id));
  if (found) return res.json({ success: true, groupOrder: found });
  return res.status(404).json({ error: "not_found", message: "Group order not found." });
});

// POST /api/group-orders
// Create a new community group order
router.post("/", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const {
    mode,
    cropName,
    variety,
    targetQuantity,
    normalPrice,
    groupPrice,
    unit = "kg",
    pickupLocation,
    deliveryDate,
    initialQuantity,
  } = body;

  const errors = [];
  if (!["CONSUMER", "KIRANA"].includes(mode)) {
    errors.push("mode must be 'CONSUMER' or 'KIRANA'.");
  }
  if (!cropName || typeof cropName !== "string" || !cropName.trim()) {
    errors.push("cropName is required.");
  }
  const targetQtyNum = Number(targetQuantity);
  if (!Number.isFinite(targetQtyNum) || targetQtyNum <= 0) {
    errors.push("targetQuantity must be a positive number.");
  }
  const normPriceNum = Number(normalPrice);
  if (!Number.isFinite(normPriceNum) || normPriceNum <= 0) {
    errors.push("normalPrice must be a positive number.");
  }
  const grpPriceNum = Number(groupPrice);
  if (!Number.isFinite(grpPriceNum) || grpPriceNum <= 0 || grpPriceNum > normPriceNum) {
    errors.push("groupPrice must be a positive number less than or equal to normalPrice.");
  }

  const minMemberQty = mode === "CONSUMER" ? 1 : 10;
  const maxMemberQty = mode === "CONSUMER" ? 10 : 100;
  const initQtyNum = Number(initialQuantity || minMemberQty);

  if (!Number.isFinite(initQtyNum) || initQtyNum < minMemberQty || initQtyNum > maxMemberQty) {
    errors.push(
      `Your initial quantity must be between ${minMemberQty} and ${maxMemberQty} kg for ${mode} mode.`
    );
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: "validation", message: errors.join(" ") });
  }

  const userId = String(req.user._id || req.user.id);
  const userName = req.user.name || req.user.businessName || "Member";

  // Prevent duplicate active group order created by same user for same crop & mode
  const isDuplicateFallback = FALLBACK_GROUP_ORDERS.some(
    (g) =>
      g.creatorId === userId &&
      g.cropName.toLowerCase() === cropName.trim().toLowerCase() &&
      g.mode === mode &&
      g.status === "active"
  );

  if (isDuplicateFallback) {
    return res.status(409).json({
      error: "conflict",
      message: `You already have an active ${mode} group order for '${cropName}'.`,
    });
  }

  const deliveryD = deliveryDate
    ? new Date(deliveryDate)
    : new Date(Date.now() + 86400000 * 3);

  const initialMember = {
    userId,
    userName,
    quantity: initQtyNum,
    unitPrice: grpPriceNum,
    totalAmount: initQtyNum * grpPriceNum,
    joinedAt: new Date().toISOString(),
  };

  const isLockedImmediate = initQtyNum >= targetQtyNum;
  const status = isLockedImmediate ? "locked" : "active";

  const payload = {
    mode,
    cropName: cropName.trim(),
    variety: (variety || "").trim(),
    targetQuantity: targetQtyNum,
    currentQuantity: initQtyNum,
    unit,
    normalPrice: normPriceNum,
    groupPrice: grpPriceNum,
    pickupLocation: pickupLocation?.trim() || "Community Central Point",
    deliveryDate: deliveryD,
    creatorId: userId,
    creatorName: userName,
    status,
    members: [initialMember],
    orderId: isLockedImmediate ? `ORD-GRP-${Date.now()}` : null,
    shipmentId: isLockedImmediate ? `SHP-GRP-${Date.now()}` : null,
  };

  if (mongoose.connection.readyState === 1) {
    try {
      const dbCheck = await GroupOrder.findOne({
        creatorId: userId,
        cropName: new RegExp(`^${cropName.trim()}$`, "i"),
        mode,
        status: "active",
      });
      if (dbCheck) {
        return res.status(409).json({
          error: "conflict",
          message: `You already have an active ${mode} group order for '${cropName}'.`,
        });
      }

      const group = await GroupOrder.create(payload);

      // If target reached immediately upon creation, create shared order
      if (isLockedImmediate) {
        try {
          const sharedOrder = await Order.create({
            buyerId: userId,
            sellerId: new mongoose.Types.ObjectId(),
            items: [{
              listingId: new mongoose.Types.ObjectId(),
              cropName: group.cropName,
              quantity: group.currentQuantity,
              unit: group.unit,
              unitPrice: group.groupPrice,
              lineTotal: group.currentQuantity * group.groupPrice,
            }],
            subtotal: group.currentQuantity * group.groupPrice,
            totalAmount: group.currentQuantity * group.groupPrice,
            status: "confirmed",
            notes: `Shared Group Order [${group.mode}] - Target Reached!`,
          });
          group.orderId = sharedOrder._id.toString();
          await group.save();
        } catch (e) {
          console.error("Group Order DB order creation notice:", e.message);
        }
      }

      return res.status(201).json({
        success: true,
        groupOrder: group,
        message: isLockedImmediate
          ? "Group order target reached! Order locked & wholesale price locked."
          : "Group order created successfully!",
      });
    } catch (err) {
      console.error("Create GroupOrder DB error:", err.message);
    }
  }

  // Fallback create
  const fallbackId = `go_usr_${Date.now()}`;
  const fallbackGroup = {
    ...payload,
    id: fallbackId,
    _id: fallbackId,
    createdAt: new Date().toISOString(),
  };
  FALLBACK_GROUP_ORDERS.unshift(fallbackGroup);

  return res.status(201).json({
    success: true,
    groupOrder: fallbackGroup,
    message: isLockedImmediate
      ? "Group order target reached! Order locked & wholesale price locked."
      : "Group order created successfully!",
  });
});

// POST /api/group-orders/:id/join
// Join an active community group order
router.post("/:id/join", async (req, res) => {
  const { id } = req.params;
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const qtyNum = Number(body.quantity);

  const userId = String(req.user._id || req.user.id);
  const userName = req.user.name || req.user.businessName || "Member";

  // Try DB first
  if (mongoose.connection.readyState === 1) {
    try {
      const group = await GroupOrder.findById(id);
      if (group) {
        if (group.status !== "active") {
          return res.status(400).json({
            error: "locked",
            message: "This group order is already locked or completed.",
          });
        }

        const minMemberQty = group.mode === "CONSUMER" ? 1 : 10;
        const maxMemberQty = group.mode === "CONSUMER" ? 10 : 100;
        if (!Number.isFinite(qtyNum) || qtyNum < minMemberQty || qtyNum > maxMemberQty) {
          return res.status(400).json({
            error: "validation",
            message: `Quantity must be between ${minMemberQty} and ${maxMemberQty} kg for ${group.mode} mode.`,
          });
        }

        const existingMember = group.members.find((m) => m.userId === userId);
        if (existingMember) {
          return res.status(400).json({
            error: "duplicate",
            message: "You are already a member of this group order.",
          });
        }

        group.members.push({
          userId,
          userName,
          quantity: qtyNum,
          unitPrice: group.groupPrice,
          totalAmount: qtyNum * group.groupPrice,
          joinedAt: new Date(),
        });

        group.currentQuantity += qtyNum;

        // Check target threshold
        let newlyLocked = false;
        if (group.currentQuantity >= group.targetQuantity) {
          group.status = "locked";
          group.orderId = `ORD-GRP-${Date.now()}`;
          group.shipmentId = `SHP-GRP-${Date.now()}`;
          newlyLocked = true;
        }

        await group.save();

        return res.json({
          success: true,
          groupOrder: group,
          newlyLocked,
          message: newlyLocked
            ? "?? Target reached! Group is now LOCKED with wholesale pricing applied!"
            : `Successfully joined! Added ${qtyNum} kg to the pooled order.`,
        });
      }
    } catch (err) {
      console.error("Join GroupOrder DB error:", err.message);
    }
  }

  // Fallback join
  const group = FALLBACK_GROUP_ORDERS.find((g) => String(g.id || g._id) === String(id));
  if (!group) {
    return res.status(404).json({ error: "not_found", message: "Group order not found." });
  }

  if (group.status !== "active") {
    return res.status(400).json({
      error: "locked",
      message: "This group order is already locked or completed.",
    });
  }

  const minMemberQty = group.mode === "CONSUMER" ? 1 : 10;
  const maxMemberQty = group.mode === "CONSUMER" ? 10 : 100;
  if (!Number.isFinite(qtyNum) || qtyNum < minMemberQty || qtyNum > maxMemberQty) {
    return res.status(400).json({
      error: "validation",
      message: `Quantity must be between ${minMemberQty} and ${maxMemberQty} kg for ${group.mode} mode.`,
    });
  }

  const existingMember = group.members.find((m) => m.userId === userId);
  if (existingMember) {
    return res.status(400).json({
      error: "duplicate",
      message: "You are already a member of this group order.",
    });
  }

  const memberTotal = qtyNum * group.groupPrice;
  group.members.push({
    userId,
    userName,
    quantity: qtyNum,
    unitPrice: group.groupPrice,
    totalAmount: memberTotal,
    joinedAt: new Date().toISOString(),
  });

  group.currentQuantity += qtyNum;

  let newlyLocked = false;
  if (group.currentQuantity >= group.targetQuantity) {
    group.status = "locked";
    group.orderId = `ORD-GRP-${Date.now()}`;
    group.shipmentId = `SHP-GRP-${Date.now()}`;
    newlyLocked = true;
  }

  return res.json({
    success: true,
    groupOrder: group,
    newlyLocked,
    message: newlyLocked
      ? "?? Target reached! Group is now LOCKED with wholesale pricing applied!"
      : `Successfully joined! Added ${qtyNum} kg to the pooled order.`,
  });
});

export default router;
