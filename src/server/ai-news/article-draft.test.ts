import assert from "node:assert/strict";
import test from "node:test";

import { buildDraftPostFields, buildSourcesSection, renderGeneratedArticleBody } from "./article-draft";
import type { GeneratedArticle, ResearchSource } from "./types";

const sources: ResearchSource[] = [
  {
    title: "Department publishes official update",
    url: "https://www.gov.uk/news/example",
    publisher: "Government of the United Kingdom",
    publishedAt: "2026-09-28T10:00:00.000Z",
    accessedAt: "2026-09-28T12:00:00.000Z",
    excerpt: "The department said the service began on Monday.",
    relevance: 0.92,
    sourceType: "OFFICIAL",
    priority: 1,
  },
  {
    title: "Reuters report provides background",
    url: "https://www.reuters.com/world/example",
    publisher: "Reuters",
    publishedAt: "2026-09-28T10:30:00.000Z",
    accessedAt: "2026-09-28T12:00:00.000Z",
    excerpt: "A separate report describes the rollout.",
    relevance: 0.84,
    sourceType: "NEWS",
    priority: 2,
  },
];

const article: GeneratedArticle = {
  title: "Department confirms new service began Monday",
  subtitle: "Officials say the rollout is underway.",
  summary: "The department says a new service started Monday. A separate report provides context as the newsroom verifies more details.",
  content: "The department said the service began on Monday, according to an official update.\n\nA separate report describes the rollout and provides additional context. The available sources do not establish details about the full scope or timeline, so those points remain subject to confirmation.\n\n## What to know\nThe newsroom should review the primary statement and the independent report before publication.",
  tldr: ["The department said the service began Monday."],
  keywords: ["new service", "department update"],
  tags: ["policy", "service"],
  seoTitle: "Department Confirms New Service Began Monday",
  metaDescription: "The department says a new service started Monday, while a separate report provides more background and details are still being verified.",
  slug: "department-confirms-new-service",
  category: "World",
  sourceUrls: sources.map((source) => source.url),
};

test("converts plain AI paragraphs into safe Tiptap-compatible HTML", () => {
  const html = renderGeneratedArticleBody("First paragraph.\n\n## Context\n\n<script>alert(1)</script>");
  assert.match(html, /<p>First paragraph\.<\/p>/);
  assert.match(html, /<h2>Context<\/h2>/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
});

test("source list escapes untrusted provider titles, publishers and URL attributes", () => {
  const html = buildSourcesSection([{
    ...sources[0]!,
    title: '\"><img src=x onerror=alert(1)>',
    publisher: "<script>alert(1)</script>",
    url: 'https://www.gov.uk/news/example\" onmouseover=\"alert(1)',
  }]);
  assert.doesNotMatch(html, /<img|<script|"(?:onerror|onmouseover)="/i);
  assert.match(html, /&lt;img/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&quot; onmouseover=&quot;/);
});

test("article draft persistence shape is always DRAFT and includes durable citations and SEO", () => {
  const draft = buildDraftPostFields({
    article,
    selectedSources: sources,
    categoryId: "category-world",
    authorId: "newsroom-author",
    trendId: "trend-123",
    uniqueSlug: "department-confirms-new-service",
    sourceHashes: ["a".repeat(64), "b".repeat(64)],
  });
  assert.equal(draft.status, "DRAFT");
  assert.equal(draft.isTrending, false);
  assert.equal(draft.showInHero, false);
  assert.equal(draft.trendId, "trend-123");
  assert.equal(draft.articleSources.length, 2);
  assert.match(draft.content, /<h2>Sources<\/h2>/);
  assert.match(draft.content, /https:\/\/www\.gov\.uk\/news\/example/);
  assert.equal(draft.seoTitle, article.seoTitle);
  assert.deepEqual(draft.matchedKeywords, article.keywords);
  assert.deepEqual(draft.tags, article.tags);
});

test("draft builder rejects empty or unusably short article bodies", () => {
  assert.throws(() => buildDraftPostFields({
    article: { ...article, content: "<script>x</script>" },
    selectedSources: sources,
    categoryId: "category-world",
    authorId: "newsroom-author",
    trendId: "trend-123",
    uniqueSlug: "short",
    sourceHashes: ["a".repeat(64), "b".repeat(64)],
  }), /too short/i);
});
