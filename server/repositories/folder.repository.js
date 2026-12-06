import { pool } from "../db/pool.js";

export async function listFolders(ownerId) {
  const result = await pool.query(`
    SELECT f.id, f.parent_id AS "parentId", f.name, f.created_at AS "createdAt",
      (SELECT count(*)::integer FROM files x WHERE x.folder_id = f.id AND x.owner_id = f.owner_id) AS "fileCount",
      (SELECT count(*)::integer FROM folders child WHERE child.parent_id = f.id AND child.owner_id = f.owner_id) AS "folderCount"
    FROM folders f WHERE f.owner_id = $1 ORDER BY lower(f.name), f.created_at
  `, [ownerId]);
  return result.rows;
}

export async function folderBelongsToUser(ownerId, folderId) {
  const result = await pool.query("SELECT 1 FROM folders WHERE id = $1 AND owner_id = $2", [folderId, ownerId]);
  return result.rowCount > 0;
}

export async function createFolder(ownerId, id, name, parentId = null) {
  const result = await pool.query(`
    INSERT INTO folders(id, owner_id, name, parent_id) VALUES($1, $2, $3, $4)
    RETURNING id, parent_id AS "parentId", name, created_at AS "createdAt"
  `, [id, ownerId, name, parentId]);
  return result.rows[0];
}

export async function renameFolder(ownerId, folderId, name) {
  const result = await pool.query(`
    UPDATE folders SET name = $3 WHERE id = $1 AND owner_id = $2
    RETURNING id, parent_id AS "parentId", name, created_at AS "createdAt"
  `, [folderId, ownerId, name]);
  return result.rows[0] || null;
}

export async function deleteFolder(ownerId, folderId) {
  const result = await pool.query("DELETE FROM folders WHERE id = $1 AND owner_id = $2 RETURNING id", [folderId, ownerId]);
  return result.rowCount > 0;
}


