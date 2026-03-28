/**
 * AskSQL Database Schema (30 Tables)
 *
 * Not a BI tool, not a SQL editor, not a data catalog, not a chatbot.
 * It's Google. For your database.
 *
 * Schema: "ask" in PostgreSQL
 *
 * Sections:
 *   1. Industry Sector & Abbreviations (2 tables)
 *   2. Connector Type & Registry (3 tables)
 *   3. Event Queue (4 tables)
 *   4. Job Scheduler (5 tables)
 *   5. Query Audit Log (1 table)
 *   6. Data Catalog (13 tables)
 *   7. Token Usage (1 table)
 *   8. SQL Error Learning (1 table)
 */

import {
  pgSchema,
  bigserial,
  bigint,
  varchar,
  text,
  integer,
  char,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const ask = pgSchema("ask");

// ---------------------------------------------------------------------------
// Audit columns (every table gets these)
// ---------------------------------------------------------------------------

const auditColumns = {
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  created_by: varchar("created_by", { length: 100 }).default("SYSTEM").notNull(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  updated_by: varchar("updated_by", { length: 100 }).default("SYSTEM").notNull(),
};

// ===========================================================================
// SECTION 1: INDUSTRY SECTOR & ABBREVIATIONS
// ===========================================================================

/** Industry sectors — pre-seeded reference table */
export const industrySector = ask.table("ask_industry_sector", {
  industry_sector_id: bigserial("industry_sector_id", { mode: "bigint" }).primaryKey(),
  sector_code: varchar("sector_code", { length: 50 }).notNull().unique(),
  sector_name: varchar("sector_name", { length: 255 }).notNull(),
  sector_description: text("sector_description"),
  sort_order: integer("sort_order").default(0).notNull(),
  is_active: char("is_active", { length: 1 }).default("Y").notNull(),
  ...auditColumns,
});

/** Pre-built abbreviation mappings per sector — the strategic asset */
export const abbreviation = ask.table(
  "ask_abbreviation",
  {
    abbreviation_id: bigserial("abbreviation_id", { mode: "bigint" }).primaryKey(),
    industry_sector_id: bigint("industry_sector_id", { mode: "bigint" })
      .notNull()
      .references(() => industrySector.industry_sector_id),
    canonical_word: varchar("canonical_word", { length: 100 }).notNull(),
    abbreviation_text: varchar("abbreviation_text", { length: 50 }).notNull(),
    is_active: char("is_active", { length: 1 }).default("Y").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("abbr_sector_idx").on(table.industry_sector_id),
    uniqueIndex("abbr_sector_word_text_uniq").on(table.industry_sector_id, table.canonical_word, table.abbreviation_text),
    index("abbr_word_idx").on(table.canonical_word),
    index("abbr_sector_active_idx").on(table.industry_sector_id, table.is_active),
  ]
);

// ===========================================================================
// SECTION 2: CONNECTOR TYPE & REGISTRY
// ===========================================================================

/** Connector type reference table */
export const connectorType = ask.table("ask_connector_type", {
  connector_type_id: bigserial("connector_type_id", { mode: "bigint" }).primaryKey(),
  connector_type_code: varchar("connector_type_code", { length: 50 }).notNull().unique(),
  connector_type_name: varchar("connector_type_name", { length: 100 }).notNull(),
  sql_dialect: varchar("sql_dialect", { length: 50 }).notNull(),
  is_active: char("is_active", { length: 1 }).default("Y").notNull(),
  ...auditColumns,
});

/** Registered data store connectors */
export const connector = ask.table("ask_connector", {
  connector_id: bigserial("connector_id", { mode: "bigint" }).primaryKey(),
  connector_code: varchar("connector_code", { length: 50 }).notNull().unique(),
  connector_name: varchar("connector_name", { length: 255 }).notNull(),
  connector_description: text("connector_description"),
  connector_type: varchar("connector_type", { length: 50 }).notNull(),
  connector_type_id: bigint("connector_type_id", { mode: "bigint" })
    .references(() => connectorType.connector_type_id),
  connection_config: text("connection_config").notNull(),
  display_order: integer("display_order").default(0).notNull(),
  is_active: char("is_active", { length: 1 }).default("Y").notNull(),
  ...auditColumns,
});

/** Bayesian-learned abbreviation mappings from user queries */
export const abbreviationLearned = ask.table(
  "ask_abbreviation_learned",
  {
    abbreviation_learned_id: bigserial("abbreviation_learned_id", { mode: "bigint" }).primaryKey(),
    connector_id: bigint("connector_id", { mode: "bigint" })
      .notNull()
      .references(() => connector.connector_id),
    natural_word: varchar("natural_word", { length: 100 }).notNull(),
    db_token: varchar("db_token", { length: 100 }).notNull(),
    alpha: integer("alpha").default(1).notNull(),
    beta: integer("beta").default(1).notNull(),
    confidence: varchar("confidence", { length: 10 }),
    evidence_count: integer("evidence_count").default(0).notNull(),
    source: varchar("source", { length: 20 }).default("implicit").notNull(),
    first_seen_at: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
    last_updated_at: timestamp("last_updated_at", { withTimezone: true }).defaultNow().notNull(),
    is_active: char("is_active", { length: 1 }).default("Y").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("abbr_learned_connector_idx").on(table.connector_id),
    uniqueIndex("abbr_learned_connector_word_token_uniq").on(table.connector_id, table.natural_word, table.db_token),
    index("abbr_learned_confidence_idx").on(table.confidence),
  ]
);

// ===========================================================================
// SECTION 3: EVENT QUEUE
// ===========================================================================

/** Event type registry */
export const eventType = ask.table("ask_evt_typ", {
  event_type_id: bigserial("event_type_id", { mode: "bigint" }).primaryKey(),
  event_type_code: varchar("event_type_code", { length: 50 }).notNull().unique(),
  event_type_name: varchar("event_type_name", { length: 255 }).notNull(),
  event_type_description: text("event_type_description"),
  max_retry_count: integer("max_retry_count").default(3).notNull(),
  is_active: char("is_active", { length: 1 }).default("Y").notNull(),
  ...auditColumns,
});

/** Event status reference */
export const eventStatus = ask.table("ask_evt_sts", {
  event_status_id: bigserial("event_status_id", { mode: "bigint" }).primaryKey(),
  event_status_code: varchar("event_status_code", { length: 20 }).notNull().unique(),
  event_status_name: varchar("event_status_name", { length: 100 }).notNull(),
  sort_order: integer("sort_order").default(0).notNull(),
  is_active: char("is_active", { length: 1 }).default("Y").notNull(),
  ...auditColumns,
});

/** Main event queue */
export const eventQueue = ask.table(
  "ask_evt_q",
  {
    event_queue_id: bigserial("event_queue_id", { mode: "bigint" }).primaryKey(),
    event_type_id: bigint("event_type_id", { mode: "bigint" })
      .notNull()
      .references(() => eventType.event_type_id),
    event_status: varchar("event_status", { length: 20 }).default("RECEIVED").notNull(),
    event_payload: text("event_payload"),
    received_at: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
    processing_started_at: timestamp("processing_started_at", { withTimezone: true }),
    processed_at: timestamp("processed_at", { withTimezone: true }),
    retry_count: integer("retry_count").default(0).notNull(),
    next_retry_at: timestamp("next_retry_at", { withTimezone: true }),
    error_message: text("error_message"),
    processing_message: text("processing_message"),
    parent_event_queue_id: bigint("parent_event_queue_id", { mode: "bigint" }),
    ...auditColumns,
  },
  (table) => [
    index("evt_q_status_retry_idx").on(table.event_status, table.next_retry_at),
    index("evt_q_type_idx").on(table.event_type_id),
    index("evt_q_parent_idx").on(table.parent_event_queue_id),
  ]
);

/** Event queue archive */
export const eventQueueArchive = ask.table(
  "ask_evt_q_arch",
  {
    event_queue_id: bigserial("event_queue_id", { mode: "bigint" }).primaryKey(),
    event_type_id: bigint("event_type_id", { mode: "bigint" }).notNull(),
    event_status: varchar("event_status", { length: 20 }).notNull(),
    event_payload: text("event_payload"),
    received_at: timestamp("received_at", { withTimezone: true }).notNull(),
    processing_started_at: timestamp("processing_started_at", { withTimezone: true }),
    processed_at: timestamp("processed_at", { withTimezone: true }),
    retry_count: integer("retry_count").default(0).notNull(),
    next_retry_at: timestamp("next_retry_at", { withTimezone: true }),
    error_message: text("error_message"),
    processing_message: text("processing_message"),
    parent_event_queue_id: bigint("parent_event_queue_id", { mode: "bigint" }),
    archived_at: timestamp("archived_at", { withTimezone: true }).defaultNow().notNull(),
    ...auditColumns,
  },
  (table) => [
    index("evt_q_arch_type_idx").on(table.event_type_id),
    index("evt_q_arch_status_idx").on(table.event_status),
    index("evt_q_arch_archived_idx").on(table.archived_at),
  ]
);

// ===========================================================================
// SECTION 4: JOB SCHEDULER
// ===========================================================================

/** Job groups */
export const schedulerJobGroup = ask.table("ask_sched_job_grp", {
  scheduler_job_group_id: bigserial("scheduler_job_group_id", { mode: "bigint" }).primaryKey(),
  scheduler_job_group_code: varchar("scheduler_job_group_code", { length: 50 }).notNull().unique(),
  scheduler_job_group_name: varchar("scheduler_job_group_name", { length: 255 }).notNull(),
  scheduler_job_group_description: text("scheduler_job_group_description"),
  sort_order: integer("sort_order").default(0).notNull(),
  is_active: char("is_active", { length: 1 }).default("Y").notNull(),
  ...auditColumns,
});

/** Job status reference */
export const schedulerJobStatus = ask.table("ask_sched_job_sts", {
  scheduler_job_status_id: bigserial("scheduler_job_status_id", { mode: "bigint" }).primaryKey(),
  scheduler_job_status_code: varchar("scheduler_job_status_code", { length: 20 }).notNull().unique(),
  scheduler_job_status_name: varchar("scheduler_job_status_name", { length: 100 }).notNull(),
  scheduler_job_status_description: text("scheduler_job_status_description"),
  sort_order: integer("sort_order").default(0).notNull(),
  is_active: char("is_active", { length: 1 }).default("Y").notNull(),
  ...auditColumns,
});

/** Job configuration */
export const schedulerJob = ask.table(
  "ask_sched_job",
  {
    scheduler_job_id: bigserial("scheduler_job_id", { mode: "bigint" }).primaryKey(),
    scheduler_job_code: varchar("scheduler_job_code", { length: 50 }).notNull().unique(),
    scheduler_job_name: varchar("scheduler_job_name", { length: 255 }).notNull(),
    scheduler_job_description: text("scheduler_job_description"),
    scheduler_job_group_id: bigint("scheduler_job_group_id", { mode: "bigint" })
      .notNull()
      .references(() => schedulerJobGroup.scheduler_job_group_id),
    interval_seconds: integer("interval_seconds").notNull(),
    timeout_seconds: integer("timeout_seconds").default(300).notNull(),
    is_enabled: char("is_enabled", { length: 1 }).default("Y").notNull(),
    next_run_at: timestamp("next_run_at", { withTimezone: true }),
    job_module_path: varchar("job_module_path", { length: 500 }),
    sort_order: integer("sort_order").default(0).notNull(),
    ...auditColumns,
  },
  (table) => [
    index("sched_job_enabled_next_idx").on(table.is_enabled, table.next_run_at),
  ]
);

/** Job execution history */
export const schedulerJobRun = ask.table(
  "ask_sched_job_run",
  {
    scheduler_job_run_id: bigserial("scheduler_job_run_id", { mode: "bigint" }).primaryKey(),
    scheduler_job_id: bigint("scheduler_job_id", { mode: "bigint" })
      .notNull()
      .references(() => schedulerJob.scheduler_job_id),
    scheduler_job_status_code: varchar("scheduler_job_status_code", { length: 20 }).notNull(),
    started_at: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    completed_at: timestamp("completed_at", { withTimezone: true }),
    duration_ms: integer("duration_ms"),
    records_processed: integer("records_processed"),
    output_message: text("output_message"),
    error_message: text("error_message"),
    triggered_by: varchar("triggered_by", { length: 100 }).default("SCHEDULER").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("sched_job_run_job_idx").on(table.scheduler_job_id),
    index("sched_job_run_started_idx").on(table.started_at),
  ]
);

/** Job run detail — structured log lines */
export const schedulerJobRunDetail = ask.table(
  "ask_sched_job_run_dtl",
  {
    scheduler_job_run_detail_id: bigserial("scheduler_job_run_detail_id", { mode: "bigint" }).primaryKey(),
    scheduler_job_run_id: bigint("scheduler_job_run_id", { mode: "bigint" })
      .notNull()
      .references(() => schedulerJobRun.scheduler_job_run_id),
    sequence_number: integer("sequence_number").notNull(),
    log_level: varchar("log_level", { length: 10 }).notNull(),
    log_message: text("log_message").notNull(),
    logged_at: timestamp("logged_at", { withTimezone: true }).defaultNow().notNull(),
    ...auditColumns,
  },
  (table) => [
    index("sched_job_run_dtl_run_idx").on(table.scheduler_job_run_id),
  ]
);

// ===========================================================================
// SECTION 5: QUERY AUDIT LOG
// ===========================================================================

/** Every NL question asked through AskSQL */
export const queryLog = ask.table(
  "ask_query_log",
  {
    query_log_id: bigserial("query_log_id", { mode: "bigint" }).primaryKey(),
    connector_id: bigint("connector_id", { mode: "bigint" })
      .references(() => connector.connector_id),
    question: text("question").notNull(),
    generated_sql: text("generated_sql"),
    explanation: text("explanation"),
    success: char("success", { length: 1 }).default("Y").notNull(),
    error_message: text("error_message"),
    row_count: integer("row_count"),
    execution_time_ms: integer("execution_time_ms"),
    total_time_ms: integer("total_time_ms"),
    retry_count: integer("retry_count").default(0).notNull(),
    prompt_tokens: integer("prompt_tokens"),
    completion_tokens: integer("completion_tokens"),
    estimated_cost: text("estimated_cost"),
    user_id: varchar("user_id", { length: 100 }),
    user_feedback: char("user_feedback", { length: 1 }),
    ...auditColumns,
  },
  (table) => [
    index("query_log_connector_idx").on(table.connector_id),
    index("query_log_created_idx").on(table.created_at),
    index("query_log_user_idx").on(table.user_id),
  ]
);

// ===========================================================================
// SECTION 6: DATA CATALOG
//
// Universal hierarchy: Connector → Database → Schema → Table → Column
// Unified constraint model (industry standard: Oracle, SQL Server, PostgreSQL)
// ===========================================================================

// ---------------------------------------------------------------------------
// 6.1 Catalog Database
// ---------------------------------------------------------------------------

/** Top-level catalog entity per connector with industry sector */
export const catalogDatabase = ask.table(
  "ask_catalog_database",
  {
    catalog_database_id: bigserial("catalog_database_id", { mode: "bigint" }).primaryKey(),
    connector_id: bigint("connector_id", { mode: "bigint" })
      .notNull()
      .references(() => connector.connector_id),
    database_name: varchar("database_name", { length: 255 }).notNull(),
    server_version: varchar("server_version", { length: 500 }),
    database_type: varchar("database_type", { length: 50 }).notNull(),
    industry_sector_id: bigint("industry_sector_id", { mode: "bigint" })
      .references(() => industrySector.industry_sector_id),
    is_active: char("is_active", { length: 1 }).default("Y").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_db_connector_idx").on(table.connector_id),
    uniqueIndex("cat_db_connector_name_uniq").on(table.connector_id, table.database_name),
    index("cat_db_sector_idx").on(table.industry_sector_id),
    index("cat_db_connector_active_idx").on(table.connector_id, table.is_active),
  ]
);

// ---------------------------------------------------------------------------
// 6.2 Catalog Schema
// ---------------------------------------------------------------------------

export const catalogSchema = ask.table(
  "ask_catalog_schema",
  {
    catalog_schema_id: bigserial("catalog_schema_id", { mode: "bigint" }).primaryKey(),
    catalog_database_id: bigint("catalog_database_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogDatabase.catalog_database_id),
    schema_name: varchar("schema_name", { length: 255 }).notNull(),
    is_active: char("is_active", { length: 1 }).default("Y").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_schema_db_idx").on(table.catalog_database_id),
    uniqueIndex("cat_schema_db_name_uniq").on(table.catalog_database_id, table.schema_name),
    index("cat_schema_db_active_idx").on(table.catalog_database_id, table.is_active),
  ]
);

// ---------------------------------------------------------------------------
// 6.3 Catalog Table
// ---------------------------------------------------------------------------

export const catalogTable = ask.table(
  "ask_catalog_table",
  {
    catalog_table_id: bigserial("catalog_table_id", { mode: "bigint" }).primaryKey(),
    catalog_schema_id: bigint("catalog_schema_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogSchema.catalog_schema_id),
    table_name: varchar("table_name", { length: 255 }).notNull(),
    table_type: varchar("table_type", { length: 20 }).notNull(),
    detailed_table_type: varchar("detailed_table_type", { length: 50 }),
    estimated_row_count: bigint("estimated_row_count", { mode: "bigint" }),
    size_bytes: bigint("size_bytes", { mode: "bigint" }),
    table_comment: text("table_comment"),
    ddl: text("ddl"),
    is_sharded: char("is_sharded", { length: 1 }).default("N").notNull(),
    sharded_base_name: varchar("sharded_base_name", { length: 255 }),
    snapshot_base_table: varchar("snapshot_base_table", { length: 255 }),
    is_active: char("is_active", { length: 1 }).default("Y").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_table_schema_idx").on(table.catalog_schema_id),
    uniqueIndex("cat_table_schema_name_uniq").on(table.catalog_schema_id, table.table_name),
    index("cat_table_name_idx").on(table.table_name),
    index("cat_table_type_idx").on(table.table_type),
    index("cat_table_schema_active_idx").on(table.catalog_schema_id, table.is_active),
  ]
);

// ---------------------------------------------------------------------------
// 6.4 Catalog Column
// ---------------------------------------------------------------------------

export const catalogColumn = ask.table(
  "ask_catalog_column",
  {
    catalog_column_id: bigserial("catalog_column_id", { mode: "bigint" }).primaryKey(),
    catalog_table_id: bigint("catalog_table_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogTable.catalog_table_id),
    column_name: varchar("column_name", { length: 255 }).notNull(),
    ordinal_position: integer("ordinal_position").notNull(),
    data_type: varchar("data_type", { length: 100 }).notNull(),
    full_data_type: varchar("full_data_type", { length: 255 }).notNull(),
    is_nullable: char("is_nullable", { length: 1 }).default("Y").notNull(),
    column_default: text("column_default"),
    character_max_length: integer("character_max_length"),
    numeric_precision: integer("numeric_precision"),
    numeric_scale: integer("numeric_scale"),
    column_comment: text("column_comment"),
    is_pk: char("is_pk", { length: 1 }).default("N").notNull(),
    is_auto_increment: char("is_auto_increment", { length: 1 }).default("N").notNull(),
    field_path: varchar("field_path", { length: 500 }),
    is_partition_col: char("is_partition_col", { length: 1 }).default("N").notNull(),
    clustering_position: integer("clustering_position"),
    is_active: char("is_active", { length: 1 }).default("Y").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_col_table_idx").on(table.catalog_table_id),
    uniqueIndex("cat_col_table_name_uniq").on(table.catalog_table_id, table.column_name),
    index("cat_col_name_idx").on(table.column_name),
    index("cat_col_data_type_idx").on(table.data_type),
    index("cat_col_table_active_idx").on(table.catalog_table_id, table.is_active),
  ]
);

// ---------------------------------------------------------------------------
// 6.5 Catalog Column Sample (enum-like values — #1 accuracy booster)
// ---------------------------------------------------------------------------

/** Sample values for low-cardinality columns (≤20 distinct values) */
export const catalogColumnSample = ask.table(
  "ask_catalog_column_sample",
  {
    catalog_column_sample_id: bigserial("catalog_column_sample_id", { mode: "bigint" }).primaryKey(),
    catalog_column_id: bigint("catalog_column_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogColumn.catalog_column_id),
    distinct_count: integer("distinct_count"),
    null_fraction: varchar("null_fraction", { length: 10 }),
    sample_values: text("sample_values"),
    min_value: text("min_value"),
    max_value: text("max_value"),
    avg_length: integer("avg_length"),
    collected_at: timestamp("collected_at", { withTimezone: true }).defaultNow().notNull(),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex("cat_col_sample_col_uniq").on(table.catalog_column_id),
  ]
);

// ---------------------------------------------------------------------------
// 6.6 Catalog Constraint (unified: PK, FK, UK, CHECK — industry standard)
// ---------------------------------------------------------------------------

/** Unified constraint table — matches Oracle ALL_CONSTRAINTS, PG pg_constraint */
export const catalogConstraint = ask.table(
  "ask_catalog_constraint",
  {
    catalog_constraint_id: bigserial("catalog_constraint_id", { mode: "bigint" }).primaryKey(),
    catalog_table_id: bigint("catalog_table_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogTable.catalog_table_id),
    constraint_name: varchar("constraint_name", { length: 255 }).notNull(),
    constraint_type: varchar("constraint_type", { length: 10 }).notNull(),
    is_deferrable: char("is_deferrable", { length: 1 }).default("N").notNull(),
    is_deferred: char("is_deferred", { length: 1 }).default("N").notNull(),
    is_active: char("is_active", { length: 1 }).default("Y").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_constraint_table_idx").on(table.catalog_table_id),
    uniqueIndex("cat_constraint_table_name_uniq").on(table.catalog_table_id, table.constraint_name),
    index("cat_constraint_type_idx").on(table.constraint_type),
  ]
);

/** Constraint columns — linked by catalog_column_id (not column name) */
export const catalogConstraintColumn = ask.table(
  "ask_catalog_constraint_col",
  {
    catalog_constraint_col_id: bigserial("catalog_constraint_col_id", { mode: "bigint" }).primaryKey(),
    catalog_constraint_id: bigint("catalog_constraint_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogConstraint.catalog_constraint_id),
    catalog_column_id: bigint("catalog_column_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogColumn.catalog_column_id),
    ordinal_position: integer("ordinal_position").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_con_col_constraint_idx").on(table.catalog_constraint_id),
    index("cat_con_col_column_idx").on(table.catalog_column_id),
  ]
);

/** FK-specific: links child FK constraint → parent PK/UK constraint */
export const catalogFkRef = ask.table(
  "ask_catalog_fk_ref",
  {
    catalog_fk_ref_id: bigserial("catalog_fk_ref_id", { mode: "bigint" }).primaryKey(),
    catalog_constraint_id: bigint("catalog_constraint_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogConstraint.catalog_constraint_id),
    ref_catalog_constraint_id: bigint("ref_catalog_constraint_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogConstraint.catalog_constraint_id),
    on_delete: varchar("on_delete", { length: 20 }).default("NO ACTION").notNull(),
    on_update: varchar("on_update", { length: 20 }).default("NO ACTION").notNull(),
    match_type: varchar("match_type", { length: 10 }).default("SIMPLE").notNull(),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex("cat_fk_ref_constraint_uniq").on(table.catalog_constraint_id),
    index("cat_fk_ref_parent_idx").on(table.ref_catalog_constraint_id),
  ]
);

// ---------------------------------------------------------------------------
// 6.7 Catalog Index
// ---------------------------------------------------------------------------

export const catalogIndex = ask.table(
  "ask_catalog_index",
  {
    catalog_index_id: bigserial("catalog_index_id", { mode: "bigint" }).primaryKey(),
    catalog_table_id: bigint("catalog_table_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogTable.catalog_table_id),
    index_name: varchar("index_name", { length: 255 }).notNull(),
    is_unique: char("is_unique", { length: 1 }).default("N").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_idx_table_idx").on(table.catalog_table_id),
    uniqueIndex("cat_idx_table_name_uniq").on(table.catalog_table_id, table.index_name),
  ]
);

/** Index columns — linked by catalog_column_id (not column name) */
export const catalogIdxColumn = ask.table(
  "ask_catalog_idx_col",
  {
    catalog_idx_col_id: bigserial("catalog_idx_col_id", { mode: "bigint" }).primaryKey(),
    catalog_index_id: bigint("catalog_index_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogIndex.catalog_index_id),
    catalog_column_id: bigint("catalog_column_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogColumn.catalog_column_id),
    ordinal_position: integer("ordinal_position").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_idx_col_index_idx").on(table.catalog_index_id),
    index("cat_idx_col_column_idx").on(table.catalog_column_id),
  ]
);

// ---------------------------------------------------------------------------
// 6.8 Catalog Table Tags
// ---------------------------------------------------------------------------

export const catalogTableTag = ask.table(
  "ask_catalog_table_tag",
  {
    catalog_table_tag_id: bigserial("catalog_table_tag_id", { mode: "bigint" }).primaryKey(),
    catalog_table_id: bigint("catalog_table_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogTable.catalog_table_id),
    tag_key: varchar("tag_key", { length: 255 }).notNull(),
    tag_value: varchar("tag_value", { length: 1000 }).notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_tag_table_idx").on(table.catalog_table_id),
    uniqueIndex("cat_tag_table_key_uniq").on(table.catalog_table_id, table.tag_key),
    index("cat_tag_key_idx").on(table.tag_key),
  ]
);

// ---------------------------------------------------------------------------
// 6.9 Catalog Partition
// ---------------------------------------------------------------------------

export const catalogPartition = ask.table(
  "ask_catalog_partition",
  {
    catalog_partition_id: bigserial("catalog_partition_id", { mode: "bigint" }).primaryKey(),
    catalog_table_id: bigint("catalog_table_id", { mode: "bigint" })
      .notNull()
      .references(() => catalogTable.catalog_table_id),
    partition_field: varchar("partition_field", { length: 255 }).notNull(),
    partition_type: varchar("partition_type", { length: 50 }).notNull(),
    num_partitions: integer("num_partitions"),
    expiration_ms: bigint("expiration_ms", { mode: "bigint" }),
    require_partition_filter: char("require_partition_filter", { length: 1 }).default("N").notNull(),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex("cat_partition_table_uniq").on(table.catalog_table_id),
  ]
);

// ---------------------------------------------------------------------------
// 6.10 Catalog Refresh Log
// ---------------------------------------------------------------------------

export const catalogRefreshLog = ask.table(
  "ask_catalog_refresh_log",
  {
    catalog_refresh_log_id: bigserial("catalog_refresh_log_id", { mode: "bigint" }).primaryKey(),
    connector_id: bigint("connector_id", { mode: "bigint" })
      .notNull()
      .references(() => connector.connector_id),
    refresh_status: varchar("refresh_status", { length: 20 }).notNull(),
    started_at: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    completed_at: timestamp("completed_at", { withTimezone: true }),
    duration_ms: integer("duration_ms"),
    schemas_found: integer("schemas_found"),
    tables_found: integer("tables_found"),
    views_found: integer("views_found"),
    columns_found: integer("columns_found"),
    fks_found: integer("fks_found"),
    indexes_found: integer("indexes_found"),
    tables_added: integer("tables_added"),
    tables_removed: integer("tables_removed"),
    columns_added: integer("columns_added"),
    columns_removed: integer("columns_removed"),
    columns_modified: integer("columns_modified"),
    error_message: text("error_message"),
    triggered_by: varchar("triggered_by", { length: 100 }).default("SCHEDULER").notNull(),
    ...auditColumns,
  },
  (table) => [
    index("cat_refresh_connector_idx").on(table.connector_id),
    index("cat_refresh_started_idx").on(table.started_at),
  ]
);

// ===========================================================================
// SECTION 7: TOKEN USAGE TRACKING
// ===========================================================================

export const tokenUsageDaily = ask.table(
  "ask_token_usage_daily",
  {
    token_usage_daily_id: bigserial("token_usage_daily_id", { mode: "bigint" }).primaryKey(),
    usage_date: varchar("usage_date", { length: 10 }).notNull(),
    feature: varchar("feature", { length: 50 }).notNull(),
    connector_id: bigint("connector_id", { mode: "bigint" })
      .references(() => connector.connector_id),
    query_count: integer("query_count").default(0).notNull(),
    prompt_tokens: integer("prompt_tokens").default(0).notNull(),
    completion_tokens: integer("completion_tokens").default(0).notNull(),
    estimated_cost_cents: integer("estimated_cost_cents").default(0).notNull(),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex("token_usage_daily_uniq_idx").on(table.usage_date, table.feature, table.connector_id),
  ]
);

// ===========================================================================
// SECTION 8: SQL ERROR LEARNING
// ===========================================================================

/** Learned SQL error patterns per connector type — cross-query AI memory */
export const sqlErrorPattern = ask.table(
  "ask_sql_error_pattern",
  {
    sql_error_pattern_id: bigserial("sql_error_pattern_id", { mode: "bigint" }).primaryKey(),
    connector_type_id: bigint("connector_type_id", { mode: "bigint" })
      .notNull()
      .references(() => connectorType.connector_type_id),
    error_pattern: varchar("error_pattern", { length: 255 }).notNull(),
    description: text("description").notNull(),
    example_bad_sql: text("example_bad_sql"),
    example_good_sql: text("example_good_sql"),
    error_message_sample: text("error_message_sample"),
    occurrence_count: integer("occurrence_count").default(1).notNull(),
    first_seen_at: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
    last_seen_at: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    is_active: char("is_active", { length: 1 }).default("Y").notNull(),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex("sql_err_pattern_type_pattern_uniq").on(table.connector_type_id, table.error_pattern),
    index("sql_err_pattern_type_idx").on(table.connector_type_id),
  ]
);

