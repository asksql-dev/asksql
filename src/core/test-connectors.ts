/**
 * AskSQL Connector Test Suite
 *
 * Automated end-to-end testing for all active connectors.
 * For each connector:
 *   1. Discovers schema (tables, columns, PKs, FKs, samples)
 *   2. AI generates diverse natural language queries based on real schema
 *   3. Runs each query through ask() and evaluates results
 *   4. Reports per-connector scorecard + overall summary
 *
 * Side effect: retries that succeed trigger SQL_ERROR_LEARNED,
 * building the error pattern database organically.
 *
 * Usage: npx tsx src/core/test-connectors.ts [connector_code ...]
 *        npx tsx src/core/test-connectors.ts           # all active connectors
 *        npx tsx src/core/test-connectors.ts TD_VAL PG  # specific connectors only
 */

import "dotenv/config";
import { AskSQL, db } from "./index.js";
import * as schema from "./db/schema.js";
import { AIClient } from "./ai/client.js";
import { inArray } from "drizzle-orm";
import { writeFileSync } from "node:fs";

// Register all connectors
import "../connectors/postgres/index.js";
import "../connectors/oracle/index.js";
import "../connectors/mssql/index.js";
import "../connectors/databricks/index.js";
import "../connectors/snowflake/index.js";
import "../connectors/bigquery/index.js";
import "../connectors/dremio/index.js";
import "../connectors/redshift/index.js";
import "../connectors/mysql/index.js";
import "../connectors/teradata/index.js";

// ── Types ──────────────────────────────────────────────────────────

interface TestQuery {
  category: string;
  question: string;
}

interface TestResult {
  question: string;
  category: string;
  success: boolean;
  rowCount: number;
  retries: number;
  totalTimeMs: number;
  estimatedCost: number;
  sql: string | null;
  error?: string;
}

interface ConnectorReport {
  connectorCode: string;
  connectorName: string;
  connectorType: string;
  schemas: string[];
  tableCount: number;
  totalQueries: number;
  passed: number;
  failed: number;
  successRate: number;
  totalRetries: number;
  totalTimeMs: number;
  totalCost: number;
  results: TestResult[];
}

// ── AI Query Generator ─────────────────────────────────────────────

const QUERY_CATEGORIES = [
  "simple_lookup",
  "aggregation",
  "multi_table_join",
  "filter_with_values",
  "sorting_and_limiting",
  "distinct_values",
  "group_by_having",
  "count_and_stats",
];

async function generateTestQueries(
  ai: AIClient,
  schemaContext: string,
  connectorType: string,
  targetCount: number = 15,
): Promise<TestQuery[]> {
  const prompt = `You are a QA tester for a natural language to SQL system. You will generate test queries that a real business user would type into a search bar.

DATABASE TYPE: ${connectorType}

SCHEMA:
${schemaContext.substring(0, 6000)}

Generate exactly ${targetCount} natural language questions that a business user would ask about this data. Each question should be plain English — NO SQL.

Requirements:
- Cover these categories: ${QUERY_CATEGORIES.join(", ")}
- Use REAL table and column names from the schema above
- Include specific filter values where possible (e.g., actual state codes, status values)
- Vary complexity: some simple single-table, some multi-join
- Questions should be answerable from the schema provided
- Make them sound natural, like a person typing into a search bar

Return JSON array: [{ "category": "simple_lookup", "question": "show me all active customers" }, ...]`;

  const result = await ai.call<TestQuery[]>(
    [{ role: "user", content: prompt }],
    true,
    "test-query-generation",
  );

  if (!result.success || !result.data || !Array.isArray(result.data)) {
    console.warn("  AI query generation failed, using fallback queries");
    return getFallbackQueries();
  }

  return result.data;
}

function getFallbackQueries(): TestQuery[] {
  return [
    { category: "simple_lookup", question: "show me all tables" },
    { category: "count_and_stats", question: "how many rows in each table" },
    { category: "simple_lookup", question: "show me a sample of data from the first table" },
  ];
}

// ── Test Runner ─────────────────────────────────────────────────────

async function testConnector(
  connectorCode: string,
  connectorName: string,
  connectorType: string,
  connectorSchemas: string[],
  asksql: AskSQL,
  ai: AIClient,
): Promise<ConnectorReport> {
  const header = `${connectorCode}: ${connectorName} (${connectorType})`;
  console.log(`\n${"=".repeat(70)}`);
  console.log(`  Testing: ${header}`);
  console.log(`  Schemas: ${connectorSchemas.join(", ")}`);
  console.log(`${"=".repeat(70)}`);

  // Step 1: Health check
  console.log("\n  [1/4] Health check...");
  const health = await asksql.healthCheck();
  if (!health.database.connected) {
    console.log(`  SKIP: Database not reachable`);
    return makeEmptyReport(connectorCode, connectorName, connectorType, connectorSchemas, "Database not reachable");
  }
  if (!health.ai.reachable) {
    console.log(`  SKIP: AI not reachable`);
    return makeEmptyReport(connectorCode, connectorName, connectorType, connectorSchemas, "AI not reachable");
  }
  console.log(`  Database: OK (${health.database.version})`);
  console.log(`  AI: OK`);

  // Step 2: Get schema context (already built from persisted catalog)
  console.log("\n  [2/4] Reading schema context...");
  const schemaContext = asksql.getSchemaContext();
  if (schemaContext === "(not initialized)") {
    console.log("  Schema context not initialized. Refreshing catalog...");
    const catalog = await asksql.refreshCatalog();
    console.log(`  Refreshed: ${catalog.tables} tables, ${catalog.columns} columns`);
  }

  // Count tables from context
  const tableMatches = schemaContext.match(/TABLE:/gi);
  const tableCount = tableMatches?.length ?? 0;
  console.log(`  Schema context: ${schemaContext.length} chars, ~${tableCount} tables`);

  // Step 3: Generate test queries
  console.log("\n  [3/4] Generating test queries...");
  const queries = await generateTestQueries(ai, schemaContext, connectorType);
  console.log(`  Generated ${queries.length} queries across ${new Set(queries.map(q => q.category)).size} categories`);

  // Step 4: Run queries
  console.log(`\n  [4/4] Running ${queries.length} queries...\n`);
  const results: TestResult[] = [];

  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    const prefix = `  [${String(i + 1).padStart(2)}/${queries.length}]`;

    try {
      const result = await asksql.ask(q.question, { maxRows: 100 });

      const testResult: TestResult = {
        question: q.question,
        category: q.category,
        success: result.success,
        rowCount: result.rowCount,
        retries: result.retries,
        totalTimeMs: result.totalTimeMs,
        estimatedCost: result.tokenUsage.estimatedCost,
        sql: result.sql,
        error: result.error,
      };
      results.push(testResult);

      if (result.success) {
        const retryTag = result.retries > 0 ? ` (${result.retries} retries)` : "";
        console.log(`${prefix} PASS  ${result.rowCount} rows, ${result.totalTimeMs}ms${retryTag} | ${q.question}`);
      } else {
        console.log(`${prefix} FAIL  ${result.error?.substring(0, 80)} | ${q.question}`);
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      results.push({
        question: q.question,
        category: q.category,
        success: false,
        rowCount: 0,
        retries: 0,
        totalTimeMs: 0,
        estimatedCost: 0,
        sql: null,
        error: errMsg,
      });
      console.log(`${prefix} ERROR ${errMsg.substring(0, 80)} | ${q.question}`);
    }
  }

  const passed = results.filter(r => r.success).length;
  const failed = results.length - passed;
  const totalRetries = results.reduce((sum, r) => sum + r.retries, 0);
  const totalTimeMs = results.reduce((sum, r) => sum + r.totalTimeMs, 0);
  const totalCost = results.reduce((sum, r) => sum + r.estimatedCost, 0);

  const report: ConnectorReport = {
    connectorCode,
    connectorName,
    connectorType,
    schemas: connectorSchemas,
    tableCount,
    totalQueries: results.length,
    passed,
    failed,
    successRate: results.length > 0 ? Math.round((passed / results.length) * 100) : 0,
    totalRetries,
    totalTimeMs,
    totalCost,
    results,
  };

  // Print scorecard
  console.log(`\n  ${"─".repeat(50)}`);
  console.log(`  ${connectorCode} Scorecard:`);
  console.log(`    Passed:       ${passed}/${results.length} (${report.successRate}%)`);
  console.log(`    Total retries: ${totalRetries}`);
  console.log(`    Total time:    ${(totalTimeMs / 1000).toFixed(1)}s`);
  console.log(`    Total cost:    $${totalCost.toFixed(4)}`);
  if (failed > 0) {
    console.log(`    Failures:`);
    for (const r of results.filter(r => !r.success)) {
      console.log(`      - [${r.category}] "${r.question}"`);
      console.log(`        ${r.error?.substring(0, 120)}`);
    }
  }

  return report;
}

function makeEmptyReport(
  code: string, name: string, type: string, schemas: string[], error: string,
): ConnectorReport {
  return {
    connectorCode: code, connectorName: name, connectorType: type,
    schemas, tableCount: 0, totalQueries: 0, passed: 0, failed: 0,
    successRate: 0, totalRetries: 0, totalTimeMs: 0, totalCost: 0,
    results: [{ question: "(skipped)", category: "health_check", success: false,
      rowCount: 0, retries: 0, totalTimeMs: 0, estimatedCost: 0, sql: null, error }],
  };
}

// ── Main ────────────────────────────────────────────────────────────

async function main() {
  console.log("=".repeat(70));
  console.log("  AskSQL Connector Test Suite");
  console.log("  discover -> generate queries -> run -> evaluate -> report");
  console.log("=".repeat(70));

  // Parse CLI args for optional connector filter
  const filterCodes = process.argv.slice(2).filter(a => !a.startsWith("-"));

  // Initialize reference data
  const { initServerData } = await import("./db/init-data.js");
  const activeCodes = await initServerData();
  console.log(`\n  Active connectors: ${activeCodes.join(", ")}`);

  // Filter if specified
  const codesToTest = filterCodes.length > 0
    ? activeCodes.filter(c => filterCodes.includes(c))
    : activeCodes;

  if (codesToTest.length === 0) {
    console.error("\n  No matching connectors found.");
    process.exit(1);
  }
  console.log(`  Testing: ${codesToTest.join(", ")}`);

  // Load connector rows
  const rows = await db
    .select()
    .from(schema.connector)
    .where(inArray(schema.connector.connector_code, codesToTest))
    .orderBy(schema.connector.display_order);

  // AI client for query generation
  const ai = new AIClient({
    baseUrl: process.env.AI_BASE_URL ?? "https://api.deepseek.com/v1",
    apiKey: process.env.AI_API_KEY!,
    model: process.env.AI_MODEL ?? "deepseek-chat",
    temperature: 0.5,
    maxTokens: 2048,
  });

  const aiConfig = {
    baseUrl: process.env.AI_BASE_URL ?? "https://api.deepseek.com/v1",
    apiKey: process.env.AI_API_KEY!,
    model: process.env.AI_MODEL ?? "deepseek-chat",
    temperature: Number(process.env.AI_TEMPERATURE ?? 0.3),
    maxTokens: Number(process.env.AI_MAX_TOKENS ?? 2048),
    promptPricePerMillion: Number(process.env.AI_PROMPT_PRICE_PER_MILLION ?? 0.07),
    completionPricePerMillion: Number(process.env.AI_COMPLETION_PRICE_PER_MILLION ?? 0.14),
  };

  // Run tests for each connector
  const reports: ConnectorReport[] = [];

  for (const row of rows) {
    const config = JSON.parse(row.connection_config) as {
      connectionString: string;
      schemas?: string[];
      catalog?: string;
    };
    const connectorSchemas = config.schemas ?? ["public"];

    const asksql = new AskSQL({
      connector: {
        connectionString: config.connectionString,
        schemas: connectorSchemas,
        catalog: config.catalog,
      },
      ai: aiConfig,
      connectorId: row.connector_id,
      schemaPrefix: connectorSchemas[0],
      safety: {
        maxRows: 100,
        timeoutMs: Number(process.env.QUERY_TIMEOUT_MS ?? 30000),
        maxRetries: Number(process.env.MAX_RETRIES ?? 2),
      },
    });

    try {
      const report = await testConnector(
        row.connector_code,
        row.connector_name,
        row.connector_type ?? "unknown",
        connectorSchemas,
        asksql,
        ai,
      );
      reports.push(report);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(`\n  FATAL ERROR testing ${row.connector_code}: ${errMsg}`);
      reports.push(makeEmptyReport(
        row.connector_code, row.connector_name,
        row.connector_type ?? "unknown", connectorSchemas, errMsg,
      ));
    } finally {
      await asksql.close().catch(() => {});
    }
  }

  // ── Overall Summary ──────────────────────────────────────────────

  console.log(`\n${"=".repeat(70)}`);
  console.log("  OVERALL SUMMARY");
  console.log(`${"=".repeat(70)}\n`);

  const totalQueries = reports.reduce((s, r) => s + r.totalQueries, 0);
  const totalPassed = reports.reduce((s, r) => s + r.passed, 0);
  const totalFailed = reports.reduce((s, r) => s + r.failed, 0);
  const totalRetries = reports.reduce((s, r) => s + r.totalRetries, 0);
  const totalCost = reports.reduce((s, r) => s + r.totalCost, 0);
  const totalTime = reports.reduce((s, r) => s + r.totalTimeMs, 0);

  // Table header
  console.log(
    "  " +
    "Connector".padEnd(15) +
    "Type".padEnd(12) +
    "Pass".padStart(6) +
    "Fail".padStart(6) +
    "Rate".padStart(7) +
    "Retries".padStart(9) +
    "Time(s)".padStart(10) +
    "Cost".padStart(10),
  );
  console.log("  " + "-".repeat(75));

  for (const r of reports) {
    console.log(
      "  " +
      r.connectorCode.padEnd(15) +
      r.connectorType.padEnd(12) +
      String(r.passed).padStart(6) +
      String(r.failed).padStart(6) +
      `${r.successRate}%`.padStart(7) +
      String(r.totalRetries).padStart(9) +
      (r.totalTimeMs / 1000).toFixed(1).padStart(10) +
      `$${r.totalCost.toFixed(4)}`.padStart(10),
    );
  }

  console.log("  " + "-".repeat(75));
  const overallRate = totalQueries > 0 ? Math.round((totalPassed / totalQueries) * 100) : 0;
  console.log(
    "  " +
    "TOTAL".padEnd(27) +
    String(totalPassed).padStart(6) +
    String(totalFailed).padStart(6) +
    `${overallRate}%`.padStart(7) +
    String(totalRetries).padStart(9) +
    (totalTime / 1000).toFixed(1).padStart(10) +
    `$${totalCost.toFixed(4)}`.padStart(10),
  );

  // Save JSON report
  const reportPath = `test_results/test-connectors-report-${new Date().toISOString().replace(/[:.]/g, "-").substring(0, 19)}.json`;
  writeFileSync(reportPath, JSON.stringify(reports, null, 2));
  console.log(`\n  Report saved: ${reportPath}`);

  console.log(`\n${"=".repeat(70)}\n`);

  // Exit with error code if any failures
  if (totalFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
