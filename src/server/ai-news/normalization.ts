import type { ProviderTrend } from "./types";

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "after", "before", "by", "for",
  "from", "in", "into", "is", "it", "its", "of", "on", "or", "the", "to",
  "with", "who", "what", "when", "where", "why", "how", "latest", "live",
  "breaking", "update", "updates", "news", "today", "now", "explained",
]);

const SYNONYM_GROUPS: string[][] = [
  ["death", "dies", "died", "dead", "deaths", "obituary", "passes", "passed", "passing"],
  ["launch", "launched", "launches", "unveil", "unveils", "unveiled", "release", "releases", "released"],
  ["win", "wins", "won", "victory", "beat", "beats", "defeats", "defeated"],
  ["crash", "crashes", "crashed", "accident", "accidents", "collision", "collides"],
  ["election", "elections", "vote", "voting", "polls", "poll"],
  ["ban", "bans", "banned", "prohibit", "prohibits", "prohibited"],
];

const TOKEN_CANONICAL = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  const canonical = group[0]!;
  for (const token of group) TOKEN_CANONICAL.set(token, canonical);
}

/** Normalize provider queries for uniqueness and cross-headline comparison. */
export function normalizeTrendQuery(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token && !STOP_WORDS.has(token))
    .map((token) => TOKEN_CANONICAL.get(token) ?? token)
    .join(" ")
    .slice(0, 300);
}

/**
 * Token overlap with a small newsroom synonym map catches paraphrased event
 * headlines (e.g. "X dies" vs "X death") without relying on brittle exact
 * strings. The score is a candidate signal, not a final editorial decision.
 */
export function topicSimilarity(left: string, right: string): number {
  const leftTokens = new Set(normalizeTrendQuery(left).split(" ").filter(Boolean));
  const rightTokens = new Set(normalizeTrendQuery(right).split(" ").filter(Boolean));
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;

  let shared = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) shared += 1;
  if (shared === 0) return 0;
  if (shared === leftTokens.size && shared === rightTokens.size) return 1;
  if (Math.min(leftTokens.size, rightTokens.size) === 1) return 0;

  const containment = shared / Math.min(leftTokens.size, rightTokens.size);
  const jaccard = shared / (leftTokens.size + rightTokens.size - shared);
  return Math.max(containment * 0.88, jaccard);
}

export interface DuplicateMatch<T> {
  candidate: T;
  similarity: number;
}

export function findSimilarTopic<T extends { title: string; summary?: string }>(
  query: string,
  candidates: T[],
  threshold = 0.72,
): DuplicateMatch<T> | null {
  let best: DuplicateMatch<T> | null = null;
  for (const candidate of candidates) {
    const titleSimilarity = topicSimilarity(query, candidate.title);
    const summarySimilarity = candidate.summary
      ? topicSimilarity(query, candidate.summary)
      : 0;
    const similarity = Math.max(titleSimilarity, summarySimilarity);
    if (similarity >= threshold && (!best || similarity > best.similarity)) {
      best = { candidate, similarity };
    }
  }
  return best;
}

/** Convert Google's display values such as "2.1M+" into an approximate count. */
export function parseApproxSearchVolume(input: string | null | undefined): number | null {
  if (!input) return null;
  const value = input.trim().replace(/,/g, "");
  if (!value || /breakout/i.test(value)) return null;
  const match = value.match(/^(\d+(?:\.\d+)?)\s*([kmb])?\s*\+?$/i);
  if (!match) return null;
  const number = Number(match[1]);
  const multiplier = { k: 1_000, m: 1_000_000, b: 1_000_000_000 }[
    (match[2] ?? "").toLowerCase() as "k" | "m" | "b"
  ] ?? 1;
  const parsed = Math.round(number * multiplier);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** Safe country handling for the Google Trends `geo` parameter. */
export function normalizeCountry(value: string | undefined): string {
  const country = value?.trim().toUpperCase() ?? "IN";
  return /^[A-Z]{2}$/.test(country) ? country : "IN";
}

export function deduplicateProviderTrends<T extends { query: string }>(items: T[]): T[] {
  const unique = new Map<string, T>();
  for (const item of items) {
    const normalized = normalizeTrendQuery(item.query);
    if (!normalized) continue;
    if (!unique.has(normalized)) unique.set(normalized, item);
  }
  return [...unique.values()];
}

export function providerTrendSchemaValue(input: Partial<ProviderTrend> & { query: string; country: string; source: string }): ProviderTrend {
  const query = input.query.trim().slice(0, 300);
  return {
    query,
    normalizedQuery: normalizeTrendQuery(input.normalizedQuery || query),
    searchVolume:
      typeof input.searchVolume === "number" && Number.isFinite(input.searchVolume)
        ? Math.max(0, Math.round(input.searchVolume))
        : null,
    searchGrowth:
      typeof input.searchGrowth === "number" && Number.isFinite(input.searchGrowth)
        ? input.searchGrowth
        : null,
    startedAt:
      input.startedAt && !Number.isNaN(new Date(input.startedAt).getTime())
        ? new Date(input.startedAt).toISOString()
        : null,
    isActive: input.isActive ?? true,
    relatedQueries: Array.from(
      new Set((input.relatedQueries ?? []).map((query) => query.trim()).filter(Boolean)),
    ).slice(0, 12),
    country: normalizeCountry(input.country),
    category: input.category?.trim().slice(0, 80) || null,
    source: input.source.trim().slice(0, 100),
  };
}

export function isTrendExpired(lastSeenAt: Date | string, now = new Date(), ttlHours = 36): boolean {
  const seenAt = lastSeenAt instanceof Date ? lastSeenAt : new Date(lastSeenAt);
  if (Number.isNaN(seenAt.getTime())) return true;
  return now.getTime() - seenAt.getTime() > ttlHours * 60 * 60 * 1000;
}

const CATEGORY_KEYWORDS: Array<[string, string[]]> = [
  ["Technology", ["ai", "artificial intelligence", "google", "apple", "microsoft", "openai", "chip", "software", "phone", "tech"]],
  ["Sports", ["cricket", "football", "soccer", "nba", "nfl", "tennis", "olympic", "fifa", "ipl", "match", "tournament"]],
  ["Entertainment", ["movie", "film", "actor", "actress", "music", "singer", "celebrity", "netflix", "box office"]],
  ["Business", ["stock", "market", "shares", "ipo", "company", "business", "economy", "bank", "price", "earnings"]],
  ["Politics", ["election", "president", "prime minister", "parliament", "government", "minister", "vote", "policy", "court"]],
  ["Science", ["nasa", "space", "climate", "research", "study", "scientist", "earthquake", "weather", "monsoon"]],
];

export function inferTrendCategory(query: string): string | null {
  const normalized = ` ${normalizeTrendQuery(query)} `;
  const category = CATEGORY_KEYWORDS.find(([, terms]) =>
    terms.some((term) => normalized.includes(` ${normalizeTrendQuery(term)} `)),
  )?.[0];
  return category ?? null;
}

const SENSITIVE_TERMS = [
  "death", "died", "dies", "dead", "killed", "murder", "shooting", "crash", "accident",
  "arrest", "charged", "crime", "police", "health", "hospital", "disease", "virus",
  "vaccine", "medical", "election", "vote", "government", "president", "minister",
  "parliament", "court", "lawsuit", "war", "terror", "protest",
];

export function isSensitiveNewsTopic(query: string): boolean {
  const normalized = normalizeTrendQuery(query);
  return SENSITIVE_TERMS.some((term) => normalized.split(" ").includes(TOKEN_CANONICAL.get(term) ?? term));
}

export function isHighRiskTopic(query: string): boolean {
  const normalized = ` ${normalizeTrendQuery(query)} `;
  const highRiskTerms = [
    "death", "died", "dies", "dead", "killed", "murder", "shooting", "crash", "accident", "fatal",
    "arrest", "crime", "health", "hospital", "disease", "virus", "vaccine", "medical",
    "election", "government", "president", "prime minister", "minister", "parliament", "court",
    "lawsuit", "war", "terror", "protest",
  ];
  return highRiskTerms.some((term) => normalized.includes(` ${normalizeTrendQuery(term)} `));
}
