/**
 * Instance Registry — allows scheduler jobs to access AskSQL instances
 * and active connector codes.
 *
 * The server registers instances at startup from .env.connectors.
 * Only connectors in .env.connectors are "active" for this instance.
 * Jobs use getActiveConnectorCodes() to filter which connectors to process.
 */

import { eq, inArray } from "drizzle-orm";
import { db } from "../../db/index.js";
import * as schema from "../../db/schema.js";
import type { AskSQL } from "../../asksql.js";

const instances = new Map<string, AskSQL>();
const activeConnectorCodes = new Set<string>();

export function registerAskSQLInstance(code: string, asksql: AskSQL): void {
  instances.set(code, asksql);
  activeConnectorCodes.add(code);
}

export function getAskSQLInstances(): Map<string, AskSQL> {
  return instances;
}

/** Get the set of active connector codes (from .env.connectors) */
export function getActiveConnectorCodes(): Set<string> {
  return activeConnectorCodes;
}

/** Get active connector rows from DB — only connectors defined in .env.connectors */
export async function getActiveConnectors() {
  const codes = Array.from(activeConnectorCodes);
  if (codes.length === 0) return [];
  return db
    .select()
    .from(schema.connector)
    .where(inArray(schema.connector.connector_code, codes))
    .orderBy(schema.connector.display_order);
}
