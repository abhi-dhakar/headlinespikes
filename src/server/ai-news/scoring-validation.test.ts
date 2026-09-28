import assert from "node:assert/strict";
import test from "node:test";

import { calculateOpportunityScore, OPPORTUNITY_SCORE_WEIGHTS } from "./opportunity-score";
import { assertResearchSourceReferences, createSEOFallbacks, parseJsonObject, validateGeneratedArticle, validateResearchSynthesis } from "./validation";
import { NewsroomServiceError, ProviderUnavailableError, toNewsroomHttpError } from "./errors";
import { classifySourceDomain, hasMultiplePublishers, hasPrimarySource, vetWebSearchResults } from "./source-quality";
import { isStaffRole } from "@/lib/roles";
import type { ResearchSource } from "./types";

const now = new Date("2026-09-28T12:00:00.000Z");
const source1: ResearchSource = {
  title: "Official statement",
  url: "https://www.gov.uk/example",
  publisher: "Government of the United Kingdom",
  publishedAt: "2026-09-28T10:00:00.000Z",
  accessedAt: now.toISOString(),
  excerpt: "The department confirmed that the program began on Monday.",
  relevance: 0.93,
  sourceType: "OFFICIAL",
  priority: 1,
};
const source2: ResearchSource = {
  title: "Independent report",
  url: "https://www.reuters.com/world/example",
  publisher: "Reuters",
  publishedAt: "2026-09-28T10:30:00.000Z",
  accessedAt: now.toISOString(),
  excerpt: "Two independent organizations reported a new program on Monday.",
  relevance: 0.88,
  sourceType: "NEWS",
  priority: 2,
};

const generatedArticle = {
  title: "New program begins after government confirmation",
  subtitle: "Officials say the rollout began Monday, while independent reporting adds context.",
  summary: "A government department confirmed that a new program began on Monday. Reuters separately reported the rollout, while important details remain subject to review.",
  content: "The government department said the program began on Monday, according to an official statement. Reuters separately reported that two organizations were involved. The available reports do not establish further details. Editors should confirm the full scope of the rollout before publication.\n\nThe statement did not describe every element of the program. The independent report provides additional context, but some details remain unconfirmed. This draft keeps those distinctions clear and avoids adding unsupported claims.\n\nReaders should consult the department's statement and the independent report for further information.",
  tldr: ["The department said the program began Monday.", "Reuters separately reported the rollout."],
  keywords: ["program rollout", "government statement"],
  tags: ["policy", "government"],
  seoTitle: "Government Confirms New Program Began on Monday",
  metaDescription: "A government department confirmed a new program began on Monday; a separate Reuters report provides additional context for readers.",
  slug: "government-confirms-new-program",
  category: "World",
  sourceUrls: [source1.url, source2.url],
};

test("opportunity score exposes the requested weights and factor explanations", () => {
  assert.deepEqual(OPPORTUNITY_SCORE_WEIGHTS, {
    searchVolume: 20,
    freshness: 25,
    momentum: 20,
    searchIntent: 15,
    newsworthiness: 10,
    sourceAvailability: 10,
  });
  const result = calculateOpportunityScore({
    query: "Government launches new program",
    searchVolume: 100_000,
    searchGrowth: 80,
    startedAt: new Date(now.getTime() - 2 * 3_600_000),
    firstSeenAt: new Date(now.getTime() - 2 * 3_600_000),
    isActive: true,
    relatedQueries: ["program start date"],
    credibleSourceCount: 4,
  }, now);
  assert.ok(result.score >= 0 && result.score <= 100);
  assert.equal(result.confidence, "RESEARCHED");
  assert.ok(result.factors.freshness.explanation.includes("hours"));
  assert.equal(result.factors.sourceAvailability.score, 100);
  assert.ok(result.factors.searchVolume.contribution > 0);
});

test("inactive topics receive an explicit opportunity-score penalty", () => {
  const base = {
    query: "President announces national policy response",
    searchVolume: 500_000,
    searchGrowth: 250,
    startedAt: new Date(now.getTime() - 30 * 60_000),
    firstSeenAt: new Date(now.getTime() - 30 * 60_000),
    relatedQueries: ["policy details"],
    credibleSourceCount: 4,
  };
  const active = calculateOpportunityScore({ ...base, isActive: true }, now);
  const inactive = calculateOpportunityScore({ ...base, isActive: false }, now);
  assert.equal(active.score - inactive.score, 20);
  assert.equal(inactive.adjustments[0]?.label, "Inactive trend");
});

test("missing volume and growth remain explicit unknowns rather than invented values", () => {
  const result = calculateOpportunityScore({
    query: "New satellite launch",
    searchVolume: null,
    searchGrowth: null,
    startedAt: null,
    isActive: true,
  }, now);
  assert.equal(result.factors.searchVolume.score, 30);
  assert.equal(result.factors.momentum.score, 45);
  assert.ok(result.factors.searchVolume.explanation.includes("not supplied"));
  assert.ok(result.factors.momentum.explanation.includes("not reported"));
  assert.equal(result.confidence, "PRELIMINARY");
});

test("AI JSON parser accepts fenced JSON and rejects malformed output", () => {
  assert.deepEqual(parseJsonObject("```json\n{\"ok\":true}\n```"), { ok: true });
  assert.throws(() => parseJsonObject("not json"), /valid JSON/i);
});

test("generated response validation requires real research URLs and bounded TL;DR", () => {
  assert.equal(validateGeneratedArticle(generatedArticle, [source1, source2]).sourceUrls.length, 2);
  assert.throws(() => validateGeneratedArticle({ ...generatedArticle, sourceUrls: [source1.url, "https://not-in-research.example/news"] }, [source1, source2]), /source URL/i);
  assert.throws(() => validateGeneratedArticle({ ...generatedArticle, tldr: ["1", "2", "3", "4"] }, [source1, source2]), /schema/i);
  assert.throws(() => assertResearchSourceReferences(["javascript:alert(1)"], [source1, source2]), /source URL/i);
});

test("research synthesis retains conflicting reports and validates source references", () => {
  const result = validateResearchSynthesis({
    whatHappened: "Two reports describe different dates for the rollout.",
    when: "The reports differ.",
    where: "The country was not specified.",
    entities: ["The department"],
    confirmedFacts: [{ text: "The department issued a statement.", status: "CONFIRMED", sourceUrls: [source1.url] }],
    reportedClaims: [],
    unconfirmedClaims: [],
    conflicts: [{
      issue: "The rollout date differs between reports.",
      versions: [
        { account: "The official statement says Monday.", sourceUrls: [source1.url] },
        { account: "A separate report describes Tuesday.", sourceUrls: [source2.url] },
      ],
    }],
    latestDevelopments: [],
    quotes: [],
  }, [source1, source2]);
  assert.equal(result.conflicts.length, 1);
  assert.throws(() => validateResearchSynthesis({
    whatHappened: "A claim.", when: "", where: "", entities: [], confirmedFacts: [], reportedClaims: [],
    unconfirmedClaims: [], conflicts: [{ issue: "Conflict", versions: [
      { account: "One", sourceUrls: ["https://fake.example/1"] },
      { account: "Two", sourceUrls: [source2.url] },
    ] }], latestDevelopments: [], quotes: [],
  }, [source1, source2]), /source URL/i);
});

test("a CONFIRMED research claim needs an official primary source or two independent citations", () => {
  const synthesis = {
    whatHappened: "A report described the rollout.",
    when: "Monday",
    where: "",
    entities: [],
    confirmedFacts: [{ text: "The rollout began Monday.", status: "CONFIRMED", sourceUrls: [source2.url] }],
    reportedClaims: [],
    unconfirmedClaims: [],
    conflicts: [],
    latestDevelopments: [],
    quotes: [],
  };
  assert.throws(() => validateResearchSynthesis(synthesis, [source1, source2]), /marked CONFIRMED/i);
  assert.doesNotThrow(() => validateResearchSynthesis({
    ...synthesis,
    confirmedFacts: [{ ...synthesis.confirmedFacts[0]!, sourceUrls: [source1.url] }],
  }, [source1, source2]));
});

test("quoted text must be an exact case-sensitive excerpt substring", () => {
  const synthesis = {
    whatHappened: "The department issued an update.",
    when: "Monday",
    where: "",
    entities: [],
    confirmedFacts: [],
    reportedClaims: [],
    unconfirmedClaims: [],
    conflicts: [],
    latestDevelopments: [],
    quotes: [{ quote: "the department confirmed", speaker: "Department", sourceUrl: source1.url }],
  };
  assert.throws(() => validateResearchSynthesis(synthesis, [source1, source2]), /matched to the source excerpt/i);
});

test("SEO fallback creates clean slugs and practical metadata lengths", () => {
  const seo = createSEOFallbacks({
    title: "  Beyoncé Announces New Album: Full Details!  ",
    summary: "Beyoncé announced a new album today. More details are expected from the official announcement.",
  });
  assert.equal(seo.slug, "beyonce-announces-new-album-full-details");
  assert.ok(seo.seoTitle.length <= 60);
  assert.ok(seo.metaDescription.length <= 160);
  assert.match(seo.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
});

test("source vetting rejects untrusted blogs and retains independent primary/news publishers", () => {
  assert.equal(classifySourceDomain("https://www.gov.uk/guidance/example"), "OFFICIAL");
  assert.equal(classifySourceDomain("https://pib.gov.in/press-release/example"), "OFFICIAL");
  assert.equal(classifySourceDomain("https://www.apple.com/newsroom/example"), "OFFICIAL");
  assert.equal(classifySourceDomain("https://reuters.com/world/example"), "NEWS");
  assert.equal(classifySourceDomain("https://random-seo-blog.example/post"), null);
  assert.equal(classifySourceDomain("https://medium.com/@writer/news"), null);
  const vetted = vetWebSearchResults([
    { title: "Official statement", url: source1.url, publisher: source1.publisher, publishedAt: source1.publishedAt, excerpt: source1.excerpt, relevance: 0.9 },
    { title: "Reuters report", url: source2.url, publisher: source2.publisher, publishedAt: source2.publishedAt, excerpt: source2.excerpt, relevance: 0.8 },
    { title: "SEO blog", url: "https://random-seo-blog.example/post", publisher: "Unknown", publishedAt: null, excerpt: "unverified", relevance: 1 },
  ], now);
  assert.equal(vetted.length, 2);
  assert.equal(vetted[0]?.publisher, "gov.uk");
  assert.equal(hasMultiplePublishers(vetted, 2), true);
  assert.equal(hasPrimarySource(vetted), true);
  const reutersOnly = vetWebSearchResults([
    { title: "Report A", url: "https://www.reuters.com/world/a", publisher: "Different Outlet One", publishedAt: null, excerpt: "Reuters reports enough details to verify the first side of this story.", relevance: 0.9 },
    { title: "Report B", url: "https://news.reuters.com/world/b", publisher: "Different Outlet Two", publishedAt: null, excerpt: "Another Reuters page reports enough detail from the same publisher.", relevance: 0.8 },
  ], now);
  assert.equal(hasMultiplePublishers(reutersOnly, 2), false);
});

test("staff authorization accepts only signed-in newsroom roles", () => {
  assert.equal(isStaffRole("ADMIN"), true);
  assert.equal(isStaffRole("EDITOR"), true);
  assert.equal(isStaffRole("USER"), false);
  assert.equal(isStaffRole(null), false);
});

test("API error mapping is useful for provider and research failures without leaking internals", () => {
  const provider = toNewsroomHttpError(new ProviderUnavailableError("ai", "AI provider rate limit reached.", 429));
  assert.equal(provider.status, 429);
  assert.match(provider.body.error.message, /rate limit/i);
  const internal = toNewsroomHttpError(new Error("db password should not be shown"));
  assert.equal(internal.status, 500);
  assert.doesNotMatch(internal.body.error.message, /password/i);
  const custom = toNewsroomHttpError(new NewsroomServiceError("Input was invalid.", "bad_input", 400));
  assert.equal(custom.status, 400);
});
