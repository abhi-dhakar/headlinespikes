import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqualStr } from "@/lib/secure";
import { revalidateRequestSchema } from "@/lib/validations";

/**
 * POST /api/revalidate
 *
 * Secured on-demand ISR webhook. Call it from your CMS / publishing pipeline
 * right after a create/update/delete:
 *
 *   curl -X POST https://headlinespikes.com/api/revalidate \
 *     -H "Content-Type: application/json" \
 *     -H "x-revalidate-secret: $REVALIDATE_SECRET" \
 *     -d '{ "tags": ["post:my-article", "posts", "trending"], "paths": ["/"] }'
 *
 * Auth: shared secret via the `x-revalidate-secret` header (preferred) or the
 * `?secret=` query param (for CMSs that can't set headers). Compared with a
 * constant-time check.
 *
 * Semantics:
 *  - `tags`  → revalidateTag()  — purges every cached route/fragment using
 *              the tag (see `src/lib/cache-tags.ts`).
 *  - `paths` → revalidatePath() — purges a single URL (layout scope).
 *  - At least one is required; unknown values are no-ops (safe).
 */

export const dynamic = "force-dynamic"; // never cache the webhook itself

interface RevalidateResult {
  ok: boolean;
  revalidated: { tags: string[]; paths: string[] };
  now: string;
}

export async function POST(request: NextRequest) {
  const expectedSecret = process.env.REVALIDATE_SECRET;

  // Fail closed: if the server has no secret configured, reject everything.
  if (!expectedSecret) {
    console.error("[revalidate] REVALIDATE_SECRET is not configured on the server.");
    return NextResponse.json(
      { ok: false, error: { code: "server_misconfigured", message: "Revalidation is disabled on this server." } },
      { status: 503 },
    );
  }

  // ── Auth ────────────────────────────────────────────────────────────────
  const providedSecret =
    request.headers.get("x-revalidate-secret") ??
    request.nextUrl.searchParams.get("secret");

  if (!providedSecret || !timingSafeEqualStr(providedSecret, expectedSecret)) {
    return NextResponse.json(
      { ok: false, error: { code: "unauthorized", message: "Invalid or missing revalidation secret." } },
      { status: 401 },
    );
  }

  // ── Body validation ─────────────────────────────────────────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: "bad_request", message: "Body must be valid JSON." } },
      { status: 400 },
    );
  }

  const parsed = revalidateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "validation_error",
          message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
        },
      },
      { status: 400 },
    );
  }

  const { tags = [], paths = [] } = parsed.data;

  // ── Revalidate ──────────────────────────────────────────────────────────
  try {
    for (const tag of tags) revalidateTag(tag);
    for (const path of paths) revalidatePath(path, "layout");

    const result: RevalidateResult = {
      ok: true,
      revalidated: { tags, paths },
      now: new Date().toISOString(),
    };

    console.info(
      `[revalidate] purged tags=[${tags.join(", ")}] paths=[${paths.join(", ")}]`,
    );

    return NextResponse.json(result);
  } catch (error) {
    console.error("[revalidate] failed:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "revalidate_failed",
          message: error instanceof Error ? error.message : "Unknown error",
        },
      },
      { status: 500 },
    );
  }
}

/** Only POST is meaningful; respond helpfully to stray GETs. */
export function GET() {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "method_not_allowed",
        message: "Use POST with JSON body { tags?: string[], paths?: string[] } and the x-revalidate-secret header.",
      },
    },
    { status: 405, headers: { Allow: "POST" } },
  );
}
