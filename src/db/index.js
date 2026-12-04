import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  password: () => process.env.PGPASSWORD ?? '',
});

async function connectDB() {
  const res = await pool.query('SELECT NOW()');
  console.log('Connected to PostgreSQL:', res.rows[0]);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      refresh_token TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

export { pool };
export default connectDB;