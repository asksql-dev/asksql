/**
 * CatalogManager — Layer 1 Orchestrator
 *
 * The heart of the 2-layer architecture.
 * Coordinates: discover → persist → sample → log → build context.
 * Does NOT know anything about specific database types.
 */

import { eq, and, desc } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schemaModule from "../db/schema.js";
import type {
  AskSQLConnector,
  DiscoveryOptions,
} from "../connector/interface.js";
import type {
  CatalogRefreshSummary,
  LLMContext,
  SampleCollectionRequest,
  DiscoveredColumnSample,
} from "../connector/discovery-types.js";
import { persistCatalog } from "./catalog-persister.js";
import { buildLLMContext } from "./context-builder.js";

type DB = PostgresJsDatabase<typeof schemaModule>;

export class CatalogManager {
  private db: DB;
  private schema: typeof schemaModule;
  private sampleThreshold: number;

  constructor(
    db: DB,
    schema: typeof schemaModule,
    options?: { sampleThreshold?: number },
  ) {
    this.db = db;
    this.schema = schema;
    this.sampleThreshold = options?.sampleThreshold
      ?? Number(process.env.COLUMN_SAMPLE_DISTINCT_MAX ?? 10);
  }

  /**
   * Catalog refresh: discover → persist → log. (Sampling is a separate scheduled job.)
   */
  async refreshCatalog(
    connectorId: bigint,
    connector: AskSQLConnector,
    options?: { triggeredBy?: string; discoveryOptions?: DiscoveryOptions },
  ): Promise<CatalogRefreshSummary> {
    const triggeredBy = options?.triggeredBy ?? "MANUAL";

    // 1. Create refresh log entry (RUNNING)
    const [logRow] = await this.db
      .insert(this.schema.catalogRefreshLog)
      .values({
        connector_id: connectorId,
        refresh_status: "RUNNING",
        triggered_by: triggeredBy,
      })
      .returning({ id: this.schema.catalogRefreshLog.catalog_refresh_log_id });

    try {
      // 2. Discover metadata from connector (Layer 2)
      const discovered = await connector.discover(options?.discoveryOptions);

      // 3. Persist to ask_catalog_* tables (Layer 1)
      const { summary } = await persistCatalog(
        this.db,
        this.schema,
        connectorId,
        discovered,
      );

      // 4. Update refresh log (COMPLETED)
      await this.db
        .update(this.schema.catalogRefreshLog)
        .set({
          refresh_status: "COMPLETED",
          completed_at: new Date(),
          duration_ms: summary.durationMs,
          schemas_found: summary.schemasFound,
          tables_found: summary.tablesFound,
          views_found: summary.viewsFound,
          columns_found: summary.columnsFound,
          fks_found: summary.fksFound,
          indexes_found: summary.indexesFound,
          tables_added: summary.tablesAdded,
          tables_removed: summary.tablesRemoved,
          columns_added: summary.columnsAdded,
          columns_removed: summary.columnsRemoved,
          columns_modified: summary.columnsModified,
          updated_at: new Date(),
        })
        .where(eq(this.schema.catalogRefreshLog.catalog_refresh_log_id, logRow.id));

      return summary;
    } catch (err: unknown) {
      // Update refresh log (FAILED)
      await this.db
        .update(this.schema.catalogRefreshLog)
        .set({
          refresh_status: "FAILED",
          completed_at: new Date(),
          error_message: (err instanceof Error ? err.message : String(err)),
          updated_at: new Date(),
        })
        .where(eq(this.schema.catalogRefreshLog.catalog_refresh_log_id, logRow.id));

      throw err;
    }
  }

  /**
   * Build the 6-layer LLM context from persisted catalog data.
   */
  async buildContext(connectorId: bigint, connectorType?: string): Promise<LLMContext> {
    return buildLLMContext(this.db, this.schema, connectorId, connectorType);
  }

  /**
   * Get the last refresh status for a connector.
   */
  async getRefreshStatus(connectorId: bigint) {
    const [row] = await this.db
      .select()
      .from(this.schema.catalogRefreshLog)
      .where(eq(this.schema.catalogRefreshLog.connector_id, connectorId))
      .orderBy(desc(this.schema.catalogRefreshLog.started_at))
      .limit(1);
    return row ?? null;
  }

  // ── Private helpers ──────────────────────────────────────────

  /**
   * Identify columns that are candidates for sample collection.
   * Used by the COLLECT_SAMPLES scheduler job.
   */
  async identifySampleCandidates(
    connectorId: bigint,
  ): Promise<SampleCollectionRequest[]> {
    // One query: database → schema → table → column (all JOINed)
    const rows = await this.db
      .select({
        schemaName: this.schema.catalogSchema.schema_name,
        tableName: this.schema.catalogTable.table_name,
        columnName: this.schema.catalogColumn.column_name,
        dataType: this.schema.catalogColumn.data_type,
      })
      .from(this.schema.catalogColumn)
      .innerJoin(
        this.schema.catalogTable,
        eq(this.schema.catalogColumn.catalog_table_id, this.schema.catalogTable.catalog_table_id),
      )
      .innerJoin(
        this.schema.catalogSchema,
        eq(this.schema.catalogTable.catalog_schema_id, this.schema.catalogSchema.catalog_schema_id),
      )
      .innerJoin(
        this.schema.catalogDatabase,
        eq(this.schema.catalogSchema.catalog_database_id, this.schema.catalogDatabase.catalog_database_id),
      )
      .where(
        and(
          eq(this.schema.catalogDatabase.connector_id, connectorId),
          eq(this.schema.catalogDatabase.is_active, "Y"),
          eq(this.schema.catalogSchema.is_active, "Y"),
          eq(this.schema.catalogTable.is_active, "Y"),
          eq(this.schema.catalogColumn.is_active, "Y"),
          eq(this.schema.catalogColumn.is_pk, "N"),
          eq(this.schema.catalogColumn.is_auto_increment, "N"),
        ),
      );

    // Group by schema.table, filter to string types, max 10 cols per table
    const tableMap = new Map<string, { schemaName: string; tableName: string; columns: string[] }>();

    for (const row of rows) {
      const dt = row.dataType.toLowerCase();
      if (!dt.includes("char") && !dt.includes("varchar") && !dt.includes("text") && !dt.includes("string") && dt !== "bpchar") continue;

      const key = `${row.schemaName}.${row.tableName}`;
      if (!tableMap.has(key)) {
        tableMap.set(key, { schemaName: row.schemaName, tableName: row.tableName, columns: [] });
      }
      const entry = tableMap.get(key)!;
      if (entry.columns.length < 10) {
        entry.columns.push(row.columnName);
      }
    }

    return Array.from(tableMap.values()).map((t) => ({
      schemaName: t.schemaName,
      tableName: t.tableName,
      columns: t.columns,
      maxDistinctValues: this.sampleThreshold,
    }));
  }

  /**
   * Persist collected column samples to ask_catalog_column_sample.
   */
  async persistSamples(
    results: Array<{ schemaName: string; tableName: string; samples: DiscoveredColumnSample[] }>,
  ): Promise<void> {
    const truncate = (v: string | null | undefined, max = 255) =>
      v != null && v.length > max ? v.slice(0, max) : v ?? null;

    for (const result of results) {
      // Batch-load all column IDs for this table (1 query instead of N)
      const colRows = await this.db
        .select({
          id: this.schema.catalogColumn.catalog_column_id,
          name: this.schema.catalogColumn.column_name,
        })
        .from(this.schema.catalogColumn)
        .innerJoin(
          this.schema.catalogTable,
          eq(this.schema.catalogColumn.catalog_table_id, this.schema.catalogTable.catalog_table_id),
        )
        .innerJoin(
          this.schema.catalogSchema,
          eq(this.schema.catalogTable.catalog_schema_id, this.schema.catalogSchema.catalog_schema_id),
        )
        .where(
          and(
            eq(this.schema.catalogSchema.schema_name, result.schemaName),
            eq(this.schema.catalogTable.table_name, result.tableName),
          ),
        );

      const colIdByName = new Map(colRows.map((r) => [r.name, r.id]));

      // Batch all eligible samples for this table
      const sampleRows = result.samples
        .filter((s) => s.distinctCount <= this.sampleThreshold && colIdByName.has(s.columnName))
        .map((sample) => ({
          catalog_column_id: colIdByName.get(sample.columnName)!,
          distinct_count: sample.distinctCount,
          null_fraction: sample.nullFraction != null ? String(Number(sample.nullFraction).toFixed(4)) : null,
          sample_values: JSON.stringify(sample.sampleValues),
          min_value: truncate(sample.minValue),
          max_value: truncate(sample.maxValue),
          avg_length: sample.avgLength != null ? Math.round(sample.avgLength) : null,
        }));

      for (const row of sampleRows) {
        await this.db
          .insert(this.schema.catalogColumnSample)
          .values(row)
          .onConflictDoUpdate({
            target: [this.schema.catalogColumnSample.catalog_column_id],
            set: {
              distinct_count: row.distinct_count,
              null_fraction: row.null_fraction,
              sample_values: row.sample_values,
              min_value: row.min_value,
              max_value: row.max_value,
              avg_length: row.avg_length,
              collected_at: new Date(),
              updated_at: new Date(),
            },
          });
      }
    }
  }
}
