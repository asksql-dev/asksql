import { describe, it, expect } from "vitest";
import { tokenize, tokenizeRaw, canonicalize } from "./tokenizer.js";

describe("canonicalize", () => {
  it("resolves known abbreviation", () => {
    expect(canonicalize("stg", { stg: "stage" })).toBe("stage");
  });

  it("returns lowercase token when no match", () => {
    expect(canonicalize("xyz", { stg: "stage" })).toBe("xyz");
  });

  it("is case-insensitive", () => {
    expect(canonicalize("STG", { stg: "stage" })).toBe("stage");
  });
});

describe("tokenize", () => {
  const reverseMap: Record<string, string> = { stg: "stage", sts: "status" };

  it("splits underscore_case", () => {
    expect(tokenize("customer_status", {})).toEqual(["customer", "status"]);
  });

  it("splits camelCase", () => {
    expect(tokenize("customerStatus", {})).toEqual(["customer", "status"]);
  });

  it("splits UPPER_CASE", () => {
    expect(tokenize("CUSTOMER_STATUS", {})).toEqual(["customer", "status"]);
  });

  it("splits kebab-case", () => {
    expect(tokenize("customer-status", {})).toEqual(["customer", "status"]);
  });

  it("splits on @ delimiter", () => {
    expect(tokenize("user@domain", {})).toEqual(["user", "domain"]);
  });

  it("splits on spaces", () => {
    expect(tokenize("customer status code", {})).toEqual(["customer", "status", "code"]);
  });

  it("filters single-char tokens", () => {
    expect(tokenize("a_customer", {})).toEqual(["customer"]);
  });

  it("canonicalizes with reverseMap", () => {
    expect(tokenize("cust_stg", reverseMap)).toEqual(["cust", "stage"]);
  });

  it("handles consecutive uppercase (HTTPClient)", () => {
    const result = tokenize("HTTPClient", {});
    expect(result).toContain("http");
    expect(result).toContain("client");
  });

  it("returns empty for empty string", () => {
    expect(tokenize("", {})).toEqual([]);
  });
});

describe("tokenizeRaw", () => {
  it("splits without canonicalization", () => {
    expect(tokenizeRaw("cust_stg")).toEqual(["cust", "stg"]);
  });

  it("filters single-char tokens", () => {
    expect(tokenizeRaw("a_b_customer")).toEqual(["customer"]);
  });

  it("splits camelCase", () => {
    expect(tokenizeRaw("customerStatus")).toEqual(["customer", "status"]);
  });
});
