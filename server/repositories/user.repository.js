import { readFile } from "node:fs/promises";
import { pool } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";
import { insertFile } from "./file.repository.js";

export async function createUser({ id, email, displayName, passwordHash, legacyMetadataPath, isAdmin = false }) {
  return withTransaction(async client => {
    const result = await client.query(
      `INSERT INTO users (id, email, display_name, password_hash, is_admin)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, email, display_name AS "displayName", is_admin AS "isAdmin", created_at AS "createdAt"`,
      [id, email, displayName, passwordHash, isAdmin],
    );

    await client.query("SELECT pg_advisory_xact_lock(hashtext('legacy-metadata-import'))");
    const imported = await client.query("SELECT value FROM app_settings WHERE key = 'legacy_metadata_imported'");
    if (imported.rowCount === 0) {
      let legacyFiles = [];
      try { legacyFiles = JSON.parse(await readFile(legacyMetadataPath, "utf8")); }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      for (const file of legacyFiles) await insertFile(client, id, file);
      await client.query(
        "INSERT INTO app_settings (key, value) VALUES ('legacy_metadata_imported', $1) ON CONFLICT (key) DO NOTHING",
        [new Date().toISOString()],
      );
    }
    return result.rows[0];
  });
}

export async function findUserByEmail(email) {
  const result = await pool.query(
    `SELECT id, email, display_name AS "displayName", password_hash AS "passwordHash",
            is_admin AS "isAdmin", disabled_at AS "disabledAt"
     FROM users WHERE email = $1`,
    [email],
  );
  return result.rows[0] || null;
}

export async function findShareRecipientByEmail(email) {
  const result = await pool.query(
    `SELECT id, email, display_name AS "displayName" FROM users
     WHERE email = $1 AND disabled_at IS NULL`,
    [email],
  );
  return result.rows[0] || null;
}

export async function findUserById(id) {
  const result = await pool.query(
    `SELECT id, email, display_name AS "displayName", is_admin AS "isAdmin",
            disabled_at AS "disabledAt", created_at AS "createdAt"
     FROM users WHERE id = $1`,
    [id],
  );
  return result.rows[0] || null;
}

export async function findUserCredentialsById(id) {
  const result = await pool.query(
    `SELECT id, email, display_name AS "displayName", password_hash AS "passwordHash",
            is_admin AS "isAdmin", disabled_at AS "disabledAt", created_at AS "createdAt"
     FROM users WHERE id = $1`,
    [id],
  );
  return result.rows[0] || null;
}

export async function updateProfile(userId, { email, displayName }) {
  const result = await pool.query(
    `UPDATE users SET email = $2, display_name = $3, updated_at = now()
     WHERE id = $1 RETURNING id, email, display_name AS "displayName", is_admin AS "isAdmin", created_at AS "createdAt"`,
    [userId, email, displayName],
  );
  return result.rows[0] || null;
}

export async function updatePassword(userId, passwordHash) {
  const result = await pool.query(
    "UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1",
    [userId, passwordHash],
  );
  return result.rowCount > 0;
}

export async function removeOtherSessions(userId, currentSessionId) {
  await pool.query(
    "DELETE FROM user_sessions WHERE sess->>'userId' = $1 AND sid <> $2",
    [userId, currentSessionId],
  );
}

export async function removeAllUserSessions(userId) {
  await pool.query("DELETE FROM user_sessions WHERE sess->>'userId' = $1", [userId]);
}

export async function listUsers() {
  const result = await pool.query(`
    SELECT u.id, u.email, u.display_name AS "displayName", u.is_admin AS "isAdmin",
           (u.disabled_at IS NOT NULL) AS disabled, u.created_at AS "createdAt",
           stats."fileCount", stats."storageBytes"
    FROM users u
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS "fileCount", coalesce(sum(size), 0)::bigint AS "storageBytes"
      FROM files WHERE owner_id = u.id
    ) stats
    ORDER BY u.created_at DESC
  `);
  return result.rows.map(user => ({ ...user, storageBytes: Number(user.storageBytes) }));
}

export async function setUserDisabled(userId, disabled) {
  const result = await pool.query(
    `UPDATE users SET disabled_at = CASE WHEN $2 THEN now() ELSE NULL END, updated_at = now()
     WHERE id = $1 AND is_admin = false
     RETURNING id`,
    [userId, disabled],
  );
  return result.rowCount > 0;
}

