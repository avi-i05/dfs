import pg from "pg";

const { Pool } = pg;
const connectionString = process.env.DATABASE_URL || "postgres://dfs:dfs_local_only@127.0.0.1:5432/dfs";
const databaseUrl = new URL(connectionString);
const sslMode = databaseUrl.searchParams.get("sslmode");
databaseUrl.searchParams.delete("sslmode");
export const pool = new Pool({
  connectionString: databaseUrl.toString(),
  ssl: sslMode && sslMode !== "disable" ? { rejectUnauthorized: true } : undefined,
  max: Number(process.env.PGPOOL_MAX || 10),
  connectionTimeoutMillis: 5000,
});
pool.on("error", error => console.error("PostgreSQL connection error:", error.message));

