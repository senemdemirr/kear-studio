import "server-only";
import { Pool } from "pg";

const globalForPg = globalThis as typeof globalThis & {
  kearStudioPool?: Pool;
};

export function getDb(): Pool {
  if (globalForPg.kearStudioPool) {
    return globalForPg.kearStudioPool;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to connect to PostgreSQL.");
  }

  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  });

  pool.on("error", () => {
    console.error("An idle PostgreSQL connection failed.");
  });

  globalForPg.kearStudioPool = pool;
  return pool;
}
