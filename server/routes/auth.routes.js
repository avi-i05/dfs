import { Router } from "express";
import { signIn, signOut, signUp, currentAccount } from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

export function createAuthRouter(authLimiter) {
  const router = Router();
  router.post("/signup", authLimiter, signUp);
  router.post("/signin", authLimiter, signIn);
  router.post("/signout", requireAuth, signOut);
  router.get("/me", currentAccount);
  return router;
}
