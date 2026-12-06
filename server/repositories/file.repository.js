import { pool } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";

export async function insertFile(client, ownerId, file, folderId = null) {
  await client.query(
    `INSERT INTO files (id, owner_id, folder_id, name, size, content_type, uploaded_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
    [file.id, ownerId, folderId, file.name, file.size, file.type || "application/octet-stream", file.uploadedAt || new Date().toISOString()],
  );
  await insertChunks(client, file);
}

async function insertChunks(client, file) {
  for (const chunk of file.chunks || []) {
    await client.query(
      `INSERT INTO file_chunks (id, file_id, chunk_index, size, checksum, primary_node, desired_replica_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
      [chunk.id, file.id, chunk.index, chunk.size, chunk.checksum, chunk.node, chunk.desiredReplicaCount || 3],
    );
    const replicas = chunk.replicas || [{ node: chunk.node, id: chunk.id }];
    for (const replica of replicas) {
      await client.query(
        `INSERT INTO chunk_replicas (chunk_id, node_id, replica_id) VALUES ($1, $2, $3)
         ON CONFLICT (chunk_id, node_id) DO NOTHING`,
        [chunk.id, replica.node, replica.id],
      );
    }
  }
}

export async function listFiles(ownerId, folderId) {
  const result = await pool.query(
    `SELECT id, owner_id AS "ownerId", folder_id AS "folderId", name, size, content_type AS type, uploaded_at AS "uploadedAt"
     FROM files WHERE ($1::uuid IS NULL OR owner_id = $1)
       AND (NOT $2::boolean OR folder_id IS NOT DISTINCT FROM $3::uuid)
     ORDER BY uploaded_at DESC`,
    [ownerId || null, folderId !== undefined, folderId ?? null],
  );
  const files = result.rows.map(file => ({ ...file, size: Number(file.size), chunks: [] }));
  if (!files.length) return files;
  const fileIds = files.map(file => file.id);
  const [chunkResult, replicaResult] = await Promise.all([
    pool.query(
      `SELECT id, file_id AS "fileId", chunk_index AS "index", size, checksum,
              primary_node AS node, desired_replica_count AS "desiredReplicaCount"
       FROM file_chunks WHERE file_id = ANY($1::uuid[]) ORDER BY file_id, chunk_index`,
      [fileIds],
    ),
    pool.query(
      `SELECT r.chunk_id AS "chunkId", r.node_id AS node, r.replica_id AS id
       FROM chunk_replicas r JOIN file_chunks c ON c.id = r.chunk_id
       WHERE c.file_id = ANY($1::uuid[]) ORDER BY r.node_id`,
      [fileIds],
    ),
  ]);
  const replicasByChunk = new Map();
  for (const replica of replicaResult.rows) {
    const list = replicasByChunk.get(replica.chunkId) || [];
    list.push({ node: replica.node, id: replica.id });
    replicasByChunk.set(replica.chunkId, list);
  }
  const filesById = new Map(files.map(file => [file.id, file]));
  for (const chunk of chunkResult.rows) {
    const file = filesById.get(chunk.fileId);
    chunk.replicas = replicasByChunk.get(chunk.id) || [];
    chunk.size = Number(chunk.size);
    file?.chunks.push(chunk);
  }
  return files;
}

export async function insertFileRecord(ownerId, file, folderId = null) {
  await withTransaction(client => insertFile(client, ownerId, file, folderId));
}

export async function replaceFileRecord(ownerId, fileId, file) {
  return withTransaction(async client => {
    const updated = await client.query(
      `UPDATE files SET name = $3, size = $4, content_type = $5, uploaded_at = $6
       WHERE id = $1 AND owner_id = $2 RETURNING id`,
      [fileId, ownerId, file.name, file.size, file.type || "application/octet-stream", file.uploadedAt || new Date().toISOString()],
    );
    if (!updated.rowCount) return false;
    await client.query("DELETE FROM file_chunks WHERE file_id = $1", [fileId]);
    await insertChunks(client, { ...file, id: fileId });
    return true;
  });
}

export async function setFileFolder(ownerId, fileId, folderId) {
  const result = await pool.query(`
    UPDATE files SET folder_id = $3
    WHERE id = $1 AND owner_id = $2
      AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM folders WHERE id = $3 AND owner_id = $2))
    RETURNING id, folder_id AS "folderId"
  `, [fileId, ownerId, folderId]);
  return result.rows[0] || null;
}

export async function renameFile(ownerId, fileId, name) {
  const result = await pool.query(`UPDATE files SET name = $3 WHERE id = $1 AND owner_id = $2 RETURNING id, name`, [fileId, ownerId, name]);
  return result.rows[0] || null;
}

export async function removeFile(ownerId, fileId) {
  const result = await pool.query("DELETE FROM files WHERE id = $1 AND owner_id = $2 RETURNING id", [fileId, ownerId]);
  return result.rowCount > 0;
}

