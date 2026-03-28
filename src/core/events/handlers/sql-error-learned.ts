/**
 * Event Handler: SQL_ERROR_LEARNED
 *
 * When a query succeeds after retry, this handler asks the AI to self-diagnose
 * what went wrong and how it should be reminded to avoid the error next time.
 *
 * The AI's self-written reminder is persisted to ask_sql_error_pattern (Layer 6)
 * and injected into future prompts as "SQL WARNINGS" — persistent AI memory.
 *
 * This is more effective than heuristic pattern matching because the AI
 * understands its own mistakes better than any regex can.
 */

import { eq, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import * as schema from "../../db/schema.js";
import { AIClient } from "../../ai/client.js";
import type { EventQueueRow } from "../types.js";

interface SqlErrorLearnedPayload {
  connectorType: string;
  userQuestion: string;
  correctedSql: string;
  failedAttempts: Array<{ sql: string; error: string }>;
}

/**
 * Ask the AI to self-diagnose the error and write its own reminder.
 * Returns a short, actionable warning string for Layer 6 context injection.
 */
async function askAiForReminder(
  failedSql: string,
  error: string,
  correctedSql: string,
  connectorType: string,
): Promise<{ pattern: string; description: string } | null> {
  const aiConfig = {
    baseUrl: process.env.AI_BASE_URL ?? "https://api.deepseek.com/v1",
    apiKey: process.env.AI_API_KEY!,
    model: process.env.AI_MODEL ?? "deepseek-chat",
    temperature: 0.1,
    maxTokens: 256,
  };

  const ai = new AIClient(aiConfig);

  const prompt = `You are a SQL expert. A query failed on ${connectorType} and was corrected on retry.

FAILED SQL:
${failedSql.substring(0, 500)}

ERROR:
${error.substring(0, 500)}

CORRECTED SQL:
${correctedSql.substring(0, 500)}

Write a short reminder (1-2 sentences max) that will prevent this exact mistake in future queries. Be specific and actionable. Do NOT include examples or SQL code in the reminder.

Also provide a short snake_case pattern name (e.g., "RESERVED_WORD_TABLES", "MISSING_QUOTES").

Return JSON: { "pattern": "PATTERN_NAME", "reminder": "Your reminder text" }`;

  const result = await ai.call<{ pattern: string; reminder: string }>(
    [{ role: "user", content: prompt }],
    true,
    "sql-error-learning",
  );

  if (!result.success || !result.data) {
    return null;
  }

  return {
    pattern: result.data.pattern.substring(0, 255),
    description: result.data.reminder.substring(0, 500),
  };
}

/**
 * Fallback: extract pattern using simple heuristics (no AI call needed).
 * Used when AI is unavailable or fails.
 */
function extractPatternFallback(
  failedSql: string,
  error: string,
  correctedSql: string,
): { pattern: string; description: string } {
  const errorShort = error.split("\n")[0].substring(0, 100);
  const sanitized = errorShort.replace(/[^a-zA-Z0-9]/g, "_").substring(0, 60).toUpperCase();
  return {
    pattern: `DB_ERROR_${sanitized}`,
    description: `Avoid: "${failedSql.substring(0, 100)}..." which caused "${errorShort}". Use pattern like: "${correctedSql.substring(0, 100)}..." instead.`,
  };
}

export async function processSqlErrorLearned(
  event: EventQueueRow,
  eventTypeCode: string,
): Promise<string> {
  if (!event.event_payload) {
    throw new Error("Empty payload");
  }

  const payload = JSON.parse(event.event_payload) as SqlErrorLearnedPayload;

  // Lookup connector_type_id
  const [ctRow] = await db
    .select({ id: schema.connectorType.connector_type_id })
    .from(schema.connectorType)
    .where(eq(schema.connectorType.connector_type_code, payload.connectorType))
    .limit(1);

  if (!ctRow) {
    return `Unknown connector type: ${payload.connectorType}`;
  }

  let patternsLearned = 0;
  const reminders: string[] = [];

  for (const attempt of payload.failedAttempts) {
    // Ask AI to self-diagnose, fall back to heuristic if AI fails
    const extracted = await askAiForReminder(
      attempt.sql,
      attempt.error,
      payload.correctedSql,
      payload.connectorType,
    ) ?? extractPatternFallback(attempt.sql, attempt.error, payload.correctedSql);

    reminders.push(`[${extracted.pattern}] ${extracted.description}`);

    await db.insert(schema.sqlErrorPattern).values({
      connector_type_id: ctRow.id,
      error_pattern: extracted.pattern,
      description: extracted.description,
      example_bad_sql: attempt.sql.substring(0, 2000),
      example_good_sql: payload.correctedSql.substring(0, 2000),
      error_message_sample: attempt.error.substring(0, 1000),
      occurrence_count: 1,
      created_by: "SQL_ERROR_LEARNER",
      updated_by: "SQL_ERROR_LEARNER",
    }).onConflictDoUpdate({
      target: [schema.sqlErrorPattern.connector_type_id, schema.sqlErrorPattern.error_pattern],
      set: {
        description: extracted.description,
        occurrence_count: sql`${schema.sqlErrorPattern.occurrence_count} + 1`,
        last_seen_at: new Date(),
        example_bad_sql: attempt.sql.substring(0, 2000),
        example_good_sql: payload.correctedSql.substring(0, 2000),
        error_message_sample: attempt.error.substring(0, 1000),
        updated_at: new Date(),
        updated_by: "SQL_ERROR_LEARNER",
      },
    });

    patternsLearned++;
  }

  // Wrap original payload + AI reminders as sibling properties
  if (reminders.length > 0) {
    const enrichedPayload = {
      eventPayload: payload,
      aiProvidedReminder: reminders,
    };
    await db
      .update(schema.eventQueue)
      .set({ event_payload: JSON.stringify(enrichedPayload, null, 2) })
      .where(eq(schema.eventQueue.event_queue_id, event.event_queue_id));
  }

  const message = `${patternsLearned} error pattern(s) learned for ${payload.connectorType}` +
    (reminders.length > 0 ? ` | AI Reminder: ${reminders.join("; ")}` : "");
  console.log(`[${eventTypeCode}] Event ${event.event_queue_id} — ${message}`);
  return message;
}
