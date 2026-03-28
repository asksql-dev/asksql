/**
 * Connector Tests — canHandle(), dialectHints, constructor validation
 *
 * Tests all 10 connectors in a single file using data-driven patterns.
 * Each connector is tested for:
 *   1. canHandle() — positive and negative cases
 *   2. dialectHints — correct values per dialect
 *   3. Constructor — throws on missing connectionString
 */
import { describe, it, expect } from "vitest";

import { PostgresConnector } from "./postgres/connector.js";
import { MySQLConnector } from "./mysql/connector.js";
import { OracleConnector } from "./oracle/connector.js";
import { MSSQLConnector } from "./mssql/connector.js";
import { SnowflakeConnector } from "./snowflake/connector.js";
import { BigQueryConnector } from "./bigquery/connector.js";
import { RedshiftConnector } from "./redshift/connector.js";
import { DatabricksConnector } from "./databricks/connector.js";
import { DremioConnector } from "./dremio/connector.js";
import { TeradataConnector } from "./teradata/connector.js";

// ── Connector specs for data-driven tests ─────────────────────────

const connectorSpecs = [
  {
    name: "PostgreSQL",
    Cls: PostgresConnector,
    validUrls: ["postgres://user:pass@host:5432/db", "postgresql://user:pass@host/db"],
    invalidUrls: ["mysql://host/db", "oracle://host/db"],
    hints: {
      identifierQuote: '"' as const,
      limitSyntax: "LIMIT" as const,
      supportsILIKE: true,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "TRUE",
      booleanFalse: "FALSE",
      qualificationPattern: "schema.table" as const,
    },
  },
  {
    name: "MySQL",
    Cls: MySQLConnector,
    validUrls: ["mysql://user:pass@host:3306/db"],
    invalidUrls: ["postgres://host/db", "oracle://host/db"],
    hints: {
      identifierQuote: "`" as const,
      limitSyntax: "LIMIT" as const,
      supportsILIKE: false,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "TRUE",
      booleanFalse: "FALSE",
      qualificationPattern: "schema.table" as const,
    },
  },
  {
    name: "Oracle",
    Cls: OracleConnector,
    validUrls: ["oracle://user:pass@host:1521/service"],
    invalidUrls: ["postgres://host/db", "mysql://host/db"],
    hints: {
      identifierQuote: '"' as const,
      limitSyntax: "FETCH_FIRST" as const,
      supportsILIKE: false,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "'Y'",
      booleanFalse: "'N'",
      qualificationPattern: "schema.table" as const,
    },
  },
  {
    name: "SQL Server",
    Cls: MSSQLConnector,
    validUrls: ["mssql://user:pass@host:1433/db", "sqlserver://user:pass@host:1433/db"],
    invalidUrls: ["postgres://host/db", "mysql://host/db"],
    hints: {
      identifierQuote: "[]" as const,
      limitSyntax: "TOP" as const,
      supportsILIKE: false,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "1",
      booleanFalse: "0",
      qualificationPattern: "schema.table" as const,
    },
  },
  {
    name: "Snowflake",
    Cls: SnowflakeConnector,
    validUrls: ["snowflake://user:pass@account/db"],
    invalidUrls: ["postgres://host/db", "mysql://host/db"],
    hints: {
      identifierQuote: '"' as const,
      limitSyntax: "LIMIT" as const,
      supportsILIKE: true,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "TRUE",
      booleanFalse: "FALSE",
      qualificationPattern: "schema.table" as const,
    },
  },
  {
    name: "BigQuery",
    Cls: BigQueryConnector,
    validUrls: ["bigquery://project-id?keyFile=/path/key.json"],
    invalidUrls: ["postgres://host/db", "mysql://host/db"],
    hints: {
      identifierQuote: "`" as const,
      limitSyntax: "LIMIT" as const,
      supportsILIKE: false,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "TRUE",
      booleanFalse: "FALSE",
      qualificationPattern: "schema.table" as const,
    },
  },
  {
    name: "Redshift",
    Cls: RedshiftConnector,
    validUrls: ["redshift://user:pass@host:5439/db"],
    invalidUrls: ["mysql://host/db", "oracle://host/db"],
    hints: {
      identifierQuote: '"' as const,
      limitSyntax: "LIMIT" as const,
      supportsILIKE: true,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "TRUE",
      booleanFalse: "FALSE",
      qualificationPattern: "schema.table" as const,
    },
  },
  {
    name: "Databricks",
    Cls: DatabricksConnector,
    validUrls: ["databricks://token:dapi_xxx@host/sql/1.0/warehouses/wh"],
    invalidUrls: ["postgres://host/db", "mysql://host/db"],
    hints: {
      identifierQuote: "`" as const,
      limitSyntax: "LIMIT" as const,
      supportsILIKE: false,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "TRUE",
      booleanFalse: "FALSE",
      qualificationPattern: "schema.table" as const,
    },
  },
  {
    name: "Dremio",
    Cls: DremioConnector,
    validUrls: ["dremio://user:pass@host:31010/catalog"],
    invalidUrls: ["postgres://host/db", "mysql://host/db"],
    hints: {
      identifierQuote: '"' as const,
      limitSyntax: "LIMIT" as const,
      supportsILIKE: false,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "TRUE",
      booleanFalse: "FALSE",
      qualificationPattern: "schema.table" as const,
    },
  },
  {
    name: "Teradata",
    Cls: TeradataConnector,
    validUrls: ["teradata://user:pass@host/db"],
    invalidUrls: ["postgres://host/db", "mysql://host/db"],
    hints: {
      identifierQuote: '"' as const,
      limitSyntax: "TOP" as const,
      supportsILIKE: false,
      supportsCTE: true,
      supportsWindowFunctions: true,
      booleanTrue: "1",
      booleanFalse: "0",
      qualificationPattern: "schema.table" as const,
    },
  },
];

// ── Data-driven tests ─────────────────────────────────────────────

for (const spec of connectorSpecs) {
  describe(`${spec.name} Connector`, () => {
    // Create an instance for canHandle and dialectHints tests
    const instance = new spec.Cls({
      connectionString: spec.validUrls[0],
    });

    describe("canHandle()", () => {
      for (const url of spec.validUrls) {
        it(`accepts ${url.split("://")[0]}://`, () => {
          expect(instance.canHandle(url)).toBe(true);
        });
      }

      for (const url of spec.invalidUrls) {
        it(`rejects ${url.split("://")[0]}://`, () => {
          expect(instance.canHandle(url)).toBe(false);
        });
      }
    });

    describe("dialectHints", () => {
      it("has correct identifierQuote", () => {
        expect(instance.dialectHints.identifierQuote).toBe(spec.hints.identifierQuote);
      });

      it("has correct limitSyntax", () => {
        expect(instance.dialectHints.limitSyntax).toBe(spec.hints.limitSyntax);
      });

      it("has correct supportsILIKE", () => {
        expect(instance.dialectHints.supportsILIKE).toBe(spec.hints.supportsILIKE);
      });

      it("has correct supportsCTE", () => {
        expect(instance.dialectHints.supportsCTE).toBe(spec.hints.supportsCTE);
      });

      it("has correct supportsWindowFunctions", () => {
        expect(instance.dialectHints.supportsWindowFunctions).toBe(spec.hints.supportsWindowFunctions);
      });

      it("has correct booleanLiterals", () => {
        expect(instance.dialectHints.booleanLiterals.true).toBe(spec.hints.booleanTrue);
        expect(instance.dialectHints.booleanLiterals.false).toBe(spec.hints.booleanFalse);
      });

      it("has correct qualificationPattern", () => {
        expect(instance.dialectHints.qualificationPattern).toBe(spec.hints.qualificationPattern);
      });
    });

    it("throws when connectionString is missing", () => {
      expect(() => new spec.Cls({})).toThrow("requires a connectionString");
    });
  });
}
