/**
 * Context Builder — Builds the 6-layer LLM context from ask_catalog_* tables
 *
 * Layer 1: Schema DDL (tables + columns + types)
 * Layer 2: Foreign key relationships
 * Layer 3: Sample values for low-cardinality columns
 * Layer 4: Table/column descriptions
 * Layer 5: Abbreviation guide (universal + sector + overrides + learned)
 * Layer 6: SQL warnings (learned from retry errors — prevents repeated mistakes)
 *
 * Reads ONLY from AskSQL's own database — never touches the connector.
 */

import { eq, and, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schemaModule from "../db/schema.js";
import type { LLMContext } from "../connector/discovery-types.js";

type DB = PostgresJsDatabase<typeof schemaModule>;

/**
 * Build the complete LLM context for a connector by reading from ask_catalog_* tables.
 */
export async function buildLLMContext(
  db: DB,
  schema: typeof schemaModule,
  connectorId: bigint,
  connectorType?: string,
): Promise<LLMContext> {
  // Get database info (including industry sector)
  const databases = await db
    .select()
    .from(schema.catalogDatabase)
    .where(
      and(
        eq(schema.catalogDatabase.connector_id, connectorId),
        eq(schema.catalogDatabase.is_active, "Y"),
      ),
    );

  if (databases.length === 0) {
    // Still include SQL warnings even without catalog data — they're useful from the first query
    const warnings = connectorType ? await buildSqlWarnings(db, schema, connectorType) : [];
    const parts = ["(No catalog loaded. Run catalog refresh first.)"];
    if (warnings.length > 0) {
      parts.push("", `SQL WARNINGS FOR ${(connectorType ?? "unknown").toUpperCase()}:`);
      parts.push(...warnings);
    }
    return {
      schemaContext: parts.join("\n"),
      abbreviationGuide: "",
      stats: { tableCount: 0, columnCount: 0, fkCount: 0, sampleCount: 0, abbreviationCount: 0 },
    };
  }

  const industrySectorId = databases[0].industry_sector_id;

  // Load all active schemas, tables, columns in one efficient query chain
  const schemasRows = await db
    .select()
    .from(schema.catalogSchema)
    .where(
      and(
        eq(schema.catalogSchema.catalog_database_id, databases[0].catalog_database_id),
        eq(schema.catalogSchema.is_active, "Y"),
      ),
    );

  const schemaIds = schemasRows.map((s) => s.catalog_schema_id);
  if (schemaIds.length === 0) {
    const warnings = connectorType ? await buildSqlWarnings(db, schema, connectorType) : [];
    const parts = ["(No schemas found.)"];
    if (warnings.length > 0) {
      parts.push("", `SQL WARNINGS FOR ${(connectorType ?? "unknown").toUpperCase()}:`);
      parts.push(...warnings);
    }
    return {
      schemaContext: parts.join("\n"),
      abbreviationGuide: "",
      stats: { tableCount: 0, columnCount: 0, fkCount: 0, sampleCount: 0, abbreviationCount: 0 },
    };
  }

  // ── BULK LOAD: Load data scoped to this connector's schemas ──

  // Load tables for this connector's schemas (1 query)
  const tables = await db
    .select()
    .from(schema.catalogTable)
    .where(and(
      inArray(schema.catalogTable.catalog_schema_id, schemaIds),
      eq(schema.catalogTable.is_active, "Y"),
    ))
    .orderBy(schema.catalogTable.table_name);

  // Load columns for those tables (1 query)
  const tableIds = tables.map((t) => t.catalog_table_id);
  const allColumns = tableIds.length > 0
    ? await db.select().from(schema.catalogColumn).where(and(
        inArray(schema.catalogColumn.catalog_table_id, tableIds),
        eq(schema.catalogColumn.is_active, "Y"),
      )).orderBy(schema.catalogColumn.ordinal_position)
    : [];
  const columnsByTable = new Map<string, typeof allColumns>();
  for (const col of allColumns) {
    const key = String(col.catalog_table_id);
    if (!columnsByTable.has(key)) columnsByTable.set(key, []);
    columnsByTable.get(key)!.push(col);
  }

  // ── PARALLEL LOAD: All independent queries run simultaneously ──
  const columnIds = allColumns.map((c) => c.catalog_column_id);

  // Build in-memory lookups (no DB queries)
  const columnById = new Map<string, typeof allColumns[0]>();
  for (const col of allColumns) columnById.set(String(col.catalog_column_id), col);

  const tableById = new Map<string, typeof tables[0]>();
  for (const t of tables) tableById.set(String(t.catalog_table_id), t);

  const schemaById = new Map<string, typeof schemasRows[0]>();
  for (const s of schemasRows) schemaById.set(String(s.catalog_schema_id), s);

  // Fire all independent DB queries in parallel
  const [allConstraintsResult, samplesResult, abbreviationGuide, sqlWarnings] = await Promise.all([
    // Constraints (all types) for these tables
    tableIds.length > 0
      ? db.select().from(schema.catalogConstraint).where(
          inArray(schema.catalogConstraint.catalog_table_id, tableIds),
        )
      : Promise.resolve([]),
    // Samples for these columns
    columnIds.length > 0
      ? db.select().from(schema.catalogColumnSample)
          .where(inArray(schema.catalogColumnSample.catalog_column_id, columnIds))
      : Promise.resolve([]),
    // Abbreviation guide
    buildAbbreviationGuide(db, schema, connectorId, industrySectorId),
    // SQL warnings (Layer 6)
    connectorType ? buildSqlWarnings(db, schema, connectorType) : Promise.resolve([]),
  ]);

  // Process constraints
  const allConstraints = allConstraintsResult;
  const constraintIds = allConstraints.map((c) => c.catalog_constraint_id);
  const constraintById = new Map<string, typeof allConstraints[0]>();
  for (const c of allConstraints) constraintById.set(String(c.catalog_constraint_id), c);

  const fkConstraints = allConstraints.filter((c) => c.constraint_type === "FK");

  // Load constraint columns + FK refs in parallel (depend on constraintIds)
  const constraintColMap = new Map<string, bigint[]>();
  const fkRefMap = new Map<string, bigint>();

  if (constraintIds.length > 0) {
    const [constraintColsResult, fkRefsResult] = await Promise.all([
      db.select({
        constraintId: schema.catalogConstraintColumn.catalog_constraint_id,
        colId: schema.catalogConstraintColumn.catalog_column_id,
        ord: schema.catalogConstraintColumn.ordinal_position,
      }).from(schema.catalogConstraintColumn)
        .where(inArray(schema.catalogConstraintColumn.catalog_constraint_id, constraintIds)),
      db.select().from(schema.catalogFkRef)
        .where(inArray(schema.catalogFkRef.catalog_constraint_id, constraintIds)),
    ]);

    for (const cc of constraintColsResult) {
      const key = String(cc.constraintId);
      if (!constraintColMap.has(key)) constraintColMap.set(key, []);
      constraintColMap.get(key)!.push(cc.colId);
    }
    for (const ref of fkRefsResult) {
      fkRefMap.set(String(ref.catalog_constraint_id), ref.ref_catalog_constraint_id);
    }
  }

  // Process samples
  const sampleByColId = new Map<string, (typeof schema.catalogColumnSample.$inferSelect)>();
  for (const s of samplesResult) sampleByColId.set(String(s.catalog_column_id), s);

  // ── ASSEMBLE: Build context from in-memory data ──

  let tableCount = 0;
  let columnCount = 0;
  let fkCount = 0;
  let sampleCount = 0;
  const schemaLines: string[] = [];
  const fkLines: string[] = [];
  const sampleLines: string[] = [];

  for (const schemaRow of schemasRows) {
    const schemaTables = tables.filter((t) => String(t.catalog_schema_id) === String(schemaRow.catalog_schema_id));

    for (const table of schemaTables) {
      tableCount++;
      const qualifiedName = `${schemaRow.schema_name}.${table.table_name}`;
      const comment = table.table_comment ? ` -- ${table.table_comment}` : "";
      const columns = columnsByTable.get(String(table.catalog_table_id)) ?? [];

      // Layer 1: Schema DDL
      schemaLines.push(`${qualifiedName}${comment}`);
      for (const c of columns) {
        columnCount++;
        const pk = c.is_pk === "Y" ? " (PK)" : "";
        const nullable = c.is_nullable === "N" ? " NOT NULL" : "";
        const commentStr = c.column_comment ? ` -- ${c.column_comment}` : "";
        schemaLines.push(`  ${c.column_name} ${c.full_data_type}${pk}${nullable}${commentStr}`);
      }

      // Layer 2: FK relationships (assembled from in-memory maps)
      const tableFks = fkConstraints.filter((c) => String(c.catalog_table_id) === String(table.catalog_table_id));
      for (const fk of tableFks) {
        fkCount++;
        const fkColIds = constraintColMap.get(String(fk.catalog_constraint_id)) ?? [];
        const fkColNames = fkColIds.map((id) => columnById.get(String(id))?.column_name ?? "?").join(",");

        const refConstraintId = fkRefMap.get(String(fk.catalog_constraint_id));
        if (refConstraintId) {
          const refConstraint = constraintById.get(String(refConstraintId));
          if (refConstraint) {
            const refTable = tableById.get(String(refConstraint.catalog_table_id));
            if (refTable) {
              const refSchemaRow = schemaById.get(String(refTable.catalog_schema_id));
              const refQualified = refSchemaRow ? `${refSchemaRow.schema_name}.${refTable.table_name}` : refTable.table_name;
              const refColIds = constraintColMap.get(String(refConstraintId)) ?? [];
              const refColNames = refColIds.map((id) => columnById.get(String(id))?.column_name ?? "?").join(",");
              fkLines.push(`FK: ${qualifiedName}(${fkColNames}) → ${refQualified}(${refColNames})`);
            }
          }
        }
      }

      // Layer 3: Sample values
      for (const col of columns) {
        const sample = sampleByColId.get(String(col.catalog_column_id));
        if (sample?.sample_values) {
          try {
            const values = JSON.parse(sample.sample_values) as string[];
            if (values.length > 0) {
              sampleCount++;
              sampleLines.push(`  ${col.column_name}: ${values.join(", ")}`);
            }
          } catch { /* ignore parse errors */ }
        }
      }

      schemaLines.push("");
    }
  }

  // Assemble full context (abbreviationGuide already loaded in parallel batch above)
  const contextParts: string[] = [];

  // Layer 1 + 4 (schema + descriptions — already combined)
  contextParts.push("DATABASE SCHEMA:");
  contextParts.push(...schemaLines);

  // Layer 2: FK relationships
  if (fkLines.length > 0) {
    contextParts.push("FOREIGN KEY RELATIONSHIPS:");
    contextParts.push(...fkLines);
    contextParts.push("");
  }

  // Layer 3: Sample values
  if (sampleLines.length > 0) {
    contextParts.push("SAMPLE VALUES (use exact values, do not guess with ILIKE):");
    contextParts.push(...sampleLines);
    contextParts.push("");
  }

  // Layer 6: SQL warnings (learned from retry errors — already loaded in parallel)
  if (sqlWarnings.length > 0) {
    contextParts.push(`SQL WARNINGS FOR ${(connectorType ?? "unknown").toUpperCase()}:`);
    contextParts.push(...sqlWarnings);
    contextParts.push("");
  }

  return {
    schemaContext: contextParts.join("\n"),
    abbreviationGuide,
    stats: {
      tableCount,
      columnCount,
      fkCount,
      sampleCount,
      abbreviationCount: abbreviationGuide.split(",").length,
    },
  };
}

/**
 * Build merged abbreviation guide: Universal + Sector + Learned
 */
async function buildAbbreviationGuide(
  db: DB,
  schema: typeof schemaModule,
  connectorId: bigint,
  industrySectorId: bigint | null,
): Promise<string> {
  const lines: string[] = [];

  // Get UNIVERSAL sector ID
  const universalSector = await db
    .select({ id: schema.industrySector.industry_sector_id })
    .from(schema.industrySector)
    .where(eq(schema.industrySector.sector_code, "UNIVERSAL"))
    .limit(1);

  const sectorIds: bigint[] = [];
  if (universalSector.length > 0) sectorIds.push(universalSector[0].id);
  if (industrySectorId && (!universalSector.length || industrySectorId !== universalSector[0].id)) {
    sectorIds.push(industrySectorId);
  }

  // Load pre-built abbreviations (universal + connector's sector only)
  if (sectorIds.length > 0) {
    const filtered = await db
      .select({
        word: schema.abbreviation.canonical_word,
        abbr: schema.abbreviation.abbreviation_text,
        sectorId: schema.abbreviation.industry_sector_id,
      })
      .from(schema.abbreviation)
      .where(and(
        inArray(schema.abbreviation.industry_sector_id, sectorIds),
        eq(schema.abbreviation.is_active, "Y"),
      ));
    const map = new Map<string, Set<string>>();
    for (const a of filtered) {
      if (!map.has(a.word)) map.set(a.word, new Set());
      map.get(a.word)!.add(a.abbr.toUpperCase());
    }

    for (const [word, abbrs] of map) {
      lines.push(`${Array.from(abbrs).slice(0, 3).join(", ")} = ${word}`);
    }
  }

  // Load learned abbreviations with type-appropriate thresholds:
  //   Type 1 (schema): column name abbreviations — trusted at >= 1 (facts)
  //   Type 2 (data):   data value abbreviations — trusted at >= 5 (needs confirmation)
  const learned = await db
    .select({
      word: schema.abbreviationLearned.natural_word,
      token: schema.abbreviationLearned.db_token,
      source: schema.abbreviationLearned.source,
      evidenceCount: schema.abbreviationLearned.evidence_count,
    })
    .from(schema.abbreviationLearned)
    .where(
      and(
        eq(schema.abbreviationLearned.connector_id, connectorId),
        eq(schema.abbreviationLearned.is_active, "Y"),
      ),
    );

  for (const l of learned) {
    const threshold = l.source === "schema" ? 1 : 5;
    if (l.evidenceCount >= threshold) {
      lines.push(`${l.token.toUpperCase()} = ${l.word}`);
    }
  }

  return lines.join(", ");
}

/**
 * Build SQL warnings from learned error patterns for this connector type.
 * Layer 6 — prevents the AI from repeating cross-dialect mistakes.
 */
async function buildSqlWarnings(
  db: DB,
  schema: typeof schemaModule,
  connectorType: string,
): Promise<string[]> {
  const patterns = await db
    .select({
      description: schema.sqlErrorPattern.description,
    })
    .from(schema.sqlErrorPattern)
    .innerJoin(
      schema.connectorType,
      eq(schema.sqlErrorPattern.connector_type_id, schema.connectorType.connector_type_id),
    )
    .where(
      and(
        eq(schema.connectorType.connector_type_code, connectorType),
        eq(schema.sqlErrorPattern.is_active, "Y"),
      ),
    )
    .orderBy(schema.sqlErrorPattern.occurrence_count);

  return patterns.map((p) => `- ${p.description}`);
}
