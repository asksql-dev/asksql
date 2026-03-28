/**
 * Catalog Persister — Layer 1 upsert logic
 *
 * Receives standardized DiscoveredDatabase from any connector.
 * Persists to ask_catalog_* tables using Drizzle ORM.
 * Handles upsert, soft-delete, and diff detection.
 */

import { eq, and, notInArray, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schemaModule from "../db/schema.js";
import type {
  DiscoveredDatabase,
  DiscoveredSchema,
  DiscoveredTable,
  DiscoveredColumn,
  CatalogRefreshSummary,
} from "../connector/discovery-types.js";

type DB = PostgresJsDatabase<typeof schemaModule>;

export interface PersistResult {
  catalogDatabaseId: bigint;
  summary: CatalogRefreshSummary;
  /** Map of schema.table.column → catalog_column_id for FK/index resolution */
  columnIdMap: Map<string, bigint>;
}

/**
 * Persist a DiscoveredDatabase to ask_catalog_* tables.
 * Returns diff summary and column ID map for constraint resolution.
 */
export async function persistCatalog(
  db: DB,
  schema: typeof schemaModule,
  connectorId: bigint,
  discovered: DiscoveredDatabase,
): Promise<PersistResult> {
  const startTime = Date.now();
  const summary: CatalogRefreshSummary = {
    schemasFound: discovered.schemas.length,
    tablesFound: 0,
    viewsFound: 0,
    columnsFound: 0,
    fksFound: 0,
    indexesFound: 0,
    tablesAdded: 0,
    tablesRemoved: 0,
    columnsAdded: 0,
    columnsRemoved: 0,
    columnsModified: 0,
    samplesCollected: 0,
    durationMs: 0,
  };
  const columnIdMap = new Map<string, bigint>();

  // 1. Upsert database
  const [dbRow] = await db
    .insert(schema.catalogDatabase)
    .values({
      connector_id: connectorId,
      database_name: discovered.databaseName,
      server_version: discovered.serverVersion,
      database_type: discovered.databaseType,
      is_active: "Y",
    })
    .onConflictDoUpdate({
      target: [schema.catalogDatabase.connector_id, schema.catalogDatabase.database_name],
      set: {
        server_version: discovered.serverVersion,
        database_type: discovered.databaseType,
        is_active: "Y",
        updated_at: new Date(),
      },
    })
    .returning({ id: schema.catalogDatabase.catalog_database_id });

  const catalogDbId = dbRow.id;

  // 2. Process each schema
  const discoveredSchemaNames: string[] = [];

  for (const dSchema of discovered.schemas) {
    discoveredSchemaNames.push(dSchema.schemaName);
    await persistSchema(db, schema, catalogDbId, dSchema, summary, columnIdMap);
  }

  // 3. Soft-delete schemas not in incoming data
  if (discoveredSchemaNames.length > 0) {
    await db
      .update(schema.catalogSchema)
      .set({ is_active: "N", updated_at: new Date() })
      .where(
        and(
          eq(schema.catalogSchema.catalog_database_id, catalogDbId),
          notInArray(schema.catalogSchema.schema_name, discoveredSchemaNames),
          eq(schema.catalogSchema.is_active, "Y"),
        ),
      );
  }

  summary.durationMs = Date.now() - startTime;
  return { catalogDatabaseId: catalogDbId, summary, columnIdMap };
}

async function persistSchema(
  db: DB,
  schema: typeof schemaModule,
  catalogDbId: bigint,
  dSchema: DiscoveredSchema,
  summary: CatalogRefreshSummary,
  columnIdMap: Map<string, bigint>,
): Promise<void> {
  // Upsert schema
  const [schemaRow] = await db
    .insert(schema.catalogSchema)
    .values({
      catalog_database_id: catalogDbId,
      schema_name: dSchema.schemaName,
      is_active: "Y",
    })
    .onConflictDoUpdate({
      target: [schema.catalogSchema.catalog_database_id, schema.catalogSchema.schema_name],
      set: { is_active: "Y", updated_at: new Date() },
    })
    .returning({ id: schema.catalogSchema.catalog_schema_id });

  const catalogSchemaId = schemaRow.id;
  const discoveredTableNames: string[] = [];

  for (const dTable of dSchema.tables) {
    discoveredTableNames.push(dTable.tableName);
    if (dTable.tableType === "VIEW") summary.viewsFound++;
    else summary.tablesFound++;

    await persistTable(db, schema, catalogSchemaId, dSchema.schemaName, dTable, summary, columnIdMap);
  }

  // Soft-delete tables not in incoming data
  if (discoveredTableNames.length > 0) {
    const removed = await db
      .update(schema.catalogTable)
      .set({ is_active: "N", updated_at: new Date() })
      .where(
        and(
          eq(schema.catalogTable.catalog_schema_id, catalogSchemaId),
          notInArray(schema.catalogTable.table_name, discoveredTableNames),
          eq(schema.catalogTable.is_active, "Y"),
        ),
      )
      .returning({ id: schema.catalogTable.catalog_table_id });
    summary.tablesRemoved += removed.length;
  }
}

async function persistTable(
  db: DB,
  s: typeof schemaModule,
  catalogSchemaId: bigint,
  schemaName: string,
  dTable: DiscoveredTable,
  summary: CatalogRefreshSummary,
  columnIdMap: Map<string, bigint>,
): Promise<void> {
  // Check if table exists
  const existing = await db
    .select({ id: s.catalogTable.catalog_table_id })
    .from(s.catalogTable)
    .where(
      and(
        eq(s.catalogTable.catalog_schema_id, catalogSchemaId),
        eq(s.catalogTable.table_name, dTable.tableName),
      ),
    )
    .limit(1);

  let catalogTableId: bigint;

  if (existing.length === 0) {
    // New table
    const [row] = await db
      .insert(s.catalogTable)
      .values({
        catalog_schema_id: catalogSchemaId,
        table_name: dTable.tableName,
        table_type: dTable.tableType === "MATERIALIZED VIEW" ? "VIEW" : dTable.tableType,
        detailed_table_type: dTable.detailedTableType ?? null,
        estimated_row_count: dTable.estimatedRowCount != null ? BigInt(dTable.estimatedRowCount) : null,
        size_bytes: dTable.sizeBytes != null ? BigInt(dTable.sizeBytes) : null,
        table_comment: dTable.tableComment ?? null,
        ddl: dTable.ddl ?? null,
        is_sharded: dTable.isSharded ? "Y" : "N",
        sharded_base_name: dTable.shardedBaseName ?? null,
        snapshot_base_table: dTable.snapshotBaseTable ?? null,
        is_active: "Y",
      })
      .returning({ id: s.catalogTable.catalog_table_id });
    catalogTableId = row.id;
    summary.tablesAdded++;
  } else {
    // Update existing
    catalogTableId = existing[0].id;
    await db
      .update(s.catalogTable)
      .set({
        table_type: dTable.tableType === "MATERIALIZED VIEW" ? "VIEW" : dTable.tableType,
        detailed_table_type: dTable.detailedTableType ?? null,
        estimated_row_count: dTable.estimatedRowCount != null ? BigInt(dTable.estimatedRowCount) : null,
        size_bytes: dTable.sizeBytes != null ? BigInt(dTable.sizeBytes) : null,
        table_comment: dTable.tableComment ?? null,
        ddl: dTable.ddl ?? null,
        is_active: "Y",
        updated_at: new Date(),
      })
      .where(eq(s.catalogTable.catalog_table_id, catalogTableId));
  }

  // Persist columns — single bulk upsert for all columns in this table
  const discoveredColNames: string[] = [];
  const colValues = dTable.columns.map((dCol) => {
    discoveredColNames.push(dCol.columnName);
    summary.columnsFound++;
    return {
      catalog_table_id: catalogTableId,
      column_name: dCol.columnName,
      ordinal_position: dCol.ordinalPosition,
      data_type: dCol.dataType,
      full_data_type: dCol.fullDataType,
      is_nullable: dCol.isNullable ? "Y" as const : "N" as const,
      column_default: dCol.columnDefault ?? null,
      character_max_length: dCol.characterMaxLength ?? null,
      numeric_precision: dCol.numericPrecision ?? null,
      numeric_scale: dCol.numericScale ?? null,
      column_comment: dCol.columnComment ?? null,
      is_pk: dCol.isPrimaryKey ? "Y" as const : "N" as const,
      is_auto_increment: dCol.isAutoIncrement ? "Y" as const : "N" as const,
      field_path: dCol.fieldPath ?? null,
      is_partition_col: dCol.isPartitionColumn ? "Y" as const : "N" as const,
      clustering_position: dCol.clusteringPosition ?? null,
      is_active: "Y" as const,
    };
  });

  if (colValues.length > 0) {
    const rows = await db
      .insert(s.catalogColumn)
      .values(colValues)
      .onConflictDoUpdate({
        target: [s.catalogColumn.catalog_table_id, s.catalogColumn.column_name],
        set: {
          ordinal_position: sql`excluded.ordinal_position`,
          data_type: sql`excluded.data_type`,
          full_data_type: sql`excluded.full_data_type`,
          is_nullable: sql`excluded.is_nullable`,
          column_default: sql`excluded.column_default`,
          character_max_length: sql`excluded.character_max_length`,
          numeric_precision: sql`excluded.numeric_precision`,
          numeric_scale: sql`excluded.numeric_scale`,
          column_comment: sql`excluded.column_comment`,
          is_pk: sql`excluded.is_pk`,
          is_auto_increment: sql`excluded.is_auto_increment`,
          field_path: sql`excluded.field_path`,
          is_partition_col: sql`excluded.is_partition_col`,
          clustering_position: sql`excluded.clustering_position`,
          is_active: sql`excluded.is_active`,
          updated_at: new Date(),
        },
      })
      .returning({ id: s.catalogColumn.catalog_column_id, name: s.catalogColumn.column_name });

    for (const row of rows) {
      columnIdMap.set(`${schemaName}.${dTable.tableName}.${row.name}`, row.id);
    }
  }

  // Soft-delete columns not in incoming data
  if (discoveredColNames.length > 0) {
    const removed = await db
      .update(s.catalogColumn)
      .set({ is_active: "N", updated_at: new Date() })
      .where(
        and(
          eq(s.catalogColumn.catalog_table_id, catalogTableId),
          notInArray(s.catalogColumn.column_name, discoveredColNames),
          eq(s.catalogColumn.is_active, "Y"),
        ),
      )
      .returning({ id: s.catalogColumn.catalog_column_id });
    summary.columnsRemoved += removed.length;
  }

  // Persist constraints (hard delete + re-insert)
  await persistConstraints(db, s, catalogTableId, schemaName, dTable, columnIdMap, summary);

  // Persist indexes (hard delete + re-insert)
  await persistIndexes(db, s, catalogTableId, schemaName, dTable, columnIdMap, summary);

  // Persist tags
  if (dTable.tags) {
    for (const [key, value] of Object.entries(dTable.tags)) {
      await db
        .insert(s.catalogTableTag)
        .values({ catalog_table_id: catalogTableId, tag_key: key, tag_value: value })
        .onConflictDoUpdate({
          target: [s.catalogTableTag.catalog_table_id, s.catalogTableTag.tag_key],
          set: { tag_value: value, updated_at: new Date() },
        });
    }
  }

  // Persist partitioning
  if (dTable.partitioning) {
    await db
      .insert(s.catalogPartition)
      .values({
        catalog_table_id: catalogTableId,
        partition_field: dTable.partitioning.field,
        partition_type: dTable.partitioning.type,
        num_partitions: dTable.partitioning.numPartitions ?? null,
        expiration_ms: dTable.partitioning.expirationMs != null ? BigInt(dTable.partitioning.expirationMs) : null,
        require_partition_filter: dTable.partitioning.requirePartitionFilter ? "Y" : "N",
      })
      .onConflictDoUpdate({
        target: [s.catalogPartition.catalog_table_id],
        set: {
          partition_field: dTable.partitioning.field,
          partition_type: dTable.partitioning.type,
          updated_at: new Date(),
        },
      });
  }
}

async function persistConstraints(
  db: DB,
  s: typeof schemaModule,
  catalogTableId: bigint,
  schemaName: string,
  dTable: DiscoveredTable,
  columnIdMap: Map<string, bigint>,
  summary: CatalogRefreshSummary,
): Promise<void> {
  // Hard delete existing constraints for this table (batch — not per-constraint)
  const existingConstraints = await db
    .select({ id: s.catalogConstraint.catalog_constraint_id })
    .from(s.catalogConstraint)
    .where(eq(s.catalogConstraint.catalog_table_id, catalogTableId));

  if (existingConstraints.length > 0) {
    const constraintIds = existingConstraints.map((c) => c.id);
    // Delete FK refs, constraint columns, then constraints — all batched
    await db.delete(s.catalogFkRef).where(inArray(s.catalogFkRef.catalog_constraint_id, constraintIds));
    await db.delete(s.catalogFkRef).where(inArray(s.catalogFkRef.ref_catalog_constraint_id, constraintIds));
    await db.delete(s.catalogConstraintColumn).where(inArray(s.catalogConstraintColumn.catalog_constraint_id, constraintIds));
    await db.delete(s.catalogConstraint).where(eq(s.catalogConstraint.catalog_table_id, catalogTableId));
  }

  // Insert PK
  if (dTable.primaryKey) {
    const [pkRow] = await db
      .insert(s.catalogConstraint)
      .values({
        catalog_table_id: catalogTableId,
        constraint_name: dTable.primaryKey.constraintName,
        constraint_type: "PK",
      })
      .returning({ id: s.catalogConstraint.catalog_constraint_id });

    const pkColValues = dTable.primaryKey.columns
      .map((col, i) => ({ colId: columnIdMap.get(`${schemaName}.${dTable.tableName}.${col}`), ordinal: i + 1 }))
      .filter((v) => v.colId)
      .map((v) => ({ catalog_constraint_id: pkRow.id, catalog_column_id: v.colId!, ordinal_position: v.ordinal }));
    if (pkColValues.length > 0) {
      await db.insert(s.catalogConstraintColumn).values(pkColValues);
    }
  }

  // Insert unique constraints
  if (dTable.uniqueConstraints) {
    for (const uk of dTable.uniqueConstraints) {
      const [ukRow] = await db
        .insert(s.catalogConstraint)
        .values({
          catalog_table_id: catalogTableId,
          constraint_name: uk.constraintName,
          constraint_type: "UK",
          is_deferrable: uk.isDeferrable ? "Y" : "N",
          is_deferred: uk.isDeferred ? "Y" : "N",
        })
        .returning({ id: s.catalogConstraint.catalog_constraint_id });

      const ukColValues = uk.columns
        .map((col, i) => ({ colId: columnIdMap.get(`${schemaName}.${dTable.tableName}.${col}`), ordinal: i + 1 }))
        .filter((v) => v.colId)
        .map((v) => ({ catalog_constraint_id: ukRow.id, catalog_column_id: v.colId!, ordinal_position: v.ordinal }));
      if (ukColValues.length > 0) {
        await db.insert(s.catalogConstraintColumn).values(ukColValues);
      }
    }
  }

  // Insert FKs (deferred — referenced PK must exist)
  for (const fk of dTable.foreignKeys) {
    summary.fksFound++;

    const [fkRow] = await db
      .insert(s.catalogConstraint)
      .values({
        catalog_table_id: catalogTableId,
        constraint_name: fk.constraintName,
        constraint_type: "FK",
        is_deferrable: fk.isDeferrable ? "Y" : "N",
        is_deferred: fk.isDeferred ? "Y" : "N",
      })
      .returning({ id: s.catalogConstraint.catalog_constraint_id });

    const fkColValues = fk.columns
      .map((col, i) => ({ colId: columnIdMap.get(`${schemaName}.${dTable.tableName}.${col}`), ordinal: i + 1 }))
      .filter((v) => v.colId)
      .map((v) => ({ catalog_constraint_id: fkRow.id, catalog_column_id: v.colId!, ordinal_position: v.ordinal }));
    if (fkColValues.length > 0) {
      await db.insert(s.catalogConstraintColumn).values(fkColValues);
    }

    // Resolve referenced PK constraint
    // Find the referenced table's PK constraint by looking up the table and its PK
    const refTableRows = await db
      .select({ id: s.catalogTable.catalog_table_id })
      .from(s.catalogTable)
      .innerJoin(s.catalogSchema, eq(s.catalogSchema.catalog_schema_id, s.catalogTable.catalog_schema_id))
      .where(
        and(
          eq(s.catalogSchema.schema_name, fk.referencedSchema),
          eq(s.catalogTable.table_name, fk.referencedTable),
          eq(s.catalogTable.is_active, "Y"),
        ),
      )
      .limit(1);

    if (refTableRows.length > 0) {
      const refPkRows = await db
        .select({ id: s.catalogConstraint.catalog_constraint_id })
        .from(s.catalogConstraint)
        .where(
          and(
            eq(s.catalogConstraint.catalog_table_id, refTableRows[0].id),
            eq(s.catalogConstraint.constraint_type, "PK"),
          ),
        )
        .limit(1);

      if (refPkRows.length > 0) {
        await db.insert(s.catalogFkRef).values({
          catalog_constraint_id: fkRow.id,
          ref_catalog_constraint_id: refPkRows[0].id,
          on_delete: fk.onDelete ?? "NO ACTION",
          on_update: fk.onUpdate ?? "NO ACTION",
          match_type: fk.matchType ?? "SIMPLE",
        });
      }
    }
  }
}

async function persistIndexes(
  db: DB,
  s: typeof schemaModule,
  catalogTableId: bigint,
  schemaName: string,
  dTable: DiscoveredTable,
  columnIdMap: Map<string, bigint>,
  summary: CatalogRefreshSummary,
): Promise<void> {
  // Hard delete existing indexes for this table (batch)
  const existingIndexes = await db
    .select({ id: s.catalogIndex.catalog_index_id })
    .from(s.catalogIndex)
    .where(eq(s.catalogIndex.catalog_table_id, catalogTableId));

  if (existingIndexes.length > 0) {
    const indexIds = existingIndexes.map((idx) => idx.id);
    await db.delete(s.catalogIdxColumn).where(inArray(s.catalogIdxColumn.catalog_index_id, indexIds));
    await db.delete(s.catalogIndex).where(eq(s.catalogIndex.catalog_table_id, catalogTableId));
  }

  // Insert indexes
  for (const dIdx of dTable.indexes) {
    summary.indexesFound++;

    const [idxRow] = await db
      .insert(s.catalogIndex)
      .values({
        catalog_table_id: catalogTableId,
        index_name: dIdx.indexName,
        is_unique: dIdx.isUnique ? "Y" : "N",
      })
      .returning({ id: s.catalogIndex.catalog_index_id });

    const idxColValues = dIdx.columns
      .map((col, i) => ({ colId: columnIdMap.get(`${schemaName}.${dTable.tableName}.${col}`), ordinal: i + 1 }))
      .filter((v) => v.colId)
      .map((v) => ({ catalog_index_id: idxRow.id, catalog_column_id: v.colId!, ordinal_position: v.ordinal }));
    if (idxColValues.length > 0) {
      await db.insert(s.catalogIdxColumn).values(idxColValues);
    }
  }
}
