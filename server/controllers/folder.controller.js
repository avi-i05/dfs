import { changeFolderName, getFolders, makeFolder, ownsFolder, removeFolder } from "../services/folder.service.js";
import { validateFolderName, validUuid } from "../utils/validation.js";

export async function listFolders(req, res, next) {
  try { res.json(await getFolders(req.session.userId)); } catch (error) { next(error); }
}

export async function createFolder(req, res, next) {
  try {
    const name = validateFolderName(req.body.name);
    const parentId = req.body.parentId ?? null;
    if (!name) return res.status(400).json({ error: "Folder name must be 1–80 characters and cannot contain slashes." });
    if (parentId !== null && (!validUuid(parentId) || !(await ownsFolder(req.session.userId, parentId)))) return res.status(400).json({ error: "Choose a folder that belongs to your account." });
    res.status(201).json({ folder: await makeFolder(req.session.userId, name, parentId) });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "A folder with that name already exists here." });
    next(error);
  }
}

export async function renameFolder(req, res, next) {
  try {
    if (!validUuid(req.params.id)) return res.status(404).json({ error: "Folder not found." });
    const name = validateFolderName(req.body.name);
    if (!name) return res.status(400).json({ error: "Folder name must be 1–80 characters and cannot contain slashes." });
    const folder = await changeFolderName(req.session.userId, req.params.id, name);
    if (!folder) return res.status(404).json({ error: "Folder not found." });
    res.json({ folder });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "A folder with that name already exists here." });
    next(error);
  }
}

export async function deleteFolder(req, res, next) {
  try {
    if (!validUuid(req.params.id) || !(await removeFolder(req.session.userId, req.params.id))) return res.status(404).json({ error: "Folder not found." });
    res.status(204).end();
  } catch (error) { next(error); }
}
