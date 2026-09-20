import { prisma } from "@/lib/prisma";

/**
 * Database health diagnostics.
 *
 * The public read path degrades gracefully — a database blip renders an empty
 * feed instead of a 500 — which is good for uptime and bad for debugging:
 * "no articles on the site" looks identical whether the database is empty,
 * unreachable, missing its migrations, or full of drafts. This module answers
 * the question directly, without ever throwing.
 *
 * Consumed by `npm run db:check` (CLI) and `GET /api/health`. It lives in
 * `lib/` rather than `server/` on purpose: `server-only` is a Next.js bundler
 * alias, not a real dependency, so a CLI script could not import it.
 */

/** Tables the app expects after `prisma migrate deploy`. */
const REQUIRED_TABLES = [
  "posts",
  "categories",
  "authors",
  "users",
  "accounts",
  "sessions",
  "view_events",
  "subscribers",
] as const;

export interface PostCounts {
  total: number;
  published: number;
  drafts: number;
  scheduled: number;
  rejected: number;
  /** PUBLISHED and `publishedAt <= now()` — exactly what the public site serves. */
  visibleNow: number;
  /** PUBLISHED but dated in the future → hidden from every public page. */
  publishedInFuture: number;
  latestPublishedAt: string | null;
}

export interface DatabaseReport {
  /** `DATABASE_URL` is set in this process. */
  databaseUrlConfigured: boolean;
  /** Redacted connection target (host/database only, never credentials). */
  target: string | null;
  reachable: boolean;
  /** `SELECT 1` failed — message is raw (shown in dev / on the CLI). */
  connectionError: string | null;
  /** Expected tables that do not exist yet → migrations were never applied. */
  missingTables: string[];
  posts: PostCounts | null;
  categories: number | null;
  authors: number | null;
  users: number | null;
  subscribers: number | null;
  /** Everything worth telling the operator, in reading order. */
  problems: string[];
  healthy: boolean;
}

/** Strip credentials out of a connection string. */
function redact(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const database = parsed.pathname.replace(/^\//, "") || "(default)";
    return `${parsed.hostname}:${parsed.port || "5432"}/${database}`;
  } catch {
    return "(unparseable DATABASE_URL)";
  }
}

function message(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const single = raw.replace(/\s*\n\s*/g, " ").trim();
  return single.length > 400 ? `${single.slice(0, 397)}…` : single;
}

export async function checkDatabase(): Promise<DatabaseReport> {
  const problems: string[] = [];
  const databaseUrl = process.env.DATABASE_URL;
  const report: DatabaseReport = {
    databaseUrlConfigured: Boolean(databaseUrl),
    target: redact(databaseUrl),
    reachable: false,
    connectionError: null,
    missingTables: [],
    posts: null,
    categories: null,
    authors: null,
    users: null,
    subscribers: null,
    problems,
    healthy: false,
  };

  if (!databaseUrl) {
    // Prisma's own error for this is cryptic ("Invalid `prisma.$queryRaw()`
    // invocation:"); say plainly what is missing instead of connecting.
    problems.push(
      "DATABASE_URL is not visible to this process. Put it in .env (see .env.example) — or export it before running — then try again.",
    );
    return report;
  }

  // ── 1. Can we connect at all? ─────────────────────────────────────────
  try {
    await prisma.$queryRaw`SELECT 1`;
    report.reachable = true;
  } catch (error) {
    report.connectionError = message(error);
    problems.push(
      `Cannot connect to Postgres (${message(error)}). Check DATABASE_URL, that the server is running, and that it accepts connections from this host.`,
    );
    return report;
  }

  // ── 2. Are the migrations applied? ────────────────────────────────────
  try {
    const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name::text AS table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
    `;
    const present = new Set(rows.map((row) => row.table_name));
    report.missingTables = REQUIRED_TABLES.filter((table) => !present.has(table));
    if (report.missingTables.length > 0) {
      problems.push(
        `Missing tables: ${report.missingTables.join(", ")}. Run \`npm run db:migrate\` (dev) or \`npm run db:deploy\` (production).`,
      );
      return report;
    }
  } catch (error) {
    problems.push(`Could not read the table list: ${message(error)}`);
    return report;
  }

  // ── 3. What is actually in there? ─────────────────────────────────────
  try {
    const [row] = await prisma.$queryRaw<
      Array<{
        total: number;
        published: number;
        drafts: number;
        scheduled: number;
        rejected: number;
        visible_now: number;
        published_in_future: number;
        latest_published_at: Date | null;
      }>
    >`
      SELECT
        count(*)::int                                                          AS total,
        count(*) FILTER (WHERE status = 'PUBLISHED')::int                      AS published,
        count(*) FILTER (WHERE status = 'DRAFT')::int                          AS drafts,
        count(*) FILTER (WHERE status = 'SCHEDULED')::int                      AS scheduled,
        count(*) FILTER (WHERE status = 'REJECTED')::int                       AS rejected,
        count(*) FILTER (WHERE status = 'PUBLISHED' AND "publishedAt" <= now())::int AS visible_now,
        count(*) FILTER (WHERE status = 'PUBLISHED' AND "publishedAt" > now())::int  AS published_in_future,
        max("publishedAt") FILTER (WHERE status = 'PUBLISHED')                 AS latest_published_at
      FROM posts
    `;

    report.posts = row
      ? {
          total: row.total,
          published: row.published,
          drafts: row.drafts,
          scheduled: row.scheduled,
          rejected: row.rejected,
          visibleNow: row.visible_now,
          publishedInFuture: row.published_in_future,
          latestPublishedAt: row.latest_published_at
            ? new Date(row.latest_published_at).toISOString()
            : null,
        }
      : null;
  } catch (error) {
    problems.push(`Could not count posts: ${message(error)}`);
  }

  const scalarCounts = [
    ["categories", "categories", () => prisma.category.count()],
    ["authors", "authors", () => prisma.author.count()],
    ["users", "admin users", () => prisma.user.count()],
    ["subscribers", "newsletter subscribers", () => prisma.subscriber.count()],
  ] as const;

  for (const [key, label, count] of scalarCounts) {
    try {
      report[key] = await count();
    } catch (error) {
      problems.push(`Could not count ${label}: ${message(error)}`);
    }
  }

  // ── 4. Interpret ──────────────────────────────────────────────────────
  if (report.posts) {
    const { total, published, visibleNow, publishedInFuture, drafts, scheduled } =
      report.posts;

    if (total === 0) {
      problems.push(
        "The posts table is empty. Seed sample content with `npm run db:seed`, or publish a story from /admin/articles/new.",
      );
    } else if (published === 0) {
      problems.push(
        `No PUBLISHED stories (${drafts} draft, ${scheduled} scheduled). Public pages only serve status = PUBLISHED — approve drafts in /admin/trending-queue.`,
      );
    } else if (visibleNow === 0 && publishedInFuture > 0) {
      problems.push(
        `${publishedInFuture} published ${publishedInFuture === 1 ? "story has" : "stories have"} a future \`publishedAt\` — every public page hides those until the timestamp passes.`,
      );
    }

    if (visibleNow > 0 && report.categories === 0) {
      problems.push(
        "Stories exist but there are no categories — cards on every public page render their category badge and will fail. Restore the categories table.",
      );
    }
  }

  report.healthy =
    report.reachable && report.missingTables.length === 0 && (report.posts?.visibleNow ?? 0) > 0;

  return report;
}

/** Human-readable summary for the terminal (`npm run db:check`). */
export function formatDatabaseReport(report: DatabaseReport): string {
  const lines: string[] = [];
  const tick = (ok: boolean) => (ok ? "✓" : "✗");

  lines.push("HeadlineSpikes — database check");
  lines.push(`  ${tick(report.databaseUrlConfigured)} DATABASE_URL ${report.databaseUrlConfigured ? `→ ${report.target}` : "(not set)"}`);
  lines.push(`  ${tick(report.reachable)} connection${report.connectionError ? ` — ${report.connectionError}` : ""}`);
  lines.push(
    report.reachable
      ? `  ${tick(report.missingTables.length === 0)} migrations${
          report.missingTables.length > 0
            ? ` — missing tables: ${report.missingTables.join(", ")}`
            : ""
        }`
      : "  – migrations: skipped (no connection)",
  );

  if (report.posts) {
    const p = report.posts;
    lines.push(
      `  ${tick(p.visibleNow > 0)} published posts visible on the site: ${p.visibleNow}`,
    );
    lines.push(
      `      total ${p.total} · published ${p.published} · drafts ${p.drafts} · scheduled ${p.scheduled} · rejected ${p.rejected}${
        p.publishedInFuture > 0 ? ` · published-in-future ${p.publishedInFuture}` : ""
      }`,
    );
    if (p.latestPublishedAt) lines.push(`      newest published: ${p.latestPublishedAt}`);
  }

  lines.push(
    `      categories ${report.categories ?? "?"} · authors ${report.authors ?? "?"} · admin users ${report.users ?? "?"} · subscribers ${report.subscribers ?? "?"}`,
  );

  if (report.problems.length > 0) {
    lines.push("", "What to do:");
    for (const problem of report.problems) lines.push(`  • ${problem}`);
  } else {
    lines.push("", "  Everything looks good — the public pages have stories to serve.");
  }

  return lines.join("\n");
}
