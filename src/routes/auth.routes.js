import { Router } from "express";
import {
    refreshTokenHandler,
    signin,
    signout,
    signup,
} from "../controllers/auth.controller.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { validateSignin, validateSignup } from "../middleware/authValidation.js";

const router = Router();

router.post("/signup", validateSignup, asyncHandler(signup));
router.post("/signin", validateSignin, asyncHandler(signin));
router.post("/refresh-token", asyncHandler(refreshTokenHandler));
router.post("/logout", asyncHandler(signout));

export default router;
