CREATE TABLE "units" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" varchar(150) NOT NULL,
	"code" varchar(50) NOT NULL,
	"type" varchar(30) DEFAULT 'prodi' NOT NULL,
	"degree_level" varchar(20),
	"parent_id" bigint,
	"materialized_path" varchar(255) DEFAULT '' NOT NULL,
	"primary_domain" varchar(50),
	"head_user_id" bigint,
	"accreditation_grade" varchar(50),
	"accreditation_body" varchar(100),
	"accreditation_instrument" varchar(100),
	"accreditation_sk_number" varchar(150),
	"accreditation_expired_date" date,
	"accreditation_document_id" bigint,
	"is_assessor_access_active" boolean DEFAULT false NOT NULL,
	"assessor_access_start" date,
	"assessor_access_end" date,
	"assessor_passcode" varchar(50),
	"assessor_notes" text,
	"description" text,
	"research_permit_template_path" varchar(255),
	"research_permit_template_name" varchar(255),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" bigint NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" varchar(150) NOT NULL,
	"group" varchar(60) DEFAULT 'general' NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_has_permissions" (
	"role_id" bigint NOT NULL,
	"permission_id" bigint NOT NULL,
	CONSTRAINT "pk_role_has_permissions" PRIMARY KEY("role_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"display_name" varchar(150) NOT NULL,
	"description" text,
	"is_system" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" bigint NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" varchar(45),
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_has_permissions" (
	"user_id" bigint NOT NULL,
	"permission_id" bigint NOT NULL,
	CONSTRAINT "pk_user_has_permissions" PRIMARY KEY("user_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE "user_has_roles" (
	"user_id" bigint NOT NULL,
	"role_id" bigint NOT NULL,
	CONSTRAINT "pk_user_has_roles" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE TABLE "user_shortcuts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" bigint NOT NULL,
	"title" varchar(80) NOT NULL,
	"url" varchar(500) NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"nidn_nip" varchar(50),
	"position_title" varchar(150),
	"phone" varchar(30),
	"email_verified" boolean DEFAULT false NOT NULL,
	"email_verified_at" timestamp with time zone,
	"unit_id" bigint,
	"avatar_url" varchar(255),
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"last_login_ip" varchar(45),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "academic_years" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" varchar(50) NOT NULL,
	"semester" varchar(20) DEFAULT 'ganjil' NOT NULL,
	"start_date" date,
	"end_date" date,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accreditation_criteria" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"code" varchar(20) NOT NULL,
	"name" varchar(255) NOT NULL,
	"instrument_source" varchar(100) DEFAULT 'BAN-PT' NOT NULL,
	"description" text,
	"order_index" integer DEFAULT 1 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "category_approval_flows" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"document_category_id" bigint NOT NULL,
	"step_order" integer NOT NULL,
	"approver_role" varchar(100) NOT NULL,
	"step_label" varchar(100),
	"is_mandatory" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_categories" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"slug" varchar(100) NOT NULL,
	"code" varchar(50) NOT NULL,
	"domain" varchar(50) DEFAULT 'general' NOT NULL,
	"number_format" varchar(255) DEFAULT '{seq}/UNIVBI.{unit}/{cat}/{roman_month}/{year}' NOT NULL,
	"requires_approval" boolean DEFAULT false NOT NULL,
	"allow_manual_number" boolean DEFAULT true NOT NULL,
	"requires_wet_signature" boolean DEFAULT false NOT NULL,
	"has_expiry" boolean DEFAULT false NOT NULL,
	"default_visibility" varchar(30) DEFAULT 'internal' NOT NULL,
	"stamp_position" varchar(30) DEFAULT 'footer' NOT NULL,
	"stamp_x_offset" integer DEFAULT 0 NOT NULL,
	"stamp_y_offset" integer DEFAULT 0 NOT NULL,
	"allowed_unit_types" jsonb,
	"description" text,
	"template_file_path" varchar(255),
	"template_file_name" varchar(255),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_category_unit" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"document_category_id" bigint NOT NULL,
	"unit_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "landing_page_settings" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"university_name" varchar(255) DEFAULT 'Universitas Bina Insan' NOT NULL,
	"university_acronym" varchar(20) DEFAULT 'UNIVBI' NOT NULL,
	"system_name" varchar(255) DEFAULT 'Sistem Informasi e-Arsip Terpadu & Publikasi Kampus' NOT NULL,
	"system_tagline" varchar(255) DEFAULT 'Pangkalan Data Naskah Dinas Sah, Akreditasi Borang & Portal Warta Kampus' NOT NULL,
	"university_logo_path" varchar(255),
	"favicon_path" varchar(255),
	"hero_badge" varchar(255) DEFAULT 'Pusat Publikasi & Arsip Resmi Kampus' NOT NULL,
	"hero_title" varchar(255) DEFAULT 'Satu Gerbang Naskah Resmi, Dokumentasi & Akreditasi' NOT NULL,
	"hero_subtitle" text,
	"hero_banner_path" varchar(255),
	"hero_cta_primary_label" varchar(255) DEFAULT 'Jelajahi Dokumen Publik' NOT NULL,
	"hero_cta_primary_url" varchar(255) DEFAULT '#dokumen-publik' NOT NULL,
	"hero_cta_secondary_label" varchar(255) DEFAULT 'Verifikasi Naskah QR' NOT NULL,
	"hero_cta_secondary_url" varchar(255) DEFAULT '/verify' NOT NULL,
	"docs_section_badge" varchar(255) DEFAULT 'Transparansi Informasi Publik' NOT NULL,
	"docs_section_title" varchar(255) DEFAULT 'Daftar Naskah Dinas & Dokumen Publik' NOT NULL,
	"docs_section_description" text,
	"docs_per_page" smallint DEFAULT 10 NOT NULL,
	"news_section_badge" varchar(255) DEFAULT 'Kabar & Kegiatan' NOT NULL,
	"news_section_title" varchar(255) DEFAULT 'Warta & Publikasi Kampus Terbaru' NOT NULL,
	"news_section_description" text,
	"news_max_items" smallint DEFAULT 5 NOT NULL,
	"news_view_all_label" varchar(255) DEFAULT 'Lihat Semua Warta Kampus' NOT NULL,
	"campus_address" text,
	"campus_phone" varchar(255),
	"campus_email" varchar(255),
	"campus_maps_url" varchar(255),
	"social_instagram" varchar(255),
	"social_youtube" varchar(255),
	"social_facebook" varchar(255),
	"social_linkedin" varchar(255),
	"social_twitter" varchar(255),
	"developer_name" varchar(255) DEFAULT 'Tim Pengembang IT UNIVBI' NOT NULL,
	"developer_email" varchar(255) DEFAULT 'developer@univbi.ac.id' NOT NULL,
	"developer_website" varchar(255),
	"copyright_text" varchar(255) DEFAULT '© 2026 Universitas Bina Insan. Hak Cipta Dilindungi Undang-Undang.' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"key" varchar(100) NOT NULL,
	"value" text,
	"group" varchar(50) DEFAULT 'general' NOT NULL,
	"display_name" varchar(150) NOT NULL,
	"type" varchar(30) DEFAULT 'string' NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "criterion_document" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"document_id" bigint NOT NULL,
	"accreditation_criterion_id" bigint NOT NULL,
	"indicator_code" varchar(50),
	"order_index" integer DEFAULT 1 NOT NULL,
	"note" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_approvals" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"document_id" bigint NOT NULL,
	"revision_round" integer DEFAULT 1 NOT NULL,
	"step_order" integer NOT NULL,
	"approver_role" varchar(100) NOT NULL,
	"target_unit_id" bigint,
	"status" varchar(30) DEFAULT 'waiting' NOT NULL,
	"approved_by" bigint,
	"approver_position_snapshot" varchar(150),
	"approved_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_files" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"document_id" bigint NOT NULL,
	"uploaded_by" bigint,
	"is_primary" boolean DEFAULT true NOT NULL,
	"label" varchar(150),
	"order_index" integer DEFAULT 1 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"original_file_name" varchar(255) NOT NULL,
	"standardized_file_name" varchar(255) NOT NULL,
	"original_file_path" varchar(500) NOT NULL,
	"stamped_file_path" varchar(500),
	"disk" varchar(20) DEFAULT 'private' NOT NULL,
	"mime_type" varchar(100) NOT NULL,
	"file_extension" varchar(20) NOT NULL,
	"file_size" bigint NOT NULL,
	"page_count" integer,
	"file_hash_sha256" varchar(64),
	"stamped_file_hash_sha256" varchar(64),
	"is_active" boolean DEFAULT true NOT NULL,
	"google_drive_id" varchar(255),
	"google_drive_url" varchar(500),
	"is_synced" boolean DEFAULT false NOT NULL,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(255) NOT NULL,
	"slug" varchar(255) NOT NULL,
	"unit_id" bigint NOT NULL,
	"document_category_id" bigint NOT NULL,
	"academic_year_id" bigint,
	"uploaded_by" bigint NOT NULL,
	"is_manual_number" boolean DEFAULT false NOT NULL,
	"sequence_year" integer,
	"sequence_number" integer,
	"document_number" varchar(150),
	"visibility" varchar(30) DEFAULT 'internal' NOT NULL,
	"status" varchar(30) DEFAULT 'draft' NOT NULL,
	"current_step" integer DEFAULT 0 NOT NULL,
	"total_steps" integer DEFAULT 0 NOT NULL,
	"final_approved_by" bigint,
	"final_scan_uploaded_by" bigint,
	"approved_at" timestamp with time zone,
	"final_scan_uploaded_at" timestamp with time zone,
	"signer_name_snapshot" varchar(255),
	"signer_position_snapshot" varchar(150),
	"is_borang" boolean DEFAULT false NOT NULL,
	"requires_wet_signature" boolean DEFAULT false NOT NULL,
	"has_expiry" boolean DEFAULT false NOT NULL,
	"issued_date" date NOT NULL,
	"expired_date" date,
	"reminder_intervals" jsonb,
	"reminder_recipients" jsonb,
	"replaces_document_id" bigint,
	"custom_metadata" jsonb,
	"description" text,
	"views_count" integer DEFAULT 0 NOT NULL,
	"downloads_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reminder_logs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"document_id" bigint NOT NULL,
	"recipient_user_id" bigint,
	"recipient_email" varchar(255) NOT NULL,
	"interval_type" varchar(20) NOT NULL,
	"sent_date" date NOT NULL,
	"expired_date_snapshot" date,
	"sent_at" timestamp with time zone NOT NULL,
	"is_success" boolean DEFAULT true NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "criterion_incoming_letter" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"incoming_letter_id" bigint NOT NULL,
	"accreditation_criterion_id" bigint NOT NULL,
	"indicator_code" varchar(50),
	"order_index" integer DEFAULT 1 NOT NULL,
	"note" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "criterion_outgoing_letter" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"outgoing_letter_id" bigint NOT NULL,
	"accreditation_criterion_id" bigint NOT NULL,
	"indicator_code" varchar(50),
	"order_index" integer DEFAULT 1 NOT NULL,
	"note" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incoming_letter_recipients" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"incoming_letter_id" bigint NOT NULL,
	"step_order" smallint NOT NULL,
	"recipient_user_id" bigint NOT NULL,
	"recipient_position_snapshot" varchar(255),
	"instruction_note" text,
	"disposition_note" text,
	"status" varchar(30) DEFAULT 'waiting' NOT NULL,
	"notified_at" timestamp with time zone,
	"opened_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incoming_letters" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"unit_id" bigint NOT NULL,
	"academic_year_id" bigint,
	"thread_uuid" uuid,
	"reply_to_letter_type" varchar(32),
	"reply_to_letter_id" bigint,
	"relation_type" varchar(32),
	"is_borang" boolean DEFAULT false NOT NULL,
	"registered_by" bigint NOT NULL,
	"sender_name" varchar(255) NOT NULL,
	"external_letter_number" varchar(255),
	"external_letter_date" date,
	"received_date" date NOT NULL,
	"agenda_number" varchar(255),
	"sequence_year" smallint,
	"sequence_number" integer,
	"subject" varchar(255) NOT NULL,
	"summary" text,
	"priority" varchar(30) DEFAULT 'biasa' NOT NULL,
	"status" varchar(30) DEFAULT 'in_progress' NOT NULL,
	"current_step" smallint DEFAULT 1 NOT NULL,
	"total_steps" smallint DEFAULT 0 NOT NULL,
	"original_file_path" varchar(500),
	"stamped_file_path" varchar(500),
	"file_name" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "outgoing_letters" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"unit_id" bigint NOT NULL,
	"academic_year_id" bigint,
	"thread_uuid" uuid,
	"reply_to_letter_type" varchar(32),
	"reply_to_letter_id" bigint,
	"relation_type" varchar(32),
	"is_borang" boolean DEFAULT false NOT NULL,
	"created_by" bigint NOT NULL,
	"reviewed_by" bigint,
	"final_scan_uploaded_by" bigint,
	"destination_organization" varchar(255) NOT NULL,
	"subject" varchar(255) NOT NULL,
	"description" text,
	"letter_date" date NOT NULL,
	"letter_number" varchar(255),
	"sequence_year" smallint,
	"sequence_number" integer,
	"status" varchar(30) DEFAULT 'pending_humas' NOT NULL,
	"requires_wet_signature" boolean DEFAULT false NOT NULL,
	"review_note" text,
	"reviewed_at" timestamp with time zone,
	"final_scan_uploaded_at" timestamp with time zone,
	"original_file_path" varchar(500),
	"stamped_file_path" varchar(500),
	"file_name" varchar(255),
	"permit_request_code" varchar(32),
	"permit_student_nim" varchar(30),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "research_permit_requests" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"request_code" varchar(32) NOT NULL,
	"student_name" varchar(150) NOT NULL,
	"nim" varchar(30) NOT NULL,
	"phone" varchar(25),
	"unit_id" bigint NOT NULL,
	"academic_year_id" bigint,
	"destination_attention" varchar(255),
	"research_location" varchar(255) NOT NULL,
	"research_title" varchar(500) NOT NULL,
	"status" varchar(32) DEFAULT 'pending_humas' NOT NULL,
	"rejection_reason" text,
	"error_message" text,
	"admin_notes" text,
	"generation_options" jsonb,
	"processed_by" bigint,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "borang_evidence_criterion" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"borang_evidence_id" bigint NOT NULL,
	"accreditation_criterion_id" bigint NOT NULL,
	"indicator_code" varchar(50),
	"order_index" integer DEFAULT 1 NOT NULL,
	"note" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "borang_evidences" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"source_type" varchar(32) NOT NULL,
	"source_id" bigint NOT NULL,
	"unit_id" bigint NOT NULL,
	"academic_year_id" bigint,
	"uploaded_by" bigint,
	"reference_number" varchar(255),
	"title" varchar(255) NOT NULL,
	"description" text,
	"category_label" varchar(120) DEFAULT '-' NOT NULL,
	"origin_or_destination" varchar(255),
	"visibility" varchar(32) DEFAULT 'internal' NOT NULL,
	"issued_date" date,
	"has_expiry" boolean DEFAULT false NOT NULL,
	"expired_date" date,
	"signer_name" varchar(255),
	"signer_position" varchar(255),
	"file_disk" varchar(32) DEFAULT 'private' NOT NULL,
	"file_path" varchar(500),
	"file_extension" varchar(16),
	"file_size" bigint,
	"is_stamped" boolean DEFAULT false NOT NULL,
	"is_eligible" boolean DEFAULT false NOT NULL,
	"views_count" bigint DEFAULT 0 NOT NULL,
	"downloads_count" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_categories" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"slug" varchar(100) NOT NULL,
	"color" varchar(50) DEFAULT 'blue' NOT NULL,
	"description" text,
	"order_index" integer DEFAULT 1 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_document" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"post_id" bigint NOT NULL,
	"document_id" bigint NOT NULL,
	"custom_button_label" varchar(150),
	"order_index" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_photos" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"post_id" bigint NOT NULL,
	"uploaded_by" bigint,
	"original_file_name" varchar(255) NOT NULL,
	"standardized_file_name" varchar(255) NOT NULL,
	"file_path" varchar(500) NOT NULL,
	"thumbnail_path" varchar(500),
	"disk" varchar(20) DEFAULT 'public' NOT NULL,
	"caption" varchar(255),
	"alt_text" varchar(255),
	"mime_type" varchar(100) NOT NULL,
	"file_extension" varchar(20) NOT NULL,
	"file_size" bigint NOT NULL,
	"width" integer,
	"height" integer,
	"order_index" integer DEFAULT 1 NOT NULL,
	"is_cover" boolean DEFAULT false NOT NULL,
	"downloads_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"title" varchar(255) NOT NULL,
	"slug" varchar(255) NOT NULL,
	"post_category_id" bigint NOT NULL,
	"period" varchar(20) DEFAULT 'daily' NOT NULL,
	"unit_id" bigint NOT NULL,
	"academic_year_id" bigint,
	"author_id" bigint NOT NULL,
	"thumbnail_url" varchar(500),
	"thumbnail_caption" varchar(255),
	"event_date" date,
	"event_location" varchar(255),
	"excerpt" text,
	"content" text NOT NULL,
	"status" varchar(30) DEFAULT 'draft' NOT NULL,
	"submitted_at" timestamp with time zone,
	"approved_by" bigint,
	"approved_at" timestamp with time zone,
	"moderation_note" text,
	"published_at" timestamp with time zone,
	"photos_count" integer DEFAULT 0 NOT NULL,
	"allow_public_zip_download" boolean DEFAULT true NOT NULL,
	"views_count" integer DEFAULT 0 NOT NULL,
	"shares_count" integer DEFAULT 0 NOT NULL,
	"zip_downloads_count" integer DEFAULT 0 NOT NULL,
	"is_featured" boolean DEFAULT false NOT NULL,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"is_borang" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "activity_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"log_name" varchar(255),
	"description" text NOT NULL,
	"subject_type" varchar(255),
	"subject_id" bigint,
	"event" varchar(100),
	"causer_type" varchar(255),
	"causer_id" bigint,
	"attribute_changes" jsonb,
	"properties" jsonb,
	"ip_address" varchar(45),
	"user_agent" text,
	"batch_uuid" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bulk_exports" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"user_id" bigint NOT NULL,
	"module_type" varchar(50) NOT NULL,
	"record_ids" jsonb NOT NULL,
	"total_files" integer DEFAULT 0 NOT NULL,
	"zip_file_name" varchar(255) NOT NULL,
	"zip_file_path" varchar(500),
	"disk" varchar(30) DEFAULT 'private' NOT NULL,
	"file_size_bytes" bigint DEFAULT 0 NOT NULL,
	"status" varchar(30) DEFAULT 'pending' NOT NULL,
	"error_message" text,
	"expires_at" timestamp with time zone NOT NULL,
	"downloaded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" varchar(255) NOT NULL,
	"notifiable_type" varchar(255) DEFAULT 'User' NOT NULL,
	"notifiable_id" bigint NOT NULL,
	"data" jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_parent_id_units_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_head_user_id_users_id_fk" FOREIGN KEY ("head_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_accreditation_document_id_documents_id_fk" FOREIGN KEY ("accreditation_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_has_permissions" ADD CONSTRAINT "role_has_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_has_permissions" ADD CONSTRAINT "role_has_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_has_permissions" ADD CONSTRAINT "user_has_permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_has_permissions" ADD CONSTRAINT "user_has_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_has_roles" ADD CONSTRAINT "user_has_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_has_roles" ADD CONSTRAINT "user_has_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_shortcuts" ADD CONSTRAINT "user_shortcuts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_approval_flows" ADD CONSTRAINT "category_approval_flows_document_category_id_document_categories_id_fk" FOREIGN KEY ("document_category_id") REFERENCES "public"."document_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_category_unit" ADD CONSTRAINT "document_category_unit_document_category_id_document_categories_id_fk" FOREIGN KEY ("document_category_id") REFERENCES "public"."document_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_category_unit" ADD CONSTRAINT "document_category_unit_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterion_document" ADD CONSTRAINT "criterion_document_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterion_document" ADD CONSTRAINT "criterion_document_accreditation_criterion_id_accreditation_criteria_id_fk" FOREIGN KEY ("accreditation_criterion_id") REFERENCES "public"."accreditation_criteria"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_approvals" ADD CONSTRAINT "document_approvals_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_approvals" ADD CONSTRAINT "document_approvals_target_unit_id_units_id_fk" FOREIGN KEY ("target_unit_id") REFERENCES "public"."units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_approvals" ADD CONSTRAINT "document_approvals_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_files" ADD CONSTRAINT "document_files_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_files" ADD CONSTRAINT "document_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_document_category_id_document_categories_id_fk" FOREIGN KEY ("document_category_id") REFERENCES "public"."document_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_final_approved_by_users_id_fk" FOREIGN KEY ("final_approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_final_scan_uploaded_by_users_id_fk" FOREIGN KEY ("final_scan_uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_replaces_document_id_documents_id_fk" FOREIGN KEY ("replaces_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_logs" ADD CONSTRAINT "reminder_logs_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_logs" ADD CONSTRAINT "reminder_logs_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterion_incoming_letter" ADD CONSTRAINT "criterion_incoming_letter_incoming_letter_id_incoming_letters_id_fk" FOREIGN KEY ("incoming_letter_id") REFERENCES "public"."incoming_letters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterion_incoming_letter" ADD CONSTRAINT "criterion_incoming_letter_accreditation_criterion_id_accreditation_criteria_id_fk" FOREIGN KEY ("accreditation_criterion_id") REFERENCES "public"."accreditation_criteria"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterion_outgoing_letter" ADD CONSTRAINT "criterion_outgoing_letter_outgoing_letter_id_outgoing_letters_id_fk" FOREIGN KEY ("outgoing_letter_id") REFERENCES "public"."outgoing_letters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterion_outgoing_letter" ADD CONSTRAINT "criterion_outgoing_letter_accreditation_criterion_id_accreditation_criteria_id_fk" FOREIGN KEY ("accreditation_criterion_id") REFERENCES "public"."accreditation_criteria"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_letter_recipients" ADD CONSTRAINT "incoming_letter_recipients_incoming_letter_id_incoming_letters_id_fk" FOREIGN KEY ("incoming_letter_id") REFERENCES "public"."incoming_letters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_letter_recipients" ADD CONSTRAINT "incoming_letter_recipients_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_letters" ADD CONSTRAINT "incoming_letters_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_letters" ADD CONSTRAINT "incoming_letters_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_letters" ADD CONSTRAINT "incoming_letters_registered_by_users_id_fk" FOREIGN KEY ("registered_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_letters" ADD CONSTRAINT "outgoing_letters_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_letters" ADD CONSTRAINT "outgoing_letters_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_letters" ADD CONSTRAINT "outgoing_letters_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_letters" ADD CONSTRAINT "outgoing_letters_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_letters" ADD CONSTRAINT "outgoing_letters_final_scan_uploaded_by_users_id_fk" FOREIGN KEY ("final_scan_uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_permit_requests" ADD CONSTRAINT "research_permit_requests_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_permit_requests" ADD CONSTRAINT "research_permit_requests_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_permit_requests" ADD CONSTRAINT "research_permit_requests_processed_by_users_id_fk" FOREIGN KEY ("processed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "borang_evidence_criterion" ADD CONSTRAINT "borang_evidence_criterion_borang_evidence_id_borang_evidences_id_fk" FOREIGN KEY ("borang_evidence_id") REFERENCES "public"."borang_evidences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "borang_evidence_criterion" ADD CONSTRAINT "borang_evidence_criterion_accreditation_criterion_id_accreditation_criteria_id_fk" FOREIGN KEY ("accreditation_criterion_id") REFERENCES "public"."accreditation_criteria"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "borang_evidences" ADD CONSTRAINT "borang_evidences_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "borang_evidences" ADD CONSTRAINT "borang_evidences_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "borang_evidences" ADD CONSTRAINT "borang_evidences_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_document" ADD CONSTRAINT "post_document_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_document" ADD CONSTRAINT "post_document_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_photos" ADD CONSTRAINT "post_photos_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_photos" ADD CONSTRAINT "post_photos_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_post_category_id_post_categories_id_fk" FOREIGN KEY ("post_category_id") REFERENCES "public"."post_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_academic_year_id_academic_years_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_years"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_exports" ADD CONSTRAINT "bulk_exports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_units_code_unique" ON "units" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_units_type_active" ON "units" USING btree ("type","is_active");--> statement-breakpoint
CREATE INDEX "idx_units_head_user_id" ON "units" USING btree ("head_user_id");--> statement-breakpoint
CREATE INDEX "idx_units_parent_id" ON "units" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "idx_units_accred_expiry" ON "units" USING btree ("accreditation_expired_date");--> statement-breakpoint
CREATE INDEX "idx_units_accred_doc_id" ON "units" USING btree ("accreditation_document_id");--> statement-breakpoint
CREATE INDEX "idx_units_accred_instrument" ON "units" USING btree ("accreditation_instrument");--> statement-breakpoint
CREATE INDEX "idx_units_assessor_window" ON "units" USING btree ("is_assessor_access_active","assessor_access_start","assessor_access_end");--> statement-breakpoint
CREATE INDEX "idx_accounts_user_id" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_accounts_provider_account_unique" ON "accounts" USING btree ("provider_id","account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_permissions_name_unique" ON "permissions" USING btree ("name");--> statement-breakpoint
CREATE INDEX "idx_permissions_group" ON "permissions" USING btree ("group");--> statement-breakpoint
CREATE INDEX "idx_role_has_permissions_perm" ON "role_has_permissions" USING btree ("permission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_roles_name_unique" ON "roles" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_sessions_token_unique" ON "sessions" USING btree ("token");--> statement-breakpoint
CREATE INDEX "idx_sessions_user_id" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_sessions_expires_at" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_user_has_permissions_perm" ON "user_has_permissions" USING btree ("permission_id");--> statement-breakpoint
CREATE INDEX "idx_user_has_roles_role" ON "user_has_roles" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX "idx_user_shortcuts_user_order" ON "user_shortcuts" USING btree ("user_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_users_email_unique" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_users_nidn_nip_unique" ON "users" USING btree ("nidn_nip");--> statement-breakpoint
CREATE INDEX "idx_users_unit_active" ON "users" USING btree ("unit_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_verifications_identifier" ON "verifications" USING btree ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_academic_years_name_unique" ON "academic_years" USING btree ("name");--> statement-breakpoint
CREATE INDEX "idx_academic_years_is_active" ON "academic_years" USING btree ("is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_accred_criteria_code_instrument" ON "accreditation_criteria" USING btree ("code","instrument_source");--> statement-breakpoint
CREATE INDEX "idx_accred_criteria_instrument" ON "accreditation_criteria" USING btree ("instrument_source");--> statement-breakpoint
CREATE INDEX "idx_accred_criteria_order" ON "accreditation_criteria" USING btree ("order_index","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_cat_flow_step_unique" ON "category_approval_flows" USING btree ("document_category_id","step_order");--> statement-breakpoint
CREATE INDEX "idx_cat_flow_approver_role" ON "category_approval_flows" USING btree ("approver_role");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_doc_categories_slug_unique" ON "document_categories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "idx_doc_categories_is_active" ON "document_categories" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "idx_doc_categories_code_active" ON "document_categories" USING btree ("code","is_active");--> statement-breakpoint
CREATE INDEX "idx_doc_categories_domain_active" ON "document_categories" USING btree ("domain","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_doc_category_unit_unique" ON "document_category_unit" USING btree ("document_category_id","unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_settings_key_unique" ON "settings" USING btree ("key");--> statement-breakpoint
CREATE INDEX "idx_settings_group_public" ON "settings" USING btree ("group","is_public");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_crit_doc_unique" ON "criterion_document" USING btree ("document_id","accreditation_criterion_id");--> statement-breakpoint
CREATE INDEX "idx_crit_doc_reverse" ON "criterion_document" USING btree ("accreditation_criterion_id","order_index","document_id");--> statement-breakpoint
CREATE INDEX "idx_doc_approvals_timeline" ON "document_approvals" USING btree ("document_id","revision_round","step_order");--> statement-breakpoint
CREATE INDEX "idx_doc_approvals_queue_widget" ON "document_approvals" USING btree ("status","approver_role","target_unit_id");--> statement-breakpoint
CREATE INDEX "idx_doc_approvals_user_status" ON "document_approvals" USING btree ("approved_by","status");--> statement-breakpoint
CREATE INDEX "idx_doc_approvals_doc_role" ON "document_approvals" USING btree ("document_id","approver_role");--> statement-breakpoint
CREATE INDEX "idx_doc_approvals_approved_by" ON "document_approvals" USING btree ("approved_by");--> statement-breakpoint
CREATE INDEX "idx_doc_files_disk" ON "document_files" USING btree ("disk");--> statement-breakpoint
CREATE INDEX "idx_doc_files_hash" ON "document_files" USING btree ("file_hash_sha256");--> statement-breakpoint
CREATE INDEX "idx_doc_files_stamped_hash" ON "document_files" USING btree ("stamped_file_hash_sha256");--> statement-breakpoint
CREATE INDEX "idx_doc_files_gdrive_id" ON "document_files" USING btree ("google_drive_id");--> statement-breakpoint
CREATE INDEX "idx_doc_files_doc_active_primary" ON "document_files" USING btree ("document_id","is_active","is_primary");--> statement-breakpoint
CREATE INDEX "idx_doc_files_doc_order" ON "document_files" USING btree ("document_id","order_index");--> statement-breakpoint
CREATE INDEX "idx_doc_files_version" ON "document_files" USING btree ("document_id","version");--> statement-breakpoint
CREATE INDEX "idx_doc_files_gdrive_sync" ON "document_files" USING btree ("is_synced","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_documents_uuid" ON "documents" USING btree ("uuid");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_documents_doc_number" ON "documents" USING btree ("document_number");--> statement-breakpoint
CREATE INDEX "idx_documents_issued_date" ON "documents" USING btree ("issued_date");--> statement-breakpoint
CREATE INDEX "idx_documents_unit_status" ON "documents" USING btree ("unit_id","status");--> statement-breakpoint
CREATE INDEX "idx_documents_status_visibility" ON "documents" USING btree ("status","visibility");--> statement-breakpoint
CREATE INDEX "idx_documents_borang_lookup" ON "documents" USING btree ("is_borang","status","unit_id","academic_year_id");--> statement-breakpoint
CREATE INDEX "idx_documents_expiry_cron" ON "documents" USING btree ("has_expiry","expired_date","status");--> statement-breakpoint
CREATE INDEX "idx_documents_seq_lock" ON "documents" USING btree ("document_category_id","unit_id","sequence_year","sequence_number");--> statement-breakpoint
CREATE INDEX "idx_documents_uploader_status" ON "documents" USING btree ("uploaded_by","status");--> statement-breakpoint
CREATE INDEX "idx_documents_created_at" ON "documents" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_documents_deleted_at" ON "documents" USING btree ("deleted_at");--> statement-breakpoint
CREATE INDEX "idx_documents_status_created" ON "documents" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_documents_vis_created" ON "documents" USING btree ("visibility","created_at");--> statement-breakpoint
CREATE INDEX "idx_documents_cat_created" ON "documents" USING btree ("document_category_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_documents_year_created" ON "documents" USING btree ("academic_year_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_documents_expired_date" ON "documents" USING btree ("expired_date");--> statement-breakpoint
CREATE INDEX "idx_reminder_logs_sent_date" ON "reminder_logs" USING btree ("sent_date");--> statement-breakpoint
CREATE INDEX "idx_reminder_logs_doc_interval" ON "reminder_logs" USING btree ("document_id","interval_type");--> statement-breakpoint
CREATE INDEX "idx_reminder_logs_lookup" ON "reminder_logs" USING btree ("document_id","recipient_email","interval_type","expired_date_snapshot","is_success");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_crit_inc_letter_unique" ON "criterion_incoming_letter" USING btree ("incoming_letter_id","accreditation_criterion_id");--> statement-breakpoint
CREATE INDEX "idx_crit_inc_letter_reverse" ON "criterion_incoming_letter" USING btree ("accreditation_criterion_id","order_index","incoming_letter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_crit_out_letter_unique" ON "criterion_outgoing_letter" USING btree ("outgoing_letter_id","accreditation_criterion_id");--> statement-breakpoint
CREATE INDEX "idx_crit_out_letter_reverse" ON "criterion_outgoing_letter" USING btree ("accreditation_criterion_id","order_index","outgoing_letter_id");--> statement-breakpoint
CREATE INDEX "idx_inc_recip_step" ON "incoming_letter_recipients" USING btree ("incoming_letter_id","step_order");--> statement-breakpoint
CREATE INDEX "idx_inc_recip_user_status" ON "incoming_letter_recipients" USING btree ("recipient_user_id","status");--> statement-breakpoint
CREATE INDEX "idx_inc_recip_turn_lookup" ON "incoming_letter_recipients" USING btree ("recipient_user_id","status","incoming_letter_id","step_order");--> statement-breakpoint
CREATE INDEX "idx_inc_recip_user_step_letter" ON "incoming_letter_recipients" USING btree ("recipient_user_id","step_order","incoming_letter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_incoming_uuid_unique" ON "incoming_letters" USING btree ("uuid");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_incoming_agenda_number_unique" ON "incoming_letters" USING btree ("agenda_number");--> statement-breakpoint
CREATE INDEX "idx_incoming_unit_seq" ON "incoming_letters" USING btree ("unit_id","sequence_year","sequence_number");--> statement-breakpoint
CREATE INDEX "idx_incoming_status_step" ON "incoming_letters" USING btree ("status","current_step");--> statement-breakpoint
CREATE INDEX "idx_incoming_created_at" ON "incoming_letters" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_incoming_status_created" ON "incoming_letters" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_incoming_unit_created" ON "incoming_letters" USING btree ("unit_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_incoming_reg_created" ON "incoming_letters" USING btree ("registered_by","created_at");--> statement-breakpoint
CREATE INDEX "idx_incoming_borang_unit_date" ON "incoming_letters" USING btree ("is_borang","unit_id","received_date");--> statement-breakpoint
CREATE INDEX "idx_incoming_thread_uuid" ON "incoming_letters" USING btree ("thread_uuid");--> statement-breakpoint
CREATE INDEX "idx_incoming_reply_to" ON "incoming_letters" USING btree ("reply_to_letter_type","reply_to_letter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_outgoing_uuid_unique" ON "outgoing_letters" USING btree ("uuid");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_outgoing_letter_number_unique" ON "outgoing_letters" USING btree ("letter_number");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_outgoing_permit_req_code_unique" ON "outgoing_letters" USING btree ("permit_request_code");--> statement-breakpoint
CREATE INDEX "idx_outgoing_unit_seq" ON "outgoing_letters" USING btree ("unit_id","sequence_year","sequence_number");--> statement-breakpoint
CREATE INDEX "idx_outgoing_status_unit" ON "outgoing_letters" USING btree ("status","unit_id");--> statement-breakpoint
CREATE INDEX "idx_outgoing_created_at" ON "outgoing_letters" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_outgoing_status_created" ON "outgoing_letters" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_outgoing_unit_created" ON "outgoing_letters" USING btree ("unit_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_outgoing_creator_created" ON "outgoing_letters" USING btree ("created_by","created_at");--> statement-breakpoint
CREATE INDEX "idx_outgoing_borang_status_unit" ON "outgoing_letters" USING btree ("is_borang","status","unit_id","letter_date");--> statement-breakpoint
CREATE INDEX "idx_outgoing_permit_student_nim" ON "outgoing_letters" USING btree ("permit_student_nim");--> statement-breakpoint
CREATE INDEX "idx_outgoing_thread_uuid" ON "outgoing_letters" USING btree ("thread_uuid");--> statement-breakpoint
CREATE INDEX "idx_outgoing_reply_to" ON "outgoing_letters" USING btree ("reply_to_letter_type","reply_to_letter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_research_permit_uuid_unique" ON "research_permit_requests" USING btree ("uuid");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_research_permit_code_unique" ON "research_permit_requests" USING btree ("request_code");--> statement-breakpoint
CREATE INDEX "idx_research_permit_nim" ON "research_permit_requests" USING btree ("nim");--> statement-breakpoint
CREATE INDEX "idx_research_permit_status" ON "research_permit_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_research_permit_status_created" ON "research_permit_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_borang_ev_crit_unique" ON "borang_evidence_criterion" USING btree ("borang_evidence_id","accreditation_criterion_id");--> statement-breakpoint
CREATE INDEX "idx_borang_ev_crit_reverse" ON "borang_evidence_criterion" USING btree ("accreditation_criterion_id","order_index","borang_evidence_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_borang_evidences_uuid_unique" ON "borang_evidences" USING btree ("uuid");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_borang_evidences_source_unique" ON "borang_evidences" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE INDEX "idx_borang_evidences_portal" ON "borang_evidences" USING btree ("is_eligible","unit_id","issued_date","title");--> statement-breakpoint
CREATE INDEX "idx_borang_evidences_source_unit" ON "borang_evidences" USING btree ("is_eligible","source_type","unit_id");--> statement-breakpoint
CREATE INDEX "idx_borang_evidences_year_unit" ON "borang_evidences" USING btree ("is_eligible","academic_year_id","unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_post_categories_slug_unique" ON "post_categories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "idx_post_categories_active_order" ON "post_categories" USING btree ("is_active","order_index");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_post_doc_unique" ON "post_document" USING btree ("post_id","document_id");--> statement-breakpoint
CREATE INDEX "idx_post_doc_order" ON "post_document" USING btree ("post_id","order_index");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_post_photos_uuid_unique" ON "post_photos" USING btree ("uuid");--> statement-breakpoint
CREATE INDEX "idx_post_photos_post_order" ON "post_photos" USING btree ("post_id","order_index");--> statement-breakpoint
CREATE INDEX "idx_post_photos_post_cover" ON "post_photos" USING btree ("post_id","is_cover");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_posts_slug_unique" ON "posts" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "idx_posts_public_feed" ON "posts" USING btree ("status","published_at");--> statement-breakpoint
CREATE INDEX "idx_posts_unit_status_event" ON "posts" USING btree ("unit_id","status","event_date");--> statement-breakpoint
CREATE INDEX "idx_posts_academic_year_unit" ON "posts" USING btree ("academic_year_id","unit_id");--> statement-breakpoint
CREATE INDEX "idx_posts_category_feed" ON "posts" USING btree ("post_category_id","status","published_at");--> statement-breakpoint
CREATE INDEX "idx_posts_featured_pinned" ON "posts" USING btree ("status","is_featured","is_pinned","published_at");--> statement-breakpoint
CREATE INDEX "idx_posts_author_status" ON "posts" USING btree ("author_id","status");--> statement-breakpoint
CREATE INDEX "idx_posts_deleted_at" ON "posts" USING btree ("deleted_at");--> statement-breakpoint
CREATE INDEX "idx_posts_borang_status" ON "posts" USING btree ("is_borang","status");--> statement-breakpoint
CREATE INDEX "idx_posts_borang_created" ON "posts" USING btree ("is_borang","created_at");--> statement-breakpoint
CREATE INDEX "idx_posts_status_period_pub" ON "posts" USING btree ("status","period","published_at");--> statement-breakpoint
CREATE INDEX "idx_posts_created_at" ON "posts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_posts_period_created" ON "posts" USING btree ("period","created_at");--> statement-breakpoint
CREATE INDEX "idx_posts_status_created" ON "posts" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_posts_unit_created" ON "posts" USING btree ("unit_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_posts_category_created" ON "posts" USING btree ("post_category_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_activity_log_subject" ON "activity_log" USING btree ("subject_type","subject_id");--> statement-breakpoint
CREATE INDEX "idx_activity_log_causer" ON "activity_log" USING btree ("causer_type","causer_id");--> statement-breakpoint
CREATE INDEX "idx_activity_log_ip" ON "activity_log" USING btree ("ip_address");--> statement-breakpoint
CREATE INDEX "idx_activity_log_subject_timeline" ON "activity_log" USING btree ("subject_type","subject_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_activity_log_causer_timeline" ON "activity_log" USING btree ("causer_type","causer_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_activity_log_name_event" ON "activity_log" USING btree ("log_name","event");--> statement-breakpoint
CREATE INDEX "idx_activity_log_created_at" ON "activity_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_activity_log_logname_created" ON "activity_log" USING btree ("log_name","created_at");--> statement-breakpoint
CREATE INDEX "idx_activity_log_event_created" ON "activity_log" USING btree ("event","created_at");--> statement-breakpoint
CREATE INDEX "idx_activity_log_logname_event_created" ON "activity_log" USING btree ("log_name","event","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_bulk_exports_uuid_unique" ON "bulk_exports" USING btree ("uuid");--> statement-breakpoint
CREATE INDEX "idx_bulk_exports_module_type" ON "bulk_exports" USING btree ("module_type");--> statement-breakpoint
CREATE INDEX "idx_bulk_exports_status" ON "bulk_exports" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_bulk_exports_expires_at" ON "bulk_exports" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_notifications_unread_lookup" ON "notifications" USING btree ("notifiable_type","notifiable_id","read_at");--> statement-breakpoint
CREATE INDEX "idx_notifications_created_at" ON "notifications" USING btree ("created_at");