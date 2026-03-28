/**
 * Auth Proxy Tests — pure helper functions
 *
 * Tests decodeJwt, isExpired, extractRole patterns.
 * These mirror the auth-proxy.ts internal functions.
 */
import { describe, it, expect } from "vitest";

// ── Replicate pure functions from auth-proxy.ts ───────────────────
// (They're module-private, so we test the patterns directly)

function decodeJwt(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split(".")[1];
    return JSON.parse(Buffer.from(payload, "base64url").toString());
  } catch {
    return null;
  }
}

function isExpired(payload: Record<string, unknown>): boolean {
  const exp = payload.exp as number | undefined;
  if (!exp) return true;
  return Date.now() / 1000 > exp;
}

function extractRole(
  payload: Record<string, unknown>,
  adminGroup: string = "APP-AskSQL-Admin",
): string {
  const groups = payload.groups as string[] | undefined;
  if (groups && groups.includes(adminGroup)) return "admin";
  return "user";
}

// ── Helper to create a test JWT ───────────────────────────────────

function createTestJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

// ── Tests ─────────────────────────────────────────────────────────

describe("decodeJwt", () => {
  it("decodes a valid JWT payload", () => {
    const token = createTestJwt({ sub: "user1", name: "John" });
    const payload = decodeJwt(token);
    expect(payload).toBeDefined();
    expect(payload!.sub).toBe("user1");
    expect(payload!.name).toBe("John");
  });

  it("returns null for invalid token", () => {
    expect(decodeJwt("not-a-jwt")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(decodeJwt("")).toBeNull();
  });

  it("decodes token with all standard claims", () => {
    const token = createTestJwt({
      preferred_username: "jsmith",
      name: "John Smith",
      groups: ["APP-AskSQL-Admin"],
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const payload = decodeJwt(token);
    expect(payload!.preferred_username).toBe("jsmith");
    expect(payload!.groups).toContain("APP-AskSQL-Admin");
  });
});

describe("isExpired", () => {
  it("returns false for token expiring in the future", () => {
    const payload = { exp: Math.floor(Date.now() / 1000) + 3600 };
    expect(isExpired(payload)).toBe(false);
  });

  it("returns true for token expired in the past", () => {
    const payload = { exp: Math.floor(Date.now() / 1000) - 3600 };
    expect(isExpired(payload)).toBe(true);
  });

  it("returns true when no exp claim", () => {
    expect(isExpired({})).toBe(true);
  });

  it("returns true when exp is 0", () => {
    expect(isExpired({ exp: 0 })).toBe(true);
  });
});

describe("extractRole", () => {
  it("returns admin when user has admin group", () => {
    const payload = { groups: ["APP-AskSQL-Admin", "other-group"] };
    expect(extractRole(payload)).toBe("admin");
  });

  it("returns user when admin group not present", () => {
    const payload = { groups: ["other-group"] };
    expect(extractRole(payload)).toBe("user");
  });

  it("returns user when no groups claim", () => {
    expect(extractRole({})).toBe("user");
  });

  it("returns user for empty groups array", () => {
    expect(extractRole({ groups: [] })).toBe("user");
  });

  it("supports custom admin group name", () => {
    const payload = { groups: ["CUSTOM-ADMIN"] };
    expect(extractRole(payload, "CUSTOM-ADMIN")).toBe("admin");
  });
});
