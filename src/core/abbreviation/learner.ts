/**
 * Abbreviation Learner — Bayesian learning from successful queries
 *
 * Two types of learning:
 *
 * Type 1 — SCHEMA abbreviations (column name tokens):
 *   User says "counterparty" → AI uses column cpty_id
 *   Learns: counterparty → cpty (source: "schema")
 *   Trusted immediately (evidence_count >= 1) — column names are facts.
 *
 * Type 2 — DATA abbreviations (WHERE clause values):
 *   User says "payment" → AI uses WHERE txn_cd = 'PMT'
 *   Learns: payment → PMT (source: "data")
 *   Trusted after 5+ confirmations — data values can be ambiguous.
 */

import { eq, and, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import * as schema from "../db/schema.js";
import { tokenizeRaw } from "./tokenizer.js";

// Words too common or structural to learn from
const STOP_WORDS = new Set([
  "show", "me", "list", "all", "the", "give", "find", "get", "what", "which",
  "how", "many", "much", "where", "when", "who", "that", "this", "with",
  "from", "for", "and", "are", "is", "in", "on", "by", "to", "of", "or",
  "not", "no", "can", "you", "do", "does", "each", "every", "any", "some",
  "more", "most", "than", "have", "has", "had", "their", "its", "total",
  "count", "number", "per", "top", "last", "first", "between", "across",
  "also", "but", "if", "then", "only", "just", "about", "into", "over",
  "make", "sure", "please", "display", "return", "include", "along",
  "days", "day", "month", "year", "date", "time",
]);

// Tokens too short or generic for schema learning
const SKIP_TOKENS = new Set([
  "id", "nm", "cd", "dt", "ts", "pk", "fk", "no",
]);

/**
 * Extract column tokens from SQL (for Type 1 — schema learning).
 */
function extractColumnTokensFromSQL(sqlStr: string): Set<string> {
  const tokens = new Set<string>();
  const qualifiedPattern = /\b\w+\.(\w+)\b/g;
  let match;
  while ((match = qualifiedPattern.exec(sqlStr)) !== null) {
    const colName = match[1].toLowerCase();
    for (const t of tokenizeRaw(colName)) {
      tokens.add(t);
    }
  }
  return tokens;
}

/**
 * Extract string literal values from WHERE clauses (for Type 2 — data learning).
 * Finds patterns like: column = 'VALUE' or column ILIKE '%value%'
 */
function extractWhereValues(sqlStr: string): Map<string, string> {
  const valueMap = new Map<string, string>();

  // Match: column_name = 'VALUE' (exact match)
  const exactPattern = /(\w+)\s*=\s*'([^']+)'/gi;
  let match;
  while ((match = exactPattern.exec(sqlStr)) !== null) {
    const colName = match[1].toLowerCase();
    const value = match[2].toUpperCase();
    // Only learn short values (likely codes/abbreviations)
    if (value.length <= 10 && value.length >= 2 && !/^\d+$/.test(value)) {
      valueMap.set(value.toLowerCase(), value);
    }
  }

  return valueMap;
}

/**
 * Extract meaningful words from user's question.
 */
function extractUserWords(question: string): string[] {
  return question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

/**
 * Check if token chars appear in order within word.
 */
function isPlausibleAbbreviation(word: string, token: string): boolean {
  let wordIdx = 0;
  for (const char of token) {
    const found = word.indexOf(char, wordIdx);
    if (found === -1) return false;
    wordIdx = found + 1;
  }
  return true;
}

/**
 * Upsert a learned abbreviation mapping.
 */
async function upsertLearned(
  connectorId: bigint,
  naturalWord: string,
  dbToken: string,
  source: "schema" | "data",
): Promise<"new" | "reinforced" | null> {
  try {
    const [row] = await db
      .insert(schema.abbreviationLearned)
      .values({
        connector_id: connectorId,
        natural_word: naturalWord,
        db_token: dbToken,
        alpha: 1,
        beta: 0,
        confidence: "0.5000",
        evidence_count: 1,
        source,
        created_by: "LEARNER",
        updated_by: "LEARNER",
      })
      .onConflictDoUpdate({
        target: [
          schema.abbreviationLearned.connector_id,
          schema.abbreviationLearned.natural_word,
          schema.abbreviationLearned.db_token,
        ],
        // Only update active records — respect admin deactivation
        where: eq(schema.abbreviationLearned.is_active, "Y"),
        set: {
          alpha: sql`${schema.abbreviationLearned.alpha} + 1`,
          evidence_count: sql`${schema.abbreviationLearned.evidence_count} + 1`,
          confidence: sql`ROUND(
            (${schema.abbreviationLearned.alpha} + 1)::NUMERIC /
            (${schema.abbreviationLearned.alpha} + 1 + ${schema.abbreviationLearned.beta})::NUMERIC,
            4
          )::TEXT`,
          last_updated_at: new Date(),
          updated_at: new Date(),
          updated_by: "LEARNER",
        },
      })
      .returning({ evidenceCount: schema.abbreviationLearned.evidence_count });
    return row.evidenceCount === 1 ? "new" : "reinforced";
  } catch (err) {
    console.warn("[LEARNER] Failed to upsert abbreviation:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Learn abbreviation mappings from a successful query.
 *
 * Type 1 (schema): Compares user words against column tokens in SQL.
 * Type 2 (data): Compares user words against string values in WHERE clauses.
 */
export interface LearnResult {
  newCount: number;
  reinforcedCount: number;
}

export async function learnFromQuery(
  connectorId: bigint,
  question: string,
  generatedSql: string,
): Promise<LearnResult> {
  const userWords = extractUserWords(question);
  if (userWords.length === 0) return { newCount: 0, reinforcedCount: 0 };

  let newCount = 0;
  let reinforcedCount = 0;

  // ── Type 1: Schema abbreviations (column tokens) ──────────────
  const sqlTokens = extractColumnTokensFromSQL(generatedSql);
  for (const word of userWords) {
    for (const token of sqlTokens) {
      if (word === token) continue;
      if (SKIP_TOKENS.has(token)) continue;
      if (token.length >= word.length) continue;
      if (word[0] !== token[0]) continue;
      if (!isPlausibleAbbreviation(word, token)) continue;

      const result = await upsertLearned(connectorId, word, token, "schema");
      if (result === "new") newCount++;
      else if (result === "reinforced") reinforcedCount++;
    }
  }

  // ── Type 2: Data abbreviations (WHERE clause values) ──────────
  const whereValues = extractWhereValues(generatedSql);
  for (const word of userWords) {
    for (const [valueLower, valueOriginal] of whereValues) {
      if (word === valueLower) continue;
      if (valueLower.length >= word.length) continue;
      if (word[0] !== valueLower[0]) continue;
      if (!isPlausibleAbbreviation(word, valueLower)) continue;

      const result = await upsertLearned(connectorId, word, valueOriginal, "data");
      if (result === "new") newCount++;
      else if (result === "reinforced") reinforcedCount++;
    }
  }

  return { newCount, reinforcedCount };
}
