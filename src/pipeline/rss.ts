import Parser from "rss-parser";

import type { FeedSource, PipelineConfig } from "./config";
import { fetchWithRetry } from "./http";
import type { Logger } from "./logger";

/**
 * RSS ingestion engine.
 *
 * Fetches a feed through the retry/timeout layer, parses it with rss-parser
 * (`parseString` — the network hop stays under our control) and normalises
 * every item into the shape the matcher and ingester consume.
 */

export interface NormalizedItem {
  title: string;
  /** Original source URL (de-dup key #1). */
  link: string;
  /** Publication date from the feed, falling back to now. */
  publishedAt: Date;
  /** Plain-text content snippet (HTML stripped, ≤ 400 chars). */
  snippet: string;
  /** Best-effort cover image (enclosure / media:content). */
  imageUrl: string | null;
  /** Outlet name as declared by the feed itself. */
  sourceName: string;
}

type RssItemLoose = Parser.Item & {
  mediaContent?: unknown;
  "media:content"?: unknown;
};

const parser = new Parser({
  customFields: {
    item: [["media:content", "mediaContent", { keepArray: true }]],
  },
});

const SNIPPET_MAX = 400;

/** Strip tags, decode common entities, collapse whitespace. */
export function stripHtml(input: string): string {
  return input
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Truncate on a word boundary, appending an ellipsis. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const slice = text.slice(0, max);
  const lastSpace = slice.lastIndexOf(" ");
  return `${slice.slice(0, lastSpace > max * 0.6 ? lastSpace : max).trimEnd()}…`;
}

function extractImageUrl(item: RssItemLoose): string | null {
  const enclosureUrl = item.enclosure?.url;
  if (enclosureUrl && /^https?:\/\//i.test(enclosureUrl) && !/mp3|audio|video/i.test(item.enclosure?.type ?? "")) {
    return enclosureUrl;
  }
  const media = item.mediaContent;
  if (Array.isArray(media)) {
    for (const entry of media) {
      const url =
        typeof entry === "object" && entry !== null
          ? (entry as { $?: { url?: string } }).$?.url
          : undefined;
      if (url && /^https?:\/\//i.test(url)) return url;
    }
  } else if (media && typeof media === "object") {
    const url = (media as { $?: { url?: string } }).$?.url;
    if (url && /^https?:\/\//i.test(url)) return url;
  }
  return null;
}

function normalizeItem(
  item: RssItemLoose,
  fallbackSourceName: string,
  feedTitle: string | undefined,
): NormalizedItem | null {
  const title = stripHtml(item.title ?? "");
  if (!title) return null;

  const link = item.link?.trim();
  if (!link) return null;
  try {
    const parsedUrl = new URL(link);
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") return null;
  } catch {
    return null; // malformed URL → drop
  }

  const publishedAt = (() => {
    const iso = item.isoDate ?? item.pubDate;
    if (iso) {
      const date = new Date(iso);
      if (!Number.isNaN(date.getTime())) return date;
    }
    return new Date();
  })();

  const rawSnippet =
    item.contentSnippet ?? item.content ?? item.summary ?? item.title ?? "";
  const snippet = truncate(stripHtml(rawSnippet), SNIPPET_MAX);

  return {
    title: truncate(title, 290),
    link,
    publishedAt,
    snippet: snippet || truncate(title, SNIPPET_MAX),
    imageUrl: extractImageUrl(item),
    sourceName: (feedTitle ?? fallbackSourceName).trim().slice(0, 200),
  };
}

export async function fetchFeed(
  source: FeedSource,
  config: PipelineConfig,
  logger: Logger,
): Promise<NormalizedItem[]> {
  const response = await fetchWithRetry(source.url, {
    timeoutMs: config.FEED_TIMEOUT_MS,
    maxRetries: config.FEED_MAX_RETRIES,
    baseDelayMs: config.FEED_BACKOFF_BASE_MS,
    maxDelayMs: config.FEED_BACKOFF_MAX_MS,
    logger,
  });

  const xml = await response.text();
  if (!xml.trim()) throw new Error(`empty response body from ${source.url}`);

  const feed = await parser.parseString(xml);
  const items = (feed.items as RssItemLoose[])
    .map((item) => normalizeItem(item, source.name, feed.title))
    .filter((item): item is NormalizedItem => item !== null)
    .slice(0, config.PIPELINE_MAX_ITEMS_PER_FEED);

  logger.debug(`parsed ${items.length} items from "${source.name}"`);
  return items;
}
