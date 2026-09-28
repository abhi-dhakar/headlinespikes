import { normalizeTrendQuery } from "./normalization";
import type { TrendScoreBreakdown } from "./types";

export interface OpportunityInput {
  query: string;
  searchVolume: number | null;
  searchGrowth: number | null;
  startedAt: Date | string | null;
  firstSeenAt?: Date | string | null;
  isActive: boolean;
  relatedQueries?: string[];
  searchIntentClarity?: number;
  newsworthiness?: number;
  articleUsefulness?: number;
  credibleSourceCount?: number;
  alreadyCovered?: boolean;
}

export const OPPORTUNITY_SCORE_WEIGHTS = {
  searchVolume: 20,
  freshness: 25,
  momentum: 20,
  searchIntent: 15,
  newsworthiness: 10,
  sourceAvailability: 10,
} as const;

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function dateMillis(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const result = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(result) ? result : null;
}

function volumeScore(volume: number | null): number {
  if (volume === null || !Number.isFinite(volume) || volume <= 0) return 30;
  // The volume value is already an approximate provider bucket. Log scaling
  // makes a 10K topic meaningful without letting one huge query dominate.
  const fraction = Math.log10(Math.max(volume, 100) / 100) / Math.log10(10_000);
  return clampScore(fraction * 100);
}

function freshnessScore(input: OpportunityInput, now: Date): { score: number; ageHours: number | null } {
  const basis = dateMillis(input.startedAt) ?? dateMillis(input.firstSeenAt);
  if (basis === null) return { score: 35, ageHours: null };
  const ageHours = Math.max(0, (now.getTime() - basis) / 3_600_000);
  if (ageHours <= 1) return { score: 100, ageHours };
  if (ageHours <= 6) return { score: clampScore(100 - ((ageHours - 1) / 5) * 20), ageHours };
  if (ageHours <= 12) return { score: clampScore(80 - ((ageHours - 6) / 6) * 20), ageHours };
  if (ageHours <= 24) return { score: clampScore(60 - ((ageHours - 12) / 12) * 30), ageHours };
  if (ageHours <= 48) return { score: clampScore(30 - ((ageHours - 24) / 24) * 20), ageHours };
  return { score: 5, ageHours };
}

function momentumScore(growth: number | null): number {
  if (growth === null || !Number.isFinite(growth)) return 45;
  if (growth <= -50) return 0;
  if (growth < 0) return clampScore(30 + growth * 0.6);
  if (growth < 25) return clampScore(35 + growth * 0.8);
  if (growth < 100) return clampScore(55 + ((growth - 25) / 75) * 20);
  if (growth < 500) return clampScore(75 + ((growth - 100) / 400) * 25);
  return 100;
}

function inferIntent(query: string, relatedQueries: string[]): number {
  const tokens = normalizeTrendQuery(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return 20;
  if (tokens.length === 1) return 38;
  if (tokens.length <= 6) return relatedQueries.length > 0 ? 72 : 62;
  return relatedQueries.length > 0 ? 62 : 50;
}

function inferNewsworthiness(query: string): number {
  const text = normalizeTrendQuery(query);
  const eventTerms = [
    "announces", "announcement", "launch", "court", "election", "minister", "president",
    "death", "dies", "crash", "accident", "recall", "ban", "policy", "strike", "win",
    "defeated", "result", "report", "study", "earthquake", "storm", "company", "stock",
  ];
  const matchingTerms = eventTerms.filter((term) => text.includes(term));
  const tokens = text.split(" ").filter(Boolean);
  return clampScore((tokens.length >= 2 ? 48 : 30) + Math.min(45, matchingTerms.length * 18));
}

function inferUsefulness(query: string, relatedQueries: string[]): number {
  const terms = normalizeTrendQuery(query).split(" ").filter(Boolean);
  const explainTerms = ["how", "what", "why", "impact", "explained", "guide", "recall", "price", "deadline"];
  const hasUsefulIntent = explainTerms.some((term) => terms.includes(term));
  return clampScore(48 + (terms.length >= 2 ? 12 : 0) + (relatedQueries.length > 0 ? 8 : 0) + (hasUsefulIntent ? 16 : 0));
}

function sourceAvailabilityScore(sourceCount: number | undefined): number {
  if (sourceCount === undefined) return 35; // discovery-only estimate; not verified yet
  if (sourceCount <= 0) return 0;
  if (sourceCount === 1) return 35;
  if (sourceCount === 2) return 65;
  if (sourceCount === 3) return 82;
  return 100;
}

export function calculateOpportunityScore(
  input: OpportunityInput,
  now = new Date(),
): TrendScoreBreakdown {
  const freshness = freshnessScore(input, now);
  const usefulness = clampScore(input.articleUsefulness ?? inferUsefulness(input.query, input.relatedQueries ?? []));
  const newsworthiness = clampScore(
    input.newsworthiness === undefined
      ? inferNewsworthiness(input.query) * 0.7 + usefulness * 0.3
      : input.newsworthiness * 0.7 + usefulness * 0.3,
  );
  const factorScores = {
    searchVolume: volumeScore(input.searchVolume),
    freshness: freshness.score,
    momentum: momentumScore(input.searchGrowth),
    searchIntent: clampScore(input.searchIntentClarity ?? inferIntent(input.query, input.relatedQueries ?? [])),
    newsworthiness,
    sourceAvailability: sourceAvailabilityScore(input.credibleSourceCount),
  };
  const explanations = {
    searchVolume:
      input.searchVolume === null
        ? "Search volume was not supplied by the trend source; a neutral baseline is used."
        : `Approximate provider volume: ${input.searchVolume.toLocaleString("en-US")} searches.`,
    freshness:
      freshness.ageHours === null
        ? "Trend start time is unavailable."
        : `Trend started or was first observed ${freshness.ageHours < 1 ? "less than an hour" : `${Math.round(freshness.ageHours)} hours`} ago.`,
    momentum:
      input.searchGrowth === null
        ? "Growth is not reported yet; momentum remains neutral until another snapshot is available."
        : `${input.searchGrowth >= 0 ? "+" : ""}${input.searchGrowth.toFixed(0)}% since the last available snapshot.`,
    searchIntent:
      input.searchIntentClarity === undefined
        ? "Preliminary clarity estimate from query specificity; AI analysis may refine it."
        : "AI newsroom assessment of whether the search intent is clear.",
    newsworthiness:
      input.newsworthiness === undefined
        ? "Preliminary event/news signal blended with potential reader usefulness."
        : "AI newsroom assessment blended with practical reader usefulness.",
    sourceAvailability:
      input.credibleSourceCount === undefined
        ? "Research has not run; source availability is unknown (discovery estimate only)."
        : `${input.credibleSourceCount} vetted source${input.credibleSourceCount === 1 ? "" : "s"} found.`,
  };

  const factors = Object.fromEntries(
    Object.entries(OPPORTUNITY_SCORE_WEIGHTS).map(([key, weight]) => [
      key,
      {
        score: factorScores[key as keyof typeof factorScores],
        weight,
        contribution: (factorScores[key as keyof typeof factorScores] * weight) / 100,
        explanation: explanations[key as keyof typeof explanations],
      },
    ]),
  ) as TrendScoreBreakdown["factors"];

  let total = Object.values(factors).reduce((sum, factor) => sum + factor.contribution, 0);
  const adjustments: TrendScoreBreakdown["adjustments"] = [];
  if (!input.isActive) {
    total -= 20;
    adjustments.push({
      label: "Inactive trend",
      points: -20,
      explanation: "The provider no longer marks this topic as active.",
    });
  }
  if (input.alreadyCovered) {
    total -= 30;
    adjustments.push({
      label: "Already covered",
      points: -30,
      explanation: "A recent newsroom article appears to cover the same topic.",
    });
  }
  const score = clampScore(total);

  return {
    factors,
    articleUsefulness: usefulness,
    adjustments,
    score,
    confidence: input.credibleSourceCount === undefined ? "PRELIMINARY" : "RESEARCHED",
  };
}

export function opportunityRecommendation(score: number, rationale?: string): string {
  if (rationale?.trim()) return rationale.trim().slice(0, 500);
  if (score >= 75) return "Strong candidate for timely reporting; verify the key facts with primary sources before drafting.";
  if (score >= 55) return "Worth a closer look if reliable sources confirm a useful news angle.";
  if (score >= 35) return "Monitor the topic; more momentum or clearer intent may improve its newsroom value.";
  return "Low current opportunity. Keep on the watchlist rather than generating an article now.";
}
