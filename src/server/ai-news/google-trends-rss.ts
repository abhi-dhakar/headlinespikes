import { deduplicateProviderTrends, normalizeCountry, parseApproxSearchVolume, providerTrendSchemaValue } from "./normalization";
import type { ProviderTrend } from "./types";
import type { TrendProvider, TrendProviderOptions } from "./trend-provider";

const GOOGLE_TRENDS_RSS = "https://trends.google.com/trending/rss";
const MAX_FEED_BYTES = 2_000_000;

function decodeXmlEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([\da-f]{1,6});/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d{1,7});/g, (_, code: string) => String.fromCodePoint(parseInt(code, 10)))
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'");
}

function stripMarkup(value: string): string {
  return decodeXmlEntities(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function tagValue(xml: string, localName: string): string | null {
  const escapedName = localName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `<(?:(?:[\\w.-]+):)?${escapedName}\\b[^>]*>([\\s\\S]*?)<\\/(?:(?:[\\w.-]+):)?${escapedName}\\s*>`,
    "i",
  );
  const match = xml.match(pattern);
  return match?.[1] ? stripMarkup(match[1]) : null;
}

function relatedSearches(xml: string): string[] {
  const related: string[] = [];
  const expression = /<(?:(?:[\w.-]+):)?(?:related_search|related_query|related_topic)\b[^>]*>([\s\S]*?)<\/(?:(?:[\w.-]+):)?(?:related_search|related_query|related_topic)\s*>/gi;
  for (const match of xml.matchAll(expression)) {
    const nestedTitle = tagValue(match[1] ?? "", "title");
    const value = nestedTitle ?? stripMarkup(match[1] ?? "");
    if (value) related.push(value);
  }
  return [...new Set(related)].slice(0, 12);
}

function parseGrowth(value: string | null): number | null {
  if (!value) return null;
  const match = value.replace(/,/g, "").match(/([+-]?\d+(?:\.\d+)?)\s*%?/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parse Google's public Trending Now RSS feed. Values such as search volume
 * are approximate traffic buckets; growth is null unless the provider actually
 * supplies a percentage.
 */
export function parseGoogleTrendsRss(
  xml: string,
  countryInput: string,
  now = new Date(),
): ProviderTrend[] {
  const country = normalizeCountry(countryInput);
  const items: ProviderTrend[] = [];
  const itemExpression = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;

  for (const match of xml.matchAll(itemExpression)) {
    const item = match[1] ?? "";
    const query = tagValue(item, "title");
    if (!query) continue;

    const traffic = tagValue(item, "approx_traffic");
    const publicationDate = tagValue(item, "pubDate");
    const parsedDate = publicationDate ? new Date(publicationDate) : null;
    const category = tagValue(item, "category");

    items.push(
      providerTrendSchemaValue({
        query,
        searchVolume: parseApproxSearchVolume(traffic),
        searchGrowth: parseGrowth(tagValue(item, "search_growth") ?? tagValue(item, "growth")),
        startedAt: parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate.toISOString() : now.toISOString(),
        isActive: true,
        relatedQueries: relatedSearches(item),
        country,
        category,
        source: "google-trends-rss",
      }),
    );
  }

  return deduplicateProviderTrends(items).slice(0, 100);
}

export class GoogleTrendsRssProvider implements TrendProvider {
  readonly id = "google-trends-rss";

  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = 12_000,
  ) {}

  async getTrendingTopics(options: TrendProviderOptions): Promise<ProviderTrend[]> {
    const country = normalizeCountry(options.country);
    const url = new URL(GOOGLE_TRENDS_RSS);
    url.searchParams.set("geo", country);

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "GET",
        headers: {
          Accept: "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8",
          "User-Agent": "HeadlineSpikes-Newsroom/1.0 (+https://headlinespikes.com)",
        },
        signal: AbortSignal.timeout(this.timeoutMs),
        cache: "no-store",
      });
    } catch (error) {
      const message = error instanceof Error && error.name === "TimeoutError"
        ? "Google Trends did not respond before the request timed out."
        : "Google Trends could not be reached. Try again after a short wait.";
      throw new Error(message, { cause: error });
    }

    if (!response.ok) {
      const message = response.status === 429
        ? "Google Trends is rate limiting requests. Cached trend data will be shown where available."
        : `Google Trends returned HTTP ${response.status}.`;
      throw new Error(message);
    }

    const declaredLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_FEED_BYTES) {
      throw new Error("Google Trends returned an unexpectedly large feed.");
    }

    const xml = await response.text();
    if (xml.length > MAX_FEED_BYTES) throw new Error("Google Trends feed exceeded the safe size limit.");
    const trends = parseGoogleTrendsRss(xml, country);
    if (trends.length === 0 && !/<item\b/i.test(xml)) {
      throw new Error("Google Trends returned an invalid or empty RSS response.");
    }
    return trends.slice(0, Math.min(Math.max(options.limit ?? 100, 1), 100));
  }
}

export function createTrendProvider(): TrendProvider {
  const provider = process.env.TRENDS_PROVIDER?.trim().toLowerCase() || "google-rss";
  if (provider === "google-rss" || provider === "google-trends-rss") {
    return new GoogleTrendsRssProvider();
  }
  throw new Error(`Unsupported TRENDS_PROVIDER: ${provider}. Supported provider: google-rss.`);
}
