import Link from "next/link";
import {
  CalendarClock,
  Eye,
  FileText,
  Flame,
  Inbox,
  Mail,
  TrendingUp,
} from "lucide-react";

import { StatCard } from "@/components/admin/stat-card";
import { StoryStatusBadge } from "@/components/admin/story-status-badge";
import { ViewsChartPanel } from "@/components/admin/views-chart-panel";
import { buttonVariants } from "@/components/ui/button";
import { formatCount, formatTimeAgo } from "@/lib/utils";
import {
  getDashboardMetrics,
  getDailyViews,
  getQueueDrafts,
  getTopArticlesByViews,
} from "@/server/admin";

export const metadata = { title: "Dashboard" };

export default async function AdminDashboardPage() {
  const [metrics, chartData, drafts, topArticles] = await Promise.all([
    getDashboardMetrics(),
    getDailyViews(7),
    getQueueDrafts(5),
    getTopArticlesByViews(5),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-black">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Newsroom overview — updated on every visit.
          </p>
        </div>
        <Link href="/admin/trending-queue" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Inbox className="size-4" aria-hidden="true" />
          Review queue ({metrics.totalDrafts})
        </Link>
      </div>

      {/* ── Metric cards ──────────────────────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Articles"
          value={formatCount(metrics.totalPublished)}
          hint={`${metrics.totalScheduled} scheduled`}
          icon={FileText}
        />
        <StatCard
          label="Views Today"
          value={formatCount(metrics.viewsToday)}
          hint={`${formatCount(metrics.viewsAllTime)} all-time`}
          icon={Eye}
          tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        />
        <StatCard
          label="Active Trends"
          value={metrics.activeTrends}
          hint="flagged isTrending"
          icon={TrendingUp}
          tone="bg-amber-500/10 text-amber-600 dark:text-amber-400"
        />
        <StatCard
          label="Draft Ingestions"
          value={metrics.totalDrafts}
          hint={`${formatCount(metrics.subscribers)} newsletter subscribers`}
          icon={Inbox}
          tone="bg-sky-500/10 text-sky-600 dark:text-sky-400"
        />
      </div>

      {/* ── View spikes chart ─────────────────────────────────────────── */}
      <section className="rounded-xl border bg-card p-5 shadow-sm" aria-labelledby="spikes-heading">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 id="spikes-heading" className="font-serif text-lg font-bold">
              View spikes — last 7 days
            </h2>
            <p className="text-xs text-muted-foreground">
              Counted article views per day (ViewEvent stream)
            </p>
          </div>
          <Flame className="size-5 text-primary" aria-hidden="true" />
        </div>
        <ViewsChartPanel data={chartData} />
      </section>

      {/* ── Queue preview + top articles ──────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-5 shadow-sm" aria-labelledby="queue-preview">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="queue-preview" className="font-serif text-lg font-bold">
              Latest wire drafts
            </h2>
            <Link href="/admin/trending-queue" className="text-xs font-medium text-primary hover:underline">
              View all →
            </Link>
          </div>
          {drafts.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Queue is empty — run <code>npm run pipeline</code>.
            </p>
          ) : (
            <ul className="flex flex-col divide-y">
              {drafts.map((draft) => (
                <li key={draft.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/articles/${draft.id}/edit`}
                      className="line-clamp-1 text-sm font-medium hover:text-primary"
                    >
                      {draft.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {draft.sourceName ?? "wire"} · {formatTimeAgo(draft.ingestedAt)}
                    </p>
                  </div>
                  <StoryStatusBadge status="DRAFT" />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border bg-card p-5 shadow-sm" aria-labelledby="top-articles">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="top-articles" className="font-serif text-lg font-bold">
              Most-read articles
            </h2>
            <Link href="/admin/analytics" className="text-xs font-medium text-primary hover:underline">
              Analytics →
            </Link>
          </div>
          <ul className="flex flex-col divide-y">
            {topArticles.map((article, index) => (
              <li key={article.id} className="flex items-center gap-3 py-2.5">
                <span className="w-5 text-center font-serif text-lg font-black text-primary/40">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/admin/articles/${article.id}/edit`}
                    className="line-clamp-1 text-sm font-medium hover:text-primary"
                  >
                    {article.title}
                  </Link>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Eye className="size-3" aria-hidden="true" />
                    {formatCount(article.viewCount)} · {article.categoryName}
                  </p>
                </div>
                {article.scheduledAt && (
                  <span className="flex items-center gap-1 text-xs text-amber-500">
                    <CalendarClock className="size-3.5" aria-hidden="true" />
                  </span>
                )}
                <StoryStatusBadge status={article.status} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Newsletter footnote */}
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Mail className="size-3.5" aria-hidden="true" />
        {formatCount(metrics.subscribers)} subscribers on The Spikes Daily.
      </p>
    </div>
  );
}
