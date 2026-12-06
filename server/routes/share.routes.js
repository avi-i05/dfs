import { Router } from "express";
import { downloadSharedFile, previewSharedFile, sharedWithMe } from "../controllers/share.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();
router.use(requireAuth);
router.get("/", sharedWithMe);
router.get("/:id/download", downloadSharedFile);
router.get("/:id/content", previewSharedFile);
export default router;
