"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDownWideNarrow,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Flame,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatTimeAgo } from "@/lib/utils";
import type { ResearchResult, TrendRecord, TrendScoreBreakdown } from "@/server/ai-news/types";

const COUNTRIES = [
  ["IN", "India"], ["US", "United States"], ["GB", "United Kingdom"], ["CA", "Canada"],
  ["AU", "Australia"], ["JP", "Japan"], ["DE", "Germany"], ["FR", "France"], ["BR", "Brazil"],
] as const;

const STATUSES = ["ALL", "NEW", "ANALYZED", "RESEARCHED", "GENERATING", "ARTICLE_GENERATED", "IGNORED", "EXPIRED"] as const;
const SORTS = [
  ["score", "Opportunity score"], ["volume", "Search volume"], ["freshness", "Freshness"], ["momentum", "Momentum"],
] as const;
const FACTORS: Array<{ key: keyof TrendScoreBreakdown["factors"]; label: string }> = [
  { key: "searchVolume", label: "Search volume" },
  { key: "freshness", label: "Freshness" },
  { key: "momentum", label: "Momentum" },
  { key: "searchIntent", label: "Search intent" },
  { key: "newsworthiness", label: "Newsworthiness" },
  { key: "sourceAvailability", label: "Reliable sources" },
];

interface ApiError {
  code?: string;
  message?: string;
  details?: Record<string, unknown>;
}

interface TrendsDashboardProps {
  initialTrends: TrendRecord[];
  initialCountry: string;
  categories: Array<{ name: string; slug: string }>;
  integrations: { aiConfigured: boolean; researchConfigured: boolean; trendProvider: string };
}

function compactCount(value: number | null): string {
  if (value === null) return "Not provided";
  return `≈${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value)}`;
}

function displayStatus(status: string): string {
  return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusTone(status: string): string {
  if (status === "NEW") return "bg-sky-500/10 text-sky-700 ring-1 ring-sky-500/20 dark:text-sky-300";
  if (status === "RESEARCHED") return "bg-violet-500/10 text-violet-700 ring-1 ring-violet-500/20 dark:text-violet-300";
  if (status === "ARTICLE_GENERATED") return "bg-emerald-500/10 text-emerald-700 ring-1 ring-emerald-500/20 dark:text-emerald-300";
  if (status === "IGNORED" || status === "EXPIRED") return "bg-muted text-muted-foreground ring-1 ring-border";
  return "bg-amber-500/10 text-amber-700 ring-1 ring-amber-500/20 dark:text-amber-300";
}

function momentumFor(trend: TrendRecord): { label: string; icon: React.ReactNode; className: string } {
  if (trend.searchGrowth === null) return { label: "Awaiting snapshot", icon: <Clock3 className="size-3.5" />, className: "text-muted-foreground" };
  if (trend.searchGrowth >= 20) return { label: "Rising", icon: <TrendingUp className="size-3.5" />, className: "text-emerald-600 dark:text-emerald-400" };
  if (trend.searchGrowth <= -10) return { label: "Cooling", icon: <TrendingDown className="size-3.5" />, className: "text-amber-600 dark:text-amber-400" };
  return { label: "Steady", icon: <ArrowDownWideNarrow className="size-3.5 rotate-180" />, className: "text-muted-foreground" };
}

function ResearchStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    CONFIRMED: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    REPORTED: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
    UNCONFIRMED: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
    CONTESTED: "bg-rose-500/10 text-rose-700 dark:text-rose-300",
  };
  return <Badge variant="secondary" className={`border-0 ${styles[status] ?? ""}`}>{status}</Badge>;
}

async function readResponse(response: Response): Promise<{ ok: boolean; data?: any; error?: ApiError; warning?: string }> {
  const body = await response.json().catch(() => null) as { ok?: boolean; data?: any; error?: ApiError; warning?: string } | null;
  if (!body) return { ok: false, error: { message: "The server returned an unreadable response." } };
  return { ok: response.ok && body.ok !== false, data: body.data, error: body.error, warning: body.warning };
}

export function TrendsDashboard({ initialTrends, initialCountry, categories, integrations }: TrendsDashboardProps) {
  const router = useRouter();
  const [trends, setTrends] = React.useState(initialTrends);
  const [country, setCountry] = React.useState(initialCountry);
  const [range, setRange] = React.useState("24h");
  const [category, setCategory] = React.useState("__all__");
  const [minVolume, setMinVolume] = React.useState("");
  const [status, setStatus] = React.useState("ALL");
  const [sort, setSort] = React.useState("score");
  const [loading, setLoading] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [refreshNote, setRefreshNote] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<{ id: string; action: string } | null>(null);
  const [researchResult, setResearchResult] = React.useState<ResearchResult | null>(null);
  const [researchTopic, setResearchTopic] = React.useState<string | null>(null);
  const [researchError, setResearchError] = React.useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = React.useState<{ trendId: string; candidate: { id: string; title: string; slug: string; status: string; summary: string }; confidence: number } | null>(null);
  const firstRender = React.useRef(true);

  const categoryChoices = React.useMemo(() => {
    const values = new Map<string, string>();
    for (const item of categories) values.set(item.name, item.name);
    for (const trend of trends) if (trend.category) values.set(trend.category, trend.category);
    return [...values.values()].sort((a, b) => a.localeCompare(b));
  }, [categories, trends]);

  const filterKey = `${country}|${range}|${category}|${minVolume}|${status}|${sort}`;

  const loadTrends = React.useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    const params = new URLSearchParams({ country, range, status, sort });
    if (category !== "__all__") params.set("category", category);
    if (minVolume && Number(minVolume) > 0) params.set("minVolume", String(Math.floor(Number(minVolume))));
    try {
      const response = await fetch(`/api/admin/trends?${params.toString()}`, { credentials: "same-origin", cache: "no-store" });
      const result = await readResponse(response);
      if (!result.ok) throw new Error(result.error?.message ?? "Could not load trends.");
      setTrends(Array.isArray(result.data) ? result.data as TrendRecord[] : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load trends.");
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [country, range, category, minVolume, status, sort]);

  React.useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    void loadTrends();
  // filterKey keeps this effect readable while retaining every filter dependency.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  async function refreshTrends() {
    setRefreshing(true);
    setRefreshNote("Fetching current Google Trends topics and analyzing a small opportunity shortlist…");
    try {
      const response = await fetch("/api/admin/trends/analyze", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country }),
      });
      const result = await readResponse(response);
      if (!result.ok) throw new Error(result.error?.message ?? "Trend refresh failed.");
      const info = result.data as { fetched: number; analyzed: number; count: number; cached: boolean; stale: boolean; warning?: string | null };
      setRefreshNote(info.stale
        ? `Showing saved data; no new fetch completed. ${info.warning ?? ""}`
        : `${info.cached ? "Cached" : "Fetched"} ${info.fetched} topics · analyzed ${info.analyzed} shortlist ${info.analyzed === 1 ? "topic" : "topics"}.`);
      if (info.warning) toast.warning(info.warning);
      else toast.success(info.cached ? "Recent Trends data reused from cache." : `${info.fetched} topics checked; ${info.analyzed} opportunities analyzed.`);
      await loadTrends(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Trend refresh failed.";
      setRefreshNote(message);
      toast.error(message);
    } finally {
      setRefreshing(false);
    }
  }

  async function researchTrend(trend: TrendRecord, refresh = false) {
    setPending({ id: trend.id, action: "research" });
    setResearchTopic(trend.query);
    setResearchResult(null);
    setResearchError(null);
    try {
      const response = await fetch("/api/admin/trends/research", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trendId: trend.id, refresh }),
      });
      const result = await readResponse(response);
      if (!result.ok) throw new Error(result.error?.message ?? "Research failed.");
      setResearchResult(result.data as ResearchResult);
      toast.success(`${(result.data as ResearchResult).sources.length} vetted sources reviewed.`);
      await loadTrends(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Research failed.";
      setResearchError(message);
      toast.error(message);
    } finally {
      setPending(null);
    }
  }

  async function generateArticle(trendId: string, allowDuplicate = false) {
    setPending({ id: trendId, action: "generate" });
    try {
      const response = await fetch("/api/admin/trends/generate", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trendId, desiredLength: "standard", allowDuplicate }),
      });
      const result = await readResponse(response);
      if (!result.ok) {
        if (response.status === 409 && result.error?.code === "duplicate_story" && result.error.details?.candidate) {
          setDuplicateWarning({
            trendId,
            candidate: result.error.details.candidate as { id: string; title: string; slug: string; status: string; summary: string },
            confidence: Number(result.error.details.confidence ?? 0),
          });
          return;
        }
        throw new Error(result.error?.message ?? "Article generation failed.");
      }
      const data = result.data as { editorUrl: string; title: string; duplicateOverrideUsed?: boolean };
      if (data.duplicateOverrideUsed) toast.warning("Draft generated after your duplicate override. Review both stories before publishing.");
      else toast.success("Verified AI draft created. It is saved as DRAFT and will not publish automatically.");
      router.push(data.editorUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Article generation failed.");
    } finally {
      setPending(null);
    }
  }

  async function ignoreTrend(trend: TrendRecord) {
    if (!window.confirm(`Ignore “${trend.query}”? You can restore it from the Ignored filter.`)) return;
    setPending({ id: trend.id, action: "ignore" });
    try {
      const response = await fetch("/api/admin/trends/ignore", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trendId: trend.id }),
      });
      const result = await readResponse(response);
      if (!result.ok) throw new Error(result.error?.message ?? "Could not ignore this trend.");
      toast.success("Trend moved to Ignored.");
      await loadTrends(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not ignore this trend.");
    } finally {
      setPending(null);
    }
  }

  function clearFilters() {
    setRange("24h");
    setCategory("__all__");
    setMinVolume("");
    setStatus("ALL");
    setSort("score");
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><Flame className="size-5" aria-hidden="true" /></span>
            <h1 className="font-serif text-2xl font-black">AI Trending News</h1>
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Discover timely topics, review explainable opportunity signals, then research and prepare a draft for human review.
          </p>
        </div>
        <Button onClick={() => void refreshTrends()} disabled={refreshing}>
          {refreshing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
          {refreshing ? "Checking trends…" : "Refresh trends"}
        </Button>
      </header>

      <section className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2.5 text-xs text-muted-foreground" aria-label="Provider status">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 font-medium text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="size-3.5" /> Trends · {integrations.trendProvider}</span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${integrations.researchConfigured ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>
          {integrations.researchConfigured ? <CheckCircle2 className="size-3.5" /> : <Info className="size-3.5" />} Research · {integrations.researchConfigured ? "ready" : "TAVILY_API_KEY required"}
        </span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${integrations.aiConfigured ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>
          {integrations.aiConfigured ? <CheckCircle2 className="size-3.5" /> : <Info className="size-3.5" />} AI · {integrations.aiConfigured ? "ready" : "AI_API_KEY required"}
        </span>
      </section>

      {refreshNote && (
        <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm" role="status">
          <p className="flex items-start gap-2 text-muted-foreground"><Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />{refreshNote}</p>
          <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setRefreshNote(null)} aria-label="Dismiss refresh status"><XCircle className="size-4" /></button>
        </div>
      )}

      <Card className="gap-0 py-0">
        <CardHeader className="grid-cols-1 gap-3 border-b py-4 sm:grid-cols-[1fr_auto]">
          <div>
            <CardTitle className="text-base">Opportunity inbox</CardTitle>
            <CardDescription>Opportunity Score is an internal prioritization signal—not an objective measure of article quality.</CardDescription>
          </div>
          <div className="flex items-center gap-1.5 self-start rounded-full bg-primary/5 px-3 py-1.5 text-xs text-muted-foreground sm:self-center">
            <Info className="size-3.5 text-primary" /> Six weighted newsroom factors · 0–100
          </div>
        </CardHeader>

        <div className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div className="space-y-1.5">
            <Label htmlFor="trend-country" className="text-xs text-muted-foreground">Country</Label>
            <Select value={country} onValueChange={setCountry}>
              <SelectTrigger id="trend-country" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{COUNTRIES.map(([code, name]) => <SelectItem key={code} value={code}>{name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trend-range" className="text-xs text-muted-foreground">Time range</Label>
            <Select value={range} onValueChange={setRange}>
              <SelectTrigger id="trend-range" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="24h">Last 24 hours</SelectItem><SelectItem value="7d">Last 7 days</SelectItem><SelectItem value="30d">Last 30 days</SelectItem><SelectItem value="all">All active</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trend-category" className="text-xs text-muted-foreground">Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="trend-category" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="__all__">All categories</SelectItem>{categoryChoices.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trend-min-volume" className="text-xs text-muted-foreground">Minimum search volume</Label>
            <div className="relative"><Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" /><Input id="trend-min-volume" className="pl-8" type="number" min="0" step="100" value={minVolume} onChange={(event) => setMinVolume(event.target.value)} placeholder="Any volume" /></div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trend-status" className="text-xs text-muted-foreground">Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="trend-status" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{STATUSES.map((item) => <SelectItem key={item} value={item}>{item === "ALL" ? "Active topics" : displayStatus(item)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trend-sort" className="text-xs text-muted-foreground">Sort by</Label>
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger id="trend-sort" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{SORTS.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <p className="text-xs text-muted-foreground" aria-live="polite">{loading ? "Updating topics…" : `${trends.length} topic${trends.length === 1 ? "" : "s"} shown · up to 100 per view`}</p>
          <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>Reset filters</Button>
        </div>

        {loading && trends.length === 0 ? (
          <div className="grid gap-3 p-4 lg:grid-cols-2">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-64 rounded-xl" />)}</div>
        ) : trends.length === 0 ? (
          <div className="mx-4 mb-4 flex flex-col items-center rounded-xl border border-dashed px-5 py-12 text-center">
            <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground"><Flame className="size-5" /></div>
            <h2 className="font-semibold">No trends match these filters</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">Refresh to fetch current public Trends data, or widen the time range. Trend results are approximate and cached to respect provider limits.</p>
            <Button className="mt-4" variant="outline" size="sm" onClick={() => void refreshTrends()} disabled={refreshing}><RefreshCw className="size-4" />Fetch trends</Button>
          </div>
        ) : (
          <div className="grid gap-3 p-4 pt-0 lg:grid-cols-2">
            {trends.map((trend) => {
              const momentum = momentumFor(trend);
              const busy = pending?.id === trend.id;
              return (
                <Card key={trend.id} className="gap-0 overflow-hidden py-0 shadow-xs">
                  <CardHeader className="gap-3 p-4 pb-3">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="mb-2 flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary" className={statusTone(trend.status)}>{displayStatus(trend.status)}</Badge>
                          {trend.category && <Badge variant="outline">{trend.category}</Badge>}
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${momentum.className}`}>{momentum.icon}{momentum.label}</span>
                        </div>
                        <CardTitle className="text-lg leading-snug">{trend.query}</CardTitle>
                      </div>
                      <div className="flex shrink-0 flex-col items-center rounded-lg border bg-muted/30 px-3 py-2 text-center" title="Internal prioritization signal; not an objective quality rating">
                        <span className="font-serif text-2xl font-black tabular-nums">{trend.opportunityScore}</span>
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Opportunity</span>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-col gap-3 px-4 pb-4">
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-muted/40 p-3 text-xs sm:grid-cols-4">
                      <div><p className="text-muted-foreground">Search volume</p><p className="mt-0.5 font-semibold">{compactCount(trend.searchVolume)}</p></div>
                      <div><p className="text-muted-foreground">Increase</p><p className="mt-0.5 font-semibold">{trend.searchGrowth === null ? "Not available" : `${trend.searchGrowth > 0 ? "+" : ""}${trend.searchGrowth.toFixed(0)}%${trend.searchGrowthIsEstimate ? "*" : ""}`}</p></div>
                      <div><p className="text-muted-foreground">Started / first seen</p><p className="mt-0.5 font-semibold">{formatTimeAgo(trend.startedAt ?? trend.firstSeenAt)}</p></div>
                      <div><p className="text-muted-foreground">Activity</p><p className="mt-0.5 flex items-center gap-1 font-semibold">{trend.isActive ? <><span className="size-1.5 rounded-full bg-emerald-500" />Active</> : <><span className="size-1.5 rounded-full bg-muted-foreground" />Inactive</>}</p></div>
                    </div>
                    <div className="flex flex-wrap items-start gap-x-4 gap-y-1 text-xs">
                      <span className={`inline-flex items-center gap-1 font-medium ${momentum.className}`}>{momentum.icon}{momentum.label}</span>
                      <span className="text-muted-foreground">{trend.relatedQueries.length ? `Related searches: ${trend.relatedQueries.join(" · ")}` : "Related searches not provided by this Trends feed."}</span>
                    </div>
                    {trend.searchGrowthIsEstimate && <p className="text-[11px] text-muted-foreground">*Estimated from the previous approximate-volume snapshot, not a provider-reported growth rate.</p>}
                    <div className="rounded-lg border border-primary/15 bg-primary/[0.035] p-3">
                      <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold"><Sparkles className="size-3.5 text-primary" />Newsroom recommendation</div>
                      <p className="text-sm leading-relaxed text-muted-foreground">{trend.recommendation ?? "Promising trend; research reliable sources before deciding on coverage."}</p>
                    </div>
                    <details className="group rounded-lg border px-3 py-2">
                      <summary className="cursor-pointer list-none text-xs font-semibold text-muted-foreground marker:hidden">Opportunity Score factors <span className="ml-1 font-normal">(internal, explainable)</span></summary>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {FACTORS.map(({ key, label }) => {
                          const factor = trend.scoreBreakdown?.factors?.[key];
                          if (!factor) return null;
                          return <div key={key} className="rounded-md bg-muted/40 p-2.5"><div className="flex items-center justify-between gap-2 text-xs"><span className="font-medium">{label}</span><span className="tabular-nums text-muted-foreground">{factor.score}/100 × {factor.weight}%</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-primary" style={{ width: `${factor.score}%` }} /></div><p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{factor.explanation}</p></div>;
                        })}
                        <p className="text-[11px] text-muted-foreground sm:col-span-2">Potential usefulness: {trend.scoreBreakdown?.articleUsefulness ?? "—"}/100 · adjustments: {trend.scoreBreakdown?.adjustments?.length ? trend.scoreBreakdown.adjustments.map((item) => `${item.label} ${item.points}`).join(" · ") : "none"} · {trend.scoreBreakdown?.confidence === "RESEARCHED" ? "source-checked score" : "preliminary score; source availability has not been verified"}.</p>
                      </div>
                    </details>
                    <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                      <Button type="button" variant="outline" size="sm" disabled={busy || !integrations.researchConfigured || trend.status === "IGNORED" || trend.status === "EXPIRED"} onClick={() => void researchTrend(trend)} title={!integrations.researchConfigured ? "Configure TAVILY_API_KEY to research current sources" : undefined}>
                        {busy && pending?.action === "research" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}Research
                      </Button>
                      {trend.generatedArticle ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => router.push(`/admin/articles/${trend.generatedArticle!.id}/edit?source=ai`)}><ArrowUpRight className="size-4" />Open draft</Button>
                      ) : (
                        <Button type="button" size="sm" disabled={busy || !integrations.aiConfigured || !integrations.researchConfigured || trend.status === "IGNORED" || trend.status === "EXPIRED"} onClick={() => void generateArticle(trend.id)} title={!integrations.aiConfigured || !integrations.researchConfigured ? "Configure AI_API_KEY and TAVILY_API_KEY to generate a verified draft" : undefined}>
                          {busy && pending?.action === "generate" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{busy && pending?.action === "generate" ? "Research & draft…" : "Generate Article"}
                        </Button>
                      )}
                      {trend.status !== "IGNORED" && trend.status !== "ARTICLE_GENERATED" && <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" disabled={busy} onClick={() => void ignoreTrend(trend)}>{busy && pending?.action === "ignore" ? <Loader2 className="size-4 animate-spin" /> : <XCircle className="size-4" />}Ignore</Button>}
                      {trend.generatedArticle && <span className="ml-auto text-[11px] text-muted-foreground">Saved as DRAFT</span>}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </Card>

      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" />Search volume is approximate where the provider supplies it. Google Trends RSS may not supply related searches or growth percentages. All AI-written material is an unpublished DRAFT; an editor must verify it, edit it, and explicitly publish it.</p>

      <Dialog open={Boolean(researchTopic)} onOpenChange={(open) => { if (!open) { setResearchTopic(null); setResearchError(null); } }}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-serif">Research · {researchTopic}</DialogTitle>
            <DialogDescription>AI-assisted synthesis of vetted current sources. Check each citation and preserve reported or conflicting information.</DialogDescription>
          </DialogHeader>
          {pending?.action === "research" && <div className="flex items-center gap-2 rounded-lg bg-muted/50 p-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin text-primary" />Searching current sources and checking independent reports…</div>}
          {researchError && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{researchError}</div>}
          {researchResult && <ResearchPanel result={researchResult} />}
          <DialogFooter><Button variant="outline" onClick={() => { setResearchTopic(null); setResearchError(null); }}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(duplicateWarning)} onOpenChange={(open) => !open && setDuplicateWarning(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Possible existing coverage</DialogTitle>
            <DialogDescription>The newsroom found a recent article that may cover this story. Review it before making a second draft.</DialogDescription>
          </DialogHeader>
          {duplicateWarning && <div className="rounded-lg border bg-muted/40 p-4"><p className="text-xs text-muted-foreground">{Math.round(duplicateWarning.confidence * 100)}% match signal · {displayStatus(duplicateWarning.candidate.status)}</p><Link className="mt-1 block font-semibold hover:text-primary" href={`/admin/articles/${duplicateWarning.candidate.id}/edit`} onClick={() => setDuplicateWarning(null)}>{duplicateWarning.candidate.title}<ExternalLink className="ml-1 inline size-3.5" /></Link><p className="mt-2 text-sm text-muted-foreground">{duplicateWarning.candidate.summary}</p></div>}
          <DialogFooter className="sm:justify-between">
            <Button variant="outline" onClick={() => setDuplicateWarning(null)}>Cancel</Button>
            <Button variant="destructive" disabled={Boolean(pending)} onClick={() => { if (duplicateWarning) { const id = duplicateWarning.trendId; setDuplicateWarning(null); void generateArticle(id, true); } }}>Generate anyway</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ResearchPanel({ result }: { result: ResearchResult }) {
  const facts = [
    ...result.confirmedFacts,
    ...result.reportedClaims,
    ...result.unconfirmedClaims,
  ];
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border p-3 sm:col-span-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">What happened</p><p className="mt-1 text-sm leading-relaxed">{result.whatHappened || "Not established by available sources."}</p></div>
        <div className="rounded-lg border p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">When</p><p className="mt-1 text-sm">{result.when || "Not established"}</p></div>
        <div className="rounded-lg border p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Where</p><p className="mt-1 text-sm">{result.where || "Not established"}</p></div>
        <div className="rounded-lg border p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">People / entities</p><p className="mt-1 text-sm">{result.entities.length ? result.entities.join(", ") : "None confirmed"}</p></div>
      </div>
      <section><h3 className="mb-2 text-sm font-semibold">Facts and claims</h3>{facts.length ? <ul className="flex flex-col gap-2">{facts.map((fact, index) => <li key={`${index}-${fact.text}`} className="rounded-lg border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><p className="text-sm leading-relaxed">{fact.text}</p><ResearchStatusBadge status={fact.status} /></div><p className="mt-1.5 text-[11px] text-muted-foreground">Evidence: {fact.sourceUrls.map((url, urlIndex) => <a key={url} className="underline underline-offset-2 hover:text-primary" target="_blank" rel="noopener noreferrer nofollow" href={url}>source {urlIndex + 1}{urlIndex < fact.sourceUrls.length - 1 ? ", " : ""}</a>) || "No citation attached"}</p></li>)}</ul> : <p className="text-sm text-muted-foreground">No source-backed claims were returned.</p>}</section>
      {result.conflicts.length > 0 && <section className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3"><h3 className="text-sm font-semibold text-amber-700 dark:text-amber-300">Conflicting reports — preserve this uncertainty</h3><ul className="mt-2 flex flex-col gap-3">{result.conflicts.map((conflict, index) => <li key={index}><p className="text-sm font-medium">{conflict.issue}</p><ul className="mt-1 list-disc pl-5 text-sm text-muted-foreground">{conflict.versions.map((version, versionIndex) => <li key={versionIndex}>{version.account} <span className="text-xs">({version.sourceUrls.length} citation{version.sourceUrls.length === 1 ? "" : "s"})</span></li>)}</ul></li>)}</ul></section>}
      {result.latestDevelopments.length > 0 && <section><h3 className="mb-2 text-sm font-semibold">Latest developments</h3><ul className="list-disc space-y-1 pl-5 text-sm">{result.latestDevelopments.map((item, index) => <li key={index}>{item.text} <ResearchStatusBadge status={item.status} /></li>)}</ul></section>}
      {result.quotes.length > 0 && <section><h3 className="mb-2 text-sm font-semibold">Source quotations</h3><ul className="space-y-2">{result.quotes.map((quote, index) => <li key={index} className="rounded-lg border-l-2 border-primary bg-muted/30 px-3 py-2 text-sm"><q>{quote.quote}</q><p className="mt-1 text-xs text-muted-foreground">{quote.speaker} · <a href={quote.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline">source</a></p></li>)}</ul></section>}
      <section><div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Vetted sources ({result.sources.length})</h3><span className="text-[11px] text-muted-foreground">Researched {new Date(result.researchedAt).toLocaleString()}</span></div><ul className="flex flex-col divide-y rounded-lg border">{result.sources.map((source) => <li key={source.url} className="flex flex-col gap-1 p-3 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-primary hover:underline">{source.title}<ExternalLink className="ml-1 inline size-3" /></a><p className="text-xs text-muted-foreground">{source.publisher} · {source.sourceType.toLowerCase()} source{source.publishedAt ? ` · ${new Date(source.publishedAt).toLocaleDateString()}` : ""}</p><p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{source.excerpt}</p></div><Badge variant="outline" className="shrink-0">Priority {source.priority}</Badge></li>)}</ul></section>
    </div>
  );
}
