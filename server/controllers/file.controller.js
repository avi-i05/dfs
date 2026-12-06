import { getUserFile, listUserFiles, moveUserFile, readUserFile, removeUserFile, renameUserFile, replaceUserFileContent, storeUserFile } from "../services/file.service.js";
import { ownsFolder } from "../services/folder.service.js";
import { safeFile } from "../utils/safe-response.js";
import { validUuid, validateFileName } from "../utils/validation.js";
import { filePreviewKind } from "../utils/preview.js";

export async function listFiles(req, res, next) {
  try {
    if (req.query.folder === undefined) return res.json((await listUserFiles(req.session.userId)).map(safeFile));
    const folderId = req.query.folder === "root" ? null : req.query.folder;
    if (folderId !== null && (!validUuid(folderId) || !(await ownsFolder(req.session.userId, folderId)))) return res.status(404).json({ error: "Folder not found." });
    res.json((await listUserFiles(req.session.userId, folderId)).map(safeFile));
  } catch (error) { next(error); }
}

export async function uploadFile(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: "Choose a file to upload." });
    const folderId = req.body.folderId || null;
    if (folderId && (!validUuid(folderId) || !(await ownsFolder(req.session.userId, folderId)))) return res.status(400).json({ error: "Choose a folder that belongs to your account." });
    res.status(201).json(safeFile(await storeUserFile(req.session.userId, req.file, folderId)));
  } catch (error) { next(error); }
}

export async function downloadFile(req, res, next) {
  try {
    const result = await readUserFile(req.session.userId, req.params.id);
    if (!result) return res.status(404).json({ error: "File not found." });
    if (!result.data) return res.status(503).json({ error: "This file is temporarily unavailable. Please try again shortly." });
    res.setHeader("Content-Type", result.file.type || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(result.file.name)}`);
    res.send(result.data);
  } catch (error) { next(error); }
}

export function sendInlineFile(req, res, result) {
  const kind = filePreviewKind(result.file.name, result.file.type || "");
  if (!kind) return res.status(415).json({ error: "This file type can’t be previewed in the browser. You can still download it." });
  if (kind === "text" && result.data.length > 2 * 1024 * 1024) return res.status(413).json({ error: "Text files larger than 2 MB can be downloaded but not previewed or edited here." });

  const buffer = result.data;
  const contentType = kind === "text" ? "text/plain; charset=utf-8" : kind === "pdf" ? "application/pdf" : result.file.type || "application/octet-stream";
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(result.file.name)}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Accept-Ranges", "bytes");
  const range = req.headers.range;
  if (range && kind !== "text") {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) {
      res.setHeader("Content-Range", `bytes */${buffer.length}`);
      return res.status(416).end();
    }
    let start = match[1] ? Number(match[1]) : Math.max(0, buffer.length - Number(match[2]));
    let end = match[2] && match[1] ? Number(match[2]) : buffer.length - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= buffer.length) {
      res.setHeader("Content-Range", `bytes */${buffer.length}`);
      return res.status(416).end();
    }
    end = Math.min(end, buffer.length - 1);
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${buffer.length}`);
    res.setHeader("Content-Length", end - start + 1);
    return res.end(buffer.subarray(start, end + 1));
  }
  res.setHeader("Content-Length", buffer.length);
  return kind === "text" ? res.send(buffer.toString("utf8")) : res.end(buffer);
}

export async function previewFile(req, res, next) {
  try {
    if (!validUuid(req.params.id)) return res.status(404).json({ error: "File not found." });
    const result = await readUserFile(req.session.userId, req.params.id);
    if (!result) return res.status(404).json({ error: "File not found." });
    if (!result.data) return res.status(503).json({ error: "This file is temporarily unavailable. Please try again shortly." });
    return sendInlineFile(req, res, result);
  } catch (error) { next(error); }
}

export async function updateFileContent(req, res, next) {
  try {
    if (!validUuid(req.params.id)) return res.status(404).json({ error: "File not found." });
    if (typeof req.body !== "string") return res.status(400).json({ error: "Send the updated text as plain text." });
    const buffer = Buffer.from(req.body, "utf8");
    if (buffer.length > 2 * 1024 * 1024) return res.status(413).json({ error: "Edited files are limited to 2 MB." });
    const current = await getUserFile(req.session.userId, req.params.id);
    if (!current) return res.status(404).json({ error: "File not found." });
    if (filePreviewKind(current.name, current.type || "") !== "text") return res.status(415).json({ error: "Only text and code files can be edited here." });
    const file = await replaceUserFileContent(req.session.userId, req.params.id, buffer);
    if (!file) return res.status(404).json({ error: "File not found." });
    res.json({ saved: true, file: safeFile(file) });
  } catch (error) { next(error); }
}

export async function deleteFile(req, res, next) {
  try {
    const result = await removeUserFile(req.session.userId, req.params.id);
    if (!result.found) return res.status(404).json({ error: "File not found." });
    if (!result.removed) return res.status(503).json({ error: "Could not delete the file right now. Please try again shortly." });
    res.status(204).end();
  } catch (error) { next(error); }
}

export async function moveFile(req, res, next) {
  try {
    if (!validUuid(req.params.id)) return res.status(404).json({ error: "File not found." });
    const folderId = req.body.folderId ?? null;
    if (folderId !== null && (!validUuid(folderId) || !(await ownsFolder(req.session.userId, folderId)))) return res.status(400).json({ error: "Choose a folder that belongs to your account." });
    const file = await moveUserFile(req.session.userId, req.params.id, folderId);
    if (!file) return res.status(404).json({ error: "File not found." });
    res.json({ updated: true, folderId: file.folderId });
  } catch (error) { next(error); }
}

export async function renameFile(req, res, next) {
  try {
    if (!validUuid(req.params.id)) return res.status(404).json({ error: "File not found." });
    const name = validateFileName(req.body.name);
    if (!name) return res.status(400).json({ error: "File name must be 1–255 characters and cannot contain slashes." });
    const file = await renameUserFile(req.session.userId, req.params.id, name);
    if (!file) return res.status(404).json({ error: "File not found." });
    res.json({ file });
  } catch (error) { next(error); }
}
