# HeadlineSpikes.com

High-performance trending news platform — **Next.js 15 App Router (RSC)**, **TypeScript (strict)**, **Tailwind CSS v4 + shadcn/ui-style components**, **Prisma 6 + PostgreSQL**, tag-based **ISR**, full **News SEO** (JSON-LD, Google News sitemap), and an automated **RSS → trending-keyword → DRAFT content pipeline**.

## Contents

- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Project structure](#project-structure)
- [Data model](#data-model)
- [Routes & API reference](#routes--api-reference)
- [Caching / ISR model](#caching--isr-model)
- [UI / UX model](#ui--ux-model)
- [SEO](#seo)
- [Content pipeline](#content-pipeline-rss--trending-keyword-match--draft)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Troubleshooting](#troubleshooting)
- [Production notes](#production-notes)

## Architecture

```
┌────────────────────────────────────────────────────────────────────────────┐
│  Browser                                                                   │
│   ├─ Static ISR pages (home / news / category / trending)                  │
│   ├─ <ViewTracker> beacon ───► POST /api/posts/[slug]/view                 │
│   │                               │ increments viewCount (PUBLISHED only)  │
│   │                               └─ revalidateTag("trending", "post:…")   │
│   └─ Newsletter box ─────────► POST /api/newsletter (Zod + rate limit)     │
│                                                                            │
│  Editorial / CMS ─────────────► POST /api/revalidate  (shared secret)      │
│                                   ├─ revalidateTag(posts|post:slug|…)      │
│                                   └─ revalidatePath(/…)                    │
│                                                                            │
│  Data layer (RSC only, `server-only`)                                      │
│   src/server/* ── unstable_cache(tags, revalidate) ── Prisma ── PostgreSQL │
│   every public query is gated on status = PUBLISHED                        │
│                                                                            │
│  Content pipeline (standalone tsx cron job — src/pipeline/)                │
│   Google Trends RSS + custom tags ─► spike keywords                        │
│   outlet RSS feeds ─(5 s timeout, backoff, Retry-After)─► match ─► de-dupe │
│                                              └─► Post rows as status=DRAFT │
│                                                                            │
│  SEO                                                                       │
│   ├─ NewsArticle + BreadcrumbList JSON-LD per article                      │
│   ├─ /sitemap.xml        (app/sitemap.ts)                                  │
│   ├─ /news-sitemap.xml   (Google News <news:news>, 48 h window)            │
│   └─ /robots.txt         (incl. Googlebot-News rules)                      │
└────────────────────────────────────────────────────────────────────────────┘
```

## Quick start

```bash
cp .env.example .env        # set DATABASE_URL + REVALIDATE_SECRET (openssl rand -hex 32)
npm install                 # runs `prisma generate` via postinstall
npm run db:migrate          # apply all 3 migrations (or db:push for prototyping)
npm run db:seed             # 8 sample articles, 6 categories, 4 authors
npm run db:check            # verify: connection, migrations, articles the site can serve
npm run dev                 # http://localhost:3000
```

Optional — try the ingestion pipeline against live feeds:

```bash
npm run pipeline:dry        # read-only: shows what would be drafted
npm run pipeline            # writes status=DRAFT rows (invisible on the site)
npm run pipeline:drafts     # review the editorial draft queue
```

Production: `npm run build && npm start` (deployable on Vercel or any Node ≥ 20.9 host with Postgres).

## Project structure

```
prisma/
  schema.prisma              Post / Category / Author / Subscriber,
                             StoryStatus enum, trending + status indexes
  seed.ts                    Idempotent sample data (3 TL;DR bullets/post)
  migrations/                init → tldr+subscribers → status+provenance
src/
  app/
    layout.tsx               Bare document shell: fonts, next-themes, global CSS
    (site)/                  PUBLIC ROUTES — gets the website chrome only
      layout.tsx             Organization JSON-LD + <SiteChrome/> (header/main/footer)
      page.tsx               Home: hero + breaking grid + sticky sidebar (ISR)
      news/[slug]/page.tsx   Article reader: TL;DR, progress bar, share rail
      category/[slug]/page.tsx Category archive (ISR)
      trending/page.tsx      Full trending board (60 s ISR)
      search/page.tsx        Query-driven search (force-dynamic, noindex)
      not-found.tsx error.tsx  404 + error boundary inside the site chrome
    admin/                   ADMIN PANEL — own sidebar/header, no site chrome
    sitemap.ts               /sitemap.xml
    news-sitemap.xml/route.ts  Google News sitemap (<news:news> extensions)
    robots.ts                /robots.txt
    not-found.tsx error.tsx  Unmatched-URL 404 (self-wraps in SiteChrome) + root boundary
    api/
      trending/route.ts          GET  — public top-5 by views+recency
      health/route.ts            GET  — DB/migrations/publish-state health (200/503)
      revalidate/route.ts        POST — secret-secured tag/path purge webhook
      posts/[slug]/view/route.ts POST — view counter (beacon) + rate limit
      newsletter/route.ts        POST — subscribe (idempotent, rate-limited)
  components/
    ui/                      button, card, badge, input, skeleton (shadcn-style)
    site-header.tsx          Sticky masthead: logo, nav, toggle + ticker row
    trending-ticker.tsx      CSS-marquee live ticker (pause/reduced-motion/a11y)
    theme-toggle.tsx         next-themes dark/light switch (hydration-safe)
    mobile-nav.tsx           Hamburger sheet for < md screens
    hero-story.tsx           #1 trending hero (next/image LCP, gradient scrim)
    post-card.tsx            Server card (grid/compact) with next/image
    top-spikes-list.tsx      Sidebar "Top Spikes Today" ranked 1–5
    search-box.tsx           Zero-JS GET form → /search
    newsletter-box.tsx       Subscribe form with inline status feedback
    reading-progress.tsx     rAF + transform-only scroll progress line
    social-share-bar.tsx     X / Facebook / LinkedIn / Copy link (rail + dock)
    tldr-callout.tsx         3-bullet TL;DR box above the fold
    author-badge.tsx         Byline cluster (avatar, date, read time, views)
    view-tracker.tsx         Client beacon (sendBeacon w/ fetch fallback)
    json-ld.tsx              <script type="application/ld+json"> injector
    site-chrome.tsx          Header + main + footer, shared by (site) & root 404
    empty-feed-hint.tsx      "No articles" panel with setup/diagnostic steps
    error-panel.tsx not-found-panel.tsx   Shared 500/404 bodies
    theme-provider.tsx site-footer.tsx
  lib/
    prisma.ts                Singleton PrismaClient
    data-cache.ts            cachedData() — Data Cache in prod, direct in dev
    db-diagnostics.ts        DB/migration/publish-state report (db:check + /api/health)
    cache-tags.ts            Central ISR tag registry + intervals
    seo.ts                   JSON-LD builders + metadata helpers
    site.ts                  Branding/URL constants
    secure.ts                Constant-time secret comparison
    validations.ts           Zod schemas for every API input
    utils.ts                 cn(), formatters, slugify, deriveTldrPoints
  server/                    Data-access layer (all `server-only`)
    posts.ts                 bySlug / latest / byCategory / search / sitemap
    categories.ts  trending.ts  serializers.ts (DTO + date revival)
  scripts/db-check.ts        `npm run db:check` entry point
  pipeline/                  Content ingestion service (standalone tsx)
    index.ts                 Orchestrator entry (npm run pipeline)
    config.ts                Feed registry + Zod-validated env knobs
    http.ts                  5 s timeout, exponential backoff, Retry-After
    rss.ts                   rss-parser engine → NormalizedItem
    keywords.ts              Google Trends RSS + custom tags (merge/fallback)
    matcher.ts               Whole-phrase keyword spike matching
    ingest.ts                Batched de-dupe + DRAFT persistence
    list-drafts.ts           Editorial draft-queue viewer
    logger.ts                Structured console logger
  types/index.ts             DTOs shared by RSC + API + components
```

## Data model

| Model      | Key fields                                                                                                              | Notes                                                    |
| ---------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `Post`     | `title`, `slug` (unique), `content`, `summary`, `tldr[]`, `coverImage`, `status`, `viewCount`, `isTrending`, `publishedAt` | `status: DRAFT \| PUBLISHED`; public paths serve PUBLISHED only |
|            | `sourceUrl` (unique, null), `sourceName`, `matchedKeywords[]`                                                             | Wire-ingestion provenance + hard de-dupe key              |
| `Category` | `name`, `slug` (both unique)                                                                                              | Nav, archives, sitemaps                                   |
| `Author`   | `name`, `bio`, `avatar`, `email` (unique)                                                                                 | Includes system "Newsroom Wire" pipeline author           |
| `Subscriber` | `email` (unique), `createdAt`                                                                                           | Newsletter signups via `/api/newsletter`                  |

Indexes are tuned for the hot queries: trending (`isTrending, viewCount DESC, publishedAt DESC`), feeds (`publishedAt DESC`, `status, publishedAt DESC`), archives (`categoryId, publishedAt DESC`), and pipeline sweeps (`status, updatedAt DESC`).

## Routes & API reference

### Pages (all ISR-static except `/search`)

| Route               | Rendering                                    | Revalidate         |
| ------------------- | -------------------------------------------- | ------------------ |
| `/`                 | SSG — hero + breaking grid + sidebar         | 300 s + tags       |
| `/news/[slug]`      | SSG via `generateStaticParams` (+ on-demand) | 300 s + tags       |
| `/category/[slug]`  | SSG via `generateStaticParams` (+ on-demand) | 300 s + tags       |
| `/trending`         | SSG — ranked board                           | 60 s + `trending`  |
| `/search?q=`        | Dynamic, `noindex,follow`                    | tag-cached queries |
| `/sitemap.xml` `/news-sitemap.xml` `/robots.txt` | Static files                    | 3600 s + tags      |

Unknown slugs return a true **404** (no soft-404s — see [Production notes](#production-notes)).

### API

| Endpoint                     | Method | Auth              | Behaviour                                                                       |
| ---------------------------- | ------ | ----------------- | ------------------------------------------------------------------------------- |
| `/api/trending`              | GET    | public            | Top N by `viewCount DESC, publishedAt DESC`; `?limit=1..10` (default 5), `?flaggedOnly=true`; `s-maxage=60` |
| `/api/revalidate`            | POST   | `x-revalidate-secret` (or `?secret=`), constant-time compare | Purges `tags[]` and/or `paths[]` (Zod-validated, ≥1 required). `200/400/401/405/503` |
| `/api/health`                | GET    | public (no secrets; error text only outside production) | `200` when the DB is reachable + migrated + has public stories, else `503` with the exact reason |
| `/api/posts/[slug]/view`     | POST   | public (rate-limited 1 hit / 30 s per IP+slug) | Increments `viewCount` (PUBLISHED only), revalidates `trending` + `post:<slug>`; `200/204/404` |
| `/api/newsletter`            | POST   | public (rate-limited 5 / 10 min per IP) | Idempotent subscribe → `Subscriber`; `201` new / `200` already / `400` / `429`   |

```bash
# Revalidate webhook example (call after publishing/editing a story)
curl -X POST https://headlinespikes.com/api/revalidate \
  -H "Content-Type: application/json" \
  -H "x-revalidate-secret: $REVALIDATE_SECRET" \
  -d '{"tags": ["post:my-article-slug", "posts", "trending"], "paths": ["/"]}'
```

## Caching / ISR model

All database reads go through `cachedData()` (`src/lib/data-cache.ts`):
`unstable_cache` in production (Data Cache + tags + time floor), and a direct
call in development — the Data Cache is written to `.next/cache` and survives
dev-server restarts, which otherwise makes a freshly seeded database keep
serving the previous (often empty) result.

| Surface              | Cache tags                 | Time floor |
| -------------------- | -------------------------- | ---------- |
| Article page         | `posts`, `post:<slug>`     | 300 s      |
| Home / archives      | `posts`, `category:<slug>` | 300 s      |
| Trending rail/page/API | `trending`, `posts`      | 60 s       |
| Categories (nav)     | `categories`               | 3600 s     |

- All data access goes through `unstable_cache` in `src/server/*`, so one `revalidateTag("posts")` refreshes every list, article **and** sitemap at once.
- Dates are revived after cache hits (`serializers.ts`) because the Data Cache JSON round-trip turns `Date` into ISO strings.
- Route segment `revalidate` exports are plain literals (Next.js requires statically analysable values); they mirror `REVALIDATE_INTERVALS` in `lib/cache-tags.ts`.
- **View counting**: article pages stay fully static; the `<ViewTracker>` beacon posts once per visit, the counter increments in Postgres and purges `trending` — rankings update without a deploy or a dynamic page.

## UI / UX model

- **Dark mode**: `next-themes` (class strategy) + oklch token pairs in `globals.css`; anti-FOUC script, `suppressHydrationWarning`, and a same-size placeholder in the toggle keep hydration shift at zero.
- **Trending ticker**: server-fetched top-8 (tag `trending`, 60 s) as a duplicated CSS marquee — compositor-only `translate3d`, pauses on hover/focus, honours `prefers-reduced-motion`, second copy `aria-hidden`, fixed height.
- **Homepage**: #1 trending hero (`next/image` LCP + gradient scrim) → 2-column breaking grid → sticky sidebar ("Top Spikes Today" 1–5, search, newsletter).
- **Article reader**: TL;DR callout (curated `tldr[]` bullets with sentence-split fallback), reading-progress line, `@tailwindcss/typography` prose with brand tokens, sticky share bar (desktop rail / mobile bottom dock), author badge.
- **Zero CLS**: fixed aspect-ratio frames for every image, `display: swap` fonts, fixed header/ticker heights.
- **Client JS islands** (everything else is RSC): theme toggle, mobile nav, ticker, newsletter form, reading progress, share bar, view beacon. First Load JS ≈ 122 kB home / 123 kB article.

## SEO

- **JSON-LD**: every article emits a dynamic `NewsArticle` (headline, summary description, images, `datePublished`/`dateModified`, author `Person`, publisher `Organization` + logo, `articleSection`, `wordCount`, `timeRequired`) plus `BreadcrumbList`; the root layout emits `Organization` + `WebSite`.
- **Metadata**: `generateMetadata` per route, `metadataBase`, article OpenGraph (`article:published_time` etc.) and Twitter cards. Canonicals live under `/news/<slug>`; `/search` is `noindex,follow`.
- **Sitemaps**: `/sitemap.xml` (published posts + categories + static routes) and `/news-sitemap.xml` (Google News `<news:news>` blocks — publication, genres, `publication_date`; 48-hour window; ≤ 1,000 URLs per Google's guidelines). Both are referenced in `/robots.txt` alongside a `Googlebot-News` rule and `Disallow: /api/`.
- **Draft safety**: nothing with `status = DRAFT` can reach a page, API, or sitemap — every read path filters `PUBLISHED`.

## Content pipeline (RSS → trending-keyword match → DRAFT)

```bash
npm run pipeline:dry     # read-only simulation — logs what would be drafted
npm run pipeline         # full run: writes status=DRAFT rows
npm run pipeline:drafts  # editorial queue: provenance, keywords, source URLs
```

Flow per run:

1. **Keywords** — Google Trends daily-trending RSS (`TRENDS_GEO`, default `IN`) merged with custom tags (`TRENDING_KEYWORDS`, else conservative built-ins). If Trends is unreachable the run degrades to custom tags — it never hard-fails on the bonus signal.
2. **Ingest** — each configured outlet (TOI, Hindustan Times, NDTV, BBC World, The Verge, TechCrunch — see `src/pipeline/config.ts`) is fetched sequentially with a **5 s hard timeout**, **exponential backoff + jitter** on timeout/network/429/5xx, **`Retry-After` honoured**, permanent 4xx failing fast, and a politeness delay between hosts. A dead feed is logged and skipped; exit code 1 only if *every* feed fails (cron alert signal).
3. **Match** — item titles are matched against the keyword set with whole-phrase, case-folded boundaries ("ai" matches *AI summit*, never *said*). Matched keywords are stored on the draft.
4. **De-dupe** — three tiers: in-run (same story syndicated across feeds), the `sourceUrl` unique index (also guards concurrent runs via `P2002` handling), and batched case-insensitive title equality.
5. **Persist** — survivors are written as `status: DRAFT` under the system **"Newsroom Wire"** author, into the feed's configured category (upserted), with `sourceUrl` / `sourceName` / `matchedKeywords` provenance and an attribution block in the body — ready for editorial review or AI rewriting.

**Publishing a draft** (editor or automation): flip `status` to `PUBLISHED`, then call `POST /api/revalidate` with `["posts", "trending", "post:<slug>"]` — the story appears on the home feed, article route, sitemaps and trending rail immediately.

**Scheduling**: any cron works —
`*/15 * * * * cd /app && npm run pipeline` (crontab), a systemd timer, or a Vercel Cron job wrapping the entry point.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | — (required) | PostgreSQL connection string |
| `REVALIDATE_SECRET` | — (required in prod) | Shared secret for `POST /api/revalidate`; endpoint fails closed if unset |
| `NEXT_PUBLIC_SITE_URL` | `https://headlinespikes.com` | Canonical base for metadata, JSON-LD, sitemaps |
| `FEED_TIMEOUT_MS` | `5000` | Hard per-request timeout for all external fetches |
| `FEED_MAX_RETRIES` | `3` | Exponential-backoff retry budget per URL |
| `FEED_BACKOFF_BASE_MS` / `FEED_BACKOFF_MAX_MS` | `500` / `15000` | Backoff envelope (±25 % jitter) |
| `FEED_MIN_DELAY_MS` | `750` | Politeness delay between consecutive feed requests |
| `TRENDS_ENABLED` / `TRENDS_GEO` / `TRENDS_MAX_KEYWORDS` | `true` / `IN` / `40` | Google Trends keyword source |
| `TRENDING_KEYWORDS` | `""` → built-ins | Extra/override spike tags, comma-separated |
| `PIPELINE_MAX_ITEMS_PER_FEED` | `40` | Feed items inspected per source per run |
| `LOG_LEVEL` | `info` | `debug` shows per-item de-dupe skips and retry timings |

All pipeline values are Zod-validated at startup — typos fail fast with a readable message. See `.env.example`.

## Scripts

| Command                   | Description                                  |
| ------------------------- | -------------------------------------------- |
| `npm run dev`             | Dev server                                   |
| `npm run build`           | Production build (prerenders all ISR routes) |
| `npm start`               | Serve the production build                   |
| `npm run typecheck`       | `tsc --noEmit`                               |
| `npm run db:migrate`      | Create/apply migrations (dev)                |
| `npm run db:deploy`       | Apply migrations (production)                |
| `npm run db:push`         | Schema push without migration history        |
| `npm run db:seed`         | Seed sample content (idempotent)             |
| `npm run db:check`        | Diagnose an empty site (DB, migrations, publish state) — exits 1 when nothing is public |
| `npm run db:studio`       | Prisma Studio                                |
| `npm run pipeline`        | RSS → keyword-match → DRAFT ingestion run    |
| `npm run pipeline:dry`    | Read-only pipeline simulation                |
| `npm run pipeline:drafts` | List the editorial draft queue               |

## Troubleshooting

### The homepage (and every other page) shows no articles

Public read paths **fail soft**: if a query throws, the page renders an empty
feed instead of a 500, so "no articles" can mean four very different things.
One command tells you which:

```bash
npm run db:check
```

```
HeadlineSpikes — database check
  ✓ DATABASE_URL → 127.0.0.1:5432/headlinespikes
  ✓ connection
  ✓ migrations
  ✗ published posts visible on the site: 0
      total 8 · published 0 · drafts 8 · scheduled 0 · rejected 0
      categories 6 · authors 4 · admin users 2 · subscribers 0

What to do:
  • No PUBLISHED stories (8 draft, 0 scheduled). Public pages only serve
    status = PUBLISHED — approve drafts in /admin/trending-queue.
```

`GET /api/health` returns the same report as JSON (200 when the site has
something to serve, 503 otherwise) — handy for uptime monitors.

| Symptom in the report | Fix |
| --- | --- |
| `DATABASE_URL` not set | Put the connection string in `.env` (`cp .env.example .env`) |
| connection ✗ | Start Postgres / fix the URL / check firewall + `?schema=public` |
| `migrations` ✗ (missing tables) | `npm run db:migrate` (dev) or `npm run db:deploy` (prod) |
| `total 0` | `npm run db:seed`, or publish from `/admin/articles/new` |
| `published 0`, drafts > 0 | Approve drafts in `/admin/trending-queue` (only `PUBLISHED` is public) |
| `published-in-future` > 0 | Those posts have a future `publishedAt`; every public query filters `publishedAt <= now()` |
| `admin users 0` | Re-run `npm run db:seed` (it creates the `admin@`/`editor@` users) |

If everything checks out but pages are still stale, you are looking at cached
output — see [Caching / ISR model](#caching--isr-model) (`POST /api/revalidate`
with `REVALIDATE_SECRET`, or restart/rebuild). In development the data cache is
bypassed on purpose, so a freshly seeded database shows up on the next request.

### The website navbar appears inside the admin panel

It should not: the public masthead/footer belong to the `(site)` route group
(`src/app/(site)/layout.tsx` → `<SiteChrome/>`), while `/admin/**` renders the
panel chrome from `src/app/admin/(panel)/layout.tsx`. New public pages must be
added **inside `src/app/(site)/`**; new admin pages inside
`src/app/admin/(panel)/`. The root layout (`src/app/layout.tsx`) is the bare
document shell (fonts, theme, global CSS) and intentionally renders no header
or footer — only the root `not-found.tsx`, which handles URLs that match no
route at all, wraps itself in `<SiteChrome/>`.

## Production notes

1. **DATABASE_URL** — use a pooled connection string (PgBouncer / Neon / Supavisor) in serverless environments; Prisma opens one pool per instance.
2. **REVALIDATE_SECRET** — generate with `openssl rand -hex 32`; store it in your CMS / pipeline-publish hook.
3. **Rate limiting** — the in-memory limiters (view counter, newsletter) are per-instance; move to Upstash/Redis for a multi-region fleet. The call sites are isolated (`hitRateLimit()` in each route).
4. **Content rendering** — article bodies are either plain-text paragraphs (pipeline drafts) or sanitised Tiptap HTML (admin editor). HTML is sanitised twice: at write time (`saveArticle`) and at render time (article page) via the single allow-list policy in `src/lib/sanitize.ts`. No iframes/scripts/event handlers ever survive; X embeds render as quote-card links (no third-party JS on reader pages).
5. **Pipeline concurrency** — safe to overlap runs (unique `sourceUrl` + P2002 handling), but a single cron instance with a lock (e.g. `flock`) keeps logs clean.
6. **Images** — remote patterns for Unsplash/pravatar/picsum are preconfigured in `next.config.ts`; add your CDN before ingesting cover art from wire feeds (draft `coverImage` URLs are stored but only rendered once the domain is allow-listed).

### Why there is no root `loading.tsx`

A root-level `loading.tsx` wraps every nested segment in a Suspense boundary.
When a `[slug]` page then calls `notFound()`, the response shell has already
streamed with HTTP 200 — producing a *soft 404*, which Google treats as a
low-quality signal. Since all article/category routes are pre-rendered via
ISR (served instantly from cache), the loading-state benefit is negligible
while the SEO cost is real. Per-segment skeletons can still be added for
routes that never 404 (e.g. `/trending`).

## Admin panel & CMS (Phase 4)

A full newsroom back-office at `/admin` — secured by NextAuth v5, built with
Server Actions, Shadcn UI and optimistic interactions.

### Authentication & RBAC

| Piece | Implementation |
| --- | --- |
| Session | NextAuth v5 (`auth.ts` + edge-safe `auth.config.ts`), Prisma adapter, JWT sessions |
| Providers | **Google OAuth** (when `AUTH_GOOGLE_ID/SECRET` set) + **dev credentials** fallback gated by `AUTH_DEV_LOGIN=true` |
| Gate | `middleware.ts` protects every `/admin/*` route except `/admin/login` |
| Roles | `ADMIN` (everything) · `EDITOR` (content creation/approval). Server actions re-check via `requireStaff()` / `requireAdmin()` (`lib/auth-guards.ts`) — UI hiding is never the only defence |

Seeded staff (dev): `admin@headlinespikes.com` (ADMIN), `editor@headlinespikes.com` (EDITOR);
password = `AUTH_DEV_PASSWORD`.

### Routes

| Route | Purpose |
| --- | --- |
| `/admin` | Dashboard — Total Articles, Views Today, Active Trends, Draft Ingestions cards + Recharts 7-day view chart + queue/top-5 previews |
| `/admin/trending-queue` | Auto-ingested DRAFTs with **Approve & Edit**, **Auto-Generate Article via AI** (Gemini), **Reject** — optimistic row removal |
| `/admin/articles` | @tanstack/react-table v8: URL-driven search/category/status filters + pagination (deep-linkable), client sorting, row-selection bulk **Publish/Delete**, per-row status menu |
| `/admin/articles/new` · `/admin/articles/[id]/edit` | Tiptap v3 editor: H2/H3, lists, blockquote, images, links, **TL;DR callout** (`Ctrl+Shift+C`), **X post embed**; sidebar: slug (auto/manual), category, schedule (`datetime-local`), force-trending, Cloudinary featured image, keywords, summary, TL;DR bullets; header: Save / Schedule / Publish + **Revalidate** |
| `/admin/categories` | Create (dialog + `useFormStatus`) / delete (FK-safe messaging) with per-category article counts |
| `/admin/analytics` | 14-day ViewEvent chart + top-10 articles by views |
| `/admin/settings` | ADMIN-only: integration health (Google OAuth, dev login, Cloudinary, Gemini, webhook) + team table |

### Technical notes

- **All mutations are Server Actions** (`src/app/admin/actions.ts`): create/update article, status transitions, bulk ops, reject, AI generation, categories, revalidation, Cloudinary signature minting. Every action re-validates with Zod (`lib/admin-validations.ts`) and re-checks the session server-side.
- **Optimistic UI** — `useOptimistic` (queue reject, articles status/bulk), pending spinners via local transition state + `useFormStatus` in dialogs.
- **Analytics are real** — the public view beacon (`POST /api/posts/[slug]/view`) inserts a `ViewEvent` row in addition to incrementing `Post.viewCount`; dashboards bucket them by UTC day.
- **Cloudinary uploads** are signed direct-from-browser: the server mints `sha1(timestamp=<ts><api_secret>)` (secret never leaves the server); with no Cloudinary env the field degrades to a URL input.
- **Slugs** stay unique automatically (`-2`, `-3` suffixes) and changing a slug purges both old and new cache tags.
- **Revalidation** — the editor's Revalidate button purges story/category tags + paths directly; the public `POST /api/revalidate` webhook (`{tags, paths}` + `?secret=`) remains for external callers.
- Admin layouts are `force-dynamic` with `robots: noindex, nofollow`; the login page renders the Google button only when OAuth env vars exist.

### Admin environment variables

```bash
AUTH_SECRET=...            # openssl rand -base64 32
AUTH_URL=http://localhost:3000
AUTH_GOOGLE_ID=            # optional — enables "Sign in with Google"
AUTH_GOOGLE_SECRET=
AUTH_DEV_LOGIN=true        # dev-only credentials form on /admin/login
AUTH_DEV_PASSWORD=...
CLOUDINARY_CLOUD_NAME=     # optional — featured-image uploads
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
GEMINI_API_KEY=            # optional — "Auto-Generate Article via AI"
```
