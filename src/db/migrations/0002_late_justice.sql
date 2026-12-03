ALTER TABLE "campaign_drafts" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "campaign_drafts" ADD COLUMN "decision" jsonb;