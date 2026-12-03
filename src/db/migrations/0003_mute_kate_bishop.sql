CREATE TABLE "campaign_executions" (
	"draft_id" text PRIMARY KEY NOT NULL,
	"receipt" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaign_review_events" (
	"draft_id" text NOT NULL,
	"revision" integer NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"digest" text NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "campaign_review_events_draft_id_revision_pk" PRIMARY KEY("draft_id","revision")
);
--> statement-breakpoint
ALTER TABLE "campaign_executions" ADD CONSTRAINT "campaign_executions_draft_id_campaign_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."campaign_drafts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_review_events" ADD CONSTRAINT "campaign_review_events_draft_id_campaign_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."campaign_drafts"("id") ON DELETE no action ON UPDATE no action;