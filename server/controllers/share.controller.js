import { randomUUID } from "node:crypto";
import { findShareRecipientByEmail } from "../repositories/user.repository.js";
import { createFileShare, findOwnedFile, findSharedFileOwner, listFileShares, listSharedFiles, revokeFileShare } from "../repositories/share.repository.js";
import { readUserFile } from "../services/file.service.js";
import { normalizeEmail, validUuid, validateEmail } from "../utils/validation.js";
import { sendInlineFile } from "./file.controller.js";

export async function createShare(req, res, next) {
  try {
    if (!validUuid(req.params.id)) return res.status(404).json({ error: "File not found." });
    const email = normalizeEmail(req.body.email);
    if (!validateEmail(email)) return res.status(400).json({ error: "Enter a valid account email." });
    const file = await findOwnedFile(req.session.userId, req.params.id);
    if (!file) return res.status(404).json({ error: "File not found." });
    const recipient = await findShareRecipientByEmail(email);
    if (!recipient) return res.status(404).json({ error: "No active account uses that email yet." });
    if (recipient.id === req.session.userId) return res.status(400).json({ error: "That file is already in your own files." });
    const share = await createFileShare(randomUUID(), req.session.userId, file.id, recipient.id);
    if (!share) return res.status(404).json({ error: "File not found." });
    res.status(201).json({ share: { ...share, userId: recipient.id, email: recipient.email, displayName: recipient.displayName } });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "This file is already shared with that account." });
    next(error);
  }
}

export async function getFileShares(req, res, next) {
  try {
    if (!validUuid(req.params.id) || !(await findOwnedFile(req.session.userId, req.params.id))) return res.status(404).json({ error: "File not found." });
    res.json(await listFileShares(req.session.userId, req.params.id));
  } catch (error) { next(error); }
}

export async function deleteShare(req, res, next) {
  try {
    if (!validUuid(req.params.id) || !validUuid(req.params.shareId)) return res.status(404).json({ error: "Share not found." });
    const removed = await revokeFileShare(req.session.userId, req.params.id, req.params.shareId);
    if (!removed) return res.status(404).json({ error: "Share not found." });
    res.status(204).end();
  } catch (error) { next(error); }
}

export async function sharedWithMe(req, res, next) {
  try { res.json(await listSharedFiles(req.session.userId)); }
  catch (error) { next(error); }
}

export async function downloadSharedFile(req, res, next) {
  try {
    if (!validUuid(req.params.id)) return res.status(404).json({ error: "File not found." });
    const ownerId = await findSharedFileOwner(req.session.userId, req.params.id);
    if (!ownerId) return res.status(404).json({ error: "File not found." });
    const result = await readUserFile(ownerId, req.params.id);
    if (!result?.data) return res.status(503).json({ error: "This file is temporarily unavailable. Please try again shortly." });
    res.setHeader("Content-Type", result.file.type || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(result.file.name)}`);
    res.send(result.data);
  } catch (error) { next(error); }
}

export async function previewSharedFile(req, res, next) {
  try {
    if (!validUuid(req.params.id)) return res.status(404).json({ error: "File not found." });
    const ownerId = await findSharedFileOwner(req.session.userId, req.params.id);
    if (!ownerId) return res.status(404).json({ error: "File not found." });
    const result = await readUserFile(ownerId, req.params.id);
    if (!result?.data) return res.status(503).json({ error: "This file is temporarily unavailable. Please try again shortly." });
    return sendInlineFile(req, res, result);
  } catch (error) { next(error); }
}
