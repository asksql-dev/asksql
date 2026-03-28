# AskSQL Technical Design

> Not a BI tool, not a SQL editor, not a data catalog, not a chatbot.
> It's Google. For your Data Stores.

---

## 1. Vision

AskSQL is an open-source, TypeScript-native NL-to-SQL engine that converts plain English questions into accurate SQL queries for any data store. It solves the #1 problem in enterprise NL-to-SQL: **abbreviated column names**.

Enterprise databases use abbreviated column names (`CUST_ID`, `TXN_AMT`, `BIZ_SUB_DOMAIN_NM`). Every existing NL-to-SQL tool fails on these because "customer" and "CUST" have zero string similarity. AskSQL bridges this gap with a 3-layer abbreviation system: pre-built industry maps, Bayesian learning from usage, and AI-powered resolution.

### Core Differentiators

| Feature | Vanna AI | Wren AI | DB-GPT | **AskSQL** |
|---------|---------|---------|--------|-----------|
| Language | Python | Python | Python | **TypeScript** |
| Abbreviated columns | No | Manual | No | **Auto-resolved + self-learning** |
| Infrastructure | Vector DB | Docker stack | Agents + DB | **npm install** |
| Schema from DB | Manual DDL | Manual MDL | Manual | **Auto from catalog** |
| Schema auto-refresh | No | No | No | **Scheduler job (24h)** |
| Multi-connector | No | No | Limited | **Yes** |
| AI provider | OpenAI | OpenAI | Multiple | **Any (OpenAI-compatible)** |
| License | MIT | AGPL | MIT | **MIT** |

### What AskSQL Is NOT

- Not a BI tool (no dashboards, no charts, no drag-and-drop)
- Not a SQL editor (no syntax highlighting, no auto-complete)
- Not a data catalog (no lineage visualization, no governance workflows)
- Not a chatbot (no conversation memory, no follow-up questions)
- It's Google. One search bar. Type a question. Get data.

---

## 2. Architecture

### Project Structure

```
src/
  core/                    — AskSQL engine
    abbreviation/          — Map utilities, tokenizer, matcher, Bayesian learner
    ai/                    — OpenAI-compatible HTTP client with retry
    catalog/               — CatalogManager, persister, 6-layer context builder
    connector/             — Connector interface, discovery types, registry
    db/                    — Drizzle ORM schema (30 tables), seed scripts
    events/                — Event queue (dispatcher, handlers, operations)
      handlers/            — Event handlers (query-complete, sql-error-learned)
    executor/              — Query executor with timeout + LIMIT safety
    scheduler/             — Job scheduler (engine, registry, 8 built-in jobs)
      jobs/                — Refresh catalog, collect samples, aggregate tokens, archive events, process event queue, recover stalled, refresh LLM context, instance registry
    validator/             — SQL safety validator (blocks DROP, system tables)
  connectors/              — 10 platform connectors (discover, samples, execute)
    bigquery/              — Google BigQuery (REST API)
    databricks/            — Databricks (Thrift)
    dremio/                — Dremio (PG wire / REST)
    mssql/                 — SQL Server (TDS)
    mysql/                 — MySQL / MariaDB (Native)
    oracle/                — Oracle (thin mode)
    postgres/              — PostgreSQL (Native)
    redshift/              — Amazon Redshift (PG wire)
    snowflake/             — Snowflake (Native)
    teradata/              — Teradata (Native)
  server/                  — Hono API server (multi-connector, admin, history)
  ui/                      — React frontend (Google-style search + admin page)
    src/components/        — SearchBar, DataGrid, SQLViewer, AdminPage, QueryHistory, MetaLine, ErrorBoundary
drizzle/                   — Database migrations
docs/                      — Design documentation
```

### 2-Layer Connector Architecture

```
Layer 2 (Connector-Specific)         Layer 1 (Common/Core)
┌─────────────────────────┐         ┌──────────────────────────────┐
│ PostgreSQL Connector    │         │ CatalogManager               │
│   discover()            │────────>│   persist to ask_catalog_*   │
│   collectSamples()      │         │   collect column samples     │
│   executeQuery()        │         │   build 6-layer LLM context  │
├─────────────────────────┤         │   detect diffs               │
│ MySQL Connector         │         │   log refresh                │
│   discover()            │────────>│                              │
│   collectSamples()      │         └──────────────────────────────┘
│   executeQuery()        │
├─────────────────────────┤
│ Oracle, BigQuery, etc.  │
└─────────────────────────┘
```

Every new connector only implements Layer 2. Layer 1 is write-once, works for all.

### Full Data Flow

```
1.  User types question → UI sends POST /api/ask { question, connector }
2.  Server routes to correct AskSQL instance (by connector code)
3.  buildSystemPrompt() → reads cached LLM context from memory (0 DB queries)
4.  AI call → DeepSeek/OpenAI receives schema + samples + abbreviations + SQL warnings + question
5.  AI returns { sql, explanation }
6.  SQL validator checks safety (no DROP, no system tables, no DML)
7.  Execute SQL against connector database (READ ONLY transaction)
8.  If error → auto-retry with error feedback (up to MAX_RETRIES)
9.  Return results to UI
10. Async event queue (user never waits):
    a. QUERY_COMPLETE → log to ask_query_log (question, SQL, timing, cost, user ID)
    b. QUERY_COMPLETE → learn abbreviations from successful query (Bayesian)
    c. If succeeded after retries → SQL_ERROR_LEARNED:
       - AI self-diagnoses what went wrong (compares failed SQL vs corrected SQL)
       - AI writes its own reminder in natural language
       - Reminder persisted to ask_sql_error_pattern (per connector type)
    d. Next LLM context refresh → reminder injected into prompt as SQL WARNING
    e. Future queries → AI reads its own reminder → avoids the same mistake
```

### Zero-Query Architecture (Performance)

Every user query reads the AI context from **memory** — zero database queries per question. The context is built and refreshed by background scheduler jobs:

```
SERVER STARTUP
  │
  ├── refreshCatalog() for each connector
  │     └── discover → persist → collectSamples → buildContext
  │         └── context cached in this.llmContext (in memory)
  │
  └── First ask() → reads from memory → instant

EVERY 10 MINUTES (REFRESH_LLM_CONTEXT scheduler job)
  │
  └── refreshContext() for each connector
        └── Rebuilds context from ask_catalog_* tables
        └── Picks up new learned abbreviations
        └── Picks up new AI self-learned SQL warnings (Layer 6)
        └── Updates this.llmContext in memory

EVERY 24 HOURS (REFRESH_CATALOG scheduler job)
  │
  └── refreshCatalog() for each connector
        └── Re-discovers metadata from connector database
        └── Detects new/removed tables and columns
        └── Re-collects column sample values
        └── Rebuilds context
```

---

## 3. AI Context — The 6 Layers

The quality of SQL generation depends entirely on the context provided to the AI. AskSQL builds a 6-layer context from its own database, NOT from the connector at query time.

### Layer 1: Schema DDL (tables + columns + types)

```
hr.employee
  employee_id int8(64,0) (PK) NOT NULL
  employee_pid varchar(255) NOT NULL
  emp_nm varchar(255) NOT NULL
  is_actv bpchar(1) NOT NULL
  dept_id int8(64,0) NOT NULL
```

### Layer 2: FK Relationships

```
FK: hr.employee(dept_id) → hr.department(dept_id)
FK: hr.order(customer_id) → hr.customer(customer_id)
```

### Layer 3: Column Sample Values

```
SAMPLE VALUES (use exact values, do not guess with ILIKE):
  valid_sts_nm: FAILED, PASSED, SKIPPED, WARNING
  is_actv: Y
  pii_ind: N, Y
  data_cntnr_typ_nm: Big Data Zone, Document Store (NoSQL), Event Stream, ...
```

**This is the #1 accuracy booster.** Without samples, the AI guesses `ILIKE '%pass%'`. With samples, it uses `= 'PASSED'`.

### Layer 4: Column Descriptions

```
  biz_domain_nm: "Business domain display name"
  pii_ind: "PII indicator, Y if column contains PII"
```

### Layer 5: Abbreviation Guide

```
ABBREVIATION GUIDE:
DESC = description, NM = name, STS = status, DT = date, AMT = amount,
TXN = transaction, ACCT = account, CPTY = counterparty, ...
CNTNR = container, ENTY = entity, NTFCN = notification  ← learned
```

### Layer 6: SQL Warnings (Learned from Errors)

```
SQL WARNINGS FOR ORACLE:
- Do NOT use LIMIT. Use FETCH FIRST N ROWS ONLY instead.
- Do NOT use ILIKE. Use LOWER(column) LIKE LOWER(pattern) instead.
```

**How it works — AI Self-Diagnosis (AI teaches AI):**

1. AI generates SQL → database rejects it (e.g., Dremio: `"TABLES" is a reserved keyword`)
2. Auto-retry succeeds with corrected SQL (AI self-corrects within the query)
3. `QUERY_COMPLETE` event fires → chains `SQL_ERROR_LEARNED` event
4. **The AI is asked to self-diagnose:** "Here is the SQL that failed, the error, and the corrected SQL. How would you like me to remind you next time to prevent this error?"
5. **AI writes its own reminder** (e.g., "Always quote 'TABLES' in INFORMATION_SCHEMA queries since it's a reserved keyword in Dremio's SQL parser")
6. Reminder persisted to `ask_sql_error_pattern` with AI-authored description
7. Next context refresh → reminder injected into AI prompt as Layer 6 SQL WARNING
8. AI reads its own reminder → never makes that mistake again

**Why AI self-diagnosis is better than heuristic pattern matching:**
- The AI understands its own mistakes better than any regex can
- Reminders are short, specific, and actionable — written in the AI's own language
- Works for ANY error pattern across ANY database — no heuristics to maintain
- One tiny AI call per error, processed async in the event queue — negligible cost
- Fallback to simple heuristic extraction if AI is unavailable

**Connector-type-level sharing:** if ONE Oracle connector learns "no LIMIT", ALL Oracle connectors benefit — across teams, departments, and deployments. Every mistake makes every future query smarter.

### Connector-Type-Specific Prompt Rules

The AI prompt is not universal — rules are tailored per connector type from three sources:

**Source 1: Built-in dialect hints (static, per connector)**

Each connector defines `dialectHints` which control prompt rules:
- `limitSyntax` → Rule #5: "Add LIMIT 1000" (PG) vs "Add FETCH FIRST 1000 ROWS ONLY" (Oracle) vs "Add TOP 1000" (SQL Server)
- `supportsILIKE` → "Use ILIKE" (PG) vs "Use LOWER() LIKE LOWER()" (Oracle/MySQL)
- `currentTimestampFunction` → "NOW()" (PG) vs "SYSTIMESTAMP" (Oracle) vs "GETDATE()" (SQL Server)
- `dateDiffHint` → database-specific date arithmetic guidance
- `booleanLiterals` → "TRUE/FALSE" (PG) vs "'Y'/'N'" (Oracle)

**Source 2: Additional prompt hints (static, per connector)**

Each connector can define `additionalPromptHints[]` — extra rules appended to the prompt:
- Oracle: "Use TO_CHAR() for formatting", "Use NVL() for null handling", "No native BOOLEAN type"
- PostgreSQL: "Use ILIKE for case-insensitive matching", "Use ::TEXT for casting"

**Source 3: Layer 6 SQL warnings (dynamic, learned from errors)**

Stored in `ask_sql_error_pattern` table, grouped by `connector_type_id` FK.
Automatically discovered through the retry feedback loop. No manual configuration needed.

### Where Each Layer Comes From

| Layer | Data Source | Stored In |
|---|---|---|
| Schema DDL | Connector `discover()` | `ask_catalog_table`, `ask_catalog_column` |
| FK relationships | Connector `discover()` | `ask_catalog_constraint`, `ask_catalog_fk_ref` |
| Sample values | Connector `collectSamples()` | `ask_catalog_column_sample` |
| Descriptions | Connector `discover()` | `ask_catalog_column.column_comment` |
| Pre-built abbreviations | `seed-abbreviations.ts` | `ask_abbreviation` (729 entries, 9 sectors) |
| Learned abbreviations | `learner.ts` (auto) | `ask_abbreviation_learned` |
| SQL warnings | Retry error learning (auto) | `ask_sql_error_pattern` |

### Quality Progression

| Context Provided | Expected Accuracy |
|-----------------|-------------------|
| Schema only | ~60% |
| + FK relationships | ~70% |
| + Abbreviation guide | ~75% |
| + Column descriptions | ~80% |
| + Sample values | ~90% |
| + Connector-type-specific rules | ~93% |
| **+ Auto-retry on error** | **~95%+** |
| + SQL error learning (Layer 6) | ~97%+ (improves over time) |

---

## 4. Database Schema (30 Tables)

PostgreSQL database `asksql`, schema `ask`.

### Industry Sector & Abbreviations (2)

| Table | Purpose |
|-------|---------|
| `ask_industry_sector` | 10 industry sectors (UNIVERSAL, FINANCIAL_SERVICES, HEALTHCARE, etc.) |
| `ask_abbreviation` | 729 pre-built abbreviation mappings across 9 sectors |

### Connector Type & Registry (3)

| Table | Purpose |
|-------|---------|
| `ask_connector_type` | Connector type reference (postgresql, mysql, oracle, etc.) |
| `ask_connector` | Registered data store connections |
| `ask_abbreviation_learned` | Bayesian-learned abbreviation mappings from user queries |

### Data Catalog Tables (13)

| Table | Purpose |
|-------|---------|
| `ask_catalog_database` | Database-level metadata per connector |
| `ask_catalog_schema` | Schema-level metadata |
| `ask_catalog_table` | Tables and views |
| `ask_catalog_column` | Columns with types, nullability, defaults |
| `ask_catalog_column_sample` | Sample values for enum-like columns (<=20 distinct) |
| `ask_catalog_constraint` | Unified constraints (PK, FK, UK) |
| `ask_catalog_constraint_col` | Constraint column members |
| `ask_catalog_fk_ref` | FK parent-child constraint links |
| `ask_catalog_index` | Index definitions |
| `ask_catalog_idx_col` | Index column members |
| `ask_catalog_partition` | Partition info |
| `ask_catalog_table_tag` | Table tags/labels |
| `ask_catalog_refresh_log` | Catalog refresh history and diffs |

### Event Queue (4)

| Table | Purpose |
|-------|---------|
| `ask_evt_typ` | Event type registry |
| `ask_evt_sts` | Event status codes |
| `ask_evt_q` | Event queue with retry and exponential backoff |
| `ask_evt_q_arch` | Event archive (>30 days) |

### Job Scheduler (5)

| Table | Purpose |
|-------|---------|
| `ask_sched_job_grp` | Job groups (MAINTENANCE, DISCOVERY) |
| `ask_sched_job_sts` | Job status codes |
| `ask_sched_job` | Job config (interval, timeout, enabled, next_run_at) |
| `ask_sched_job_run` | Job execution history |
| `ask_sched_job_run_dtl` | Structured log lines per job run |

### Query, Token Usage & AI Learning (3)

| Table | Purpose |
|-------|---------|
| `ask_query_log` | Query audit trail (question, SQL, timing, cost, user) |
| `ask_token_usage_daily` | Daily token usage and cost |
| `ask_sql_error_pattern` | AI self-learned SQL warnings per connector type |

### Unified Constraint Model

Follows Oracle/SQL Server pattern — one constraint table with type column, separate column-member and FK-ref tables:

```
ask_catalog_constraint (PK, FK, UK)
  ├── ask_catalog_constraint_col (which columns, with catalog_column_id FK)
  └── ask_catalog_fk_ref (FK-specific: links child constraint → parent constraint)
```

### Platform Mapping

| Platform | database_name | schema_name |
|----------|---------------|-------------|
| PostgreSQL | database | schema |
| MySQL | database | database (no separate schema) |
| Oracle | service name | schema (= user) |
| SQL Server | database | schema |
| BigQuery | project | dataset |
| Snowflake | database | schema |
| Redshift | database | schema |
| Databricks | catalog | schema |
| Dremio | catalog | schema |
| Teradata | database | database (no separate schema) |

---

## 5. Abbreviation System

### 3-Layer Resolution

```
Layer 1: Universal abbreviations (729 pre-built)
         DESC = description, NM = name, STS = status, ...

Layer 2: Industry sector abbreviations
         FINANCIAL_SERVICES: TXN = transaction, CPTY = counterparty, ...
         HEALTHCARE: PT = patient, DX = diagnosis, RX = prescription, ...

Layer 3: Bayesian-learned abbreviations (auto from queries)
         container → cntnr (schema type, evidence >= 1)
         payment → PMT (data type, evidence >= 5)
```

### 9 Industry Sectors (Pre-Seeded)

| Sector | Abbreviations | Examples |
|--------|--------------|----------|
| UNIVERSAL | 155 | DESC, NM, STS, DT, AMT, QTY, ID |
| FINANCIAL_SERVICES | 109 | TXN, CPTY, SETL, ACCT, PNL |
| HEALTHCARE | 123 | PT, DX, RX, ENC, ADM |
| INSURANCE | 56 | POL, CLM, PREM, UW |
| ECOMMERCE_RETAIL | 62 | SKU, INV, PROMO, CART |
| MANUFACTURING | 72 | BOM, WO, MTL, ASSY |
| GOVERNMENT | 50 | AGCY, PRGM, BNFT |
| TELECOM | 50 | SUBSCR, CDR, BW |
| ENERGY | 52 | MTR, KWH, XFMR |

### Bayesian Learning

Two types of learning, different trust thresholds:

**Type 1 — Schema (column names):**
- User says "container" → AI uses column `cntnr`
- Source: `"schema"`, trusted at `evidence_count >= 1`
- Column names are facts — no ambiguity

**Type 2 — Data (WHERE clause values):**
- User says "payment" → AI uses `WHERE txn_cd = 'PMT'`
- Source: `"data"`, trusted at `evidence_count >= 5`
- Data values can be ambiguous — needs confirmation

Confidence = `alpha / (alpha + beta)`. Alpha increments on each confirmation.

The learning runs after every successful query, async, best-effort. Zero configuration — AskSQL gets smarter with usage.

---

## 6. Connector Interface

```typescript
interface AskSQLConnector {
  readonly type: ConnectorType;
  readonly displayName: string;
  readonly dialect: SQLDialect;
  readonly dialectHints: SQLDialectHints;

  testConnection(): Promise<ConnectionTestResult>;
  discover(options?: DiscoveryOptions): Promise<DiscoveredDatabase>;
  collectSamples(requests: SampleCollectionRequest[]): Promise<SampleCollectionResult[]>;
  executeQuery(sql: string, options?: ExecuteOptions): Promise<RawQueryResult>;
  disconnect(): Promise<void>;
  canHandle(connectionString: string): boolean;
}
```

### SQL Dialect Hints

Each connector provides dialect-specific hints to the AI:

```typescript
interface SQLDialectHints {
  identifierQuote: '"' | '`' | '[]';
  limitSyntax: "LIMIT" | "TOP" | "FETCH_FIRST";
  qualificationPattern: "schema.table" | "database.schema.table" | "project.dataset.table";
  supportsILIKE: boolean;
  supportsCTE: boolean;
  supportsWindowFunctions: boolean;
  currentTimestampFunction: string;     // NOW(), GETDATE(), CURRENT_TIMESTAMP
  dateDiffHint: string;
  booleanLiterals: { true: string; false: string };
  additionalPromptHints: string[];
}
```

### Connector Configuration (.env.connectors)

```json
CONNECTORS='[
  {
    "code": "PROD_DB",
    "name": "Production Database",
    "type": "postgresql",
    "connectionString": "postgres://user:pass@host:5432/db",
    "schemas": ["public", "app"],
    "industrySector": "FINANCIAL_SERVICES"
  }
]'
```

---

## 7. Event Queue & Job Scheduler

### Event Queue

Production-grade async event processing with:
- **FOR UPDATE SKIP LOCKED** — distributed-safe batch claiming
- **Promise.allSettled** — parallel event execution
- **Exponential backoff** — `2^retry` minutes between retries
- **Dead letter** — max retries exceeded → FAILED permanently
- **Two-step archival** — INSERT to archive, then DELETE from active (prevents orphans)

### Job Scheduler

5-second tick loop with 7 built-in jobs:

| Job | Interval | Purpose |
|-----|----------|---------|
| PROCESS_EVENT_QUEUE | 10s | Process up to 50 pending events |
| RECOVER_STALLED_EVENTS | 5min | Reset events stuck >10 minutes |
| REFRESH_LLM_CONTEXT | 10min | Rebuild AI context for all connectors |
| ARCHIVE_OLD_EVENTS | 1hr | Archive completed events >30 days |
| REFRESH_CATALOG | 24hr | Re-discover all connectors |
| COLLECT_SAMPLES | 24hr | Collect sample values for low-cardinality columns |
| AGGREGATE_TOKEN_USAGE | 24hr | Summarize daily token usage and cost |

Key patterns:
- **FOR UPDATE SKIP LOCKED** — prevents duplicate execution across instances
- **next_run_at advanced on claim** (not completion) — prevents pile-up
- **Promise.race timeout** — jobs can't run forever
- **Structured logging** — `ctx.log(level, message)` writes to `ask_sched_job_run_dtl`

---

## 8. User Experience

### The Google Principle

One page. One search bar. Type a question. Get data.

- No login required (optional — via company SSO proxy headers)
- No training, no tutorials
- Results in a clean data grid with pagination
- CSV and JSON export

### Page States

1. **Empty** — AskSQL title, search bar, connector hint, search history
2. **Loading** — Progress bar, rotating status words (Thinking, Analyzing, Pondering, ...)
3. **Results** — Meta line (count, time, cost), data grid, View SQL
4. **Error** — Error message, suggestion to rephrase
5. **No connectors** — Setup instructions

### Navigation

Top-right nav bar with pill buttons:
- Home icon — back to search landing
- Gear + Admin — admin dashboard
- Clock + Search History — dropdown with recent queries
- User info — user name/ID dropdown (visible in proxy auth mode only)

### Admin Dashboard

Single page at `#admin` with 5 sections:
- **Connectors** — status, last refresh, table/column count
- **Query Stats** — total queries, success rate, avg time, total AI cost
- **Daily Token Usage** — per-connector token usage and cost breakdown
- **Scheduler Jobs** — enable/disable, interval, Run Now with auto-refresh
- **Event Queue** — counts by status

### User Identity

AskSQL does NOT handle authentication. The company's reverse proxy/SSO injects a user ID header. Configurable via `USER_ID_HEADER` in `.env`.

When authenticated: queries logged with user ID, server-side history.
When anonymous: queries logged as "anonymous", localStorage history.

---

## 9. Configuration

### .env

```bash
# Database
DATABASE_URL=postgres://user:pass@host:5432/asksql
DB_MAX_CONNECTIONS=5               # connection pool size (default: 5)
DB_IDLE_TIMEOUT=20                 # idle connection timeout in seconds (default: 20)
DB_CONNECT_TIMEOUT=5               # connection timeout in seconds (default: 5)

# AI Provider (any OpenAI-compatible endpoint)
AI_API_KEY=your-key
AI_BASE_URL=https://api.deepseek.com/v1
AI_MODEL=deepseek-chat
AI_MAX_TOKENS=2048
AI_TEMPERATURE=0.3
AI_PROMPT_PRICE_PER_MILLION=0.07
AI_COMPLETION_PRICE_PER_MILLION=0.14

# Server
PORT=3001                          # API server port (default: 3001)
CORS_ORIGIN=http://localhost:3001  # allowed CORS origin (default: http://localhost:3001)

# Query
MAX_ROWS=5000
QUERY_TIMEOUT_MS=30000
MAX_RETRIES=2

# Scheduler
SCHEDULER_ENABLED=true
SCHEDULER_TICK_LOOP_DURATION=5     # seconds

# Auth — User Identity
AUTH_MODE=none                     # "none" or "proxy" (default: none)
USER_ID_HEADER=X-User-Id           # header injected by reverse proxy (default: X-User-Id)
USER_NAME_HEADER=X-User-Name       # (default: X-User-Name)
USER_ROLE_HEADER=X-User-Role       # (default: X-User-Role)
ADMIN_ROLE_VALUE=admin             # role value that grants admin access (default: admin)

# Auth — Keycloak (only when AUTH_MODE=proxy)
PROXY_PORT=4001                    # auth proxy listen port (default: 4001)
KEYCLOAK_URL=http://localhost:8080
KEYCLOAK_REALM=asksql
KEYCLOAK_CLIENT_ID=asksql-app
KEYCLOAK_ADMIN_GROUP=APP-AskSQL-Admin
```

### .env.connectors

```json
CONNECTORS='[
  {
    "code": "MY_DB",
    "name": "My Database",
    "description": "Optional description",
    "type": "postgresql",
    "connectionString": "postgres://...",
    "schemas": ["public"],
    "catalog": "my_catalog",
    "industrySector": "GENERAL"
  }
]'
```

Connector fields: `code` (required), `name` (required), `type` (required), `connectionString` (required), `schemas` (optional), `catalog` (optional — for Databricks/Dremio), `description` (optional), `industrySector` (optional).

Supported industry sectors: UNIVERSAL, FINANCIAL_SERVICES, HEALTHCARE, INSURANCE, ECOMMERCE_RETAIL, MANUFACTURING, GOVERNMENT, TELECOM, ENERGY, GENERAL.

---

## 10. SQL Safety

All queries are validated before execution:

1. **SELECT only** — blocks INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE, CREATE, GRANT, REVOKE, COPY, EXECUTE, CALL, VACUUM, CLUSTER, REINDEX, EXPLAIN (13 keywords)
2. **System tables blocked** — pg_catalog, pg_toast, pg_temp (PostgreSQL/Redshift), mysql, performance_schema, sys (MySQL), sys, system (Oracle), sys (SQL Server) — varies by dialect
3. **Read-only transaction** — `SET TRANSACTION READ ONLY` (PostgreSQL, Oracle)
4. **Statement timeout** — configurable per query, default 30s (all connectors)
5. **Lock timeout** — 5 seconds max (PostgreSQL)
6. **Row limit** — LIMIT/TOP/FETCH FIRST injected if not present, default 5000 (all connectors, dialect-aware)
7. **Auto-retry** — if SQL fails, error sent back to AI for self-correction (see below)

### Auto-Retry with AI Self-Correction

One of AskSQL's most powerful features. When AI-generated SQL fails, the error is sent back to the AI so it can learn from its mistake and fix the query — all within a single user request.

```
User asks: "show me orders by market segment"
  │
  ├─ Attempt 0: AI generates SQL
  │   └─ SQL Validator checks → PASS
  │       └─ Execute against DB → FAIL (e.g., "ORA-00942: table or view does not exist")
  │
  ├─ Attempt 1 (auto-retry): AI receives original question + failed SQL + DB error
  │   └─ AI self-corrects: fixes table name, adjusts syntax
  │       └─ SQL Validator checks → PASS
  │           └─ Execute against DB → SUCCESS ✓
  │
  └─ Return results (UI shows "succeeded on retry 1")
```

**Two retry triggers:**
1. **Validation failure** — SQL blocked by safety validator (e.g., uses system table)
   → AI asked to regenerate without the blocked pattern
2. **Execution failure** — SQL passed validation but DB rejected it (e.g., wrong column name, syntax error)
   → AI receives the exact DB error message and asked to fix

**What makes this work:**
- AI keeps full context: schema DDL, FK relationships, sample values, abbreviation guide
- AI sees the exact error message from the database
- AI sees its own failed SQL attempt, so it knows what NOT to do
- Configurable: `MAX_RETRIES` (default 2, so up to 3 total attempts)
- Timeout errors are NOT retried (the query itself is too slow, retrying won't help)

**Impact on accuracy:** Without retry, ~85% success rate. With auto-retry, ~95%+ success rate.

---

## 11. Test Results

Automated test suite (`npm test`) across 11 connectors on 10 database platforms:

| Connector | Platform | Pass Rate | Retries |
|---|---|---|---|
| Oracle XE | Oracle | 100% | 2 |
| AdventureWorks | SQL Server | 100% | 1 |
| MySQL Sakila | MySQL | 100% | 2 |
| PostgreSQL | PostgreSQL | 100% | 2 |
| Databricks Samples | Databricks | 100% | 1 |
| Snowflake TPCH | Snowflake | 100% | 0 |
| Snowflake Analytics | Snowflake | 100% | 1 |
| BigQuery | BigQuery | 93% | 1 |
| Dremio Cloud | Dremio | 100% | 1 |
| Redshift | Redshift | 100% | 0 |
| Teradata VAL | Teradata | 100% | 7 |

**10 out of 11 connectors at 100% success rate.** Each connector tested with 15 AI-generated natural language queries covering single-table, aggregation, multi-join, filtering, sorting, and grouping patterns.

The self-learning loop improves accuracy over time: first run ~87%, after LLM context refresh with learned patterns ~93-100%.

---

## 12. AI Self-Diagnosis: AI Teaches AI

This is AskSQL's most innovative feature. Instead of heuristic pattern matching, the AI **self-diagnoses its own SQL mistakes** and writes its own reminders for future queries. Every mistake makes every future query smarter — persistent memory that compounds over time.

### The Breakthrough Idea

When the AI generates bad SQL, retries, and succeeds, we ask the AI itself:

> "Here is the SQL you used. Here is the error it encountered. Here is the corrected SQL. **How would you like me to remind you next time to prevent this error?**"

The AI writes a short, actionable reminder — in its own language, perfectly tailored to what it needs to hear. This is stored in `ask_sql_error_pattern` and injected into future prompts as Layer 6 SQL WARNINGS.

### Real-World Example: Dremio Reserved Keyword

**Step 1: User asks Dremio Cloud** "can you show me the tables"

AI generates (attempt 0):
```sql
SELECT table_schema, table_name, table_type
FROM INFORMATION_SCHEMA.TABLES
WHERE table_schema = 'tpch_sf1' ORDER BY table_name LIMIT 1000
```

**Result:** Dremio error — `Encountered "TABLES" at line 1, column 68. Was expecting one of: <EOF>, ","...`

**Step 2: Auto-retry** — AI self-corrects (attempt 1):
```sql
SELECT table_schema, table_name, table_type
FROM INFORMATION_SCHEMA."TABLES"
WHERE table_schema = 'tpch_sf1' ORDER BY table_name LIMIT 1000
```

**Result:** Success! 8 rows returned.

**Step 3: AI Self-Diagnosis** — `SQL_ERROR_LEARNED` event handler asks the AI:

The AI responds:
```json
{
  "pattern": "reserved_word_unquoted",
  "reminder": "Always quote the reserved word 'TABLES' when referencing
    INFORMATION_SCHEMA.TABLES in Dremio, as it requires double quotes
    to be recognized as an identifier rather than a keyword."
}
```

**Step 4: Event payload enriched** — original payload preserved, AI reminder added as sibling:
```json
{
  "eventPayload": {
    "connectorType": "dremio",
    "correctedSql": "SELECT ... INFORMATION_SCHEMA.\"TABLES\" ...",
    "failedAttempts": [{ "sql": "...", "error": "..." }]
  },
  "aiProvidedReminder": [
    "[reserved_word_unquoted] Always quote the reserved word 'TABLES'..."
  ]
}
```

**Step 5: Context refresh** — Layer 6 now includes:
```
SQL WARNINGS FOR DREMIO:
- Always quote the reserved word 'TABLES' when referencing INFORMATION_SCHEMA.TABLES
  in Dremio, as it requires double quotes to be recognized as an identifier.
```

**Step 6: User asks the exact same question** — **Zero retries.** AI reads its own reminder and generates correct SQL immediately.

### Why This Is Revolutionary

| Aspect | Traditional Approach | AskSQL AI Self-Diagnosis |
|--------|---------------------|--------------------------|
| Error handling | Hardcoded heuristics/regex | AI writes its own reminders |
| Maintenance | Developers must anticipate every error | Zero maintenance — self-discovering |
| Quality | Only covers patterns developers thought of | Covers ANY error the AI encounters |
| Language | Machine-readable rules | AI-readable reminders in natural language |
| Cost | N/A | One tiny AI call per error (~$0.0001) |

### The Compounding Effect

- **Day 1:** Lots of retries as the system encounters new errors
- **Week 1:** Common errors eliminated across all connector types
- **Month 1:** Retry rate drops dramatically
- **Month 3:** Near-zero retries — the system has learned from hundreds of real-world errors

### Cross-Organization Knowledge Sharing

The learning is **scoped by connector type, not connector instance**:

- Developer in New York hits a Snowflake reserved word → learned for `connector_type = snowflake`
- Analyst in London connects to a different Snowflake account → never sees the error
- DBA in Tokyo adds a new Snowflake connector 6 months later → already knows the rule

One company's mistake teaches every company's connector. No coordination needed. No tickets filed. No documentation written.

### What the AI Can Learn

This isn't limited to reserved keywords. The AI self-diagnosis works for:

- **Syntax errors:** Reserved words, quoting rules, dialect-specific functions
- **Schema errors:** Wrong table names, wrong column references, wrong joins
- **Data value errors:** Incorrect WHERE clause values, wrong enum values
- **Dialect errors:** LIMIT vs FETCH FIRST vs TOP, ILIKE vs LOWER()+LIKE
- **Type errors:** CAST(x AS STRING) vs CAST(x AS VARCHAR) vs ::TEXT
- **Function errors:** LENGTH() vs LEN() vs CHAR_LENGTH(), date function differences
- **Any error that produces a retry** — the system learns from ALL of them

### The Pipeline

```
User Question
     │
     ▼
┌──────────────────┐
│  AI generates SQL│
└────────┬─────────┘
         │
         ▼
┌──────────────────┐      ┌──────────────────────────┐
│  Database rejects│───▶ │  Auto-Retry: AI fixes it │
└────────┬─────────┘      └────────────┬─────────────┘
         │                            │
         ▼                            ▼
┌──────────────────┐     ┌───────────────────────────┐
│  Success (retry 1)│    │  Event: SQL_ERROR_LEARNED │
└────────┬─────────┘     └────────────┬──────────────┘
         │                            │
         │                            ▼
         │               ┌─────────────────────────┐
         │               │  AI Self-Diagnosis:     │
         │               │  "How should I remind   │
         │               │   you next time?"       │
         │               └────────────┬────────────┘
         │                            │
         │                            ▼
         │               ┌─────────────────────────┐
         │               │  Stored: ask_sql_error_ │
         │               │  pattern (per conn type)│
         │               └────────────┬────────────┘
         │                            │
         ▼                            ▼ (context refresh)
┌──────────────────────────────────────────────────┐
│  Next Query: AI reads its own reminder           │
│  → Generates correct SQL on first attempt        │
│  → Zero retries. The system got smarter.         │
└──────────────────────────────────────────────────┘
```

**AI teaching AI** — not just search, but search that gets smarter with every query.

### Competitive Analysis

We researched 14 NL-to-SQL tools, frameworks, and academic papers. No other tool implements the complete 7-step self-learning loop.

| Feature | Vanna | Wren | DB-GPT | Dataherald | LangChain | LlamaIndex | MAGIC | AskSQL |
|---|---|---|---|---|---|---|---|---|
| Auto-retry on error | No | No | Partial | Yes | **Yes** | **Yes** | N/A | **Yes** |
| AI self-diagnoses the error | No | No | No | No | No | No | Yes (offline) | **Yes (runtime)** |
| AI writes own NL rule | No | No | No | No | No | No | Yes (offline) | **Yes (runtime)** |
| Rule persisted to DB | No | No | No | No | No | No | No | **Yes** |
| Rule injected in future prompts | Partial | No | No | Partial | No | Static | Yes | **Yes** |
| Runtime learning (no ground truth) | No | No | No | No | No | No | **No** | **Yes** |
| Full 7-step cycle | No | No | No | No | No | No | No | **Yes** |

Key differentiators vs closest competitor (MAGIC, AAAI 2025):
- MAGIC operates offline on training data with ground-truth SQL
- AskSQL learns from **live production errors** — no training data, no ground truth, no pre-deployment step

### References

- [MAGIC: Generating Self-Correction Guideline for In-Context Text-to-SQL (AAAI 2025)](https://arxiv.org/html/2406.12692v1)
- [Memo-SQL: Structured Decomposition and Experience-Driven Self-Correction](https://arxiv.org/abs/2601.10011)
- [SQL-of-Thought: Multi-agentic Text-to-SQL with Guided Error Correction](https://arxiv.org/html/2509.00581v2)
- [DIN-SQL: Decomposed In-Context Learning with Self-Correction](https://arxiv.org/abs/2304.11015)
- [OpenAI: Inside Our In-House Data Agent](https://openai.com/index/inside-our-in-house-data-agent/)
- [Vanna AI](https://vanna.ai) | [Wren AI](https://getwren.ai) | [DB-GPT](https://github.com/eosphoros-ai/DB-GPT) | [Dataherald](https://dataherald.readthedocs.io)

*Research conducted March 2026.*

---

## 13. Deployment Modes — Individual vs Corporate

AskSQL supports two deployment modes controlled by a single environment variable. The goal: zero authentication code in AskSQL while being enterprise-ready.

### Mode 1: Individual (`AUTH_MODE=none`)

Default mode. No authentication, no role checks. Every user has full access to both the search page and admin dashboard. Perfect for:
- Individual developers querying their own databases
- Personal projects and learning
- Local development and testing

This is how AskSQL works today — no changes needed.

### Mode 2: Corporate (`AUTH_MODE=proxy`)

AskSQL is deployed behind a corporate reverse proxy (nginx, Apache, Kong, Azure AD Proxy, AWS ALB, etc.) that handles authentication via LDAP, SSO, OAuth, or SAML. AskSQL does NOT implement authentication — it trusts the proxy and reads user identity from HTTP headers.

**How it works:**

```
User → Corporate SSO/LDAP → Reverse Proxy → AskSQL
                                   │
                           Injects headers:
                           X-User-Id: jsmith
                           X-User-Name: John Smith
                           X-User-Role: admin
```

**Header configuration (`.env`):**

```bash
AUTH_MODE=proxy                    # Enable proxy auth mode
USER_ID_HEADER=X-User-Id          # Header containing user ID
USER_NAME_HEADER=X-User-Name      # Header containing display name
USER_ROLE_HEADER=X-User-Role      # Header containing role
ADMIN_ROLE_VALUE=admin             # Value that grants admin access
```

### Behavior by Mode

| Area | `none` (Individual) | `proxy` (Corporate) |
|------|--------------------|--------------------|
| Home page (search) | Everyone | Everyone (authenticated by proxy) |
| Admin page | Everyone | Only users with admin role |
| Admin link in UI | Always visible | Hidden for non-admin users |
| Query log `user_id` | null | From `X-User-Id` header |
| `/api/admin/*` routes | No checks | Returns 403 if not admin |
| Search history | localStorage | Server-side, per user |

### API Middleware (proxy mode)

```
Every request:
  1. Read X-User-Id, X-User-Name, X-User-Role from headers
  2. Attach to request context (available to all handlers)
  3. Log user_id with every query

Admin routes only:
  4. Check X-User-Role === ADMIN_ROLE_VALUE
  5. If not admin → 403 Forbidden
```

### What AskSQL Does NOT Do

- No user database or user table
- No password storage or management
- No token generation or session management
- No LDAP/SSO/OAuth client implementation
- No login page or login flow

All of this is the responsibility of the corporate reverse proxy.

### Why This Design

| Approach | Pros | Cons |
|----------|------|------|
| Built-in auth (JWT, sessions) | Self-contained | Must maintain auth code, security vulnerabilities, password management |
| Auth library (Passport, Auth.js) | Feature-rich | Heavy dependency, complex config, still need user DB |
| **Proxy header trust (our approach)** | **Zero auth code, works with any SSO** | **Requires reverse proxy in corporate** |

This is the same pattern used by Grafana, Apache Superset, Airflow, and many other open-source tools deployed in enterprise environments. It's the simplest approach that works for both individual and corporate users with zero code duplication.

### Corporate Deployment Guide (for IT teams)

```
1. Deploy AskSQL on internal server (Docker or Node.js)
2. Set AUTH_MODE=proxy in .env
3. Configure reverse proxy to:
   a. Authenticate users via corporate LDAP/SSO
   b. Forward these headers to AskSQL:
      - X-User-Id: authenticated username
      - X-User-Name: display name
      - X-User-Role: "admin" or "user"
   c. Block direct access to AskSQL port (only proxy can reach it)
4. Map admin role to appropriate LDAP group
5. Done — no AskSQL-specific user setup needed
```

### Reverse Proxy Examples

**nginx + LDAP:**
```nginx
location / {
    auth_request /auth;
    proxy_pass http://asksql:3001;
    proxy_set_header X-User-Id $remote_user;
    proxy_set_header X-User-Name $http_x_display_name;
    proxy_set_header X-User-Role $http_x_user_role;
}
```

**Azure AD Application Proxy:**
- Automatically injects `X-MS-CLIENT-PRINCIPAL-NAME` and group claims
- Map header names in AskSQL `.env` to match Azure's headers

**AWS ALB + Cognito:**
- ALB authenticates via Cognito, injects `x-amzn-oidc-data`
- Parse JWT claims in a lightweight middleware or Lambda@Edge
