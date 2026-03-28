# AskSQL

![Version](https://img.shields.io/badge/version-1.0.0-blue)
![CI](https://github.com/asksql-dev/asksql/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-green)

> Not a BI tool, not a SQL editor, not a data catalog, not a chatbot.
> **It's Google. For your Data Stores.**

One search bar. Type a question in plain English. Get data from any database.

---

## What Is AskSQL?

AskSQL is an open-source NL-to-SQL engine that converts natural language questions into SQL queries across **10 database platforms** — from a single search bar.

Ask "show me all customers with orders over $1000" and AskSQL generates the correct SQL, executes it, and returns results. It works with abbreviated enterprise column names (`CUST_ID`, `TXN_AMT`), learns from its own mistakes, and gets smarter with every query.

### Supported Platforms

| Platform | Driver | Protocol |
|----------|--------|----------|
| **PostgreSQL** | postgres.js | Native |
| **MySQL / MariaDB** | mysql2 | Native |
| **Oracle** | oracledb (thin mode) | Native |
| **SQL Server** | mssql/tedious | TDS |
| **Snowflake** | snowflake-sdk | Native |
| **Google BigQuery** | @google-cloud/bigquery | REST API |
| **Amazon Redshift** | pg (node-postgres) | PG wire |
| **Databricks** | @databricks/sql | Thrift |
| **Dremio** | postgres.js / REST API | PG wire (local) / REST (cloud) |
| **Teradata** | teradatasql | Native |

### Key Features

- **10 database platforms** from one search bar
- **AI Self-Diagnosis** — the AI teaches itself to avoid SQL errors (unique to AskSQL)
- **Abbreviated column support** — auto-resolves `CUST_ID` to "customer", `TXN_AMT` to "transaction amount"
- **Auto-retry with self-correction** — SQL errors are fixed automatically
- **6-layer AI context** — schema, FKs, samples, descriptions, abbreviations, learned warnings
- **Any AI provider** — DeepSeek, OpenAI, Claude, Ollama, or any OpenAI-compatible endpoint
- **Zero infrastructure** — no Docker, no vector database, no Python. Just `npm install` and go
- **Admin dashboard** — connectors, scheduler, event queue, query stats, token usage
- **MIT license** — fully open source

---

## Quick Start

### Prerequisites

- **Node.js** 20+ (LTS recommended)
- **PostgreSQL** 14+ (for AskSQL's internal catalog — not your data)
- **AI API key** (DeepSeek, OpenAI, or any OpenAI-compatible provider)

### 1. Install

```bash
git clone https://github.com/asksql-dev/asksql.git
cd asksql
npm install
```

### 2. Create AskSQL Database

Create a PostgreSQL database for AskSQL's internal catalog:

```sql
CREATE DATABASE asksql;
```

AskSQL automatically creates its schema (`ask`) and all 30 tables on first startup.

### 3. Configure Environment

Copy the example files and edit:

```bash
cp .env.example .env
cp .env.connectors.example .env.connectors
```

**`.env`** — Core settings:

```bash
# AskSQL Database (PostgreSQL)
DATABASE_URL=postgres://postgres:yourpassword@localhost:5432/asksql

# AI Provider (any OpenAI-compatible endpoint)
AI_API_KEY=your-api-key-here
AI_BASE_URL=https://api.deepseek.com/v1
AI_MODEL=deepseek-chat
```

**`.env.connectors`** — Your data store connections:

```json
CONNECTORS='[
  {
    "code": "MY_POSTGRES",
    "name": "My PostgreSQL",
    "type": "postgresql",
    "connectionString": "postgres://user:pass@host:5432/mydb",
    "schemas": ["public"],
    "industrySector": "GENERAL"
  },
  {
    "code": "MY_MYSQL",
    "name": "My MySQL",
    "type": "mysql",
    "connectionString": "mysql://user:pass@host:3306/mydb",
    "schemas": ["mydb"],
    "industrySector": "GENERAL"
  }
]'
```

### 4. Start

```bash
npm run dev
```

Open `http://localhost:3001` and start asking questions.

---

## First Boot Timeline

Understanding what happens when AskSQL starts for the first time is critical for deployment planning.

```
0s     Server starts
       ├── AI API key validated
       ├── Database schema created (ask.*)
       ├── Reference data seeded (connector types, industry sectors, abbreviations)
       ├── Connectors initialized from .env.connectors
       └── AI context built from local catalog (empty on first boot)

~5s    Scheduler fires first tick (5-second tick loop)
       ├── REFRESH_CATALOG job fires immediately (next_run_at = NOW())
       ├── Connects to ALL configured data stores in sequence
       ├── Discovers schemas, tables, columns, PKs, FKs, indexes
       └── Persists everything to local PostgreSQL catalog

1-5m   Catalog refresh completes (depends on number of connectors)
       ├── REFRESH_LLM_CONTEXT runs automatically
       ├── 6-layer AI context built for each connector
       └── Full schema knowledge available for all queries

5m+    System fully operational
       ├── All queries use complete schema context
       ├── AI Self-Diagnosis active (learns from every error)
       ├── Catalog refreshes every 24 hours automatically
       └── Sample collection runs every 24 hours
```

**During the first 1-5 minutes** (before catalog refresh completes), queries still work — the AI relies on its own training knowledge with empty catalog context. Accuracy improves significantly once the catalog is populated.

**After the first boot**, subsequent restarts are instant — the catalog is already in PostgreSQL and context builds from local data only (no remote connections).

---

## Connector Configuration

### Connection String Formats

```bash
# PostgreSQL
postgres://user:pass@host:5432/database

# MySQL / MariaDB
mysql://user:pass@host:3306/database

# Oracle
oracle://user:pass@host:1521/service_name

# SQL Server
mssql://user:pass@host:1433/database

# Snowflake
snowflake://user:pass@account/database[/warehouse]

# Google BigQuery
bigquery://project-id?keyFile=/path/to/service-account.json

# Amazon Redshift
redshift://user:pass@cluster.region.redshift.amazonaws.com:5439/database

# Databricks
databricks://token:dapi_xxx@hostname/sql/1.0/warehouses/warehouse_id

# Dremio (Cloud)
dremio://token:PAT@api.dremio.cloud/source?projectId=xxx

# Dremio (Self-hosted)
dremio://user:pass@host:31010/catalog

# Teradata
teradata://user:pass@host/database?encryptdata=true
```

### Connector Options

```json
{
  "code": "UNIQUE_CODE",
  "name": "Display Name",
  "description": "Optional description",
  "type": "postgresql|mysql|oracle|mssql|snowflake|bigquery|redshift|databricks|dremio|teradata",
  "connectionString": "driver://...",
  "schemas": ["schema1", "schema2"],
  "catalog": "optional_catalog_override",
  "industrySector": "GENERAL|FINANCIAL_SERVICES|HEALTHCARE|..."
}
```

**One connector per database** or **one connector per schema** — your choice:

```json
// Option A: One connector, multiple schemas
{
  "code": "REDSHIFT",
  "name": "Redshift",
  "schemas": ["tpch", "analytics"]
}

// Option B: Separate connectors per schema (separate search contexts)
{
  "code": "RS_TPCH",
  "name": "Redshift TPCH",
  "schemas": ["tpch"]
},
{
  "code": "RS_ANALYTICS",
  "name": "Redshift Analytics",
  "schemas": ["analytics"]
}
```

---

## AI Provider Configuration

AskSQL works with **any OpenAI-compatible API endpoint**. Configure in `.env`:

```bash
# DeepSeek (recommended — best price/performance)
AI_BASE_URL=https://api.deepseek.com/v1
AI_MODEL=deepseek-chat

# OpenAI
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o

# Claude (via OpenAI-compatible proxy)
AI_BASE_URL=https://your-claude-proxy/v1
AI_MODEL=claude-sonnet-4-20250514

# Ollama (local, free)
AI_BASE_URL=http://localhost:11434/v1
AI_MODEL=llama3

# Any other OpenAI-compatible endpoint
AI_BASE_URL=https://your-endpoint/v1
AI_MODEL=your-model
```

---

## AI Self-Diagnosis

AskSQL's most innovative feature. When a query fails and the AI self-corrects on retry, AskSQL asks the AI:

> "Here is the SQL you used. Here is the error. Here is the corrected SQL. **How would you like me to remind you next time?**"

The AI writes its own reminder, which is persisted and injected into future prompts. Every mistake makes every future query smarter.

**Example:** On Teradata, the AI tried `INFORMATION_SCHEMA.TABLES` (doesn't exist). After self-correcting to `DBC.TablesV`, the AI wrote:

> *"Teradata does not use standard INFORMATION_SCHEMA views; instead query system tables directly from DBC schema like DBC.TablesV for metadata."*

Next query: zero retries. The AI remembered its own lesson.

This works across all 10 platforms. An Oracle error teaches all Oracle connectors. A Snowflake error teaches all Snowflake connectors. No human intervention needed.

See [Technical Design — AI Self-Diagnosis](docs/ASKSQL_TECHNICAL_DESIGN.md#12-ai-self-diagnosis-ai-teaches-ai) for the full architecture of this feature.

---

## Architecture

```
src/
  core/                    — AskSQL engine
    abbreviation/          — Abbreviation maps, tokenizer, Bayesian learner
    ai/                    — OpenAI-compatible HTTP client with retry
    catalog/               — CatalogManager, persister, 6-layer context builder
    connector/             — Connector interface, discovery types, registry
    db/                    — Drizzle ORM schema (30 tables), seed scripts
    events/                — Event queue (dispatcher, handlers)
    executor/              — Query executor with timeout + LIMIT safety
    scheduler/             — Job scheduler engine (7 jobs)
    validator/             — SQL safety validator (blocks DDL/DML)
  connectors/
    postgres/              — PostgreSQL connector
    mysql/                 — MySQL / MariaDB connector
    oracle/                — Oracle connector (thin mode)
    mssql/                 — SQL Server connector
    snowflake/             — Snowflake connector
    bigquery/              — Google BigQuery connector
    redshift/              — Amazon Redshift connector
    databricks/            — Databricks connector
    dremio/                — Dremio connector (Cloud + Software)
    teradata/              — Teradata connector
  server/                  — Hono API server + Admin endpoints
  ui/                      — React frontend (Vite)
```

### 6-Layer AI Context

| Layer | Source | Purpose |
|-------|--------|---------|
| 1. Schema DDL | Auto-discovered | Table/column structure |
| 2. FK Relationships | Auto-discovered | JOIN path guidance |
| 3. Sample Values | Collected (scheduler) | Exact value matching |
| 4. Descriptions | Auto-discovered | Column semantics |
| 5. Abbreviation Guide | Pre-built + learned | Enterprise column name resolution |
| 6. SQL Warnings | AI Self-Diagnosis | Error prevention (learned from retries) |

---

## Admin Dashboard

Access at `http://localhost:3001/#admin`

- **Connectors** — Status, last refresh, table/column counts
- **Query Stats** — Total queries, success rate, avg time, total cost
- **Scheduler Jobs** — Enable/disable, run manually, view history
- **Event Queue** — Processing status, AI-provided reminders
- **Token Usage** — Daily AI cost tracking by connector

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | required | PostgreSQL connection for AskSQL catalog |
| `AI_API_KEY` | required | AI provider API key |
| `AI_BASE_URL` | `https://api.deepseek.com/v1` | AI endpoint URL |
| `AI_MODEL` | `deepseek-chat` | AI model name |
| `AI_MAX_TOKENS` | `2048` | Max tokens in AI response |
| `AI_TEMPERATURE` | `0.3` | AI temperature (0=deterministic, 1=creative) |
| `PORT` | `3001` | Server port |
| `MAX_ROWS` | `5000` | Default max rows per query |
| `QUERY_TIMEOUT_MS` | `30000` | Query timeout in ms |
| `MAX_RETRIES` | `2` | Auto-retry attempts on SQL error |
| `COLUMN_SAMPLE_DISTINCT_MAX` | `10` | Max distinct values to collect per column |
| `SCHEDULER_ENABLED` | `true` | Enable/disable scheduler |
| `USER_ID_HEADER` | `X-User-Id` | HTTP header for user identity |

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/ask` | Ask a question (NL → SQL → results) |
| `POST` | `/api/generate` | Generate SQL only (no execution) |
| `GET` | `/api/connectors` | List available connectors |
| `GET` | `/api/schema?connector=CODE` | View AI context for a connector |
| `GET` | `/api/health?connector=CODE` | Health check (DB + AI) |
| `GET` | `/api/history` | Query history (authenticated users) |
| `GET` | `/api/auth/me` | Current user identity and role |
| `GET` | `/api/admin/overview` | Admin dashboard data |
| `GET` | `/api/admin/events` | Event queue viewer |
| `GET` | `/api/admin/token-usage` | Token usage tracking |
| `POST` | `/api/admin/jobs/:code/toggle` | Enable/disable scheduler job |
| `POST` | `/api/admin/jobs/:code/run` | Trigger manual job execution |

---

## Corporate Deployment (Auth Proxy Mode)

AskSQL supports enterprise SSO without any built-in authentication code. Set `AUTH_MODE=proxy` and deploy behind your corporate reverse proxy (nginx, Apache, Kong, Azure AD Proxy, AWS ALB, etc.).

```
User → Corporate SSO/LDAP → Reverse Proxy → AskSQL
                                   │
                           Injects headers:
                           X-User-Id: jsmith
                           X-User-Name: John Smith
                           X-User-Role: admin
```

Configure in `.env`:

```bash
AUTH_MODE=proxy
USER_ID_HEADER=X-User-Id
USER_NAME_HEADER=X-User-Name
USER_ROLE_HEADER=X-User-Role
ADMIN_ROLE_VALUE=admin
```

**What changes in proxy mode:**
- Admin dashboard restricted to users with the admin role
- Admin nav button hidden for non-admin users
- All queries logged with authenticated user ID
- Query history served from server-side (per user)

**What AskSQL does NOT do:** No user database, no password storage, no login page, no token management. All authentication is the reverse proxy's responsibility.

See [Technical Design — Deployment Modes](docs/ASKSQL_TECHNICAL_DESIGN.md#13-deployment-modes--individual-vs-corporate) for reverse proxy examples (nginx, Azure AD, AWS ALB).

---

## Documentation

- [Technical Design](docs/ASKSQL_TECHNICAL_DESIGN.md) — Full architecture, 6-layer context, event system, competitive analysis

---

## Contributing

We welcome bug reports, feature requests, and contributions!

- **Bug Reports** — [Open an issue](https://github.com/asksql-dev/asksql/issues) with steps to reproduce
- **Feature Requests** — [Open an issue](https://github.com/asksql-dev/asksql/issues) describing the use case
- **Questions** — Email asksql.dev@gmail.com

If you'd like to contribute code, please fork the repo, create a branch, and submit a pull request.

---

## License

MIT — see [LICENSE](LICENSE)

## Contact

asksql.dev@gmail.com

---

*AskSQL — It's Google. For your Data Stores.*
