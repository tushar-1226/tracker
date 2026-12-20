ALTER TABLE "users" ADD COLUMN "progress_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "progress_changed_at" timestamp with time zone;