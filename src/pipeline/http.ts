import { sleep, type Logger } from "./logger";

/**
 * Resilient HTTP layer for all external requests (feeds + Google Trends).
 *
 * Guarantees required by the pipeline spec:
 *  - Hard 5 s timeout per attempt (AbortSignal.timeout).
 *  - Exponential backoff with jitter on timeouts, network errors, 429 and 5xx.
 *  - `Retry-After` (seconds or HTTP-date) is honoured when a server sends it —
 *    that is how we "respect rate limits" rather than hammering.
 *  - Non-retryable 4xx fails fast (a 404 feed will never come back in 2 s).
 */

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number | undefined,
    readonly retryable: boolean,
    readonly retryAfterMs: number | null,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export interface FetchRetryOptions {
  timeoutMs: number;
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  headers?: Record<string, string>;
  logger: Logger;
}

const USER_AGENT =
  "HeadlineSpikesBot/1.0 (+https://headlinespikes.com/bot) rss-pipeline";

/** Parse `Retry-After: 120` or `Retry-After: <HTTP-date>` → milliseconds. */
export function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 120_000);
  }
  const date = Date.parse(header);
  if (!Number.isNaN(date)) {
    return Math.min(Math.max(0, date - Date.now()), 120_000);
  }
  return null;
}

/** Exponential delay with ±25 % jitter to decorrelate concurrent runs. */
export function backoffDelay(
  attempt: number, // 1-based
  baseDelayMs: number,
  maxDelayMs: number,
): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
  const jitter = exponential * 0.25 * (Math.random() * 2 - 1);
  return Math.max(50, Math.round(exponential + jitter));
}

export async function fetchWithRetry(
  url: string,
  options: FetchRetryOptions,
): Promise<Response> {
  const { timeoutMs, maxRetries, baseDelayMs, maxDelayMs, logger } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      const delay =
        lastError instanceof HttpError && lastError.retryAfterMs !== null
          ? lastError.retryAfterMs
          : backoffDelay(attempt, baseDelayMs, maxDelayMs);
      logger.debug(`retry ${attempt}/${maxRetries} for ${url} in ${delay}ms`);
      await sleep(delay);
    }

    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
          ...options.headers,
        },
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.status === 429 || response.status >= 500) {
        throw new HttpError(
          `HTTP ${response.status} for ${url}`,
          response.status,
          true,
          parseRetryAfter(response.headers.get("retry-after")),
        );
      }
      if (!response.ok) {
        // 4xx (except 429): permanent — don't waste retries.
        throw new HttpError(`HTTP ${response.status} for ${url}`, response.status, false, null);
      }
      return response;
    } catch (error) {
      if (error instanceof HttpError && !error.retryable) throw error;

      lastError = error;
      const reason =
        error instanceof DOMException && error.name === "TimeoutError"
          ? `timeout after ${timeoutMs}ms`
          : error instanceof Error
            ? error.message
            : String(error);
      logger.warn(`attempt ${attempt + 1}/${maxRetries + 1} failed for ${url}: ${reason}`);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`fetch failed for ${url}`);
}
