import Link from "next/link";
import { BarChart3, Eye, Flame, Mail } from "lucide-react";

import { StatCard } from "@/components/admin/stat-card";
import { StoryStatusBadge } from "@/components/admin/story-status-badge";
import { ViewsChartPanel } from "@/components/admin/views-chart-panel";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCount, formatTimeAgo } from "@/lib/utils";
import { getDashboardMetrics, getDailyViews, getTopArticlesByViews } from "@/server/admin";

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  const [metrics, chartData, topArticles] = await Promise.all([
    getDashboardMetrics(),
    getDailyViews(14),
    getTopArticlesByViews(10),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="flex items-center gap-2 font-serif text-2xl font-black">
          <BarChart3 className="size-6 text-primary" aria-hidden="true" />
          Analytics
        </h1>
        <p className="text-sm text-muted-foreground">
          Traffic signals recorded by the public view beacon.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Views — all time"
          value={formatCount(metrics.viewsAllTime)}
          icon={Eye}
          tone="blue"
        />
        <StatCard
          label="Views — today"
          value={formatCount(metrics.viewsToday)}
          icon={Flame}
          tone="red"
        />
        <StatCard
          label="Published articles"
          value={metrics.totalPublished}
          icon={BarChart3}
          tone="green"
        />
        <StatCard
          label="Subscribers"
          value={metrics.subscribers}
          icon={Mail}
          tone="amber"
        />
      </div>

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
        <h2 className="mb-1 text-sm font-bold">View spikes — last 14 days</h2>
        <p className="mb-4 text-xs text-muted-foreground">
          Daily ViewEvent totals (UTC buckets), gap-filled.
        </p>
        <ViewsChartPanel data={chartData} height={320} />
      </section>

      <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-bold">Top articles by views</h2>
          <Link href="/admin/articles" className="text-xs text-primary hover:underline">
            All articles →
          </Link>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-muted-foreground">#</TableHead>
              <TableHead>Article</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Views</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {topArticles.map((article, index) => (
              <TableRow key={article.id}>
                <TableCell className="tabular-nums text-muted-foreground">
                  {index + 1}
                </TableCell>
                <TableCell>
                  <Link
                    href={`/admin/articles/${article.id}/edit`}
                    className="line-clamp-1 max-w-md font-medium hover:text-primary hover:underline"
                  >
                    {article.title}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    published {formatTimeAgo(article.publishedAt)}
                  </span>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {article.categoryName}
                </TableCell>
                <TableCell>
                  <StoryStatusBadge status={article.status} />
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {formatCount(article.viewCount)}
                </TableCell>
              </TableRow>
            ))}
            {topArticles.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-sm text-muted-foreground">
                  No published articles yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
