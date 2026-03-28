CREATE SCHEMA IF NOT EXISTS "ask";

CREATE TABLE "ask"."ask_abbreviation" (
	"abbreviation_id" bigserial PRIMARY KEY NOT NULL,
	"industry_sector_id" bigint NOT NULL,
	"canonical_word" varchar(100) NOT NULL,
	"abbreviation_text" varchar(50) NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_abbreviation_learned" (
	"abbreviation_learned_id" bigserial PRIMARY KEY NOT NULL,
	"connector_id" bigint NOT NULL,
	"natural_word" varchar(100) NOT NULL,
	"db_token" varchar(100) NOT NULL,
	"alpha" integer DEFAULT 1 NOT NULL,
	"beta" integer DEFAULT 1 NOT NULL,
	"confidence" varchar(10),
	"evidence_count" integer DEFAULT 0 NOT NULL,
	"source" varchar(20) DEFAULT 'implicit' NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_column" (
	"catalog_column_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_table_id" bigint NOT NULL,
	"column_name" varchar(255) NOT NULL,
	"ordinal_position" integer NOT NULL,
	"data_type" varchar(100) NOT NULL,
	"full_data_type" varchar(255) NOT NULL,
	"is_nullable" char(1) DEFAULT 'Y' NOT NULL,
	"column_default" text,
	"character_max_length" integer,
	"numeric_precision" integer,
	"numeric_scale" integer,
	"column_comment" text,
	"is_pk" char(1) DEFAULT 'N' NOT NULL,
	"is_auto_increment" char(1) DEFAULT 'N' NOT NULL,
	"field_path" varchar(500),
	"is_partition_col" char(1) DEFAULT 'N' NOT NULL,
	"clustering_position" integer,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_column_sample" (
	"catalog_column_sample_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_column_id" bigint NOT NULL,
	"distinct_count" integer,
	"null_fraction" varchar(10),
	"sample_values" text,
	"min_value" text,
	"max_value" text,
	"avg_length" integer,
	"collected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_constraint" (
	"catalog_constraint_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_table_id" bigint NOT NULL,
	"constraint_name" varchar(255) NOT NULL,
	"constraint_type" varchar(10) NOT NULL,
	"is_deferrable" char(1) DEFAULT 'N' NOT NULL,
	"is_deferred" char(1) DEFAULT 'N' NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_constraint_col" (
	"catalog_constraint_col_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_constraint_id" bigint NOT NULL,
	"catalog_column_id" bigint NOT NULL,
	"ordinal_position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_database" (
	"catalog_database_id" bigserial PRIMARY KEY NOT NULL,
	"connector_id" bigint NOT NULL,
	"database_name" varchar(255) NOT NULL,
	"server_version" varchar(500),
	"database_type" varchar(50) NOT NULL,
	"industry_sector_id" bigint,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_fk_ref" (
	"catalog_fk_ref_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_constraint_id" bigint NOT NULL,
	"ref_catalog_constraint_id" bigint NOT NULL,
	"on_delete" varchar(20) DEFAULT 'NO ACTION' NOT NULL,
	"on_update" varchar(20) DEFAULT 'NO ACTION' NOT NULL,
	"match_type" varchar(10) DEFAULT 'SIMPLE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_idx_col" (
	"catalog_idx_col_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_index_id" bigint NOT NULL,
	"catalog_column_id" bigint NOT NULL,
	"ordinal_position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_index" (
	"catalog_index_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_table_id" bigint NOT NULL,
	"index_name" varchar(255) NOT NULL,
	"is_unique" char(1) DEFAULT 'N' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_partition" (
	"catalog_partition_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_table_id" bigint NOT NULL,
	"partition_field" varchar(255) NOT NULL,
	"partition_type" varchar(50) NOT NULL,
	"num_partitions" integer,
	"expiration_ms" bigint,
	"require_partition_filter" char(1) DEFAULT 'N' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_refresh_log" (
	"catalog_refresh_log_id" bigserial PRIMARY KEY NOT NULL,
	"connector_id" bigint NOT NULL,
	"refresh_status" varchar(20) NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"duration_ms" integer,
	"schemas_found" integer,
	"tables_found" integer,
	"views_found" integer,
	"columns_found" integer,
	"fks_found" integer,
	"indexes_found" integer,
	"tables_added" integer,
	"tables_removed" integer,
	"columns_added" integer,
	"columns_removed" integer,
	"columns_modified" integer,
	"error_message" text,
	"triggered_by" varchar(100) DEFAULT 'SCHEDULER' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_schema" (
	"catalog_schema_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_database_id" bigint NOT NULL,
	"schema_name" varchar(255) NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_table" (
	"catalog_table_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_schema_id" bigint NOT NULL,
	"table_name" varchar(255) NOT NULL,
	"table_type" varchar(20) NOT NULL,
	"detailed_table_type" varchar(50),
	"estimated_row_count" bigint,
	"size_bytes" bigint,
	"table_comment" text,
	"ddl" text,
	"is_sharded" char(1) DEFAULT 'N' NOT NULL,
	"sharded_base_name" varchar(255),
	"snapshot_base_table" varchar(255),
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_catalog_table_tag" (
	"catalog_table_tag_id" bigserial PRIMARY KEY NOT NULL,
	"catalog_table_id" bigint NOT NULL,
	"tag_key" varchar(255) NOT NULL,
	"tag_value" varchar(1000) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_connector" (
	"connector_id" bigserial PRIMARY KEY NOT NULL,
	"connector_code" varchar(50) NOT NULL,
	"connector_name" varchar(255) NOT NULL,
	"connector_description" text,
	"connector_type" varchar(50) NOT NULL,
	"connector_type_id" bigint,
	"connection_config" text NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	CONSTRAINT "ask_connector_connector_code_unique" UNIQUE("connector_code")
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_connector_type" (
	"connector_type_id" bigserial PRIMARY KEY NOT NULL,
	"connector_type_code" varchar(50) NOT NULL,
	"connector_type_name" varchar(100) NOT NULL,
	"sql_dialect" varchar(50) NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	CONSTRAINT "ask_connector_type_connector_type_code_unique" UNIQUE("connector_type_code")
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_evt_q" (
	"event_queue_id" bigserial PRIMARY KEY NOT NULL,
	"event_type_id" bigint NOT NULL,
	"event_status" varchar(20) DEFAULT 'RECEIVED' NOT NULL,
	"event_payload" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processing_started_at" timestamp with time zone,
	"processed_at" timestamp with time zone,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"next_retry_at" timestamp with time zone,
	"error_message" text,
	"processing_message" text,
	"parent_event_queue_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_evt_q_arch" (
	"event_queue_id" bigserial PRIMARY KEY NOT NULL,
	"event_type_id" bigint NOT NULL,
	"event_status" varchar(20) NOT NULL,
	"event_payload" text,
	"received_at" timestamp with time zone NOT NULL,
	"processing_started_at" timestamp with time zone,
	"processed_at" timestamp with time zone,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"next_retry_at" timestamp with time zone,
	"error_message" text,
	"processing_message" text,
	"parent_event_queue_id" bigint,
	"archived_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_evt_sts" (
	"event_status_id" bigserial PRIMARY KEY NOT NULL,
	"event_status_code" varchar(20) NOT NULL,
	"event_status_name" varchar(100) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	CONSTRAINT "ask_evt_sts_event_status_code_unique" UNIQUE("event_status_code")
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_evt_typ" (
	"event_type_id" bigserial PRIMARY KEY NOT NULL,
	"event_type_code" varchar(50) NOT NULL,
	"event_type_name" varchar(255) NOT NULL,
	"event_type_description" text,
	"max_retry_count" integer DEFAULT 3 NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	CONSTRAINT "ask_evt_typ_event_type_code_unique" UNIQUE("event_type_code")
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_industry_sector" (
	"industry_sector_id" bigserial PRIMARY KEY NOT NULL,
	"sector_code" varchar(50) NOT NULL,
	"sector_name" varchar(255) NOT NULL,
	"sector_description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	CONSTRAINT "ask_industry_sector_sector_code_unique" UNIQUE("sector_code")
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_query_log" (
	"query_log_id" bigserial PRIMARY KEY NOT NULL,
	"connector_id" bigint,
	"question" text NOT NULL,
	"generated_sql" text,
	"explanation" text,
	"success" char(1) DEFAULT 'Y' NOT NULL,
	"error_message" text,
	"row_count" integer,
	"execution_time_ms" integer,
	"total_time_ms" integer,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"prompt_tokens" integer,
	"completion_tokens" integer,
	"estimated_cost" text,
	"user_id" varchar(100),
	"user_feedback" char(1),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_sched_job" (
	"scheduler_job_id" bigserial PRIMARY KEY NOT NULL,
	"scheduler_job_code" varchar(50) NOT NULL,
	"scheduler_job_name" varchar(255) NOT NULL,
	"scheduler_job_description" text,
	"scheduler_job_group_id" bigint NOT NULL,
	"interval_seconds" integer NOT NULL,
	"timeout_seconds" integer DEFAULT 300 NOT NULL,
	"is_enabled" char(1) DEFAULT 'Y' NOT NULL,
	"next_run_at" timestamp with time zone,
	"job_module_path" varchar(500),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	CONSTRAINT "ask_sched_job_scheduler_job_code_unique" UNIQUE("scheduler_job_code")
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_sched_job_grp" (
	"scheduler_job_group_id" bigserial PRIMARY KEY NOT NULL,
	"scheduler_job_group_code" varchar(50) NOT NULL,
	"scheduler_job_group_name" varchar(255) NOT NULL,
	"scheduler_job_group_description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	CONSTRAINT "ask_sched_job_grp_scheduler_job_group_code_unique" UNIQUE("scheduler_job_group_code")
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_sched_job_run" (
	"scheduler_job_run_id" bigserial PRIMARY KEY NOT NULL,
	"scheduler_job_id" bigint NOT NULL,
	"scheduler_job_status_code" varchar(20) NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"duration_ms" integer,
	"records_processed" integer,
	"output_message" text,
	"error_message" text,
	"triggered_by" varchar(100) DEFAULT 'SCHEDULER' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_sched_job_run_dtl" (
	"scheduler_job_run_detail_id" bigserial PRIMARY KEY NOT NULL,
	"scheduler_job_run_id" bigint NOT NULL,
	"sequence_number" integer NOT NULL,
	"log_level" varchar(10) NOT NULL,
	"log_message" text NOT NULL,
	"logged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_sched_job_sts" (
	"scheduler_job_status_id" bigserial PRIMARY KEY NOT NULL,
	"scheduler_job_status_code" varchar(20) NOT NULL,
	"scheduler_job_status_name" varchar(100) NOT NULL,
	"scheduler_job_status_description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	CONSTRAINT "ask_sched_job_sts_scheduler_job_status_code_unique" UNIQUE("scheduler_job_status_code")
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_sql_error_pattern" (
	"sql_error_pattern_id" bigserial PRIMARY KEY NOT NULL,
	"connector_type_id" bigint NOT NULL,
	"error_pattern" varchar(255) NOT NULL,
	"description" text NOT NULL,
	"example_bad_sql" text,
	"example_good_sql" text,
	"error_message_sample" text,
	"occurrence_count" integer DEFAULT 1 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_active" char(1) DEFAULT 'Y' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ask"."ask_token_usage_daily" (
	"token_usage_daily_id" bigserial PRIMARY KEY NOT NULL,
	"usage_date" varchar(10) NOT NULL,
	"feature" varchar(50) NOT NULL,
	"connector_id" bigint,
	"query_count" integer DEFAULT 0 NOT NULL,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"estimated_cost_cents" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" varchar(100) DEFAULT 'SYSTEM' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ask"."ask_abbreviation" ADD CONSTRAINT "ask_abbreviation_industry_sector_id_ask_industry_sector_industry_sector_id_fk" FOREIGN KEY ("industry_sector_id") REFERENCES "ask"."ask_industry_sector"("industry_sector_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_abbreviation_learned" ADD CONSTRAINT "ask_abbreviation_learned_connector_id_ask_connector_connector_id_fk" FOREIGN KEY ("connector_id") REFERENCES "ask"."ask_connector"("connector_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_column" ADD CONSTRAINT "ask_catalog_column_catalog_table_id_ask_catalog_table_catalog_table_id_fk" FOREIGN KEY ("catalog_table_id") REFERENCES "ask"."ask_catalog_table"("catalog_table_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_column_sample" ADD CONSTRAINT "ask_catalog_column_sample_catalog_column_id_ask_catalog_column_catalog_column_id_fk" FOREIGN KEY ("catalog_column_id") REFERENCES "ask"."ask_catalog_column"("catalog_column_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_constraint" ADD CONSTRAINT "ask_catalog_constraint_catalog_table_id_ask_catalog_table_catalog_table_id_fk" FOREIGN KEY ("catalog_table_id") REFERENCES "ask"."ask_catalog_table"("catalog_table_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_constraint_col" ADD CONSTRAINT "ask_catalog_constraint_col_catalog_constraint_id_ask_catalog_constraint_catalog_constraint_id_fk" FOREIGN KEY ("catalog_constraint_id") REFERENCES "ask"."ask_catalog_constraint"("catalog_constraint_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_constraint_col" ADD CONSTRAINT "ask_catalog_constraint_col_catalog_column_id_ask_catalog_column_catalog_column_id_fk" FOREIGN KEY ("catalog_column_id") REFERENCES "ask"."ask_catalog_column"("catalog_column_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_database" ADD CONSTRAINT "ask_catalog_database_connector_id_ask_connector_connector_id_fk" FOREIGN KEY ("connector_id") REFERENCES "ask"."ask_connector"("connector_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_database" ADD CONSTRAINT "ask_catalog_database_industry_sector_id_ask_industry_sector_industry_sector_id_fk" FOREIGN KEY ("industry_sector_id") REFERENCES "ask"."ask_industry_sector"("industry_sector_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_fk_ref" ADD CONSTRAINT "ask_catalog_fk_ref_catalog_constraint_id_ask_catalog_constraint_catalog_constraint_id_fk" FOREIGN KEY ("catalog_constraint_id") REFERENCES "ask"."ask_catalog_constraint"("catalog_constraint_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_fk_ref" ADD CONSTRAINT "ask_catalog_fk_ref_ref_catalog_constraint_id_ask_catalog_constraint_catalog_constraint_id_fk" FOREIGN KEY ("ref_catalog_constraint_id") REFERENCES "ask"."ask_catalog_constraint"("catalog_constraint_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_idx_col" ADD CONSTRAINT "ask_catalog_idx_col_catalog_index_id_ask_catalog_index_catalog_index_id_fk" FOREIGN KEY ("catalog_index_id") REFERENCES "ask"."ask_catalog_index"("catalog_index_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_idx_col" ADD CONSTRAINT "ask_catalog_idx_col_catalog_column_id_ask_catalog_column_catalog_column_id_fk" FOREIGN KEY ("catalog_column_id") REFERENCES "ask"."ask_catalog_column"("catalog_column_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_index" ADD CONSTRAINT "ask_catalog_index_catalog_table_id_ask_catalog_table_catalog_table_id_fk" FOREIGN KEY ("catalog_table_id") REFERENCES "ask"."ask_catalog_table"("catalog_table_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_partition" ADD CONSTRAINT "ask_catalog_partition_catalog_table_id_ask_catalog_table_catalog_table_id_fk" FOREIGN KEY ("catalog_table_id") REFERENCES "ask"."ask_catalog_table"("catalog_table_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_refresh_log" ADD CONSTRAINT "ask_catalog_refresh_log_connector_id_ask_connector_connector_id_fk" FOREIGN KEY ("connector_id") REFERENCES "ask"."ask_connector"("connector_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_schema" ADD CONSTRAINT "ask_catalog_schema_catalog_database_id_ask_catalog_database_catalog_database_id_fk" FOREIGN KEY ("catalog_database_id") REFERENCES "ask"."ask_catalog_database"("catalog_database_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_table" ADD CONSTRAINT "ask_catalog_table_catalog_schema_id_ask_catalog_schema_catalog_schema_id_fk" FOREIGN KEY ("catalog_schema_id") REFERENCES "ask"."ask_catalog_schema"("catalog_schema_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_catalog_table_tag" ADD CONSTRAINT "ask_catalog_table_tag_catalog_table_id_ask_catalog_table_catalog_table_id_fk" FOREIGN KEY ("catalog_table_id") REFERENCES "ask"."ask_catalog_table"("catalog_table_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_connector" ADD CONSTRAINT "ask_connector_connector_type_id_ask_connector_type_connector_type_id_fk" FOREIGN KEY ("connector_type_id") REFERENCES "ask"."ask_connector_type"("connector_type_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_evt_q" ADD CONSTRAINT "ask_evt_q_event_type_id_ask_evt_typ_event_type_id_fk" FOREIGN KEY ("event_type_id") REFERENCES "ask"."ask_evt_typ"("event_type_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_query_log" ADD CONSTRAINT "ask_query_log_connector_id_ask_connector_connector_id_fk" FOREIGN KEY ("connector_id") REFERENCES "ask"."ask_connector"("connector_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_sched_job" ADD CONSTRAINT "ask_sched_job_scheduler_job_group_id_ask_sched_job_grp_scheduler_job_group_id_fk" FOREIGN KEY ("scheduler_job_group_id") REFERENCES "ask"."ask_sched_job_grp"("scheduler_job_group_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_sched_job_run" ADD CONSTRAINT "ask_sched_job_run_scheduler_job_id_ask_sched_job_scheduler_job_id_fk" FOREIGN KEY ("scheduler_job_id") REFERENCES "ask"."ask_sched_job"("scheduler_job_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_sched_job_run_dtl" ADD CONSTRAINT "ask_sched_job_run_dtl_scheduler_job_run_id_ask_sched_job_run_scheduler_job_run_id_fk" FOREIGN KEY ("scheduler_job_run_id") REFERENCES "ask"."ask_sched_job_run"("scheduler_job_run_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_sql_error_pattern" ADD CONSTRAINT "ask_sql_error_pattern_connector_type_id_ask_connector_type_connector_type_id_fk" FOREIGN KEY ("connector_type_id") REFERENCES "ask"."ask_connector_type"("connector_type_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ask"."ask_token_usage_daily" ADD CONSTRAINT "ask_token_usage_daily_connector_id_ask_connector_connector_id_fk" FOREIGN KEY ("connector_id") REFERENCES "ask"."ask_connector"("connector_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "abbr_sector_idx" ON "ask"."ask_abbreviation" USING btree ("industry_sector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "abbr_sector_word_text_uniq" ON "ask"."ask_abbreviation" USING btree ("industry_sector_id","canonical_word","abbreviation_text");--> statement-breakpoint
CREATE INDEX "abbr_word_idx" ON "ask"."ask_abbreviation" USING btree ("canonical_word");--> statement-breakpoint
CREATE INDEX "abbr_learned_connector_idx" ON "ask"."ask_abbreviation_learned" USING btree ("connector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "abbr_learned_connector_word_token_uniq" ON "ask"."ask_abbreviation_learned" USING btree ("connector_id","natural_word","db_token");--> statement-breakpoint
CREATE INDEX "abbr_learned_confidence_idx" ON "ask"."ask_abbreviation_learned" USING btree ("confidence");--> statement-breakpoint
CREATE INDEX "cat_col_table_idx" ON "ask"."ask_catalog_column" USING btree ("catalog_table_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_col_table_name_uniq" ON "ask"."ask_catalog_column" USING btree ("catalog_table_id","column_name");--> statement-breakpoint
CREATE INDEX "cat_col_name_idx" ON "ask"."ask_catalog_column" USING btree ("column_name");--> statement-breakpoint
CREATE INDEX "cat_col_data_type_idx" ON "ask"."ask_catalog_column" USING btree ("data_type");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_col_sample_col_uniq" ON "ask"."ask_catalog_column_sample" USING btree ("catalog_column_id");--> statement-breakpoint
CREATE INDEX "cat_constraint_table_idx" ON "ask"."ask_catalog_constraint" USING btree ("catalog_table_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_constraint_table_name_uniq" ON "ask"."ask_catalog_constraint" USING btree ("catalog_table_id","constraint_name");--> statement-breakpoint
CREATE INDEX "cat_constraint_type_idx" ON "ask"."ask_catalog_constraint" USING btree ("constraint_type");--> statement-breakpoint
CREATE INDEX "cat_con_col_constraint_idx" ON "ask"."ask_catalog_constraint_col" USING btree ("catalog_constraint_id");--> statement-breakpoint
CREATE INDEX "cat_con_col_column_idx" ON "ask"."ask_catalog_constraint_col" USING btree ("catalog_column_id");--> statement-breakpoint
CREATE INDEX "cat_db_connector_idx" ON "ask"."ask_catalog_database" USING btree ("connector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_db_connector_name_uniq" ON "ask"."ask_catalog_database" USING btree ("connector_id","database_name");--> statement-breakpoint
CREATE INDEX "cat_db_sector_idx" ON "ask"."ask_catalog_database" USING btree ("industry_sector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_fk_ref_constraint_uniq" ON "ask"."ask_catalog_fk_ref" USING btree ("catalog_constraint_id");--> statement-breakpoint
CREATE INDEX "cat_fk_ref_parent_idx" ON "ask"."ask_catalog_fk_ref" USING btree ("ref_catalog_constraint_id");--> statement-breakpoint
CREATE INDEX "cat_idx_col_index_idx" ON "ask"."ask_catalog_idx_col" USING btree ("catalog_index_id");--> statement-breakpoint
CREATE INDEX "cat_idx_col_column_idx" ON "ask"."ask_catalog_idx_col" USING btree ("catalog_column_id");--> statement-breakpoint
CREATE INDEX "cat_idx_table_idx" ON "ask"."ask_catalog_index" USING btree ("catalog_table_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_idx_table_name_uniq" ON "ask"."ask_catalog_index" USING btree ("catalog_table_id","index_name");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_partition_table_uniq" ON "ask"."ask_catalog_partition" USING btree ("catalog_table_id");--> statement-breakpoint
CREATE INDEX "cat_refresh_connector_idx" ON "ask"."ask_catalog_refresh_log" USING btree ("connector_id");--> statement-breakpoint
CREATE INDEX "cat_refresh_started_idx" ON "ask"."ask_catalog_refresh_log" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "cat_schema_db_idx" ON "ask"."ask_catalog_schema" USING btree ("catalog_database_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_schema_db_name_uniq" ON "ask"."ask_catalog_schema" USING btree ("catalog_database_id","schema_name");--> statement-breakpoint
CREATE INDEX "cat_table_schema_idx" ON "ask"."ask_catalog_table" USING btree ("catalog_schema_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_table_schema_name_uniq" ON "ask"."ask_catalog_table" USING btree ("catalog_schema_id","table_name");--> statement-breakpoint
CREATE INDEX "cat_table_name_idx" ON "ask"."ask_catalog_table" USING btree ("table_name");--> statement-breakpoint
CREATE INDEX "cat_table_type_idx" ON "ask"."ask_catalog_table" USING btree ("table_type");--> statement-breakpoint
CREATE INDEX "cat_tag_table_idx" ON "ask"."ask_catalog_table_tag" USING btree ("catalog_table_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cat_tag_table_key_uniq" ON "ask"."ask_catalog_table_tag" USING btree ("catalog_table_id","tag_key");--> statement-breakpoint
CREATE INDEX "cat_tag_key_idx" ON "ask"."ask_catalog_table_tag" USING btree ("tag_key");--> statement-breakpoint
CREATE INDEX "evt_q_status_retry_idx" ON "ask"."ask_evt_q" USING btree ("event_status","next_retry_at");--> statement-breakpoint
CREATE INDEX "evt_q_type_idx" ON "ask"."ask_evt_q" USING btree ("event_type_id");--> statement-breakpoint
CREATE INDEX "evt_q_parent_idx" ON "ask"."ask_evt_q" USING btree ("parent_event_queue_id");--> statement-breakpoint
CREATE INDEX "evt_q_arch_type_idx" ON "ask"."ask_evt_q_arch" USING btree ("event_type_id");--> statement-breakpoint
CREATE INDEX "evt_q_arch_status_idx" ON "ask"."ask_evt_q_arch" USING btree ("event_status");--> statement-breakpoint
CREATE INDEX "evt_q_arch_archived_idx" ON "ask"."ask_evt_q_arch" USING btree ("archived_at");--> statement-breakpoint
CREATE INDEX "query_log_connector_idx" ON "ask"."ask_query_log" USING btree ("connector_id");--> statement-breakpoint
CREATE INDEX "query_log_created_idx" ON "ask"."ask_query_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "query_log_user_idx" ON "ask"."ask_query_log" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sched_job_enabled_next_idx" ON "ask"."ask_sched_job" USING btree ("is_enabled","next_run_at");--> statement-breakpoint
CREATE INDEX "sched_job_run_job_idx" ON "ask"."ask_sched_job_run" USING btree ("scheduler_job_id");--> statement-breakpoint
CREATE INDEX "sched_job_run_started_idx" ON "ask"."ask_sched_job_run" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "sched_job_run_dtl_run_idx" ON "ask"."ask_sched_job_run_dtl" USING btree ("scheduler_job_run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sql_err_pattern_type_pattern_uniq" ON "ask"."ask_sql_error_pattern" USING btree ("connector_type_id","error_pattern");--> statement-breakpoint
CREATE INDEX "sql_err_pattern_type_idx" ON "ask"."ask_sql_error_pattern" USING btree ("connector_type_id");--> statement-breakpoint
CREATE UNIQUE INDEX "token_usage_daily_uniq_idx" ON "ask"."ask_token_usage_daily" USING btree ("usage_date","feature","connector_id");