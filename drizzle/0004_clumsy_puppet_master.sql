CREATE TABLE "google_drive_connections" (
	"id" text PRIMARY KEY DEFAULT 'primary' NOT NULL,
	"owner_email" text NOT NULL,
	"refresh_token_encrypted" text NOT NULL,
	"folder_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stored_files" ADD COLUMN "upload_offset" text DEFAULT '0' NOT NULL;