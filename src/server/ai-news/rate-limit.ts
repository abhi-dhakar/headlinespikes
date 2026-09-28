import { NextResponse } from "next/server";

export interface RateLimitPolicy {
  limit: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/** Fixed-window limiter. The shared instance is per Node process, like the site's other in-memory limits. */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  private callsSinceCleanup = 0;

  consume(key: string, policy: RateLimitPolicy, now = Date.now()): RateLimitDecision {
    const windowMs = Math.max(1, policy.windowMs);
    const limit = Math.max(1, Math.floor(policy.limit));
    const windowStart = Math.floor(now / windowMs) * windowMs;
    const resetAt = windowStart + windowMs;
    const current = this.buckets.get(key);
    const bucket = current && current.resetAt === resetAt
      ? current
      : { count: 0, resetAt };

    if (bucket.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1_000)),
      };
    }

    bucket.count += 1;
    this.buckets.set(key, bucket);
    this.callsSinceCleanup += 1;
    if (this.callsSinceCleanup >= 1_000) {
      this.callsSinceCleanup = 0;
      for (const [bucketKey, value] of this.buckets) {
        if (value.resetAt <= now) this.buckets.delete(bucketKey);
      }
    }

    return {
      allowed: true,
      remaining: limit - bucket.count,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1_000)),
    };
  }
}

const newsroomRateLimiter = new FixedWindowRateLimiter();
const AI_OPERATION_POLICIES: Record<string, RateLimitPolicy> = {
  "trend-refresh": { limit: 8, windowMs: 15 * 60_000 },
  research: { limit: 5, windowMs: 5 * 60_000 },
  generation: { limit: 3, windowMs: 10 * 60_000 },
  regeneration: { limit: 8, windowMs: 5 * 60_000 },
};

/** Returns a 429 response when a signed-in staff member exceeds an AI spend limit. */
export function newsroomRateLimitResponse(actorId: string, operation: keyof typeof AI_OPERATION_POLICIES): NextResponse | null {
  const policy = AI_OPERATION_POLICIES[operation]!;
  const decision = newsroomRateLimiter.consume(`${actorId}:${operation}`, policy);
  if (decision.allowed) return null;

  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "rate_limited",
        message: `Too many ${operation} requests. Please wait ${decision.retryAfterSeconds} seconds before trying again.`,
      },
    },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(decision.retryAfterSeconds),
      },
    },
  );
}
