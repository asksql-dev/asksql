/**
 * AskSQL Data Initialization
 *
 * Upserts all reference data on every server start.
 * Idempotent — if data exists and is unchanged, skips.
 * Replaces the separate db:seed script.
 */

import { config as dotenvConfig } from "dotenv";
import { resolve } from "path";
import { eq } from "drizzle-orm";
import { db, queryClient } from "./index.js";
import {
  industrySector,
  abbreviation,
  connectorType,
  eventType,
  eventStatus,
  schedulerJobGroup,
  schedulerJobStatus,
  connector,
  catalogDatabase,
} from "./schema.js";
import { SECTOR_DATA } from "./abbreviation-data.js";

// Load .env.connectors
dotenvConfig({ path: resolve(process.cwd(), ".env.connectors") });

export async function initServerData(): Promise<string[]> {
  // Ensure schema exists
  await queryClient`CREATE SCHEMA IF NOT EXISTS ask`;

  // Connector Types
  for (const ct of [
    { code: "postgresql", name: "PostgreSQL", dialect: "postgresql" },
    { code: "oracle", name: "Oracle", dialect: "plsql" },
    { code: "mysql", name: "MySQL", dialect: "mysql" },
    { code: "mssql", name: "SQL Server", dialect: "tsql" },
    { code: "sqlite", name: "SQLite", dialect: "sqlite" },
    { code: "bigquery", name: "BigQuery", dialect: "bigquery" },
    { code: "snowflake", name: "Snowflake", dialect: "snowflake" },
    { code: "redshift", name: "Redshift", dialect: "redshift" },
    { code: "databricks", name: "Databricks", dialect: "databricks-sql" },
    { code: "dremio", name: "Dremio", dialect: "postgresql" },
    { code: "teradata", name: "Teradata", dialect: "teradata" },
  ]) {
    await db.insert(connectorType).values({
      connector_type_code: ct.code, connector_type_name: ct.name, sql_dialect: ct.dialect,
    }).onConflictDoUpdate({
      target: connectorType.connector_type_code,
      set: { connector_type_name: ct.name, sql_dialect: ct.dialect, updated_at: new Date() },
    });
  }

  // Event Statuses
  for (const s of [
    { code: "RECEIVED", name: "Received", sort: 1 },
    { code: "PROCESSING", name: "Processing", sort: 2 },
    { code: "PROCESSED", name: "Processed", sort: 3 },
    { code: "FAILED", name: "Failed", sort: 4 },
  ]) {
    await db.insert(eventStatus).values({
      event_status_code: s.code, event_status_name: s.name, sort_order: s.sort,
    }).onConflictDoUpdate({
      target: eventStatus.event_status_code,
      set: { event_status_name: s.name, sort_order: s.sort, updated_at: new Date() },
    });
  }

  // Event Types
  for (const t of [
    { code: "CATALOG_REFRESH", name: "Catalog Refresh", desc: "Reload schema catalog from connector and detect changes", retries: 3 },
    { code: "ABBREVIATION_DISCOVER", name: "Abbreviation Discovery", desc: "Run AI-powered abbreviation discovery for new/changed tables", retries: 2 },
    { code: "SCHEMA_CHANGE_NOTIFY", name: "Schema Change Notification", desc: "Notify plugins and hooks when schema changes are detected", retries: 1 },
    { code: "COST_BUDGET_ALERT", name: "Cost Budget Alert", desc: "Alert when daily token budget threshold is exceeded", retries: 1 },
    { code: "QUERY_COMPLETE", name: "Query Complete", desc: "Log query results and learn abbreviations from successful queries", retries: 3 },
    { code: "SQL_ERROR_LEARNED", name: "SQL Error Learned", desc: "Extract and persist SQL error patterns from retry corrections", retries: 2 },
    { code: "SQL_RECOVERY_ATTEMPT", name: "SQL Recovery Attempt", desc: "Background recovery: retry failed queries up to 5 rounds to learn error patterns", retries: 1 },
    { code: "HEALTH_CHECK", name: "Health Check", desc: "Test DB connection and AI provider reachability", retries: 1 },
  ]) {
    await db.insert(eventType).values({
      event_type_code: t.code, event_type_name: t.name, event_type_description: t.desc, max_retry_count: t.retries,
    }).onConflictDoUpdate({
      target: eventType.event_type_code,
      set: { event_type_name: t.name, event_type_description: t.desc, max_retry_count: t.retries, updated_at: new Date() },
    });
  }

  // Scheduler Job Groups
  for (const g of [
    { code: "MAINTENANCE", name: "Maintenance", desc: "System maintenance tasks (archival, recovery, health checks)", sort: 1 },
    { code: "DISCOVERY", name: "Discovery", desc: "Schema and abbreviation discovery tasks", sort: 2 },
  ]) {
    await db.insert(schedulerJobGroup).values({
      scheduler_job_group_code: g.code, scheduler_job_group_name: g.name, scheduler_job_group_description: g.desc, sort_order: g.sort,
    }).onConflictDoUpdate({
      target: schedulerJobGroup.scheduler_job_group_code,
      set: { scheduler_job_group_name: g.name, scheduler_job_group_description: g.desc, sort_order: g.sort, updated_at: new Date() },
    });
  }

  // Scheduler Job Statuses
  for (const s of [
    { code: "RUNNING", name: "Running", desc: "Job execution in progress", sort: 1 },
    { code: "COMPLETED", name: "Completed", desc: "Job finished successfully", sort: 2 },
    { code: "FAILED", name: "Failed", desc: "Job execution threw an error", sort: 3 },
    { code: "TIMED_OUT", name: "Timed Out", desc: "Job exceeded its timeout limit", sort: 4 },
    { code: "CANCELLED", name: "Cancelled", desc: "Job was manually cancelled", sort: 5 },
  ]) {
    await db.insert(schedulerJobStatus).values({
      scheduler_job_status_code: s.code, scheduler_job_status_name: s.name, scheduler_job_status_description: s.desc, sort_order: s.sort,
    }).onConflictDoUpdate({
      target: schedulerJobStatus.scheduler_job_status_code,
      set: { scheduler_job_status_name: s.name, scheduler_job_status_description: s.desc, sort_order: s.sort, updated_at: new Date() },
    });
  }

  // Industry Sectors
  for (const s of [
    { code: "UNIVERSAL", name: "Universal (Common English)", desc: "Common abbreviations used across all industries", sort: 0 },
    { code: "FINANCIAL_SERVICES", name: "Financial Services & Banking", desc: "Trading, settlement, reconciliation, counterparty, portfolio management", sort: 1 },
    { code: "HEALTHCARE", name: "Healthcare & Medical", desc: "Patient, diagnosis, prescription, encounter, admission, discharge", sort: 2 },
    { code: "INSURANCE", name: "Insurance", desc: "Claims, policies, premiums, underwriting, actuarial", sort: 3 },
    { code: "ECOMMERCE_RETAIL", name: "E-Commerce & Retail", desc: "Products, orders, shipments, inventory, promotions, vendors", sort: 4 },
    { code: "MANUFACTURING", name: "Manufacturing & Supply Chain", desc: "Materials, assemblies, work orders, BOM, quality, maintenance", sort: 5 },
    { code: "GOVERNMENT", name: "Government & Public Sector", desc: "Agencies, programs, compliance, regulatory, public records", sort: 6 },
    { code: "TELECOM", name: "Telecommunications", desc: "Subscribers, usage, billing, network, provisioning", sort: 7 },
    { code: "ENERGY", name: "Energy & Utilities", desc: "Meters, consumption, generation, distribution, outages", sort: 8 },
    { code: "GENERAL", name: "General / Unspecified", desc: "Default sector when industry is not specified", sort: 9 },
  ]) {
    await db.insert(industrySector).values({
      sector_code: s.code, sector_name: s.name, sector_description: s.desc, sort_order: s.sort,
    }).onConflictDoUpdate({
      target: industrySector.sector_code,
      set: { sector_name: s.name, sector_description: s.desc, sort_order: s.sort, updated_at: new Date() },
    });
  }

  // Abbreviations (729 across 9 sectors) — batched for fast startup
  for (const [sectorCode, abbrevMap] of Object.entries(SECTOR_DATA)) {
    const [sector] = await db
      .select({ id: industrySector.industry_sector_id })
      .from(industrySector)
      .where(eq(industrySector.sector_code, sectorCode))
      .limit(1);

    if (!sector) continue;

    const batch: { industry_sector_id: bigint; canonical_word: string; abbreviation_text: string }[] = [];
    for (const [word, abbrevs] of Object.entries(abbrevMap)) {
      for (const abbr of abbrevs) {
        batch.push({ industry_sector_id: sector.id, canonical_word: word, abbreviation_text: abbr });
      }
    }

    if (batch.length > 0) {
      await db.insert(abbreviation).values(batch).onConflictDoUpdate({
        target: [abbreviation.industry_sector_id, abbreviation.canonical_word, abbreviation.abbreviation_text],
        set: { updated_at: new Date() },
      });
    }
  }

  // Connectors (from .env.connectors) — returns active connector codes
  const activeCodes: string[] = [];
  const connectorsJson = process.env.CONNECTORS;
  if (connectorsJson) {
    try {
      const configs = JSON.parse(connectorsJson) as Array<{
        code: string; name: string; description?: string; type: string;
        connectionString: string; schemas?: string[]; catalog?: string; industrySector?: string;
      }>;

      for (let i = 0; i < configs.length; i++) {
        const cfg = configs[i];

        // Validate and lookup connector_type_id
        const [ctRow] = await db
          .select({ id: connectorType.connector_type_id })
          .from(connectorType)
          .where(eq(connectorType.connector_type_code, cfg.type))
          .limit(1);

        if (!ctRow) {
          const validTypes = await db.select({ code: connectorType.connector_type_code }).from(connectorType);
          const validList = validTypes.map((t) => t.code).join(", ");
          console.error(`\n  ✗ Invalid connector type "${cfg.type}" for connector "${cfg.code}".`);
          console.error(`    Valid types: ${validList}`);
          console.error(`    Fix your .env.connectors file and restart.\n`);
          process.exit(1);
        }

        const [row] = await db.insert(connector).values({
          connector_code: cfg.code,
          connector_name: cfg.name,
          connector_description: cfg.description ?? null,
          connector_type: cfg.type,
          connector_type_id: ctRow?.id ?? null,
          connection_config: JSON.stringify({ connectionString: cfg.connectionString, schemas: cfg.schemas ?? ["public"], catalog: cfg.catalog }),
          display_order: i + 1,
        }).onConflictDoUpdate({
          target: connector.connector_code,
          set: {
            connector_name: cfg.name,
            connector_description: cfg.description ?? null,
            connector_type: cfg.type,
            connector_type_id: ctRow?.id ?? null,
            connection_config: JSON.stringify({ connectionString: cfg.connectionString, schemas: cfg.schemas ?? ["public"], catalog: cfg.catalog }),
            updated_at: new Date(),
          },
        }).returning({ id: connector.connector_id, code: connector.connector_code });

        activeCodes.push(cfg.code);

        // Link to industry sector
        if (cfg.industrySector) {
          const [sector] = await db
            .select({ id: industrySector.industry_sector_id })
            .from(industrySector)
            .where(eq(industrySector.sector_code, cfg.industrySector))
            .limit(1);

          if (sector) {
            const dbName = cfg.connectionString.split("/").pop()?.split("?")[0] ?? "unknown";
            await db.insert(catalogDatabase).values({
              connector_id: row.id, database_name: dbName, database_type: cfg.type.toUpperCase(), industry_sector_id: sector.id,
            }).onConflictDoUpdate({
              target: [catalogDatabase.connector_id, catalogDatabase.database_name],
              set: { industry_sector_id: sector.id, database_type: cfg.type.toUpperCase(), updated_at: new Date() },
            });
          }
        }
      }
    } catch (err) {
      console.error("[INIT] Failed to parse CONNECTORS from .env.connectors:", err instanceof Error ? err.message : err);
    }
  }

  return activeCodes;
}
