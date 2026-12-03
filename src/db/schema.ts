import {
  integer,
  jsonb,
  pgTable,
  uuid,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
export const foundationEvents = pgTable('foundation_events', {
  id: uuid('id').primaryKey(),
  kind: text('kind').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const campaignDrafts = pgTable('campaign_drafts', {
  id: text('id').primaryKey(),
  draft: jsonb('draft').notNull(),
  revision: integer('revision').notNull().default(1),
  decision: jsonb('decision'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
