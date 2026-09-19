import { prisma } from "../lib/prisma";
import { slugify, truncateTo } from "../lib/utils";
import type { FeedSource, PipelineConfig } from "./config";
import type { Logger } from "./logger";
import { normalizeText } from "./matcher";
import type { NormalizedItem } from "./rss";

/**
 * De-duplication + draft persistence.
 *
 * De-dupe is two-tier:
 *  1. `sourceUrl` — unique index in Postgres (hard guarantee, also protects
 *     against concurrent pipeline runs via P2002 handling).
 *  2. Case-insensitive exact title match — catches the same story syndicated
 *     across outlets under different URLs.
 *
 * Both checks are BATCHED per feed (two queries regardless of item count),
 * and an in-memory run context additionally de-dupes across feeds within a
 * single execution.
 *
 * Survivors are written as `status: DRAFT` under the system "Newsroom Wire"
 * author and the feed's configured category — invisible to every public read
 * path until an editor (or the AI rewriter) publishes them.
 */

export interface IngestCandidate {
  item: NormalizedItem;
  feed: FeedSource;
  matchedKeywords: string[];
}

export interface IngestionContext {
  seenUrls: Set<string>;
  seenTitles: Set<string>;
}

export function createIngestionContext(): IngestionContext {
  return { seenUrls: new Set(), seenTitles: new Set() };
}

export interface IngestStats {
  created: number;
  duplicates: number;
  errors: number;
  createdTitles: string[];
}

const WIRE_AUTHOR = {
  name: "Newsroom Wire",
  email: "wire@headlinespikes.com",
  bio: "Automated ingestion pipeline — drafts awaiting editorial review or AI rewrite.",
} as const;

// Per-process caches (pipeline is a short-lived cron job).
let wireAuthorId: string | null = null;
const categoryIds = new Map<string, string>();

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function resolveWireAuthor(): Promise<string> {
  if (wireAuthorId) return wireAuthorId;
  const author = await prisma.author.upsert({
    where: { email: WIRE_AUTHOR.email },
    update: { name: WIRE_AUTHOR.name, bio: WIRE_AUTHOR.bio },
    create: {
      name: WIRE_AUTHOR.name,
      email: WIRE_AUTHOR.email,
      bio: WIRE_AUTHOR.bio,
      avatar: null,
    },
    select: { id: true },
  });
  wireAuthorId = author.id;
  return author.id;
}

async function resolveCategory(feed: FeedSource): Promise<string> {
  const cached = categoryIds.get(feed.categorySlug);
  if (cached) return cached;
  const category = await prisma.category.upsert({
    where: { slug: feed.categorySlug },
    update: {},
    create: { slug: feed.categorySlug, name: feed.categoryName },
    select: { id: true },
  });
  categoryIds.set(feed.categorySlug, category.id);
  return category.id;
}

/** Collision-proof slug: `<slugified-title>`, then -2, -3, … then a suffix. */
async function reserveUniqueSlug(title: string): Promise<string> {
  const base = truncateTo(slugify(title), 280) || "wire-draft";
  for (let i = 0; i < 5; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const existing = await prisma.post.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }
  return truncateTo(`${base}-${Date.now().toString(36)}`, 320);
}

function buildDraftContent(item: NormalizedItem, feed: FeedSource, matched: string[]): string {
  return [
    item.snippet,
    "",
    "---",
    "[Pipeline draft — awaiting editorial review / AI rewrite]",
    `Source: ${item.sourceName || feed.name} — ${item.link}`,
    `Matched trending keywords: ${matched.join(", ")}`,
    `Original published: ${item.publishedAt.toISOString()}`,
    `Ingested: ${new Date().toISOString()}`,
  ].join("\n");
}

export async function persistDrafts(
  candidates: IngestCandidate[],
  context: IngestionContext,
  config: PipelineConfig,
  logger: Logger,
): Promise<IngestStats> {
  const stats: IngestStats = { created: 0, duplicates: 0, errors: 0, createdTitles: [] };
  if (candidates.length === 0) return stats;

  // ── Tier 0: in-run de-dupe (same story across multiple feeds) ──────────
  const fresh = candidates.filter((candidate) => {
    const titleKey = normalizeText(candidate.item.title);
    if (context.seenUrls.has(candidate.item.link) || context.seenTitles.has(titleKey)) {
      stats.duplicates += 1;
      logger.debug(`in-run duplicate skipped: ${candidate.item.title}`);
      return false;
    }
    context.seenUrls.add(candidate.item.link);
    context.seenTitles.add(titleKey);
    return true;
  });
  if (fresh.length === 0) return stats;

  // ── Tier 1: existing sourceUrl (batched, uses unique index) ────────────
  const existingUrls = new Set(
    (
      await prisma.post.findMany({
        where: { sourceUrl: { in: fresh.map((c) => c.item.link) } },
        select: { sourceUrl: true },
      })
    )
      .map((row) => row.sourceUrl)
      .filter((url): url is string => url !== null),
  );

  // ── Tier 2: case-insensitive title match (batched in chunks of 50) ─────
  const existingTitles = new Set<string>();
  for (const group of chunk(fresh, 50)) {
    const rows = await prisma.post.findMany({
      where: {
        OR: group.map((c) => ({
          title: { equals: c.item.title, mode: "insensitive" as const },
        })),
      },
      select: { title: true },
    });
    for (const row of rows) existingTitles.add(normalizeText(row.title));
  }

  const toCreate = fresh.filter((candidate) => {
    const isDuplicate =
      existingUrls.has(candidate.item.link) ||
      existingTitles.has(normalizeText(candidate.item.title));
    if (isDuplicate) {
      stats.duplicates += 1;
      logger.debug(`existing-story duplicate skipped: ${candidate.item.title}`);
    }
    return !isDuplicate;
  });

  if (toCreate.length === 0) return stats;

  // ── Dry run stops here: report, write nothing ──────────────────────────
  if (config.dryRun) {
    for (const candidate of toCreate) {
      stats.created += 1;
      stats.createdTitles.push(candidate.item.title);
      logger.info(`[dry-run] would draft: "${candidate.item.title}" (${candidate.feed.name}; keywords: ${candidate.matchedKeywords.join(", ")})`);
    }
    return stats;
  }

  // ── Write drafts ────────────────────────────────────────────────────────
  const authorId = await resolveWireAuthor();

  for (const candidate of toCreate) {
    const { item, feed, matchedKeywords } = candidate;
    try {
      const [categoryId, slug] = await Promise.all([
        resolveCategory(feed),
        reserveUniqueSlug(item.title),
      ]);

      await prisma.post.create({
        data: {
          title: truncateTo(item.title, 300),
          slug,
          content: buildDraftContent(item, feed, matchedKeywords),
          summary: truncateTo(item.snippet || item.title, 500),
          tldr: [],
          coverImage: item.imageUrl,
          categoryId,
          authorId,
          status: "DRAFT",
          viewCount: 0,
          isTrending: false,
          publishedAt: item.publishedAt,
          sourceUrl: item.link,
          sourceName: item.sourceName || feed.name,
          matchedKeywords,
        },
        select: { id: true },
      });

      stats.created += 1;
      stats.createdTitles.push(item.title);
      logger.info(`draft saved: "${item.title}" ← ${feed.name} [${matchedKeywords.join(", ")}]`);
    } catch (error) {
      // Unique-constraint race (concurrent run): count as duplicate, not error.
      if (
        typeof error === "object" &&
        error !== null &&
        (error as { code?: unknown }).code === "P2002"
      ) {
        stats.duplicates += 1;
        logger.debug(`P2002 duplicate on insert: ${item.title}`);
        continue;
      }
      stats.errors += 1;
      logger.error(`failed to save draft "${item.title}":`, error instanceof Error ? error.message : String(error));
    }
  }

  return stats;
}
