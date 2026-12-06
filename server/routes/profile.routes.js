import { Router } from "express";
import { updatePassword, updateProfile } from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

export function createProfileRouter(authLimiter) {
  const router = Router();
  router.patch("/", authLimiter, requireAuth, updateProfile);
  router.post("/password", authLimiter, requireAuth, updatePassword);
  return router;
}
