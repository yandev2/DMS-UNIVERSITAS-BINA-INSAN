ALTER TABLE "units" ALTER COLUMN "materialized_path" TYPE varchar(1000);
--> statement-breakpoint
ALTER TABLE "incoming_letter_recipients" ADD COLUMN IF NOT EXISTS "target_unit_id" bigint REFERENCES "units"("id") ON DELETE set null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_inc_recip_target_unit" ON "incoming_letter_recipients" ("target_unit_id", "status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "document_shares" (
  "id" bigserial PRIMARY KEY NOT NULL,
  "document_id" bigint NOT NULL REFERENCES "documents"("id") ON DELETE cascade,
  "target_user_id" bigint REFERENCES "users"("id") ON DELETE cascade,
  "target_unit_id" bigint REFERENCES "units"("id") ON DELETE cascade,
  "permission_type" varchar(30) DEFAULT 'read' NOT NULL,
  "shared_by" bigint REFERENCES "users"("id") ON DELETE set null,
  "note" text,
  "expires_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_doc_shares_doc" ON "document_shares" ("document_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_doc_shares_user" ON "document_shares" ("target_user_id", "document_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_doc_shares_unit" ON "document_shares" ("target_unit_id", "document_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_delegations" (
  "id" bigserial PRIMARY KEY NOT NULL,
  "delegator_user_id" bigint NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "delegate_user_id" bigint NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "unit_id" bigint REFERENCES "units"("id") ON DELETE set null,
  "delegation_type" varchar(20) DEFAULT 'plh' NOT NULL,
  "reason" text,
  "valid_from" timestamp with time zone NOT NULL,
  "valid_until" timestamp with time zone NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_by" bigint REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_user_delegations_delegate_active" ON "user_delegations" ("delegate_user_id", "is_active", "valid_from", "valid_until");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_user_delegations_delegator" ON "user_delegations" ("delegator_user_id", "is_active");

