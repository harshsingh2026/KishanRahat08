import { Router } from "express";

// Placeholder for payments routes (later phases).
// No real payment, escrow, or gateway code is implemented yet.
const router = Router();

router.get("/", (req, res) => {
  res.json({ message: "Payments API - not implemented yet" });
});

export default router;
