import { authenticateUser, changeAccountPassword, changeProfile, getAccount, registerUser } from "../services/auth.service.js";
import { destroySession, renewSession } from "../services/session.service.js";
import { safeUser } from "../utils/safe-response.js";
import { normalizeEmail, validateEmail, validatePassword } from "../utils/validation.js";

export async function signUp(req, res, next) {
  try {
    const displayName = typeof req.body.displayName === "string" ? req.body.displayName.trim() : "";
    const email = normalizeEmail(req.body.email);
    const { password } = req.body;
    if (displayName.length < 2 || displayName.length > 80) return res.status(400).json({ error: "Name must be between 2 and 80 characters." });
    if (!validateEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
    if (!validatePassword(password)) return res.status(400).json({ error: "Use a password of at least 12 characters (maximum 72 UTF-8 bytes)." });
    const user = await registerUser({ email, displayName, password });
    await renewSession(req, user.id);
    res.status(201).json({ user: safeUser(user) });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "An account with that email already exists." });
    next(error);
  }
}

export async function signIn(req, res, next) {
  try {
    const email = normalizeEmail(req.body.email);
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const user = validateEmail(email) ? await authenticateUser(email, password) : null;
    if (!user) return res.status(401).json({ error: "Email or password is incorrect." });
    await renewSession(req, user.id);
    res.json({ user: safeUser(user) });
  } catch (error) { next(error); }
}

export async function signOut(req, res, next) {
  try {
    await destroySession(req);
    res.clearCookie("dfs.sid", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    res.status(204).end();
  } catch (error) { next(error); }
}

export async function currentAccount(req, res, next) {
  try {
    if (!req.session.userId) return res.status(401).json({ error: "Sign in to continue." });
    const user = await getAccount(req.session.userId);
    if (!user || user.disabledAt) {
      await destroySession(req);
      return res.status(401).json({ error: "Sign in to continue." });
    }
    res.json({ user: safeUser(user) });
  } catch (error) { next(error); }
}

export async function updateProfile(req, res, next) {
  try {
    const displayName = typeof req.body.displayName === "string" ? req.body.displayName.trim() : "";
    const email = normalizeEmail(req.body.email);
    const currentPassword = typeof req.body.currentPassword === "string" ? req.body.currentPassword : "";
    if (displayName.length < 2 || displayName.length > 80) return res.status(400).json({ error: "Name must be between 2 and 80 characters." });
    if (!validateEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
    const result = await changeProfile(req.session.userId, { displayName, email, currentPassword });
    if (result.error === "account_missing") return res.status(401).json({ error: "Sign in to continue." });
    if (result.error === "password_invalid") return res.status(403).json({ error: "Current password is incorrect." });
    res.json({ user: safeUser(result.user) });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "An account with that email already exists." });
    next(error);
  }
}

export async function updatePassword(req, res, next) {
  try {
    const currentPassword = typeof req.body.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = req.body.newPassword;
    if (!validatePassword(newPassword)) return res.status(400).json({ error: "Use a new password of at least 12 characters (maximum 72 UTF-8 bytes)." });
    const result = await changeAccountPassword(req.session.userId, req.sessionID, currentPassword, newPassword);
    if (result.error === "account_missing") return res.status(401).json({ error: "Sign in to continue." });
    if (result.error === "password_invalid") return res.status(403).json({ error: "Current password is incorrect." });
    await renewSession(req, result.userId);
    res.json({ updated: true });
  } catch (error) { next(error); }
}
