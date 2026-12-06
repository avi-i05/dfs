import { Router } from "express";
import { createFolder, deleteFolder, listFolders, renameFolder } from "../controllers/folder.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();
router.use(requireAuth);
router.get("/", listFolders);
router.post("/", createFolder);
router.patch("/:id", renameFolder);
router.delete("/:id", deleteFolder);
export default router;
