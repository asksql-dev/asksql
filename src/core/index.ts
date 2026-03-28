// ---------------------------------------------------------------------------
// @asksql/core — public API
//
// Not a BI tool, not a SQL editor, not a data catalog, not a chatbot.
// It's Google. For your database.
// ---------------------------------------------------------------------------

// Main class
export { AskSQL } from "./asksql.js";
export type { AskSQLConfig, AskSQLResult, GenerateSQLResult, QueryResult } from "./asksql.js";

// Connector interface & registry
export type {
  AskSQLConnector,
  ConnectorType,
  SQLDialect,
  SQLDialectHints,
  DiscoveryOptions,
  ExecuteOptions,
  RawQueryResult,
  ConnectionTestResult,
} from "./connector/interface.js";

export {
  registerConnector,
  createConnector,
  detectConnectorType,
  listConnectors,
} from "./connector/registry.js";

// Discovery types (Layer 2 → Layer 1 contract)
export type {
  DiscoveredDatabase,
  DiscoveredSchema,
  DiscoveredTable,
  DiscoveredColumn,
  DiscoveredPrimaryKey,
  DiscoveredUniqueConstraint,
  DiscoveredForeignKey,
  DiscoveredIndex,
  DiscoveredPartitionInfo,
  DiscoveredColumnSample,
  SampleCollectionRequest,
  SampleCollectionResult,
  CatalogRefreshSummary,
  LLMContext,
} from "./connector/discovery-types.js";

// Catalog Manager (Layer 1)
export { CatalogManager } from "./catalog/catalog-manager.js";

// AI client
export { AIClient } from "./ai/client.js";
export type { AIConfig, ChatMessage, AICallResult, TokenUsage } from "./ai/client.js";

// Abbreviation resolver
export { buildReverseMap, mergeMaps } from "./abbreviation/map.js";
export { tokenize, tokenizeRaw } from "./abbreviation/tokenizer.js";
export { matchNames } from "./abbreviation/matcher.js";
export type { MatchItem, MatchResult } from "./abbreviation/matcher.js";

// SQL validator
export { validateSql } from "./validator/sql-validator.js";
export type { SqlValidationResult } from "./validator/sql-validator.js";

// Database (internal schema for AskSQL's own data)
export { db, queryClient } from "./db/index.js";
