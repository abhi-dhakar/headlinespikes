import { htmlToTextLength } from "@/lib/sanitize";

import type { GeneratedArticle, ResearchSource } from "./types";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Convert model plain text into the existing Tiptap-compatible HTML format. */
export function renderGeneratedArticleBody(body: string): string {
  const lines = body.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  return lines
    .map((block) => {
      const text = block.trim();
      if (!text) return "";
      const heading = text.match(/^#{2,3}\s+(.+)$/);
      if (heading) return `<h2>${escapeHtml(heading[1]!.trim())}</h2>`;
      if (/^[-*]\s+/.test(text)) {
        const items = text
          .split("\n")
          .map((line) => line.replace(/^[-*]\s+/, "").trim())
          .filter(Boolean)
          .map((line) => `<li>${escapeHtml(line)}</li>`)
          .join("");
        return `<ul>${items}</ul>`;
      }
      return `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`;
    })
    .filter(Boolean)
    .join("\n");
}

export function buildSourcesSection(sources: ResearchSource[]): string {
  const unique = [...new Map(sources.map((source) => [source.url, source])).values()];
  if (!unique.length) return "";
  const list = unique.map((source) => {
    const details = [source.publisher, source.publishedAt ? new Date(source.publishedAt).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null]
      .filter(Boolean)
      .join(" · ");
    return `<li><a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer nofollow">${escapeHtml(source.title)}</a>${details ? ` — ${escapeHtml(details)}` : ""}</li>`;
  }).join("");
  return `<h2>Sources</h2><ul>${list}</ul>`;
}

export interface DraftPostFields {
  title: string;
  subtitle: string;
  summary: string;
  content: string;
  tldr: string[];
  matchedKeywords: string[];
  tags: string[];
  seoTitle: string;
  metaDescription: string;
  slug: string;
  categoryId: string;
  authorId: string;
  trendId: string;
  articleSources: Array<{
    title: string;
    url: string;
    urlHash: string;
    publisher: string;
    publishedAt: Date | null;
    accessedAt: Date;
    sourceType: string;
    priority: number;
  }>;
  status: "DRAFT";
  isTrending: false;
  showInHero: false;
  viewCount: 0;
}

/** Draft-only persistence input shared by the DB adapter and unit tests. */
export function buildDraftPostFields(input: {
  article: GeneratedArticle;
  selectedSources: ResearchSource[];
  categoryId: string;
  authorId: string;
  trendId: string;
  uniqueSlug: string;
  sourceHashes: string[];
}): DraftPostFields {
  const body = renderGeneratedArticleBody(input.article.content);
  const sources = buildSourcesSection(input.selectedSources);
  const content = [body, sources].filter(Boolean).join("\n");
  if (htmlToTextLength(content) < 80) {
    throw new Error("Generated article body was too short to save as a draft.");
  }

  return {
    title: input.article.title.trim().slice(0, 300),
    subtitle: input.article.subtitle.trim().slice(0, 300),
    summary: input.article.summary.trim().slice(0, 500),
    content,
    tldr: input.article.tldr.slice(0, 3),
    matchedKeywords: [...new Set(input.article.keywords)].slice(0, 10),
    tags: [...new Set(input.article.tags)].slice(0, 10),
    seoTitle: input.article.seoTitle.trim().slice(0, 70),
    metaDescription: input.article.metaDescription.trim().slice(0, 180),
    slug: input.uniqueSlug,
    categoryId: input.categoryId,
    authorId: input.authorId,
    trendId: input.trendId,
    articleSources: input.selectedSources.map((source, index) => ({
      title: source.title.slice(0, 500),
      url: source.url,
      urlHash: input.sourceHashes[index]!,
      publisher: source.publisher.slice(0, 200),
      publishedAt: source.publishedAt ? new Date(source.publishedAt) : null,
      accessedAt: new Date(source.accessedAt),
      sourceType: source.sourceType,
      priority: source.priority,
    })),
    status: "DRAFT",
    isTrending: false,
    showInHero: false,
    viewCount: 0,
  };
}
