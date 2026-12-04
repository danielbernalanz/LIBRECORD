CREATE TABLE "transfer_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transfer_code" text NOT NULL,
	"owner_id" uuid,
	"file_name" text,
	"mime_type" text,
	"file_size_bytes" text,
	"offer_sdp" text,
	"answer_sdp" text,
	"offer_candidates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"answer_candidates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transfer_sessions_transfer_code_unique" UNIQUE("transfer_code")
);
--> statement-breakpoint
ALTER TABLE "transfer_sessions" ADD CONSTRAINT "transfer_sessions_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;