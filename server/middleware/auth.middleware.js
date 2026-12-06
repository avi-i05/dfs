import { findUserById } from "../repositories/user.repository.js";

export function requireAuth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: "Sign in to continue." });
  next();
}

export async function requireAdmin(req, res, next) {
  try {
    if (!req.session.userId) return res.status(401).json({ error: "Sign in to continue." });
    const user = await findUserById(req.session.userId);
    if (!user || user.disabledAt) {
      await new Promise((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
      return res.status(401).json({ error: "Sign in to continue." });
    }
    if (!user.isAdmin) return res.status(403).json({ error: "Administrator access is required." });
    req.adminUser = user;
    next();
  } catch (error) { next(error); }
}
