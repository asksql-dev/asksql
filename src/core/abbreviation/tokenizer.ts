/**
 * Tokenizer — splits database names and user queries into canonical tokens
 *
 * Handles: underscore_case, camelCase, UPPER_CASE, kebab-case
 */

/** Canonicalize a token using the reverse abbreviation map */
export function canonicalize(token: string, reverseMap: Record<string, string>): string {
  const lower = token.toLowerCase();
  return reverseMap[lower] ?? lower;
}

/**
 * Tokenize a name by underscore, hyphen, space, @, and camelCase boundaries.
 * Returns canonicalized lowercase tokens.
 */
export function tokenize(name: string, reverseMap: Record<string, string>): string[] {
  // Split by common delimiters
  let parts = name.split(/[\s_\-@]+/);

  // Further split camelCase within each part
  parts = parts.flatMap((part) =>
    part
      .replace(/([a-z])([A-Z])/g, "$1_$2")
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
      .split("_")
  );

  return parts
    .map((t) => t.toLowerCase())
    .filter((t) => t.length > 1)
    .map((t) => canonicalize(t, reverseMap));
}

/**
 * Tokenize without canonicalization — for raw token extraction.
 */
export function tokenizeRaw(name: string): string[] {
  let parts = name.split(/[\s_\-@]+/);
  parts = parts.flatMap((part) =>
    part
      .replace(/([a-z])([A-Z])/g, "$1_$2")
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
      .split("_")
  );
  return parts.map((t) => t.toLowerCase()).filter((t) => t.length > 1);
}
