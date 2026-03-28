import { describe, it, expect, vi } from "vitest";
import { executeQuery } from "./query-executor.js";
import type { AskSQLConnector, RawQueryResult } from "../connector/interface.js";

function createMockConnector(overrides?: Partial<AskSQLConnector>): AskSQLConnector {
  return {
    type: "postgresql",
    displayName: "Test PostgreSQL",
    dialect: "postgresql",
    dialectHints: {
      identifierQuote: '"',
      limitSyntax: "LIMIT",
      qualificationPattern: "schema.table",
      supportsILIKE: true,
      supportsCTE: true,
      supportsWindowFunctions: true,
      currentTimestampFunction: "NOW()",
      dateDiffHint: "",
      booleanLiterals: { true: "TRUE", false: "FALSE" },
      additionalPromptHints: [],
    },
    testConnection: vi.fn(),
    discover: vi.fn(),
    collectSamples: vi.fn(),
    executeQuery: vi.fn().mockResolvedValue({
      rows: [{ id: 1, name: "test" }],
      columns: [{ name: "id", type: "int" }, { name: "name", type: "varchar" }],
      rowCount: 1,
      truncated: false,
      executionTimeMs: 42,
    } satisfies RawQueryResult),
    disconnect: vi.fn(),
    canHandle: vi.fn().mockReturnValue(true),
    ...overrides,
  };
}

describe("executeQuery", () => {
  it("executes valid SQL and returns structured result", async () => {
    const connector = createMockConnector();
    const result = await executeQuery(connector, "SELECT * FROM users");

    expect(result.success).toBe(true);
    expect(result.rows).toEqual([{ id: 1, name: "test" }]);
    expect(result.columns).toHaveLength(2);
    expect(result.rowCount).toBe(1);
    expect(result.executionTimeMs).toBe(42);
  });

  it("rejects invalid SQL without calling connector", async () => {
    const connector = createMockConnector();
    const result = await executeQuery(connector, "DROP TABLE users");

    expect(result.success).toBe(false);
    expect(result.error).toContain("SQL validation failed");
    expect(connector.executeQuery).not.toHaveBeenCalled();
  });

  it("passes maxRows and timeoutMs to connector", async () => {
    const connector = createMockConnector();
    await executeQuery(connector, "SELECT 1", { maxRows: 100, timeoutMs: 5000 });

    expect(connector.executeQuery).toHaveBeenCalledWith("SELECT 1", {
      maxRows: 100,
      timeoutMs: 5000,
    });
  });

  it("uses default maxRows (5000) and timeoutMs (30000)", async () => {
    const connector = createMockConnector();
    await executeQuery(connector, "SELECT 1");

    expect(connector.executeQuery).toHaveBeenCalledWith("SELECT 1", {
      maxRows: 5000,
      timeoutMs: 30000,
    });
  });

  it("skips validation when skipValidation is true", async () => {
    const connector = createMockConnector();
    const result = await executeQuery(connector, "EXPLAIN SELECT 1", {
      skipValidation: true,
    });

    expect(result.success).toBe(true);
    expect(connector.executeQuery).toHaveBeenCalled();
  });

  it("returns error when connector throws", async () => {
    const connector = createMockConnector({
      executeQuery: vi.fn().mockRejectedValue(new Error("Connection timeout")),
    });

    const result = await executeQuery(connector, "SELECT 1");

    expect(result.success).toBe(false);
    expect(result.error).toBe("Connection timeout");
    expect(result.rows).toEqual([]);
    expect(result.rowCount).toBe(0);
  });

  it("propagates truncated flag", async () => {
    const connector = createMockConnector({
      executeQuery: vi.fn().mockResolvedValue({
        rows: [],
        columns: [],
        rowCount: 5001,
        truncated: true,
        executionTimeMs: 100,
      }),
    });

    const result = await executeQuery(connector, "SELECT * FROM big_table");

    expect(result.success).toBe(true);
    expect(result.truncated).toBe(true);
  });

  it("validates with correct dialect", async () => {
    const connector = createMockConnector({
      dialect: "plsql",
    });

    // SYS.DUAL is blocked for plsql dialect
    const result = await executeQuery(connector, "SELECT * FROM SYS.DUAL");

    expect(result.success).toBe(false);
    expect(result.error).toContain("SYS");
  });
});
