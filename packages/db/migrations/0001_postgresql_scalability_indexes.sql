-- ============================================================================
-- Native PostgreSQL Scalability Indexes (Skala Jutaan Baris — DMS UNIVBI)
-- Ekstensi, Materialized Path Pattern Ops, Partial Indexes & pg_trgm GIN
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pgcrypto;
--> statement-breakpoint

-- 1. Prefix B-Tree index untuk query subtree Garis Komando (`LIKE 'REKTORAT.WAREK1%'`)
CREATE INDEX IF NOT EXISTS idx_units_materialized_path_pattern
  ON units (materialized_path varchar_pattern_ops);
--> statement-breakpoint

-- 2. Partial Indexes: Documents
CREATE INDEX IF NOT EXISTS idx_documents_pending_queue_partial
  ON documents (current_step, unit_id)
  WHERE status = 'pending' AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_documents_borang_portal_partial
  ON documents (unit_id, issued_date DESC, title)
  WHERE is_borang = true AND status = 'approved' AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_documents_incomplete_status_partial
  ON documents (status, updated_at)
  WHERE status IN ('draft', 'pending', 'revision', 'waiting_signature') AND deleted_at IS NULL;
--> statement-breakpoint

-- 3. Partial Unique Index Retry-Safe Deduplikasi: Reminder Logs
CREATE UNIQUE INDEX IF NOT EXISTS idx_reminder_logs_dedup_success
  ON reminder_logs (document_id, recipient_email, interval_type, expired_date_snapshot)
  WHERE is_success = true;
--> statement-breakpoint

-- 4. Partial Indexes: Incoming & Outgoing Letters
CREATE INDEX IF NOT EXISTS idx_incoming_active_queue_partial
  ON incoming_letters (current_step, id)
  WHERE status = 'in_progress' AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_incoming_borang_active_partial
  ON incoming_letters (unit_id, received_date DESC, subject)
  WHERE is_borang = true AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_incoming_missing_file_partial
  ON incoming_letters (created_at)
  WHERE original_file_path IS NULL AND stamped_file_path IS NULL AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_outgoing_active_queue_partial
  ON outgoing_letters (created_by, unit_id)
  WHERE status IN ('pending_humas', 'revision') AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_outgoing_borang_active_partial
  ON outgoing_letters (unit_id, letter_date DESC, subject)
  WHERE is_borang = true AND status = 'published' AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_outgoing_permit_nim_active
  ON outgoing_letters (permit_student_nim)
  WHERE permit_student_nim IS NOT NULL AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_outgoing_permit_code_active
  ON outgoing_letters (permit_request_code)
  WHERE permit_request_code IS NOT NULL AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_outgoing_missing_file_partial
  ON outgoing_letters (status, created_at)
  WHERE original_file_path IS NULL AND stamped_file_path IS NULL AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_outgoing_waiting_sig_partial
  ON outgoing_letters (created_at)
  WHERE status = 'waiting_signature' AND deleted_at IS NULL;
--> statement-breakpoint

-- 5. Partial Indexes: Borang Evidences & Posts
CREATE INDEX IF NOT EXISTS idx_borang_evidences_eligible_partial
  ON borang_evidences (unit_id, issued_date DESC, title)
  WHERE is_eligible = true;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_posts_borang_active_partial
  ON posts (unit_id, created_at DESC)
  WHERE is_borang = true AND deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_posts_pending_queue_partial
  ON posts (unit_id, created_at DESC)
  WHERE status IN ('pending_review', 'draft', 'revision') AND deleted_at IS NULL;
--> statement-breakpoint

-- 6. pg_trgm GIN Indexes (Pencarian Substring ILIKE '%...%' Skala Jutaan Baris)
CREATE INDEX IF NOT EXISTS idx_documents_title_trgm
  ON documents USING gin (title gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_documents_number_trgm
  ON documents USING gin (document_number gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_incoming_agenda_trgm
  ON incoming_letters USING gin (agenda_number gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_incoming_sender_trgm
  ON incoming_letters USING gin (sender_name gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_incoming_subject_trgm
  ON incoming_letters USING gin (subject gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_incoming_ext_num_trgm
  ON incoming_letters USING gin (external_letter_number gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_outgoing_number_trgm
  ON outgoing_letters USING gin (letter_number gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_outgoing_subject_trgm
  ON outgoing_letters USING gin (subject gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_outgoing_dest_trgm
  ON outgoing_letters USING gin (destination_organization gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_borang_evidences_title_trgm
  ON borang_evidences USING gin (title gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_borang_evidences_ref_trgm
  ON borang_evidences USING gin (reference_number gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_posts_title_trgm
  ON posts USING gin (title gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_activity_log_description_trgm
  ON activity_log USING gin (description gin_trgm_ops);
