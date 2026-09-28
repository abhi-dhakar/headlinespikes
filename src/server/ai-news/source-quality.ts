import type { ResearchSource, TrustedSourceType, WebSearchResult } from "./types";

const TRUSTED_NEWS_DOMAINS = [
  "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "theguardian.com",
  "nytimes.com", "washingtonpost.com", "npr.org", "cnn.com", "cbsnews.com",
  "abcnews.go.com", "nbcnews.com", "aljazeera.com", "bloomberg.com", "ft.com",
  "wsj.com", "cnbc.com", "usatoday.com", "dw.com", "france24.com",
  "indianexpress.com", "thehindu.com", "ndtv.com", "hindustantimes.com",
  "indiatoday.in", "timesofindia.indiatimes.com", "economictimes.indiatimes.com",
  "business-standard.com", "moneycontrol.com", "espncricinfo.com", "espn.com",
  "skysports.com", "sky.com", "science.org", "nature.com", "nejm.org", "thelancet.com",
] as const;

const PRIMARY_SOURCE_DOMAINS = [
  "who.int", "un.org", "nasa.gov", "cdc.gov", "nih.gov", "fda.gov", "fbi.gov",
  "justice.gov", "supremecourt.gov", "pib.gov.in", "mea.gov.in", "mohfw.gov.in",
  "eci.gov.in", "gov.uk", "gov.au", "gov.ca", "govt.nz", "gouv.fr", "gc.ca",
  "gov.sg", "gov.jp", "gov.de", "apple.com", "microsoft.com", "google.com",
  "meta.com", "nvidia.com", "openai.com", "tesla.com", "amazon.com",
  "about.netflix.com", "newsroom.spotify.com", "about.fb.com", "blog.google",
  "press.aboutamazon.com", "ir.tesla.com",
] as const;

const DISALLOWED_HOSTS = [
  "medium.com",
  "substack.com",
  "wordpress.com",
  "blogspot.com",
  "tumblr.com",
  "quora.com",
  "reddit.com",
  "facebook.com",
  "instagram.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "tiktok.com",
  "pinterest.com",
  "wikipedia.org",
];

function hostnameFromUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    if (!hostname || hostname === "localhost" || hostname.endsWith(".local")) return null;
    return hostname;
  } catch {
    return null;
  }
}

function matchesDomain(hostname: string, domains: readonly string[]): boolean {
  return domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

export function classifySourceDomain(url: string): TrustedSourceType | null {
  const hostname = hostnameFromUrl(url);
  if (!hostname || matchesDomain(hostname, DISALLOWED_HOSTS)) return null;

  // Government, intergovernmental and academic primary sources.
  if (
    hostname.endsWith(".gov") ||
    hostname.endsWith(".gov.in") ||
    hostname.endsWith(".mil") ||
    hostname.endsWith(".edu") ||
    hostname.endsWith(".gov.uk") ||
    hostname.endsWith(".gov.au") ||
    hostname.endsWith(".gov.ca") ||
    hostname.endsWith(".govt.nz") ||
    hostname.endsWith(".gc.ca") ||
    hostname.endsWith(".gouv.fr") ||
    matchesDomain(hostname, PRIMARY_SOURCE_DOMAINS)
  ) {
    return "OFFICIAL";
  }
  if (matchesDomain(hostname, TRUSTED_NEWS_DOMAINS)) return "NEWS";
  return null;
}

export function getSourcePublisher(url: string, supplied?: string | null): string {
  const hostname = hostnameFromUrl(url);
  if (!hostname) return supplied?.trim().slice(0, 200) || "Unknown publisher";

  // Do not trust a search provider's free-form publisher label for independence
  // checks. Canonicalize known outlets and primary-source domains by host.
  const knownDomain = [...TRUSTED_NEWS_DOMAINS, ...PRIMARY_SOURCE_DOMAINS].find(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
  if (knownDomain) return knownDomain.slice(0, 200);
  const labels = hostname.split(".");
  return labels.slice(-2).join(".").slice(0, 200) || "Unknown publisher";
}

export function vetWebSearchResults(
  results: WebSearchResult[],
  now = new Date(),
  maximum = 8,
): ResearchSource[] {
  const byUrl = new Map<string, ResearchSource>();
  for (const result of results) {
    if (
      typeof result.title !== "string" || !result.title.trim() ||
      typeof result.url !== "string" ||
      typeof result.excerpt !== "string" || !result.excerpt.trim()
    ) continue;
    const sourceType = classifySourceDomain(result.url);
    if (!sourceType) continue;

    const url = new URL(result.url);
    url.hash = "";
    const normalizedUrl = url.toString();
    const candidate: ResearchSource = {
      title: result.title.trim().slice(0, 500),
      url: normalizedUrl,
      publisher: getSourcePublisher(normalizedUrl, result.publisher),
      publishedAt: result.publishedAt && Number.isFinite(new Date(result.publishedAt).getTime())
        ? new Date(result.publishedAt).toISOString()
        : null,
      accessedAt: now.toISOString(),
      excerpt: result.excerpt.trim().slice(0, 2_000),
      relevance: Math.max(0, Math.min(1, Number.isFinite(result.relevance) ? result.relevance : 0)),
      sourceType,
      priority: sourceType === "OFFICIAL" ? 1 : 2,
    };
    const previous = byUrl.get(normalizedUrl);
    if (!previous || candidate.relevance > previous.relevance) byUrl.set(normalizedUrl, candidate);
  }

  return [...byUrl.values()]
    .sort((a, b) => a.priority - b.priority || b.relevance - a.relevance)
    .slice(0, Math.min(Math.max(maximum, 1), 12));
}

export function sourceHost(url: string): string {
  return hostnameFromUrl(url) ? getSourcePublisher(url).toLowerCase() : "";
}

export function hasMultiplePublishers(sources: ResearchSource[], requiredCount: number): boolean {
  const domains = new Set(sources.map((source) => sourceHost(source.url)).filter(Boolean));
  return domains.size >= requiredCount;
}

export function hasPrimarySource(sources: ResearchSource[]): boolean {
  return sources.some((source) => source.sourceType === "OFFICIAL");
}
