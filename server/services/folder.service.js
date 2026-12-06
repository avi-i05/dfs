import { createFolder, deleteFolder, folderBelongsToUser, listFolders, renameFolder } from "../repositories/folder.repository.js";
import { randomUUID } from "node:crypto";

export const getFolders = ownerId => listFolders(ownerId);
export const ownsFolder = (ownerId, folderId) => folderBelongsToUser(ownerId, folderId);
export const makeFolder = (ownerId, name, parentId) => createFolder(ownerId, randomUUID(), name, parentId);
export const changeFolderName = (ownerId, folderId, name) => renameFolder(ownerId, folderId, name);
export const removeFolder = (ownerId, folderId) => deleteFolder(ownerId, folderId);
