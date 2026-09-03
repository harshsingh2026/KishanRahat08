import { Router } from "express";

// Placeholder for voice routes (later phases).
// The AI voice assistant is NOT implemented yet.
const router = Router();

router.get("/", (req, res) => {
  res.json({ message: "Voice API - not implemented yet" });
});

export default router;
