import { pool } from "../db/pool.js";

export async function findOwnedFile(ownerId, fileId) {
  const result = await pool.query(
    `SELECT id, name, size, content_type AS type, uploaded_at AS "uploadedAt"
     FROM files WHERE id = $1 AND owner_id = $2`,
    [fileId, ownerId],
  );
  return result.rows[0] ? { ...result.rows[0], size: Number(result.rows[0].size) } : null;
}

export async function createFileShare(id, ownerId, fileId, recipientId) {
  const result = await pool.query(
    `INSERT INTO file_shares(id, file_id, shared_with_id)
     SELECT $1, f.id, $4 FROM files f WHERE f.id = $2 AND f.owner_id = $3
     RETURNING id, created_at AS "createdAt"`,
    [id, fileId, ownerId, recipientId],
  );
  return result.rows[0] || null;
}

export async function listFileShares(ownerId, fileId) {
  const result = await pool.query(
    `SELECT s.id, s.created_at AS "createdAt", u.id AS "userId",
            u.email, u.display_name AS "displayName"
     FROM file_shares s JOIN files f ON f.id = s.file_id
     JOIN users u ON u.id = s.shared_with_id
     WHERE f.id = $1 AND f.owner_id = $2 ORDER BY s.created_at`,
    [fileId, ownerId],
  );
  return result.rows;
}

export async function revokeFileShare(ownerId, fileId, shareId) {
  const result = await pool.query(
    `DELETE FROM file_shares s USING files f
     WHERE s.id = $1 AND s.file_id = f.id AND f.id = $2 AND f.owner_id = $3
     RETURNING s.id`,
    [shareId, fileId, ownerId],
  );
  return result.rowCount > 0;
}

export async function listSharedFiles(recipientId) {
  const result = await pool.query(
    `SELECT f.id, f.name, f.size, f.content_type AS type,
            f.uploaded_at AS "uploadedAt", s.created_at AS "sharedAt",
            u.display_name AS "ownerName", u.email AS "ownerEmail"
     FROM file_shares s JOIN files f ON f.id = s.file_id
     JOIN users u ON u.id = f.owner_id AND u.disabled_at IS NULL
     WHERE s.shared_with_id = $1
     ORDER BY s.created_at DESC`,
    [recipientId],
  );
  return result.rows.map(file => ({ ...file, size: Number(file.size) }));
}

export async function findSharedFileOwner(recipientId, fileId) {
  const result = await pool.query(
    `SELECT f.owner_id AS "ownerId" FROM file_shares s
     JOIN files f ON f.id = s.file_id
     JOIN users owner ON owner.id = f.owner_id
     WHERE s.shared_with_id = $1 AND f.id = $2 AND owner.disabled_at IS NULL`,
    [recipientId, fileId],
  );
  return result.rows[0]?.ownerId || null;
}
