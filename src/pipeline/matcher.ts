/**
 * Keyword spike matching.
 *
 * An item "spikes" when its title contains at least one active trending
 * keyword as a whole word/phrase — boundary-aware, so the keyword "ai"
 * matches "AI summit" but never "said" or "air". Matching is done on
 * normalised lower-case text; matched keywords are stored on the draft for
 * editorial context.
 */

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Whole-phrase containment with non-alphanumeric boundaries.
 * (`\b` is unreliable when keywords start/end with punctuation, so the
 * boundary is expressed explicitly.)
 */
export function containsPhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const pattern = new RegExp(
    `(^|[^a-z0-9])${escapeRegExp(needle)}([^a-z0-9]|$)`,
    "i",
  );
  return pattern.test(haystack);
}

/**
 * Returns the de-duplicated list of keywords matched by `title`
 * (empty array → no spike → item is skipped).
 */
export function findKeywordMatches(title: string, keywords: string[]): string[] {
  const haystack = normalizeText(title);
  if (!haystack) return [];

  const matched: string[] = [];
  for (const keyword of keywords) {
    const needle = normalizeText(keyword);
    if (needle.length < 2) continue;
    if (containsPhrase(haystack, needle) && !matched.includes(needle)) {
      matched.push(needle);
    }
  }
  return matched;
}
