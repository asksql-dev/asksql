import { describe, it, expect } from "vitest";
import { buildReverseMap, mergeMaps } from "./map.js";

describe("buildReverseMap", () => {
  it("builds reverse lookup from forward map", () => {
    const forward = { stage: ["stg", "STG"], status: ["sts"] };
    const reverse = buildReverseMap(forward);
    expect(reverse["stg"]).toBe("stage");
    expect(reverse["sts"]).toBe("status");
  });

  it("normalizes keys to lowercase", () => {
    const forward = { stage: ["STG"] };
    const reverse = buildReverseMap(forward);
    expect(reverse["stg"]).toBe("stage");
    expect(reverse["STG"]).toBeUndefined();
  });

  it("handles multiple abbreviations per word", () => {
    const forward = { description: ["desc", "dsc", "descr"] };
    const reverse = buildReverseMap(forward);
    expect(reverse["desc"]).toBe("description");
    expect(reverse["dsc"]).toBe("description");
    expect(reverse["descr"]).toBe("description");
  });

  it("returns empty for empty input", () => {
    expect(buildReverseMap({})).toEqual({});
  });
});

describe("mergeMaps", () => {
  it("merges non-overlapping maps", () => {
    const a = { stage: ["stg"] };
    const b = { status: ["sts"] };
    const merged = mergeMaps(a, b);
    expect(merged.stage).toContain("stg");
    expect(merged.status).toContain("sts");
  });

  it("unions abbreviations for overlapping words", () => {
    const a = { stage: ["stg"] };
    const b = { stage: ["stg", "stge"] };
    const merged = mergeMaps(a, b);
    expect(merged.stage).toContain("stg");
    expect(merged.stage).toContain("stge");
    expect(merged.stage.length).toBe(2); // Set deduplication
  });

  it("handles empty maps", () => {
    expect(mergeMaps({}, {})).toEqual({});
  });

  it("handles single map", () => {
    const a = { stage: ["stg"] };
    expect(mergeMaps(a)).toEqual({ stage: ["stg"] });
  });

  it("merges three maps", () => {
    const a = { stage: ["stg"] };
    const b = { status: ["sts"] };
    const c = { stage: ["stge"], amount: ["amt"] };
    const merged = mergeMaps(a, b, c);
    expect(Object.keys(merged).sort()).toEqual(["amount", "stage", "status"]);
    expect(merged.stage).toContain("stg");
    expect(merged.stage).toContain("stge");
  });
});
