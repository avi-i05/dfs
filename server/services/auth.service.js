import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createUser, findUserByEmail, findUserById, findUserCredentialsById, removeOtherSessions, updatePassword, updateProfile } from "../repositories/user.repository.js";
import { legacyMetadataPath } from "../config/paths.js";
import { normalizeEmail } from "../utils/validation.js";

export async function registerUser({ email, displayName, password }) {
  const normalizedEmail = normalizeEmail(email);
  const isAdmin = Boolean(process.env.DFS_ADMIN_EMAIL && normalizeEmail(process.env.DFS_ADMIN_EMAIL) === normalizedEmail);
  return createUser({ id: randomUUID(), email: normalizedEmail, displayName, passwordHash: await bcrypt.hash(password, 12), legacyMetadataPath, isAdmin });
}

export async function authenticateUser(email, password) {
  const user = await findUserByEmail(normalizeEmail(email));
  if (!user || user.disabledAt || !(await bcrypt.compare(password, user.passwordHash))) return null;
  return user;
}

export async function getAccount(userId) {
  return findUserById(userId);
}

export async function changeProfile(userId, values) {
  const current = await findUserCredentialsById(userId);
  if (!current) return { error: "account_missing" };
  if (!(await bcrypt.compare(values.currentPassword, current.passwordHash))) return { error: "password_invalid" };
  const user = await updateProfile(userId, values);
  return { user };
}

export async function changeAccountPassword(userId, sessionId, currentPassword, newPassword) {
  const current = await findUserCredentialsById(userId);
  if (!current) return { error: "account_missing" };
  if (!(await bcrypt.compare(currentPassword, current.passwordHash))) return { error: "password_invalid" };
  await updatePassword(userId, await bcrypt.hash(newPassword, 12));
  await removeOtherSessions(userId, sessionId);
  return { userId: current.id };
}
