import { pool } from "./pool.js";

export async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id uuid PRIMARY KEY,
      email varchar(254) NOT NULL UNIQUE,
      display_name varchar(80) NOT NULL,
      password_hash varchar(100) NOT NULL,
      is_admin boolean NOT NULL DEFAULT false,
      disabled_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS disabled_at timestamptz;
    CREATE TABLE IF NOT EXISTS folders (
      id uuid PRIMARY KEY,
      owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id uuid REFERENCES folders(id) ON DELETE CASCADE,
      name varchar(80) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS folders_owner_parent_name_root_idx
      ON folders(owner_id, lower(name)) WHERE parent_id IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS folders_owner_parent_name_child_idx
      ON folders(owner_id, parent_id, lower(name)) WHERE parent_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS files (
      id uuid PRIMARY KEY,
      owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name varchar(255) NOT NULL,
      size bigint NOT NULL CHECK (size >= 0),
      content_type varchar(255) NOT NULL DEFAULT 'application/octet-stream',
      uploaded_at timestamptz NOT NULL DEFAULT now(),
      folder_id uuid REFERENCES folders(id) ON DELETE SET NULL
    );
    ALTER TABLE files ADD COLUMN IF NOT EXISTS folder_id uuid REFERENCES folders(id) ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS files_owner_uploaded_idx ON files(owner_id, uploaded_at DESC);
    CREATE TABLE IF NOT EXISTS file_chunks (
      id text PRIMARY KEY,
      file_id uuid NOT NULL REFERENCES files(id) ON DELETE CASCADE,
      chunk_index integer NOT NULL CHECK (chunk_index >= 0),
      size integer NOT NULL CHECK (size >= 0),
      checksum char(64) NOT NULL,
      primary_node smallint NOT NULL CHECK (primary_node BETWEEN 1 AND 6),
      desired_replica_count smallint NOT NULL DEFAULT 3 CHECK (desired_replica_count BETWEEN 1 AND 6),
      UNIQUE(file_id, chunk_index)
    );
    CREATE INDEX IF NOT EXISTS file_chunks_file_idx ON file_chunks(file_id, chunk_index);
    CREATE TABLE IF NOT EXISTS chunk_replicas (
      chunk_id text NOT NULL REFERENCES file_chunks(id) ON DELETE CASCADE,
      node_id smallint NOT NULL CHECK (node_id BETWEEN 1 AND 6),
      replica_id text NOT NULL,
      PRIMARY KEY(chunk_id, node_id)
    );
    CREATE TABLE IF NOT EXISTS file_shares (
      id uuid PRIMARY KEY,
      file_id uuid NOT NULL REFERENCES files(id) ON DELETE CASCADE,
      shared_with_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(file_id, shared_with_id)
    );
    CREATE INDEX IF NOT EXISTS file_shares_recipient_idx ON file_shares(shared_with_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS app_settings (
      key text PRIMARY KEY,
      value text NOT NULL
    );
  `);
  const adminEmail = process.env.DFS_ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail) await pool.query("UPDATE users SET is_admin = true WHERE email = $1", [adminEmail]);
}

