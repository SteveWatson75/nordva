import {
  integer,
  primaryKey,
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

export const campaignExecutions = pgTable('campaign_executions', {
  draftId: text('draft_id')
    .primaryKey()
    .references(() => campaignDrafts.id),
  receipt: jsonb('receipt').notNull(),
});

export const campaignReviewEvents = pgTable(
  'campaign_review_events',
  {
    draftId: text('draft_id')
      .notNull()
      .references(() => campaignDrafts.id),
    revision: integer('revision').notNull(),
    actor: text('actor').notNull(),
    action: text('action').notNull(),
    digest: text('digest').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.draftId, table.revision] })],
);
