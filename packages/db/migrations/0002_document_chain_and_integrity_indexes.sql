-- Penguatan index rantai pembaruan dokumen & integritas approval/file utama
CREATE INDEX IF NOT EXISTS "idx_documents_replaces_doc_id"
  ON "documents" ("replaces_document_id");
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "idx_doc_approvals_round_step_unique"
  ON "document_approvals" ("document_id", "revision_round", "step_order");
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "idx_doc_files_single_primary_active"
  ON "document_files" ("document_id")
  WHERE "is_primary" = true AND "is_active" = true;
