-- Fase 2 (HIGH-03 & MED-04): Partial Unique Indexes untuk Soft-Delete + CHECK Constraints
-- Memastikan entitas yang sudah dihapus lunak (deleted_at IS NOT NULL) tidak memblokir pembuatan ulang email/kode/nomor/slug baru.

DROP INDEX IF EXISTS "idx_users_email_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_users_email_unique" ON "users" ("email") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "idx_users_nidn_nip_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_users_nidn_nip_unique" ON "users" ("nidn_nip") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "idx_units_code_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_units_code_unique" ON "units" ("code") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "idx_documents_doc_number";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_documents_doc_number" ON "documents" ("document_number") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "idx_incoming_agenda_number_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_incoming_agenda_number_unique" ON "incoming_letters" ("agenda_number") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "idx_outgoing_letter_number_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_outgoing_letter_number_unique" ON "outgoing_letters" ("letter_number") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "idx_outgoing_permit_req_code_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_outgoing_permit_req_code_unique" ON "outgoing_letters" ("permit_request_code") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS "idx_posts_slug_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_posts_slug_unique" ON "posts" ("slug") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_delegations_valid_window') THEN
    ALTER TABLE "user_delegations"
      ADD CONSTRAINT "chk_user_delegations_valid_window" CHECK ("valid_until" >= "valid_from") NOT VALID;
    ALTER TABLE "user_delegations" VALIDATE CONSTRAINT "chk_user_delegations_valid_window";
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_doc_approvals_step_positive') THEN
    ALTER TABLE "document_approvals"
      ADD CONSTRAINT "chk_doc_approvals_step_positive" CHECK ("step_order" > 0 AND "revision_round" > 0) NOT VALID;
    ALTER TABLE "document_approvals" VALIDATE CONSTRAINT "chk_doc_approvals_step_positive";
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cat_flow_step_positive') THEN
    ALTER TABLE "category_approval_flows"
      ADD CONSTRAINT "chk_cat_flow_step_positive" CHECK ("step_order" > 0) NOT VALID;
    ALTER TABLE "category_approval_flows" VALIDATE CONSTRAINT "chk_cat_flow_step_positive";
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_inc_recip_step_positive') THEN
    ALTER TABLE "incoming_letter_recipients"
      ADD CONSTRAINT "chk_inc_recip_step_positive" CHECK ("step_order" > 0) NOT VALID;
    ALTER TABLE "incoming_letter_recipients" VALIDATE CONSTRAINT "chk_inc_recip_step_positive";
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_documents_counts_non_negative') THEN
    ALTER TABLE "documents"
      ADD CONSTRAINT "chk_documents_counts_non_negative" CHECK ("views_count" >= 0 AND "downloads_count" >= 0) NOT VALID;
    ALTER TABLE "documents" VALIDATE CONSTRAINT "chk_documents_counts_non_negative";
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_posts_counts_non_negative') THEN
    ALTER TABLE "posts"
      ADD CONSTRAINT "chk_posts_counts_non_negative" CHECK ("views_count" >= 0 AND "shares_count" >= 0 AND "zip_downloads_count" >= 0) NOT VALID;
    ALTER TABLE "posts" VALIDATE CONSTRAINT "chk_posts_counts_non_negative";
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_borang_file_size_non_negative') THEN
    ALTER TABLE "borang_evidences"
      ADD CONSTRAINT "chk_borang_file_size_non_negative" CHECK ("file_size" IS NULL OR "file_size" >= 0) NOT VALID;
    ALTER TABLE "borang_evidences" VALIDATE CONSTRAINT "chk_borang_file_size_non_negative";
  END IF;
END $$;

