/**
 * Abbreviation Map Utilities
 *
 * Abbreviation data lives in the database (ask_abbreviation table,
 * data in abbreviation-data.ts — 729 entries across 9 sectors).
 * These utilities help build and merge maps at runtime.
 */

/** Build reverse lookup: abbreviation → canonical word */
export function buildReverseMap(forward: Record<string, string[]>): Record<string, string> {
  const reverse: Record<string, string> = {};
  for (const [word, abbrevs] of Object.entries(forward)) {
    for (const abbr of abbrevs) {
      reverse[abbr.toLowerCase()] = word;
    }
  }
  return reverse;
}

/** Merge multiple abbreviation maps (later maps override earlier for conflicts) */
export function mergeMaps(...maps: Record<string, string[]>[]): Record<string, string[]> {
  const sets: Record<string, Set<string>> = {};
  for (const map of maps) {
    for (const [word, abbrevs] of Object.entries(map)) {
      if (!sets[word]) sets[word] = new Set();
      for (const abbr of abbrevs) sets[word].add(abbr);
    }
  }
  const merged: Record<string, string[]> = {};
  for (const [word, abbrSet] of Object.entries(sets)) {
    merged[word] = Array.from(abbrSet);
  }
  return merged;
}
