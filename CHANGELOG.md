# Changelog

All notable changes to AskSQL will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-03-29

### Added

- **10 database connectors** — PostgreSQL, MySQL, Oracle, SQL Server, Snowflake, BigQuery, Redshift, Databricks, Dremio, Teradata
- **6-layer AI context** — schema DDL, FK relationships, sample values, column descriptions, abbreviation guide, SQL warnings
- **AI self-diagnosis** — the AI teaches itself to avoid SQL errors, learned reminders persist across queries
- **Auto-retry with self-correction** — SQL errors are fixed automatically (up to 2 retries)
- **729 pre-built abbreviations** across 9 industry sectors (Financial Services, Healthcare, Insurance, etc.)
- **Bayesian abbreviation learning** — automatically learns new abbreviations from usage
- **Admin dashboard** — connectors, scheduler jobs, event queue, query stats, token usage
- **7 built-in scheduler jobs** — catalog refresh, sample collection, LLM context refresh, token aggregation, event processing, stalled recovery, archival
- **Event queue** — async processing with FOR UPDATE SKIP LOCKED, exponential backoff, dead letter, two-step archival
- **Corporate auth proxy mode** — Keycloak SSO integration via reverse proxy headers
- **SQL safety validator** — SELECT-only, 13 blocked keywords, blocked functions, system schema protection, statement chaining prevention
- **CSV and JSON export** — one-click data export from results
- **Any AI provider** — DeepSeek, OpenAI, Claude (via proxy), Ollama, or any OpenAI-compatible endpoint
- **295 automated tests** — Vitest unit tests + React Testing Library UI tests
- **MIT license** — fully open source
