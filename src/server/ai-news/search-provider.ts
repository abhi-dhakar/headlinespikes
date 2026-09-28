import "server-only";

import { ProviderUnavailableError } from "./errors";
import type { WebSearchResult } from "./types";

export interface SearchRequest {
  query: string;
  country: string;
  days?: number;
  maxResults?: number;
}

export interface ResearchSearchProvider {
  readonly id: string;
  search(request: SearchRequest): Promise<WebSearchResult[]>;
}

interface TavilyResponse {
  results?: Array<{
    title?: unknown;
    url?: unknown;
    content?: unknown;
    score?: unknown;
    published_date?: unknown;
    source?: unknown;
  }>;
}

export class TavilySearchProvider implements ResearchSearchProvider {
  readonly id = "tavily";

  constructor(
    private readonly apiKey = process.env.TAVILY_API_KEY,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async search(request: SearchRequest): Promise<WebSearchResult[]> {
    if (!this.apiKey) {
      throw new ProviderUnavailableError(
        "search",
        "Research is not configured. Set TAVILY_API_KEY on the server; no article was generated.",
        503,
      );
    }

    let response: Response;
    try {
      response = await this.fetchImpl("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          api_key: this.apiKey,
          query: request.query,
          search_depth: "advanced",
          topic: "news",
          max_results: Math.min(Math.max(request.maxResults ?? 10, 2), 12),
          days: Math.min(Math.max(request.days ?? 7, 1), 30),
          include_answer: false,
          include_raw_content: false,
        }),
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
    } catch (error) {
      throw new ProviderUnavailableError(
        "search",
        error instanceof Error && error.name === "TimeoutError"
          ? "The web search provider timed out. No article was generated."
          : "The web search provider could not be reached. No article was generated.",
        502,
        { cause: error },
      );
    }

    if (response.status === 429) {
      throw new ProviderUnavailableError("search", "The web search provider rate limit was reached. Retry later; no article was generated.", 429);
    }
    if (!response.ok) {
      throw new ProviderUnavailableError("search", `The web search provider returned HTTP ${response.status}. No article was generated.`, 502);
    }

    let body: TavilyResponse;
    try {
      body = (await response.json()) as TavilyResponse;
    } catch {
      throw new ProviderUnavailableError("search", "The web search provider returned malformed JSON. No article was generated.", 502);
    }

    if (!Array.isArray(body.results)) {
      throw new ProviderUnavailableError("search", "The web search provider response did not include results. No article was generated.", 502);
    }

    return body.results.flatMap((result) => {
      if (typeof result.url !== "string" || typeof result.title !== "string") return [];
      let publisher = typeof result.source === "string" ? result.source : "";
      if (!publisher) {
        try {
          publisher = new URL(result.url).hostname.replace(/^www\./, "");
        } catch {
          publisher = "";
        }
      }
      const publishedAt = typeof result.published_date === "string" ? result.published_date : null;
      return [{
        title: result.title.slice(0, 500),
        url: result.url,
        publisher: publisher.slice(0, 200),
        publishedAt,
        excerpt: typeof result.content === "string" ? result.content.slice(0, 2_000) : "",
        relevance: typeof result.score === "number" && Number.isFinite(result.score) ? result.score : 0,
      }];
    });
  }
}

export function createSearchProvider(): ResearchSearchProvider {
  const provider = process.env.RESEARCH_PROVIDER?.trim().toLowerCase() || "tavily";
  if (provider === "tavily") return new TavilySearchProvider();
  throw new Error(`Unsupported RESEARCH_PROVIDER: ${provider}. Supported provider: tavily.`);
}
