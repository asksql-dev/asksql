import { describe, it, expect } from "vitest";
import { validateSql } from "./sql-validator.js";

describe("validateSql", () => {
  // ── Empty / whitespace ──────────────────────────────────────────
  it("rejects empty string", () => {
    expect(validateSql("")).toEqual({ safe: false, reason: "Empty SQL" });
  });

  it("rejects whitespace-only input", () => {
    expect(validateSql("   ")).toEqual({ safe: false, reason: "Empty SQL" });
  });

  it("rejects null-ish input", () => {
    expect(validateSql(undefined as unknown as string)).toEqual({ safe: false, reason: "Empty SQL" });
  });

  // ── Valid queries ───────────────────────────────────────────────
  it("allows simple SELECT", () => {
    expect(validateSql("SELECT * FROM users")).toEqual({ safe: true });
  });

  it("allows WITH (CTE) query", () => {
    expect(validateSql("WITH cte AS (SELECT 1) SELECT * FROM cte")).toEqual({ safe: true });
  });

  it("allows lowercase select", () => {
    expect(validateSql("select id from users")).toEqual({ safe: true });
  });

  it("allows trailing semicolon", () => {
    expect(validateSql("SELECT 1;")).toEqual({ safe: true });
  });

  // ── Must start with SELECT/WITH ─────────────────────────────────
  it("rejects INSERT", () => {
    const result = validateSql("INSERT INTO users VALUES (1)");
    expect(result.safe).toBe(false);
    expect(result.reason).toBe("Only SELECT queries are allowed");
  });

  it("rejects arbitrary text", () => {
    const result = validateSql("SHOW TABLES");
    expect(result.safe).toBe(false);
  });

  // ── Blocked keywords ────────────────────────────────────────────
  const blockedKeywords = [
    "DROP", "DELETE", "INSERT", "UPDATE", "ALTER", "TRUNCATE",
    "CREATE", "GRANT", "REVOKE", "COPY", "EXECUTE", "CALL",
    "VACUUM", "CLUSTER", "REINDEX", "EXPLAIN",
  ];

  for (const kw of blockedKeywords) {
    it(`blocks ${kw} keyword in SELECT`, () => {
      const result = validateSql(`SELECT * FROM users; ${kw} TABLE users`);
      expect(result.safe).toBe(false);
    });
  }

  // ── Blocked keywords inside quotes (false positive prevention) ──
  it("allows blocked keyword inside single-quoted string", () => {
    expect(validateSql("SELECT * FROM zones WHERE name = 'DROP Zone'")).toEqual({ safe: true });
  });

  it("allows blocked keyword inside double-quoted identifier", () => {
    expect(validateSql('SELECT "DELETE" FROM users')).toEqual({ safe: true });
  });

  it("allows blocked keyword inside backtick-quoted identifier", () => {
    expect(validateSql("SELECT `UPDATE` FROM users")).toEqual({ safe: true });
  });

  // ── Blocked functions ───────────────────────────────────────────
  const blockedFunctions = [
    "pg_sleep", "dblink", "lo_import", "lo_export",
    "pg_read_file", "pg_write_file", "xp_cmdshell", "sp_executesql",
  ];

  for (const fn of blockedFunctions) {
    it(`blocks ${fn} function`, () => {
      const result = validateSql(`SELECT ${fn}(1)`);
      expect(result.safe).toBe(false);
      expect(result.reason).toBe("Blocked function detected");
    });
  }

  // ── System schema blocking (dialect-specific) ───────────────────
  it("blocks PG_CATALOG access for postgresql", () => {
    const result = validateSql("SELECT * FROM pg_catalog.pg_tables", "postgresql");
    expect(result.safe).toBe(false);
    expect(result.reason).toContain("PG_CATALOG");
  });

  it("blocks SYS schema for plsql (Oracle)", () => {
    const result = validateSql("SELECT * FROM SYS.DUAL", "plsql");
    expect(result.safe).toBe(false);
    expect(result.reason).toContain("SYS");
  });

  it("blocks MYSQL schema for mysql", () => {
    const result = validateSql("SELECT * FROM mysql.user", "mysql");
    expect(result.safe).toBe(false);
    expect(result.reason).toContain("MYSQL");
  });

  it("blocks SYS schema for tsql (SQL Server)", () => {
    const result = validateSql("SELECT * FROM sys.tables", "tsql");
    expect(result.safe).toBe(false);
    expect(result.reason).toContain("SYS");
  });

  it("does not block SYSDATE for plsql (function, not schema.dot)", () => {
    expect(validateSql("SELECT SYSDATE FROM DUAL", "plsql")).toEqual({ safe: true });
  });

  it("does not block system schemas for bigquery (empty list)", () => {
    expect(validateSql("SELECT * FROM dataset.table", "bigquery")).toEqual({ safe: true });
  });

  it("does not block system schemas for snowflake (empty list)", () => {
    expect(validateSql("SELECT * FROM db.schema.table", "snowflake")).toEqual({ safe: true });
  });

  // ── Statement chaining ──────────────────────────────────────────
  it("blocks semicolons mid-query", () => {
    const result = validateSql("SELECT 1; SELECT 2");
    expect(result.safe).toBe(false);
    expect(result.reason).toBe("Multiple statements not allowed");
  });

  it("allows semicolons inside quoted strings", () => {
    expect(validateSql("SELECT * FROM users WHERE name = 'a;b'")).toEqual({ safe: true });
  });

  // ── Default dialect ─────────────────────────────────────────────
  it("defaults to postgresql dialect", () => {
    const result = validateSql("SELECT * FROM pg_catalog.pg_tables");
    expect(result.safe).toBe(false);
    expect(result.reason).toContain("PG_CATALOG");
  });
});
