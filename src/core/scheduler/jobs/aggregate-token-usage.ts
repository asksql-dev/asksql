/**
 * Job: Aggregate Token Usage
 * Runs every 24 hours — summarizes daily token usage and cost from query log.
 * Aggregates into ask_token_usage_daily for budget monitoring and admin dashboard.
 */

import type { JobMeta, JobFn } from "../types.js";
import { db } from "../../db/index.js";
import { sql } from "drizzle-orm";

export const jobMeta: JobMeta = {
  code: "AGGREGATE_TOKEN_USAGE",
  name: "Aggregate Token Usage",
  description: "Summarizes daily token usage and cost per connector from query log into ask_token_usage_daily.",
  groupCode: "MAINTENANCE",
  defaultIntervalSeconds: 86400, // 24 hours
  defaultTimeoutSeconds: 60,
};

export const execute: JobFn = async (ctx) => {
  // Aggregate yesterday's and today's usage from query log into daily summary.
  // Uses upsert so it's safe to run multiple times (idempotent).
  const result = await db.execute(sql`
    INSERT INTO ask.ask_token_usage_daily (
      usage_date, feature, connector_id,
      query_count, prompt_tokens, completion_tokens, estimated_cost_cents,
      created_by, updated_by
    )
    SELECT
      TO_CHAR(created_at, 'YYYY-MM-DD') AS usage_date,
      'sql-generation' AS feature,
      connector_id,
      COUNT(*) AS query_count,
      COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
      COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
      COALESCE(ROUND(SUM(CAST(estimated_cost AS NUMERIC)) * 100), 0)::INT AS estimated_cost_cents,
      'SCHEDULER' AS created_by,
      'SCHEDULER' AS updated_by
    FROM ask.ask_query_log
    WHERE created_at >= CURRENT_DATE - INTERVAL '1 day'
      AND connector_id IS NOT NULL
    GROUP BY TO_CHAR(created_at, 'YYYY-MM-DD'), connector_id
    ON CONFLICT (usage_date, feature, connector_id) DO UPDATE SET
      query_count = EXCLUDED.query_count,
      prompt_tokens = EXCLUDED.prompt_tokens,
      completion_tokens = EXCLUDED.completion_tokens,
      estimated_cost_cents = EXCLUDED.estimated_cost_cents,
      updated_at = NOW(),
      updated_by = 'SCHEDULER'
  `);

  const count = Number((result as unknown as { count: number }).count ?? 0);
  await ctx.log("INFO", `Aggregated ${count} daily usage record(s)`);

  return {
    recordsProcessed: count,
    outputMessage: count > 0 ? `Aggregated ${count} daily usage record(s)` : "No usage to aggregate",
  };
};
