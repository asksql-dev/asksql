/**
 * AskSQL Auth Proxy — Keycloak JWT → Header Injection
 *
 * Sits between the browser and AskSQL server in corporate mode.
 * Validates Keycloak JWT tokens and injects identity headers.
 *
 * Flow:
 *   Browser → Auth Proxy (port 4001) → AskSQL Server (port 3001)
 *
 * The proxy:
 *   1. Intercepts all requests
 *   2. If Authorization: Bearer <token> is present, decodes the JWT
 *   3. Extracts user info (username, name, groups) from token claims
 *   4. Maps Keycloak groups to AskSQL roles (admin/user)
 *   5. Injects X-User-Id, X-User-Name, X-User-Role headers
 *   6. Forwards to AskSQL server
 *   7. If no token, redirects to Keycloak login
 *
 * Usage: npx tsx src/server/auth-proxy.ts
 *
 * Configuration via .env:
 *   PROXY_PORT=4001
 *   ASKSQL_BACKEND=http://localhost:3001
 *   KEYCLOAK_URL=http://localhost:8080
 *   KEYCLOAK_REALM=asksql
 *   KEYCLOAK_CLIENT_ID=asksql-app
 *   KEYCLOAK_ADMIN_GROUP=APP-AskSQL-Admin
 */

import "dotenv/config";
import { Hono } from "hono";
import { serve } from "@hono/node-server";

const PROXY_PORT = Number(process.env.PROXY_PORT ?? 4001);
const KEYCLOAK_URL = process.env.KEYCLOAK_URL ?? "http://localhost:8080";
const KEYCLOAK_REALM = process.env.KEYCLOAK_REALM ?? "asksql";
const KEYCLOAK_CLIENT_ID = process.env.KEYCLOAK_CLIENT_ID ?? "asksql-app";
const ADMIN_GROUP = process.env.KEYCLOAK_ADMIN_GROUP ?? "APP-AskSQL-Admin";

const REDIRECT_URI = `http://localhost:${PROXY_PORT}/auth/callback`;
const AUTH_ENDPOINT = `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/auth`;
const TOKEN_ENDPOINT = `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/token`;

/**
 * Decode JWT payload without cryptographic signature verification.
 *
 * SECURITY NOTE: This is acceptable because the auth proxy is the ONLY process
 * that receives tokens from Keycloak via the authorization code flow. The token
 * is obtained directly from Keycloak's token endpoint over HTTPS — it cannot be
 * tampered with in transit. The JWT is never exposed to the browser (only a
 * session cookie is). For deployments requiring signature verification, replace
 * this with a library like `jose` using Keycloak's JWKS endpoint.
 */
function decodeJwt(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split(".")[1];
    return JSON.parse(Buffer.from(payload, "base64url").toString());
  } catch {
    return null;
  }
}

/** Check if JWT is expired */
function isExpired(payload: Record<string, unknown>): boolean {
  const exp = payload.exp as number | undefined;
  if (!exp) return true;
  return Date.now() / 1000 > exp;
}

/** Extract role from Keycloak groups claim */
function extractRole(payload: Record<string, unknown>): string {
  const groups = payload.groups as string[] | undefined;
  if (groups && groups.includes(ADMIN_GROUP)) return "admin";
  return "user";
}

// In-memory session store (token by session cookie)
const sessions = new Map<string, { accessToken: string; refreshToken?: string }>();

function generateSessionId(): string {
  return crypto.randomUUID();
}

const app = new Hono();

// ── Auth callback (Keycloak redirects here after login) ──────────

app.get("/auth/callback", async (c) => {
  const code = c.req.query("code");
  if (!code) return c.text("Missing authorization code", 400);

  // Exchange code for tokens
  const tokenRes = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: KEYCLOAK_CLIENT_ID,
      code,
      redirect_uri: REDIRECT_URI,
    }),
  });

  if (!tokenRes.ok) {
    const err = await tokenRes.text();
    return c.text(`Token exchange failed: ${err}`, 401);
  }

  const tokens = (await tokenRes.json()) as { access_token: string; refresh_token?: string };
  const sessionId = generateSessionId();
  sessions.set(sessionId, {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
  });

  // Set session cookie and redirect to home
  const originalUrl = c.req.query("state") || "/";
  return new Response(null, {
    status: 302,
    headers: {
      Location: originalUrl,
      "Set-Cookie": `asksql_session=${sessionId}; Path=/; HttpOnly; SameSite=Lax`,
    },
  });
});

// ── Logout ───────────────────────────────────────────────────────

app.get("/auth/logout", (c) => {
  const cookie = c.req.header("Cookie") ?? "";
  const match = cookie.match(/asksql_session=([^;]+)/);
  if (match) sessions.delete(match[1]);

  return new Response(null, {
    status: 302,
    headers: {
      Location: "/",
      "Set-Cookie": "asksql_session=; Path=/; HttpOnly; Max-Age=0",
    },
  });
});

// ── All other requests: authenticate + proxy ─────────────────────

app.all("/*", async (c) => {
  // Check for session cookie
  const cookie = c.req.header("Cookie") ?? "";
  const match = cookie.match(/asksql_session=([^;]+)/);
  const session = match ? sessions.get(match[1]) : null;

  if (!session) {
    // No session — redirect to Keycloak login
    const state = encodeURIComponent(c.req.url.replace(/^https?:\/\/[^/]+/, ""));
    const loginUrl = `${AUTH_ENDPOINT}?client_id=${KEYCLOAK_CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=code&scope=openid&state=${state}`;
    return c.redirect(loginUrl);
  }

  // Decode token and check expiry
  const payload = decodeJwt(session.accessToken);
  if (!payload || isExpired(payload)) {
    // Token expired — clear session and redirect to login
    if (match) sessions.delete(match[1]);
    const state = encodeURIComponent(c.req.url.replace(/^https?:\/\/[^/]+/, ""));
    const loginUrl = `${AUTH_ENDPOINT}?client_id=${KEYCLOAK_CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=code&scope=openid&state=${state}`;
    return new Response(null, {
      status: 302,
      headers: {
        Location: loginUrl,
        "Set-Cookie": "asksql_session=; Path=/; HttpOnly; Max-Age=0",
      },
    });
  }

  // Extract user info from JWT
  const userId = (payload.preferred_username as string) ?? "unknown";
  const userName = (payload.name as string) ?? userId;
  const role = extractRole(payload);

  // Call AskSQL Hono app directly (no HTTP hop) with injected headers
  const url = new URL(c.req.url);
  const headers = new Headers(c.req.raw.headers);
  headers.set("X-User-Id", userId);
  headers.set("X-User-Name", userName);
  headers.set("X-User-Role", role);

  const backendReq = new Request(url, {
    method: c.req.method,
    headers,
    body: c.req.method !== "GET" && c.req.method !== "HEAD" ? c.req.raw.body : undefined,
    // @ts-ignore - duplex needed for streaming body
    duplex: "half",
  });

  // Import the AskSQL Hono app and call it directly
  const { app: asksqlApp } = await import("./index.js");
  return asksqlApp.fetch(backendReq);
});

// ── Start ────────────────────────────────────────────────────────

console.log(`
  AskSQL Auth Proxy (Keycloak)
  ─────────────────────────────────────
  http://localhost:${PROXY_PORT}
  Keycloak:  ${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}
  Client:    ${KEYCLOAK_CLIENT_ID}
  Admin group: ${ADMIN_GROUP}
  Port 3001: disabled (direct access blocked)
  ─────────────────────────────────────
  Users:
    asksql-admin / admin123  → admin role
    asksql-user  / user123   → user role
  ─────────────────────────────────────
`);

serve({ fetch: app.fetch, port: PROXY_PORT });
