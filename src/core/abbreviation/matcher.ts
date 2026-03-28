/**
 * Entity Matcher — Token-overlap scoring with fuzzy fallback
 *
 * Matches user query tokens to database column names using abbreviation maps.
 * Resolves natural language terms to actual database table/column names.
 *
 * "customer stage" → CUSTOMER_STG (score 1.0)
 */

import { distance } from "fastest-levenshtein";
import { tokenize } from "./tokenizer.js";

export interface MatchItem {
  name: string;
  qualifiedName?: string;
}

export interface MatchResult {
  name: string;
  qualifiedName?: string;
  score: number;
  matchType: "exact" | "abbreviation" | "fuzzy";
}

/**
 * Match user input against a list of named items (tables, columns, etc.)
 * Returns top matches sorted by relevance score.
 */
export function matchNames(
  userInput: string,
  items: MatchItem[],
  reverseMap: Record<string, string>,
  topN: number = 20,
): MatchResult[] {
  const queryTokens = tokenize(userInput, reverseMap);
  if (queryTokens.length === 0) return [];

  const scored: MatchResult[] = [];

  for (const item of items) {
    const nameTokens = tokenize(item.name, reverseMap);

    // Score: fraction of query tokens that match any item token
    let matchCount = 0;
    for (const qt of queryTokens) {
      if (nameTokens.some((t) => t === qt)) {
        matchCount += 1;
      } else if (nameTokens.some((t) => t.startsWith(qt) || qt.startsWith(t))) {
        matchCount += 0.7; // partial prefix match
      }
    }

    const score = matchCount / queryTokens.length;
    if (score >= 0.4) {
      scored.push({
        name: item.name,
        qualifiedName: item.qualifiedName,
        score,
        matchType: score >= 0.95 ? "exact" : "abbreviation",
      });
    }
  }

  // Sort by score desc, then shorter names first (more specific)
  scored.sort((a, b) => b.score - a.score || a.name.length - b.name.length);

  // Fuzzy fallback if few results
  if (scored.length < 3) {
    const normalizedQuery = queryTokens.join("_");
    for (const item of items) {
      if (scored.some((s) => s.name === item.name)) continue;
      const dist = distance(normalizedQuery, item.name.toLowerCase());
      const maxLen = Math.max(normalizedQuery.length, item.name.length);
      const fuzzyScore = 1 - dist / maxLen;
      if (fuzzyScore > 0.35) {
        scored.push({
          name: item.name,
          qualifiedName: item.qualifiedName,
          score: fuzzyScore * 0.8,
          matchType: "fuzzy",
        });
      }
    }
    scored.sort((a, b) => b.score - a.score);
  }

  return scored.slice(0, topN);
}
