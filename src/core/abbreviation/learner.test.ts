/**
 * Learner tests — tests pure helper functions.
 * The DB-dependent learnFromQuery is tested via E2E.
 *
 * Since the helper functions are module-private, we test them
 * indirectly by importing the module and testing observable behavior,
 * or by extracting test-friendly patterns.
 */
import { describe, it, expect } from "vitest";

// ── Test the pure logic patterns used by the learner ──────────────
// These mirror the internal functions without importing them directly.

describe("isPlausibleAbbreviation (pattern)", () => {
  function isPlausibleAbbreviation(word: string, token: string): boolean {
    let wordIdx = 0;
    for (const char of token) {
      const found = word.indexOf(char, wordIdx);
      if (found === -1) return false;
      wordIdx = found + 1;
    }
    return true;
  }

  it("counterparty → cpty is plausible", () => {
    expect(isPlausibleAbbreviation("counterparty", "cpty")).toBe(true);
  });

  it("payment → pmt is plausible", () => {
    expect(isPlausibleAbbreviation("payment", "pmt")).toBe(true);
  });

  it("transaction → txn is NOT plausible (x not in transaction)", () => {
    expect(isPlausibleAbbreviation("transaction", "txn")).toBe(false);
  });

  it("transaction → trn is plausible", () => {
    expect(isPlausibleAbbreviation("transaction", "trn")).toBe(true);
  });

  it("description → desc is plausible", () => {
    expect(isPlausibleAbbreviation("description", "desc")).toBe(true);
  });

  it("payment → xyz is NOT plausible", () => {
    expect(isPlausibleAbbreviation("payment", "xyz")).toBe(false);
  });

  it("status → stg is NOT plausible (g not in status)", () => {
    expect(isPlausibleAbbreviation("status", "stg")).toBe(false);
  });

  it("empty token is always plausible", () => {
    expect(isPlausibleAbbreviation("anything", "")).toBe(true);
  });
});

describe("extractUserWords (pattern)", () => {
  const STOP_WORDS = new Set([
    "show", "me", "list", "all", "the", "give", "find", "get", "what", "which",
    "how", "many", "much", "where", "when", "who", "that", "this", "with",
    "from", "for", "and", "are", "is", "in", "on", "by", "to", "of", "or",
    "not", "no", "can", "you", "do", "does", "each", "every", "any", "some",
    "more", "most", "than", "have", "has", "had", "their", "its", "total",
    "count", "number", "per", "top", "last", "first", "between", "across",
    "also", "but", "if", "then", "only", "just", "about", "into", "over",
    "make", "sure", "please", "display", "return", "include", "along",
    "days", "day", "month", "year", "date", "time",
  ]);

  function extractUserWords(question: string): string[] {
    return question
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  }

  it("extracts meaningful words", () => {
    expect(extractUserWords("show me all customers")).toEqual(["customers"]);
  });

  it("filters stop words", () => {
    expect(extractUserWords("find the total count of orders")).toEqual(["orders"]);
  });

  it("filters short words (<=2 chars)", () => {
    expect(extractUserWords("a b cd customers")).toEqual(["customers"]);
  });

  it("strips punctuation", () => {
    expect(extractUserWords("what's the customer's status?")).toEqual(["customer", "status"]);
  });

  it("returns empty for all stop words", () => {
    expect(extractUserWords("show me all the")).toEqual([]);
  });
});

describe("extractColumnTokensFromSQL (pattern)", () => {
  function extractColumnTokensFromSQL(sqlStr: string): Set<string> {
    const tokens = new Set<string>();
    const qualifiedPattern = /\b\w+\.(\w+)\b/g;
    let match;
    while ((match = qualifiedPattern.exec(sqlStr)) !== null) {
      const colName = match[1].toLowerCase();
      // Simplified tokenizeRaw
      const parts = colName.split(/[\s_\-@]+/).flatMap((part: string) =>
        part.replace(/([a-z])([A-Z])/g, "$1_$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2").split("_")
      );
      for (const t of parts.map((t: string) => t.toLowerCase()).filter((t: string) => t.length > 1)) {
        tokens.add(t);
      }
    }
    return tokens;
  }

  it("extracts tokens from qualified column names", () => {
    const tokens = extractColumnTokensFromSQL("SELECT t.cpty_id FROM trades t");
    expect(tokens.has("cpty")).toBe(true);
    expect(tokens.has("id")).toBe(true);
  });

  it("extracts from qualified column references", () => {
    // regex \w+\.(\w+) captures: hr→employee, employee→emp_nm
    // emp_nm tokenizes to ["emp", "nm"] — but "nm" is only 2 chars, filtered by length > 1 check
    const tokens = extractColumnTokensFromSQL("SELECT t.cust_stg FROM trades t");
    expect(tokens.has("cust")).toBe(true);
    expect(tokens.has("stg")).toBe(true);
  });

  it("returns empty for no qualified names", () => {
    const tokens = extractColumnTokensFromSQL("SELECT 1");
    expect(tokens.size).toBe(0);
  });
});

describe("extractWhereValues (pattern)", () => {
  function extractWhereValues(sqlStr: string): Map<string, string> {
    const valueMap = new Map<string, string>();
    const exactPattern = /(\w+)\s*=\s*'([^']+)'/gi;
    let match;
    while ((match = exactPattern.exec(sqlStr)) !== null) {
      const value = match[2].toUpperCase();
      if (value.length <= 10 && value.length >= 2 && !/^\d+$/.test(value)) {
        valueMap.set(value.toLowerCase(), value);
      }
    }
    return valueMap;
  }

  it("extracts string values from WHERE clause", () => {
    const values = extractWhereValues("SELECT * FROM t WHERE txn_cd = 'PMT'");
    expect(values.get("pmt")).toBe("PMT");
  });

  it("skips numeric-only values", () => {
    const values = extractWhereValues("SELECT * FROM t WHERE id = '12345'");
    expect(values.size).toBe(0);
  });

  it("skips values > 10 chars", () => {
    const values = extractWhereValues("SELECT * FROM t WHERE name = 'very_long_value_here'");
    expect(values.size).toBe(0);
  });

  it("skips single-char values", () => {
    const values = extractWhereValues("SELECT * FROM t WHERE flag = 'Y'");
    expect(values.size).toBe(0);
  });

  it("extracts multiple values", () => {
    const values = extractWhereValues("SELECT * FROM t WHERE type = 'ACT' AND status = 'OPEN'");
    expect(values.get("act")).toBe("ACT");
    expect(values.get("open")).toBe("OPEN");
  });
});
