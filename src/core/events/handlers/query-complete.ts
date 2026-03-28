/**
 * Event Handler: QUERY_COMPLETE
 *
 * Triggered after every successful or failed query.
 * Does two things:
 *   1. Logs the query to ask_query_log (audit trail)
 *   2. Learns abbreviations from successful queries (Bayesian)
 *
 * This runs asynchronously via the event queue — the user never waits.
 */

import { db } from "../../db/index.js";
import * as schema from "../../db/schema.js";
import { learnFromQuery } from "../../abbreviation/learner.js";
import { enqueueEvent } from "../dispatcher.js";
import type { EventQueueRow } from "../types.js";

interface QueryCompletePayload {
  connectorId: string;
  connectorType?: string;
  question: string;
  sql: string | null;
  explanation: string | null;
  success: boolean;
  error?: string;
  rowCount: number;
  executionTimeMs: number;
  totalTimeMs: number;
  retries: number;
  promptTokens: number;
  completionTokens: number;
  estimatedCost: number;
  userId?: string;
  failedAttempts?: Array<{ sql: string; error: string }>;
}

export async function processQueryComplete(
  event: EventQueueRow,
  eventTypeCode: string,
): Promise<string> {
  // 1. Parse payload
  if (!event.event_payload) {
    throw new Error("Empty payload — nothing to process");
  }

  let payload: QueryCompletePayload;
  try {
    payload = JSON.parse(event.event_payload) as QueryCompletePayload;
  } catch (e) {
    throw new Error(`Invalid JSON payload: ${e instanceof Error ? e.message : String(e)}`);
  }

  // 2. Log to ask_query_log
  const [inserted] = await db.insert(schema.queryLog).values({
    connector_id: BigInt(payload.connectorId),
    question: payload.question,
    generated_sql: payload.sql,
    explanation: payload.explanation,
    success: payload.success ? "Y" : "N",
    error_message: payload.error ?? null,
    row_count: payload.rowCount,
    execution_time_ms: payload.executionTimeMs,
    total_time_ms: payload.totalTimeMs,
    retry_count: payload.retries,
    prompt_tokens: payload.promptTokens,
    completion_tokens: payload.completionTokens,
    estimated_cost: String(payload.estimatedCost),
    user_id: payload.userId ?? null,
  }).returning({ query_log_id: schema.queryLog.query_log_id });

  const queryLogId = inserted.query_log_id;

  // 3. Learn abbreviations from successful queries
  let learnParts: string[] = [];
  if (payload.success && payload.sql && payload.rowCount > 0) {
    const connectorId = BigInt(payload.connectorId);
    const { newCount, reinforcedCount } = await learnFromQuery(connectorId, payload.question, payload.sql);
    if (newCount > 0) learnParts.push(`${newCount} new`);
    if (reinforcedCount > 0) learnParts.push(`${reinforcedCount} reinforced`);
  }

  // 4. If query succeeded after retries, enqueue SQL error learning
  if (payload.success && payload.retries > 0 && payload.failedAttempts && payload.failedAttempts.length > 0 && payload.sql) {
    await enqueueEvent("SQL_ERROR_LEARNED", {
      connectorType: payload.connectorType,
      userQuestion: payload.question,
      correctedSql: payload.sql,
      failedAttempts: payload.failedAttempts,
    }, "QUERY_COMPLETE_HANDLER", event.event_queue_id);
  }

  const learnMsg = learnParts.length > 0 ? `abbreviation: ${learnParts.join(", ")} added` : "0 abbreviation(s) learned";
  const message = `Query Log #${queryLogId}, ${learnMsg}`;
  console.log(
    `[${eventTypeCode}] Event ${event.event_queue_id} — ${payload.success ? "OK" : "FAIL"} (${payload.rowCount} rows, ${payload.totalTimeMs}ms) — ${message}`,
  );

  return message;
}
