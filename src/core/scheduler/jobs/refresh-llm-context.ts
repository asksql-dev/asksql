/**
 * Job: Refresh LLM Context
 * Runs every 10 minutes — rebuilds the AI context from database for all connectors.
 * Picks up new learned abbreviations, catalog changes, sample updates.
 *
 * This means ask() never queries the database for context — it reads from memory.
 * Zero queries per user question.
 */

import type { JobMeta, JobFn } from "../types.js";
import { getAskSQLInstances } from "./instance-registry.js";

export const jobMeta: JobMeta = {
  code: "REFRESH_LLM_CONTEXT",
  name: "Refresh LLM Context",
  description: "Rebuilds the AI context (schema + abbreviations + samples) from database for all connectors. Picks up new learned abbreviations.",
  groupCode: "DISCOVERY",
  defaultIntervalSeconds: 600, // 10 minutes
  defaultTimeoutSeconds: 120,
};

export const execute: JobFn = async (ctx) => {
  const instances = getAskSQLInstances();
  let refreshed = 0;

  for (const [code, asksql] of instances) {
    try {
      await asksql.refreshContext();
      refreshed++;
      await ctx.log("INFO", `Refreshed LLM context for ${code}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await ctx.log("ERROR", `${code}: ${msg}`);
    }
  }

  return {
    recordsProcessed: refreshed,
    outputMessage: `Refreshed ${refreshed} connector context(s)`,
  };
};
