import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
export const foundationEvents = pgTable('foundation_events', {
  id: uuid('id').primaryKey(),
  kind: text('kind').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
