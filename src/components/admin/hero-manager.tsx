"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  clearHeroStories,
  reorderHeroStory,
  setHeroStory,
} from "@/app/admin/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { siteConfig } from "@/lib/site";
import { cn, formatCount, formatTimeAgo } from "@/lib/utils";

/**
 * Hero Stories manager (admin → Hero Stories).
 *
 * Two panels:
 *  1. **In the carousel** — the curated slides, in order, with move / remove.
 *  2. **All published stories** — searchable list with an on/off switch.
 *
 * Every mutation is optimistic (instant feedback), purges the `hero` cache tag
 * server-side and revalidates the homepage, so the public carousel updates
 * right away. Search + pagination are URL-driven (deep-linkable), matching the
 * articles table.
 */

/** Client-serialisable projection of `HeroRow` (dates as ISO strings). */
export interface HeroItem {
  id: string;
  title: string;
  slug: string;
  coverImage: string | null;
  categoryName: string;
  viewCount: number;
  publishedAt: string;
}

interface HeroManagerProps {
  selection: HeroItem[];
  rows: HeroItem[];
  /** ids currently switched on (server truth for the candidate list). */
  selectedIds: string[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  query: { q: string };
}

export function HeroManager({
  selection,
  rows,
  selectedIds,
  total,
  page,
  pageSize,
  pageCount,
  query,
}: HeroManagerProps) {
  const router = useRouter();

  // Optimistic mirror of the curated list; resyncs whenever the server
  // re-renders the page (after router.refresh()).
  const [optimisticSelection, setOptimisticSelection] =
    React.useState<HeroItem[]>(selection);
  React.useEffect(() => setOptimisticSelection(selection), [selection]);

  // Optimistic show/hide state for the "all stories" list.
  const [overrides, setOverrides] = React.useState<Record<string, boolean>>({});
  React.useEffect(() => setOverrides({}), [selectedIds]);

  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const [clearing, setClearing] = React.useState(false);
  const [confirmClear, setConfirmClear] = React.useState(false);
  const [searchText, setSearchText] = React.useState(query.q);

  // Debounced search → URL.
  React.useEffect(() => {
    if (searchText === query.q) return;
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (searchText) params.set("q", searchText);
      router.push(`/admin/hero${params.size > 0 ? `?${params}` : ""}`);
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  function pushPage(nextPage: number) {
    const params = new URLSearchParams();
    if (query.q) params.set("q", query.q);
    if (nextPage > 1) params.set("page", String(nextPage));
    router.push(`/admin/hero${params.size > 0 ? `?${params}` : ""}`);
  }

  const isSelected = React.useCallback(
    (id: string) => overrides[id] ?? selectedIds.includes(id),
    [overrides, selectedIds],
  );

  async function toggle(item: HeroItem, value: boolean) {
    setPendingId(item.id);

    // ── Optimistic update ──
    setOverrides((current) => ({ ...current, [item.id]: value }));
    setOptimisticSelection((current) =>
      value
        ? current.some((slide) => slide.id === item.id)
          ? current
          : [...current, item]
        : current.filter((slide) => slide.id !== item.id),
    );

    try {
      const result = await setHeroStory({ id: item.id, showInHero: value });
      if (result.ok) {
        toast.success(
          value
            ? `“${item.title}” added to the hero carousel`
            : `“${item.title}” removed from the hero carousel`,
        );
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Network error — please retry");
    } finally {
      setPendingId(null);
      router.refresh();
    }
  }

  async function move(item: HeroItem, direction: "up" | "down") {
    const list = optimisticSelection;
    const index = list.findIndex((slide) => slide.id === item.id);
    const target = direction === "up" ? index - 1 : index + 1;
    if (index === -1 || target < 0 || target >= list.length) return;

    setPendingId(item.id);
    const reordered = [...list];
    [reordered[index], reordered[target]] = [reordered[target]!, reordered[index]!];
    setOptimisticSelection(reordered);

    try {
      const result = await reorderHeroStory({ id: item.id, direction });
      if (!result.ok) toast.error(result.error);
    } catch {
      toast.error("Network error — please retry");
    } finally {
      setPendingId(null);
      router.refresh();
    }
  }

  async function handleClearAll() {
    setClearing(true);
    try {
      const result = await clearHeroStories();
      if (result.ok) {
        toast.success(
          result.data.count > 0
            ? `Cleared ${result.data.count} story(ies) from the hero carousel`
            : "Hero carousel already empty",
        );
        setOptimisticSelection([]);
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Network error — please retry");
    } finally {
      setClearing(false);
      setConfirmClear(false);
      router.refresh();
    }
  }

  const slides = optimisticSelection;

  return (
    <div className="flex flex-col gap-6">
      {/* ── Panel 1: the curated carousel ──────────────────────────────── */}
      <section className="rounded-xl border bg-card shadow-sm" aria-labelledby="hero-selection">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <h2 id="hero-selection" className="font-serif text-lg font-bold">
              In the carousel
            </h2>
            <p className="text-xs text-muted-foreground">
              {slides.length > 0
                ? `${slides.length} story(ies) — slide order is exactly what visitors see.`
                : "Nothing curated yet — the homepage falls back to the top trending stories."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              target="_blank"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Sparkles className="size-4" aria-hidden="true" />
              Preview homepage
            </Link>
            <Button
              variant="ghost"
              size="sm"
              disabled={clearing || slides.length === 0}
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Clear all
            </Button>
          </div>
        </div>

        {slides.length === 0 ? (
          <div className="flex flex-col items-center gap-1 px-4 py-10 text-center">
            <p className="text-sm font-medium">No curated stories</p>
            <p className="max-w-md text-xs text-muted-foreground">
              Switch on any published story below and it becomes a hero slide.
              Only the stories you select appear in the homepage carousel.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col divide-y">
            {slides.map((item, index) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="w-6 text-center font-serif text-lg font-black text-primary/50 tabular-nums">
                  {index + 1}
                </span>

                <div className="relative size-11 shrink-0 overflow-hidden rounded-md bg-muted">
                  <Image
                    src={item.coverImage ?? siteConfig.defaultCoverImage}
                    alt=""
                    fill
                    sizes="44px"
                    className="object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <Link
                    href={`/admin/articles/${item.id}/edit`}
                    className="line-clamp-1 text-sm font-medium hover:text-primary"
                  >
                    {item.title}
                  </Link>
                  <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="secondary" className="font-normal">
                      {item.categoryName}
                    </Badge>
                    <span className="flex items-center gap-1">
                      <Eye className="size-3" aria-hidden="true" />
                      {formatCount(item.viewCount)}
                    </span>
                    <span>{formatTimeAgo(item.publishedAt)}</span>
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={`Move “${item.title}” earlier`}
                    disabled={index === 0 || pendingId === item.id}
                    onClick={() => void move(item, "up")}
                  >
                    {pendingId === item.id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <ArrowUp className="size-4" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={`Move “${item.title}” later`}
                    disabled={index === slides.length - 1 || pendingId === item.id}
                    onClick={() => void move(item, "down")}
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:text-destructive"
                    aria-label={`Remove “${item.title}” from the carousel`}
                    disabled={pendingId === item.id}
                    onClick={() => void toggle(item, false)}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Panel 2: every published story ─────────────────────────────── */}
      <section className="flex flex-col gap-3" aria-labelledby="hero-library">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="hero-library" className="font-serif text-lg font-bold">
              Published stories
            </h2>
            <p className="text-xs text-muted-foreground">
              Switch a story on to feature it in the homepage hero carousel.
            </p>
          </div>
          <div className="relative min-w-56 flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Search titles & summaries…"
              aria-label="Search published stories"
              className="h-9 pl-8"
            />
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
          <ul className="flex flex-col divide-y">
            {rows.map((item) => {
              const checked = isSelected(item.id);
              const busy = pendingId === item.id;
              return (
                <li key={item.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="relative size-11 shrink-0 overflow-hidden rounded-md bg-muted">
                    <Image
                      src={item.coverImage ?? siteConfig.defaultCoverImage}
                      alt=""
                      fill
                      sizes="44px"
                      className="object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/admin/articles/${item.id}/edit`}
                      className="line-clamp-1 text-sm font-medium hover:text-primary"
                    >
                      {item.title}
                    </Link>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant="secondary" className="font-normal">
                        {item.categoryName}
                      </Badge>
                      <code className="truncate">/news/{item.slug}</code>
                      <span className="hidden shrink-0 items-center gap-1 sm:flex">
                        <Eye className="size-3" aria-hidden="true" />
                        {formatCount(item.viewCount)}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "hidden text-xs sm:inline",
                        checked ? "font-medium text-primary" : "text-muted-foreground",
                      )}
                    >
                      {checked ? "In hero" : "Not featured"}
                    </span>
                    {busy ? (
                      <Loader2 className="size-4 animate-spin text-muted-foreground" />
                    ) : null}
                    <Switch
                      checked={checked}
                      disabled={busy}
                      onCheckedChange={(value) => void toggle(item, value)}
                      aria-label={`Show “${item.title}” in the hero carousel`}
                    />
                  </div>
                </li>
              );
            })}

            {rows.length === 0 ? (
              <li className="px-4 py-10 text-center text-sm text-muted-foreground">
                No published stories match “{query.q}”.
              </li>
            ) : null}
          </ul>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-muted-foreground">
            {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of{" "}
            <span className="font-medium text-foreground">{total}</span> published
            stories
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => pushPage(page - 1)}
              className={buttonVariants({ size: "sm", variant: "outline" })}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Prev
            </button>
            <span className="tabular-nums text-muted-foreground">
              Page {page} / {pageCount}
            </span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => pushPage(page + 1)}
              className={buttonVariants({ size: "sm", variant: "outline" })}
            >
              Next
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* ── Clear-all confirmation ─────────────────────────────────────── */}
      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Clear the hero carousel?</DialogTitle>
            <DialogDescription>
              This removes every curated slide. The homepage hero then falls back
              to the top trending stories until you switch stories on again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={clearing} onClick={() => void handleClearAll()}>
              {clearing ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Clear carousel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
