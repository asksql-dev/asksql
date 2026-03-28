/**
 * AskSQL API Server
 *
 * Not a BI tool, not a SQL editor, not a data catalog, not a chatbot.
 * It's Google. For your database.
 */

import "dotenv/config";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { AskSQL, db } from "../core/index.js";
import * as schema from "../core/db/schema.js";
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
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { setupScheduler } from "../core/scheduler/setup.js";
import { registerAskSQLInstance, getActiveConnectors } from "../core/scheduler/jobs/instance-registry.js";

// ---------------------------------------------------------------------------
// Initialize ALL connectors from ask_connector table
// ---------------------------------------------------------------------------

interface ConnectorInstance {
  connectorId: bigint;
  code: string;
  name: string;
  description: string;
  schemas: string[];
  asksql: AskSQL;
}

const connectors = new Map<string, ConnectorInstance>();
const connectorsByDbId = new Map<string, ConnectorInstance>(); // bigint ID → instance (O(1) lookup)

// Validate AI API key at startup — fail fast if missing or invalid
if (!process.env.AI_API_KEY) {
  console.error("\n  ✗ AI_API_KEY is not set in .env. Server cannot start without an AI provider.\n");
  process.exit(1);
}

import { AIClient } from "../core/ai/client.js";
const testAI = new AIClient({
  baseUrl: process.env.AI_BASE_URL ?? "https://api.deepseek.com/v1",
  apiKey: process.env.AI_API_KEY,
  model: process.env.AI_MODEL ?? "deepseek-chat",
});
const testResult = await testAI.call([{ role: "user", content: "Say OK" }], false, "startup-check");
if (!testResult.success) {
  console.error(`\n  ✗ AI API key validation failed: ${testResult.error}\n`);
  process.exit(1);
}
console.log("  ✓ AI API key validated");

async function initializeAllConnectors(activeCodes: string[]) {
  if (activeCodes.length === 0) {
    console.warn("\n  ⚠ No connectors defined in .env.connectors.");
    console.warn("  Define connectors in .env.connectors and restart the server.\n");
    return;
  }

  const rows = await db
    .select()
    .from(schema.connector)
    .where(inArray(schema.connector.connector_code, activeCodes))
    .orderBy(schema.connector.display_order);

  const aiConfig = {
    baseUrl: process.env.AI_BASE_URL ?? "https://api.deepseek.com/v1",
    apiKey: process.env.AI_API_KEY as string,
    model: process.env.AI_MODEL ?? "deepseek-chat",
    temperature: Number(process.env.AI_TEMPERATURE ?? 0.3),
    maxTokens: Number(process.env.AI_MAX_TOKENS ?? 2048),
    promptPricePerMillion: Number(process.env.AI_PROMPT_PRICE_PER_MILLION ?? 0.07),
    completionPricePerMillion: Number(process.env.AI_COMPLETION_PRICE_PER_MILLION ?? 0.14),
  };

  for (const row of rows) {
    try {
      const config = JSON.parse(row.connection_config) as {
        connectionString: string;
        schemas?: string[];
        catalog?: string;
      };

      const schemas = config.schemas ?? ["public"];

      const asksql = new AskSQL({
        connector: {
          connectionString: config.connectionString,
          schemas,
          catalog: config.catalog,
        },
        ai: aiConfig,
        connectorId: row.connector_id,
        schemaPrefix: schemas[0],
        safety: {
          maxRows: Number(process.env.MAX_ROWS ?? 5000),
          timeoutMs: Number(process.env.QUERY_TIMEOUT_MS ?? 30000),
          maxRetries: Number(process.env.MAX_RETRIES ?? 2),
        },
      });

      const instance: ConnectorInstance = {
        connectorId: row.connector_id,
        code: row.connector_code,
        name: row.connector_name,
        description: row.connector_description ?? "",
        schemas,
        asksql,
      };
      connectors.set(row.connector_code, instance);
      connectorsByDbId.set(String(row.connector_id), instance);

      // Register for scheduler jobs (context refresh)
      registerAskSQLInstance(row.connector_code, asksql);

      console.log(`  ✓ ${row.connector_code}: ${row.connector_name} (schemas: ${schemas.join(", ")})`);
    } catch (err: unknown) {
      console.error(`  ✗ ${row.connector_code}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Auth Configuration
// ---------------------------------------------------------------------------

const AUTH_MODE = process.env.AUTH_MODE ?? "none"; // "none" or "proxy"
const USER_ID_HEADER = process.env.USER_ID_HEADER ?? "X-User-Id";
const USER_NAME_HEADER = process.env.USER_NAME_HEADER ?? "X-User-Name";
const USER_ROLE_HEADER = process.env.USER_ROLE_HEADER ?? "X-User-Role";
const ADMIN_ROLE_VALUE = process.env.ADMIN_ROLE_VALUE ?? "admin";

function getUserId(c: { req: { header: (name: string) => string | undefined } }): string | undefined {
  return c.req.header(USER_ID_HEADER) || undefined;
}

function isAdmin(c: { req: { header: (name: string) => string | undefined } }): boolean {
  if (AUTH_MODE === "none") return true;
  return c.req.header(USER_ROLE_HEADER) === ADMIN_ROLE_VALUE;
}

function getConnector(code?: string): ConnectorInstance | undefined {
  if (code) return connectors.get(code);
  // If no code specified and there's only one connector, use it
  if (connectors.size === 1) return connectors.values().next().value;
  return undefined;
}

// ---------------------------------------------------------------------------
// Initialize
// ---------------------------------------------------------------------------

// Initialize reference data (upsert — safe to run every startup)
import { initServerData } from "../core/db/init-data.js";
console.log("\n  Initializing data...");
const activeCodes = await initServerData();
console.log("  ✓ Reference data ready");

console.log("  Initializing connectors...");
await initializeAllConnectors(activeCodes);

// Build initial LLM context from persisted catalog (local DB only — no remote discovery)
// Remote discovery happens via REFRESH_CATALOG scheduler job.
if (connectors.size > 0) {
  console.log("  Building AI context from catalog (all connectors in parallel)...");
  await Promise.allSettled(
    Array.from(connectors.entries()).map(async ([code, conn]) => {
      try {
        await conn.asksql.refreshContext();
        const contextSize = Buffer.byteLength(conn.asksql.getSchemaContext(), "utf8");
        const sizeStr = contextSize > 1024 * 1024
          ? `${(contextSize / 1024 / 1024).toFixed(1)} MB`
          : contextSize > 1024
            ? `${(contextSize / 1024).toFixed(1)} KB`
            : `${contextSize} bytes`;
        console.log(`  ✓ ${code}: context ready (${sizeStr})`);
      } catch (err: unknown) {
        console.error(`  ✗ ${code}: context build failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    })
  );
}

// ---------------------------------------------------------------------------
// Hono App
// ---------------------------------------------------------------------------

const app = new Hono();
app.use("/*", cors({
  origin: process.env.CORS_ORIGIN ?? "http://localhost:3001",
}));

// Security headers
app.use("/*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("X-XSS-Protection", "1; mode=block");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});

// List all available connectors
app.get("/api/connectors", (c) => {
  if (connectors.size === 0) {
    return c.json({
      connectors: [],
      message: "No Data Store connectors defined. Please define at least 1 connector in .env.connectors and restart the server.",
    });
  }
  return c.json({
    connectors: Array.from(connectors.values()).map((conn) => ({
      code: conn.code,
      name: conn.name,
      description: conn.description,
      schemas: conn.schemas,
    })),
  });
});

app.get("/api/health", async (c) => {
  const code = c.req.query("connector");
  const conn = getConnector(code);
  if (!conn) {
    return c.json({ success: false, error: "Connector not found" }, 404);
  }
  const health = await conn.asksql.healthCheck();
  return c.json(health);
});

app.post("/api/ask", async (c) => {
  const body = await c.req.json<{ question: string; connector?: string; maxRows?: number }>();

  if (!body.question || body.question.trim().length < 3 || body.question.length > 10000) {
    return c.json({ success: false, error: "Question must be between 3 and 10,000 characters" }, 400);
  }

  if (connectors.size === 0) {
    return c.json({
      success: false,
      error: "No Data Store connectors defined. Please define at least 1 connector in .env.connectors and restart the server.",
    }, 503);
  }

  const conn = getConnector(body.connector);
  if (!conn) {
    if (body.connector) {
      return c.json({ success: false, error: `Connector '${body.connector}' not found` }, 404);
    }
    return c.json({
      success: false,
      error: "Multiple connectors available. Please specify which one.",
      connectors: Array.from(connectors.keys()),
    }, 400);
  }

  const userId = getUserId(c);
  try {
    const result = await conn.asksql.ask(body.question, { maxRows: Math.max(1, Math.min(body.maxRows ?? 5000, 10000)), userId });
    return c.json({ ...result, connector: conn.code, userId: userId ?? "anonymous" });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ success: false, error: message }, 500);
  }
});

app.post("/api/generate", async (c) => {
  const body = await c.req.json<{ question: string; connector?: string }>();

  if (!body.question || body.question.trim().length < 3 || body.question.length > 10000) {
    return c.json({ success: false, error: "Question must be between 3 and 10,000 characters" }, 400);
  }

  const conn = getConnector(body.connector);
  if (!conn) {
    return c.json({ success: false, error: "Connector not found" }, 404);
  }

  try {
    const result = await conn.asksql.generateSQL(body.question);
    return c.json({ success: true, ...result, connector: conn.code });
  } catch (err: unknown) {
    return c.json({ success: false, error: (err instanceof Error ? err.message : String(err)) }, 500);
  }
});

app.get("/api/schema", async (c) => {
  const code = c.req.query("connector");
  const conn = getConnector(code);
  if (!conn) {
    return c.text("Connector not found", 404);
  }
  return c.text(conn.asksql.getSchemaContext());
});

// Query history — returns server-side history if user is authenticated,
// otherwise returns empty (UI falls back to localStorage)
app.get("/api/history", async (c) => {
  const userId = getUserId(c);
  const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") ?? 20))) || 20;
  const connectorCode = c.req.query("connector");

  if (!userId) {
    return c.json({ authenticated: false, history: [] });
  }

  // Build WHERE conditions
  const conditions = [eq(schema.queryLog.user_id, userId)];
  if (connectorCode) {
    const conn = connectors.get(connectorCode);
    if (conn) {
      conditions.push(eq(schema.queryLog.connector_id, conn.connectorId));
    }
  }

  const rows = await db
    .select({
      id: schema.queryLog.query_log_id,
      question: schema.queryLog.question,
      sql: schema.queryLog.generated_sql,
      success: schema.queryLog.success,
      rowCount: schema.queryLog.row_count,
      totalTimeMs: schema.queryLog.total_time_ms,
      connectorId: schema.queryLog.connector_id,
      createdAt: schema.queryLog.created_at,
    })
    .from(schema.queryLog)
    .where(and(...conditions))
    .orderBy(desc(schema.queryLog.created_at))
    .limit(limit);

  // Map connector IDs to codes
  const history = rows.map((r) => {
    const conn = connectorsByDbId.get(String(r.connectorId));
    return {
      id: String(r.id),
      question: r.question,
      sql: r.sql,
      success: r.success === "Y",
      rowCount: r.rowCount,
      totalTimeMs: r.totalTimeMs,
      connector: conn?.code ?? "unknown",
      createdAt: r.createdAt,
    };
  });

  return c.json({ authenticated: true, userId, history });
});

// ---------------------------------------------------------------------------
// Auth API
// ---------------------------------------------------------------------------

app.get("/api/auth/me", (c) => {
  if (AUTH_MODE === "none") {
    return c.json({ authMode: "none", role: "admin", isAdmin: true });
  }
  const userId = c.req.header(USER_ID_HEADER) || undefined;
  const userName = c.req.header(USER_NAME_HEADER) || undefined;
  const userRole = c.req.header(USER_ROLE_HEADER) || "user";
  return c.json({
    authMode: "proxy",
    userId,
    userName,
    role: userRole,
    isAdmin: userRole === ADMIN_ROLE_VALUE,
  });
});

// ---------------------------------------------------------------------------
// Admin API — role-gated in proxy mode
// ---------------------------------------------------------------------------

app.use("/api/admin/*", async (c, next) => {
  if (AUTH_MODE === "proxy" && !isAdmin(c)) {
    return c.json({ success: false, error: "Forbidden: admin role required" }, 403);
  }
  await next();
});

app.get("/api/admin/overview", async (c) => {
  // Active connectors with catalog stats
  const activeRows = await getActiveConnectors();
  const activeIds = activeRows.map((r) => r.connector_id);
  const connectorRows = activeRows.map((r) => ({
    code: r.connector_code,
    name: r.connector_name,
    type: r.connector_type,
  }));

  // Single query to get last refresh for all connectors (replaces N+1 pattern)
  const allRefreshes = activeIds.length > 0
    ? await db.execute(sql`
        SELECT DISTINCT ON (connector_id)
          connector_id, refresh_status, started_at, duration_ms, tables_found, columns_found
        FROM ask.ask_catalog_refresh_log
        WHERE connector_id = ANY(ARRAY[${sql.join(activeIds, sql`, `)}]::BIGINT[])
        ORDER BY connector_id, started_at DESC
      `) as Array<Record<string, unknown>>
    : [];

  const refreshByConnector = new Map(
    allRefreshes.map((r) => [String(r.connector_id), {
      status: r.refresh_status as string,
      startedAt: r.started_at as string,
      durationMs: r.duration_ms as number,
      tables: r.tables_found as number,
      columns: r.columns_found as number,
    }]),
  );

  const connectorStats = connectorRows.map((row) => {
    const conn = connectors.get(row.code);
    const lastRefresh = refreshByConnector.get(String(conn?.connectorId)) ?? null;
    return { ...row, initialized: !!conn, lastRefresh };
  });

  // Scheduler jobs
  const jobs = await db.execute(sql`
    SELECT j.scheduler_job_code AS code,
           j.scheduler_job_name AS name,
           j.is_enabled AS enabled,
           j.interval_seconds,
           j.timeout_seconds,
           j.next_run_at,
           r.scheduler_job_status_code AS last_status,
           r.started_at AS last_run_at,
           r.duration_ms AS last_duration_ms,
           r.records_processed AS last_records,
           r.output_message AS last_output
    FROM ask.ask_sched_job j
    LEFT JOIN LATERAL (
      SELECT * FROM ask.ask_sched_job_run
      WHERE scheduler_job_id = j.scheduler_job_id
      ORDER BY started_at DESC LIMIT 1
    ) r ON true
    ORDER BY j.scheduler_job_code
  `);

  // Event queue counts by status
  const eventCounts = await db.execute(sql`
    SELECT event_status AS status, COUNT(*) AS count
    FROM ask.ask_evt_q
    GROUP BY event_status
    ORDER BY event_status
  `);

  // Query stats (active connectors only)
  const queryStats = activeIds.length > 0
    ? (await db
        .select({
          total_queries: sql<number>`COUNT(*)`,
          successful: sql<number>`COUNT(*) FILTER (WHERE ${schema.queryLog.success} = 'Y')`,
          failed: sql<number>`COUNT(*) FILTER (WHERE ${schema.queryLog.success} = 'N')`,
          avg_time_ms: sql<number>`ROUND(AVG(${schema.queryLog.total_time_ms}))`,
          total_cost: sql<number>`ROUND(SUM(CAST(${schema.queryLog.estimated_cost} AS NUMERIC)), 4)`,
        })
        .from(schema.queryLog)
        .where(inArray(schema.queryLog.connector_id, activeIds))
      )[0]
    : {};

  // Recent queries (active connectors only)
  const recentQueries = activeIds.length > 0
    ? await db
        .select({
          question: schema.queryLog.question,
          success: schema.queryLog.success,
          rowCount: schema.queryLog.row_count,
          totalTimeMs: schema.queryLog.total_time_ms,
          createdAt: schema.queryLog.created_at,
          userId: schema.queryLog.user_id,
        })
        .from(schema.queryLog)
        .where(inArray(schema.queryLog.connector_id, activeIds))
        .orderBy(desc(schema.queryLog.created_at))
        .limit(10)
    : [];

  return c.json({
    connectors: connectorStats,
    jobs,
    eventQueue: eventCounts,
    queryStats: queryStats ?? {},
    recentQueries,
  });
});

// Daily token usage by connector
app.get("/api/admin/token-usage", async (c) => {
  const page = Math.max(0, Number(c.req.query("page") ?? 0));
  const pageSize = Math.min(100, Math.max(1, Number(c.req.query("pageSize") ?? 10)));

  const activeConnectorRows = await getActiveConnectors();
  const activeConnectorIds = activeConnectorRows.map((r) => r.connector_id);

  const rows = activeConnectorIds.length > 0
    ? await db
        .select({
          usage_date: schema.tokenUsageDaily.usage_date,
          feature: schema.tokenUsageDaily.feature,
          query_count: schema.tokenUsageDaily.query_count,
          prompt_tokens: schema.tokenUsageDaily.prompt_tokens,
          completion_tokens: schema.tokenUsageDaily.completion_tokens,
          estimated_cost_cents: schema.tokenUsageDaily.estimated_cost_cents,
          connector_code: schema.connector.connector_code,
          connector_name: schema.connector.connector_name,
        })
        .from(schema.tokenUsageDaily)
        .leftJoin(schema.connector, eq(schema.tokenUsageDaily.connector_id, schema.connector.connector_id))
        .where(inArray(schema.tokenUsageDaily.connector_id, activeConnectorIds))
        .orderBy(desc(schema.tokenUsageDaily.usage_date), schema.connector.connector_code)
        .limit(pageSize)
        .offset(page * pageSize)
    : [];

  const totalCount = activeConnectorIds.length > 0
    ? await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(schema.tokenUsageDaily)
        .where(inArray(schema.tokenUsageDaily.connector_id, activeConnectorIds))
    : [{ count: 0 }];

  return c.json({
    rows,
    total: Number(totalCount[0]?.count ?? 0),
    page,
    pageSize,
  });
});

// Event queue viewer
app.get("/api/admin/events", async (c) => {
  const page = Math.max(0, Number(c.req.query("page") ?? 0));
  const pageSize = Math.min(100, Math.max(1, Number(c.req.query("pageSize") ?? 20)));

  const rows = await db.execute(sql`
    SELECT
      q.event_queue_id,
      t.event_type_code,
      t.event_type_name,
      q.event_status,
      q.event_payload,
      q.received_at,
      q.processing_started_at,
      q.processed_at,
      q.retry_count,
      q.error_message,
      q.processing_message
    FROM ask.ask_evt_q q
    JOIN ask.ask_evt_typ t ON q.event_type_id = t.event_type_id
    ORDER BY q.received_at DESC
    LIMIT ${pageSize} OFFSET ${page * pageSize}
  `);

  const [countRow] = await db.execute(sql`
    SELECT COUNT(*) AS total FROM ask.ask_evt_q
  `) as Record<string, unknown>[];

  return c.json({
    rows,
    total: Number(countRow?.total ?? 0),
    page,
    pageSize,
  });
});

// Toggle job enabled/disabled
app.post("/api/admin/jobs/:code/toggle", async (c) => {
  const code = c.req.param("code");
  const [job] = await db
    .select({ id: schema.schedulerJob.scheduler_job_id, enabled: schema.schedulerJob.is_enabled })
    .from(schema.schedulerJob)
    .where(eq(schema.schedulerJob.scheduler_job_code, code))
    .limit(1);

  if (!job) return c.json({ success: false, error: "Job not found" }, 404);

  const newEnabled = job.enabled === "Y" ? "N" : "Y";
  await db
    .update(schema.schedulerJob)
    .set({ is_enabled: newEnabled, updated_at: new Date(), updated_by: "ADMIN" })
    .where(eq(schema.schedulerJob.scheduler_job_id, job.id));

  return c.json({ code, enabled: newEnabled === "Y" });
});

// Trigger manual job run
app.post("/api/admin/jobs/:code/run", async (c) => {
  const code = c.req.param("code");
  await db
    .update(schema.schedulerJob)
    .set({ next_run_at: new Date(), updated_at: new Date(), updated_by: "ADMIN" })
    .where(eq(schema.schedulerJob.scheduler_job_code, code));

  return c.json({ code, triggered: true });
});

// Serve React UI in production
// Serve React UI in production (Vite builds to dist/ui from project root)
const uiDistPath = resolve(process.cwd(), "dist/ui");
if (existsSync(uiDistPath)) {
  app.use("/*", serveStatic({ root: "./dist/ui" }));
  app.get("/*", serveStatic({ root: "./dist/ui", path: "index.html" }));
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

const PORT = Number(process.env.PORT ?? 3001);
const connectorList = Array.from(connectors.values())
  .map((c) => `${c.code} (${c.name})`)
  .join(", ");

const B = "─".repeat(37);
const L = (s: string) => "  │ " + s.padEnd(36) + "│";
console.log([
  "",
  `  ┌${B}┐`,
  L(""),
  L("  AskSQL Server"),
  L("  It's Google for your Data Stores"),
  L(""),
  L(`  Connectors:  ${connectors.size}`),
  L(""),
  `  └${B}┘`,
  "",
  `  http://localhost:${PORT}`,
  `  API: http://localhost:${PORT}/api/ask`,
  "",
].join("\n"));

if (connectors.size === 0) {
  console.log("  ⚠ No connectors. Users will see an error message.\n");
} else {
  console.log(`  ${connectorList}\n`);
}

// Export app for auth proxy to import directly (no HTTP between proxy and backend)
export { app };

// In proxy mode, don't start HTTP server — the auth proxy serves everything
if (AUTH_MODE === "proxy") {
  console.log(`\n  AUTH_MODE=proxy — port ${PORT} disabled. Use the auth proxy instead.`);
  console.log(`  Start proxy: npm run auth-proxy\n`);
} else {
  serve({ fetch: app.fetch, port: PORT });
}

// Start scheduler (catalog refresh, event processing, maintenance)
if (process.env.SCHEDULER_ENABLED !== "false") {
  setupScheduler().catch((err) => {
    console.error("  ⚠ Scheduler failed to start:", err.message);
  });
}

// Graceful shutdown — stop scheduler, release port, exit
import { stopScheduler } from "../core/scheduler/engine.js";
const shutdown = () => {
  stopScheduler();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
