import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

// All farmer routes require an authenticated farmer.
router.use(authenticate, authorize("farmer"));

// Return the authenticated farmer's dashboard info (safe fields only).
router.get("/", (req, res) => {
  res.json({
    success: true,
    role: "farmer",
    user: req.user.toSafeJSON(),
  });
});

export default router;
