import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetaLine } from "./MetaLine.tsx";
import type { AskSQLResponse } from "../types.ts";

function createResult(overrides?: Partial<AskSQLResponse>): AskSQLResponse {
  return {
    success: true,
    question: "show customers",
    sql: "SELECT * FROM customers",
    explanation: "Showing all customers",
    rows: [{ id: 1 }],
    columns: [{ name: "id", type: "int" }],
    rowCount: 1,
    truncated: false,
    executionTimeMs: 150,
    totalTimeMs: 5200,
    retries: 0,
    tokenUsage: {
      promptTokens: 1000,
      completionTokens: 500,
      totalTokens: 1500,
      estimatedCost: 0.0021,
    },
    ...overrides,
  };
}

describe("MetaLine", () => {
  it("shows result count", () => {
    render(<MetaLine result={createResult()} />);
    expect(screen.getByText("1 result")).toBeInTheDocument();
  });

  it("shows plural results", () => {
    render(<MetaLine result={createResult({ rowCount: 42 })} />);
    expect(screen.getByText("42 results")).toBeInTheDocument();
  });

  it("shows truncated indicator", () => {
    render(<MetaLine result={createResult({ rowCount: 5000, truncated: true })} />);
    expect(screen.getByText("5,000+ results (limited)")).toBeInTheDocument();
  });

  it("shows total time", () => {
    render(<MetaLine result={createResult({ totalTimeMs: 5200 })} />);
    expect(screen.getByText("5.2s")).toBeInTheDocument();
  });

  it("shows estimated cost", () => {
    render(<MetaLine result={createResult()} />);
    expect(screen.getByText("$0.0021")).toBeInTheDocument();
  });

  it("shows CSV and JSON export buttons", () => {
    render(<MetaLine result={createResult()} />);
    expect(screen.getByText("CSV")).toBeInTheDocument();
    expect(screen.getByText("JSON")).toBeInTheDocument();
  });

  it("hides export buttons when no rows", () => {
    render(<MetaLine result={createResult({ rows: [] })} />);
    expect(screen.queryByText("CSV")).not.toBeInTheDocument();
    expect(screen.queryByText("JSON")).not.toBeInTheDocument();
  });

  it("shows error state for failed query", () => {
    render(<MetaLine result={createResult({ success: false })} />);
    expect(screen.getByText("Query failed")).toBeInTheDocument();
  });
});
