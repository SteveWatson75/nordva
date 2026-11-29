import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
export function createDatabase(connectionString: string) {
  const pool = new pg.Pool({
    connectionString,
    max: 3,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  });
  return { pool, db: drizzle(pool) };
}
