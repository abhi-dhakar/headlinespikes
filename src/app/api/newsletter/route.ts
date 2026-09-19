import { NextResponse, type NextRequest } from "next/server";

import { prisma } from "@/lib/prisma";
import { newsletterSchema } from "@/lib/validations";

/**
 * POST /api/newsletter
 *
 * Subscribes an email to "The Spikes Daily". Idempotent: re-subscribing an
 * existing address returns `alreadySubscribed: true` with HTTP 200 (never
 * leaks whether an address existed beyond the subscriber's own input).
 *
 * Abuse control: in-memory per-IP rate limit (5 / 10 min). Swap for Redis /
 * Upstash on multi-instance deployments — isolated in `hitRateLimit()`.
 */

export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 5;
const buckets = new Map<string, { count: number; resetAt: number }>();

function hitRateLimit(key: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > MAX_PER_WINDOW;
}

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "local";

  if (hitRateLimit(ip)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "rate_limited",
          message: "Too many attempts — please try again in a few minutes.",
        },
      },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: "bad_request", message: "Body must be valid JSON." } },
      { status: 400 },
    );
  }

  const parsed = newsletterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "validation_error",
          message: parsed.error.issues[0]?.message ?? "Invalid email address.",
        },
      },
      { status: 400 },
    );
  }

  const email = parsed.data.email.toLowerCase();

  try {
    const existing = await prisma.subscriber.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json({ ok: true, alreadySubscribed: true });
    }

    await prisma.subscriber.create({ data: { email } });
    return NextResponse.json({ ok: true, alreadySubscribed: false }, { status: 201 });
  } catch (error) {
    // Unique-constraint race (P2002): treat as already subscribed.
    if (
      typeof error === "object" &&
      error !== null &&
      (error as { code?: unknown }).code === "P2002"
    ) {
      return NextResponse.json({ ok: true, alreadySubscribed: true });
    }
    console.error("[api/newsletter] subscribe failed:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "internal_error",
          message: "Could not subscribe right now — please try again shortly.",
        },
      },
      { status: 500 },
    );
  }
}
