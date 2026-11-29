import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabase } from '../src/db/client.js';
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL required');
const { pool, db } = createDatabase(url);
try {
  await migrate(db, { migrationsFolder: 'src/db/migrations' });
  console.log('Migrations applied');
} finally {
  await pool.end();
}
