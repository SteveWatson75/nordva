CREATE TABLE "campaign_drafts" (
	"id" text PRIMARY KEY NOT NULL,
	"draft" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
