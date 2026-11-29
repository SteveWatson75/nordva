import { it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { eq } from 'drizzle-orm';
import { createDatabase } from '../../src/db/client.js';
import { foundationEvents } from '../../src/db/schema.js';
import { createApplication } from '../../src/mastra/index.js';
it('applies migrations twice and persists application and Mastra data', async () => {
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new Error(
      'DATABASE_URL required: integration tests never silently skip',
    );
  const { pool, db } = createDatabase(url);
  const id = randomUUID();
  const app = createApplication(url);
  try {
    await migrate(db, { migrationsFolder: 'src/db/migrations' });
    await migrate(db, { migrationsFolder: 'src/db/migrations' });
    await db
      .insert(foundationEvents)
      .values({ id, kind: 'synthetic-readiness' });
    expect(
      (
        await db
          .select()
          .from(foundationEvents)
          .where(eq(foundationEvents.id, id))
      )[0]?.kind,
    ).toBe('synthetic-readiness');
    const store = app.getStorage();
    await store?.init();
    const run = await app.getWorkflow('foundationWorkflow').createRun();
    expect(
      (await run.start({ inputData: { retailer: 'NORDVA' } })).status,
    ).toBe('success');
    const tables = await pool.query(
      "select table_name from information_schema.tables where table_schema = 'mastra'",
    );
    expect(tables.rowCount).toBeGreaterThan(0);
  } finally {
    await db.delete(foundationEvents).where(eq(foundationEvents.id, id));
    await app.getStorage()?.close();
    await pool.end();
  }
});
