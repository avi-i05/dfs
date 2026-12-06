import { Router } from "express";
import { changeUserStatus, clusterOverview, repairNow, users } from "../controllers/admin.controller.js";
import { requireAdmin } from "../middleware/auth.middleware.js";

const router = Router();
router.use(requireAdmin);
router.get("/overview", clusterOverview);
router.get("/users", users);
router.post("/users/:id/status", changeUserStatus);
router.post("/repair", repairNow);
export default router;
