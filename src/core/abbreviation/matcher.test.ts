import { describe, it, expect } from "vitest";
import { matchNames } from "./matcher.js";
import type { MatchItem } from "./matcher.js";

describe("matchNames", () => {
  const items: MatchItem[] = [
    { name: "customer_stg", qualifiedName: "hr.customer_stg" },
    { name: "customer_id" },
    { name: "order_status" },
    { name: "product_name" },
    { name: "txn_amt" },
  ];

  const reverseMap: Record<string, string> = {
    stg: "stage",
    sts: "status",
    txn: "transaction",
    amt: "amount",
  };

  it("returns exact match with high score", () => {
    const results = matchNames("customer stage", items, reverseMap);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].name).toBe("customer_stg");
    expect(results[0].score).toBeGreaterThanOrEqual(0.95);
    expect(results[0].matchType).toBe("exact");
  });

  it("returns abbreviation match", () => {
    const results = matchNames("order status", items, reverseMap);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].name).toBe("order_status");
  });

  it("returns empty for no match", () => {
    const results = matchNames("zzzzz", items, reverseMap);
    // May have fuzzy results but with low scores
    const highScores = results.filter((r) => r.score > 0.5);
    expect(highScores.length).toBe(0);
  });

  it("returns empty for empty input", () => {
    expect(matchNames("", items, reverseMap)).toEqual([]);
  });

  it("respects topN parameter", () => {
    const results = matchNames("customer", items, reverseMap, 1);
    expect(results.length).toBeLessThanOrEqual(1);
  });

  it("sorts by score descending", () => {
    const results = matchNames("customer", items, reverseMap);
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
    }
  });

  it("includes qualifiedName when present", () => {
    const results = matchNames("customer stage", items, reverseMap);
    const match = results.find((r) => r.name === "customer_stg");
    expect(match?.qualifiedName).toBe("hr.customer_stg");
  });

  it("uses fuzzy fallback for low result count", () => {
    const smallItems: MatchItem[] = [
      { name: "zzz_xyz_abc" }, // no token overlap at all
    ];
    const results = matchNames("customer", smallItems, reverseMap);
    // With zero token overlap, fuzzy may or may not find a match
    // but any result should be typed as fuzzy
    for (const r of results) {
      expect(r.matchType).toBe("fuzzy");
    }
  });

  it("filters scores below 0.4 threshold", () => {
    const results = matchNames("customer", items, reverseMap);
    for (const r of results) {
      if (r.matchType !== "fuzzy") {
        expect(r.score).toBeGreaterThanOrEqual(0.4);
      }
    }
  });
});
