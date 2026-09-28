"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";

import { discardAiArticleDraft, saveArticle, triggerRevalidation } from "@/app/admin/actions";
import { StoryStatusBadge } from "@/components/admin/story-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { slugify } from "@/lib/utils";
import type { ArticleFormInput, ActionResult } from "@/lib/admin-validations";
import type { StoryStatus } from "@prisma/client";

const TiptapEditor = React.lazy(() =>
  import("@/components/admin/editor/tiptap-editor").then((mod) => ({
    default: mod.TiptapEditor,
  })),
);

import { ImageUpload } from "@/components/admin/editor/image-upload";

/** Client-serialisable shape of the article handed to the form. */
export interface EditorArticle {
  id: string;
  title: string;
  slug: string;
  content: string;
  subtitle: string | null;
  summary: string;
  seoTitle: string | null;
  metaDescription: string | null;
  tldr: string[];
  coverImage: string | null;
  status: StoryStatus;
  scheduledAt: string | null;
  isTrending: boolean;
  /** Curated into the homepage hero carousel. */
  showInHero: boolean;
  targetKeywords: string[];
  tags: string[];
  categoryId: string;
  sourceTrendId: string | null;
  sources: Array<{
    title: string;
    url: string;
    publisher: string | null;
    publishedAt: string | null;
    sourceType: string;
    priority: number | null;
  }>;
  updatedAt: string;
}

type PendingAction = null | "save" | "publish" | "schedule" | "revalidate" | "ai" | "research" | "discard";

type ArticleSourcePreview = {
  title: string;
  url: string;
  publisher: string | null;
  publishedAt: string | null;
  sourceType: string;
  priority: number | null;
};

type AIEditorResponse = Partial<{
  title: string;
  subtitle: string;
  summary: string;
  content: string;
  tldr: string[];
  seoTitle: string | null;
  metaDescription: string | null;
  slug: string;
  targetKeywords: string[];
  tags: string[];
  sources: ArticleSourcePreview[];
}>;

/** datetime-local string ↔ ISO helpers (local timezone). */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function EditorForm({
  article,
  categories,
}: {
  article: EditorArticle | null;
  categories: { id: string; name: string; slug: string }[];
}) {
  const router = useRouter();

  const [title, setTitle] = React.useState(article?.title ?? "");
  const [subtitle, setSubtitle] = React.useState(article?.subtitle ?? "");
  const [slug, setSlug] = React.useState(article?.slug ?? "");
  const [slugTouched, setSlugTouched] = React.useState(Boolean(article));
  const [content, setContent] = React.useState(article?.content ?? "");
  const [summary, setSummary] = React.useState(article?.summary ?? "");
  const [seoTitle, setSeoTitle] = React.useState(article?.seoTitle ?? "");
  const [metaDescription, setMetaDescription] = React.useState(article?.metaDescription ?? "");
  const [tldr, setTldr] = React.useState<[string, string, string]>([
    article?.tldr[0] ?? "",
    article?.tldr[1] ?? "",
    article?.tldr[2] ?? "",
  ]);
  const [categoryId, setCategoryId] = React.useState<string>(article?.categoryId ?? "");
  const [coverImage, setCoverImage] = React.useState<string | null>(article?.coverImage ?? null);
  const [scheduledAt, setScheduledAt] = React.useState(toLocalInput(article?.scheduledAt ?? null));
  const [isTrending, setIsTrending] = React.useState(article?.isTrending ?? false);
  const [showInHero, setShowInHero] = React.useState(article?.showInHero ?? false);
  const [keywords, setKeywords] = React.useState(article?.targetKeywords.join(", ") ?? "");
  const [tags, setTags] = React.useState(article?.tags.join(", ") ?? "");
  const [sources, setSources] = React.useState<ArticleSourcePreview[]>(article?.sources ?? []);
  const [regenDialogOpen, setRegenDialogOpen] = React.useState(false);
  const [regenSection, setRegenSection] = React.useState("headline");
  const [regenParagraphIndex, setRegenParagraphIndex] = React.useState("0");
  const [pending, setPending] = React.useState<PendingAction>(null);
  const [savedAt, setSavedAt] = React.useState<string | null>(article?.updatedAt ?? null);
  const [currentId, setCurrentId] = React.useState<string | null>(article?.id ?? null);

  // Keep the slug in sync with the title until the editor overrides it.
  const effectiveSlug = slugTouched ? slug : slugify(title);

  async function handleSave(override: StoryStatus | null, pendingKey: PendingAction) {
    if (!title.trim() || title.trim().length < 3) {
      toast.error("Title must be at least 3 characters.");
      return;
    }
    if (!categoryId) {
      toast.error("Pick a category before saving.");
      return;
    }
    if (override === "SCHEDULED" && !scheduledAt) {
      toast.error("Set a schedule date/time first.");
      return;
    }

    const payload: ArticleFormInput = {
      id: currentId ?? undefined,
      title: title.trim(),
      subtitle: subtitle.trim(),
      slug: effectiveSlug || slugify(title),
      content,
      summary: summary.trim(),
      seoTitle: seoTitle.trim() || null,
      metaDescription: metaDescription.trim() || null,
      tldr: tldr.map((line) => line.trim()).filter(Boolean),
      categoryId,
      coverImage: coverImage || null,
      status: override ?? article?.status ?? "DRAFT",
      scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
      isTrending,
      showInHero,
      targetKeywords: keywords
        .split(",")
        .map((keyword) => keyword.trim())
        .filter(Boolean),
      tags: tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    };

    setPending(pendingKey);
    let result: ActionResult<{ id: string; slug: string; status: string }>;
    try {
      result = await saveArticle(payload);
    } catch (error) {
      console.error("[admin] save failed:", error);
      result = { ok: false, error: "Unexpected save error — check server logs." };
    }
    setPending(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setSavedAt(new Date().toISOString());
    toast.success(
      override === "PUBLISHED"
        ? "Article published."
        : override === "SCHEDULED"
          ? "Article scheduled."
          : "Article saved.",
    );

    if (currentId == null) {
      // First save — move to the canonical edit URL (replace keeps back sane).
      setCurrentId(result.data.id);
      setSlug(result.data.slug);
      setSlugTouched(true);
      router.replace(`/admin/articles/${result.data.id}/edit?saved=1`);
    } else {
      if (result.data.slug !== slug) setSlug(result.data.slug);
      router.refresh();
    }
  }

  const isAiDraft = Boolean(article?.sourceTrendId);

  function applyAIUpdate(update: AIEditorResponse) {
    if (typeof update.title === "string") setTitle(update.title);
    if (typeof update.subtitle === "string") setSubtitle(update.subtitle);
    if (typeof update.summary === "string") setSummary(update.summary);
    if (typeof update.content === "string") setContent(update.content);
    if (Array.isArray(update.tldr)) {
      setTldr([update.tldr[0] ?? "", update.tldr[1] ?? "", update.tldr[2] ?? ""]);
    }
    if (typeof update.seoTitle === "string" || update.seoTitle === null) setSeoTitle(update.seoTitle ?? "");
    if (typeof update.metaDescription === "string" || update.metaDescription === null) setMetaDescription(update.metaDescription ?? "");
    if (typeof update.slug === "string") {
      setSlug(update.slug);
      setSlugTouched(true);
    }
    if (Array.isArray(update.targetKeywords)) setKeywords(update.targetKeywords.join(", "));
    if (Array.isArray(update.tags)) setTags(update.tags.join(", "));
    if (Array.isArray(update.sources)) setSources(update.sources);
  }

  async function handleRegenerate(section: string, paragraphIndex?: number) {
    if (!currentId || !article?.sourceTrendId) {
      toast.error("This article is not linked to an AI trend.");
      return;
    }
    if (section === "article" && !window.confirm("Regenerate the entire article using the current research? The existing draft content will be replaced.")) return;

    setPending("ai");
    try {
      const response = await fetch(`/api/admin/articles/${encodeURIComponent(currentId)}/regenerate`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section, ...(paragraphIndex !== undefined ? { paragraphIndex } : {}) }),
      });
      const result = await response.json().catch(() => null) as { ok?: boolean; data?: AIEditorResponse; error?: { message?: string } } | null;
      if (!response.ok || result?.ok !== true || !result.data) {
        throw new Error(result?.error?.message ?? "Could not regenerate this draft section.");
      }
      applyAIUpdate(result.data);
      toast.success(section === "article" ? "A fact-checked draft replacement is ready. Review before saving." : "Section regenerated and fact-checked.");
      setRegenDialogOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not regenerate this draft section.");
    } finally {
      setPending(null);
    }
  }

  async function handleResearchMore() {
    if (!currentId || !article?.sourceTrendId) return;
    setPending("research");
    try {
      const response = await fetch("/api/admin/trends/research", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trendId: article.sourceTrendId, refresh: true, articleId: currentId }),
      });
      const result = await response.json().catch(() => null) as { ok?: boolean; data?: { articleContent?: string; articleSources?: ArticleSourcePreview[]; sources?: Array<{ title: string; url: string; publisher: string; publishedAt: string | null; sourceType: string; priority: number }> }; error?: { message?: string } } | null;
      if (!response.ok || result?.ok !== true || !result.data) {
        throw new Error(result?.error?.message ?? "Could not research more sources.");
      }
      if (result.data.articleContent) setContent(result.data.articleContent);
      if (result.data.articleSources) setSources(result.data.articleSources);
      else if (result.data.sources) {
        setSources((previous) => {
          const combined = new Map(previous.map((source) => [source.url, source]));
          for (const source of result.data!.sources ?? []) combined.set(source.url, { ...source, publisher: source.publisher ?? null, priority: source.priority ?? null });
          return [...combined.values()];
        });
      }
      toast.success("Research refreshed. New vetted citations were added to the draft.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not research more sources.");
    } finally {
      setPending(null);
    }
  }

  async function handleDiscard() {
    if (!currentId || !article?.sourceTrendId) return;
    if (!window.confirm("Discard and permanently delete this unpublished AI draft? Its trend and research notes will remain available.")) return;
    setPending("discard");
    try {
      const result = await discardAiArticleDraft(currentId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("AI draft discarded.");
      router.push("/admin/trends");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not discard this draft.");
    } finally {
      setPending(null);
    }
  }

  async function handleRevalidate() {
    setPending("revalidate");
    const result = await triggerRevalidation({ slug: currentId != null ? (slug || effectiveSlug) : "" });
    setPending(null);
    if (result.ok) {
      toast.success("Public cache revalidated (article + category + path).");
    } else {
      toast.error(result.error);
    }
  }

  const busy = pending !== null;

  return (
    <div className="flex flex-col gap-5">
      {/* Sticky action bar */}
      <header className="sticky top-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-b bg-background/90 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6">
        <Link href="/admin/articles" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Articles
        </Link>

        {article && <StoryStatusBadge status={article.status} />}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {savedAt && (
            <span className="hidden text-xs text-muted-foreground md:inline">
              Saved{" "}
              {new Date(savedAt).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleRevalidate()}
          >
            {pending === "revalidate" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Revalidate</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleSave(null, "save")}
          >
            {pending === "save" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            {isAiDraft ? "Save Draft" : "Save"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleSave("SCHEDULED", "schedule")}
          >
            {pending === "schedule" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <CalendarClock className="size-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Schedule</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void handleSave("PUBLISHED", "publish")}
          >
            {pending === "publish" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-4" aria-hidden="true" />
            )}
            {article?.status === "PUBLISHED" ? "Update" : "Publish"}
          </Button>
        </div>
      </header>

      {isAiDraft && (
        <section className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/[0.035] p-4 sm:flex-row sm:items-center" aria-label="AI article controls">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" />AI generated article <Badge variant="secondary" className="bg-muted text-muted-foreground">DRAFT</Badge></h2>
            <p className="mt-1 text-xs text-muted-foreground">Research-backed draft only. Review every factual claim, citation and generated field before publishing.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void handleRegenerate("article")}>
              {pending === "ai" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Regenerate
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setRegenDialogOpen(true)}><Sparkles className="size-4" />Regenerate Section</Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void handleResearchMore()}>
              {pending === "research" ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}Research More
            </Button>
            <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => void handleDiscard()}>
              {pending === "discard" ? <Loader2 className="size-4 animate-spin" /> : <XCircle className="size-4" />}Discard
            </Button>
          </div>
        </section>
      )}

      <Dialog open={regenDialogOpen} onOpenChange={setRegenDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Regenerate one article section</DialogTitle>
            <DialogDescription>Only the selected section will change. The replacement is checked against the saved research; the article remains a draft.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <Label htmlFor="regen-section">Section</Label>
            <Select value={regenSection} onValueChange={setRegenSection}>
              <SelectTrigger id="regen-section"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="headline">Headline</SelectItem>
                <SelectItem value="summary">Summary / deck</SelectItem>
                <SelectItem value="tldr">TL;DR bullets</SelectItem>
                <SelectItem value="introduction">Introduction</SelectItem>
                <SelectItem value="paragraph">Specific paragraph</SelectItem>
                <SelectItem value="seo">SEO metadata</SelectItem>
              </SelectContent>
            </Select>
            {regenSection === "paragraph" && <div className="space-y-1.5"><Label htmlFor="regen-paragraph-index">Paragraph number (starting at 1)</Label><Input id="regen-paragraph-index" type="number" min="1" max="101" value={regenParagraphIndex} onChange={(event) => setRegenParagraphIndex(event.target.value)} /><p className="text-xs text-muted-foreground">Counts article paragraphs from the first paragraph. The Sources list is not included.</p></div>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setRegenDialogOpen(false)}>Cancel</Button>
            <Button type="button" disabled={busy} onClick={() => void handleRegenerate(regenSection, regenSection === "paragraph" ? Math.max(0, Number(regenParagraphIndex) - 1) : undefined)}>{pending === "ai" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}Regenerate section</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* ── Main column ─────────────────────────────────────────────── */}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-3">
            <Label htmlFor="title" className="sr-only">
              Headline
            </Label>
            <Input
              id="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Article headline…"
              maxLength={300}
              className="h-auto border-none bg-transparent px-0 py-1 font-serif text-2xl font-bold shadow-none focus-visible:border-none focus-visible:ring-0 md:text-3xl"
            />
            <Label htmlFor="subtitle" className="sr-only">Subtitle / deck</Label>
            <Input
              id="subtitle"
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
              placeholder="Subtitle / deck…"
              maxLength={300}
              className="h-auto border-none bg-transparent px-0 py-1 text-lg text-muted-foreground shadow-none focus-visible:border-none focus-visible:ring-0"
            />
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Link2 className="size-3" aria-hidden="true" />
              headlinespikes.com/news/
              <span className="font-mono text-foreground">{effectiveSlug || "…"}</span>
            </p>
          </div>

          <React.Suspense
            fallback={
              <div className="flex min-h-[55vh] items-center justify-center rounded-xl border bg-card">
                <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
              </div>
            }
          >
            <TiptapEditor content={content} onChange={setContent} />
          </React.Suspense>
        </div>

        {/* ── Sidebar ─────────────────────────────────────────────────── */}
        <aside className="flex flex-col gap-4">
          <section className="rounded-xl border bg-card p-4 shadow-sm">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Publishing
            </h2>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="slug">Slug</Label>
                {slugTouched && (
                  <button
                    type="button"
                    className="text-xs text-primary hover:underline"
                    onClick={() => {
                      setSlugTouched(false);
                      setSlug(slugify(title));
                    }}
                  >
                    reset
                  </button>
                )}
              </div>
              <Input
                id="slug"
                value={effectiveSlug}
                onChange={(event) => {
                  setSlugTouched(true);
                  setSlug(slugify(event.target.value));
                }}
                placeholder="auto-from-headline"
                className="font-mono text-xs"
              />

              <Label htmlFor="category">Category</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger id="category">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={String(category.id)}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Label htmlFor="scheduledAt">Schedule for</Label>
              <Input
                id="scheduledAt"
                type="datetime-local"
                value={scheduledAt}
                onChange={(event) => setScheduledAt(event.target.value)}
                className="text-xs"
              />
              <p className="-mt-1 text-[11px] text-muted-foreground">
                The Schedule button saves with SCHEDULED status — the story
                stays off the site until you publish it.
              </p>

              <Separator />

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm">
                  <Globe className="size-4 text-muted-foreground" aria-hidden="true" />
                  Force trending
                </div>
                <Switch
                  checked={isTrending}
                  onCheckedChange={setIsTrending}
                  aria-label="Force article into trending"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <span className="flex items-center gap-1.5 text-sm">
                    <Sparkles className="size-4 text-muted-foreground" aria-hidden="true" />
                    Show in hero carousel
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Homepage hero — reorder it under Admin → Hero Stories.
                  </span>
                </div>
                <Switch
                  checked={showInHero}
                  onCheckedChange={setShowInHero}
                  aria-label="Show this story in the homepage hero carousel"
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl border bg-card p-4 shadow-sm">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Featured image
            </h2>
            <ImageUpload value={coverImage} onChange={setCoverImage} />
          </section>

          <section className="rounded-xl border bg-card p-4 shadow-sm">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              SEO &amp; meta
            </h2>
            <div className="flex flex-col gap-3">
              <Label htmlFor="keywords">Target keywords (comma separated)</Label>
              <Input
                id="keywords"
                value={keywords}
                onChange={(event) => setKeywords(event.target.value)}
                placeholder="india cricket, t20 world cup"
                className="text-xs"
              />
              <Label htmlFor="tags">Article tags (comma separated)</Label>
              <Input
                id="tags"
                value={tags}
                onChange={(event) => setTags(event.target.value)}
                placeholder="breaking, policy, parliament"
                className="text-xs"
              />

              <Label htmlFor="seo-title">SEO title</Label>
              <Input
                id="seo-title"
                value={seoTitle}
                onChange={(event) => setSeoTitle(event.target.value)}
                maxLength={70}
                placeholder="Search title · ideally 50–60 characters"
                className="text-xs"
              />
              <span className="-mt-2 text-right text-[11px] text-muted-foreground">{seoTitle.length}/70</span>
              <Label htmlFor="meta-description">Meta description</Label>
              <Textarea
                id="meta-description"
                value={metaDescription}
                onChange={(event) => setMetaDescription(event.target.value)}
                maxLength={180}
                rows={3}
                placeholder="Accurate search description · roughly 140–160 characters"
                className="text-xs"
              />
              <span className="-mt-2 text-right text-[11px] text-muted-foreground">{metaDescription.length}/180</span>

              <div className="flex items-center justify-between">
                <Label htmlFor="summary">Summary</Label>
                <span
                  className={summary.length > 500 ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
                >
                  {summary.length}/500
                </span>
              </div>
              <Textarea
                id="summary"
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="1–2 sentence deck for cards and social previews…"
                className="text-xs"
              />

              <Separator />
              <Label>TL;DR bullets (max 3)</Label>
              {tldr.map((line, index) => (
                <div key={index} className="flex items-center gap-1.5">
                  <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <Input
                    value={line}
                    maxLength={180}
                    onChange={(event) =>
                      setTldr((previous) => {
                        const next = [...previous] as [string, string, string];
                        next[index] = event.target.value;
                        return next;
                      })
                    }
                    placeholder={`TL;DR point ${index + 1}`}
                    className="h-8 text-xs"
                  />
                </div>
              ))}
            </div>
          </section>

          {sources.length > 0 && (
            <section className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Sources · {sources.length}</h2>
                {isAiDraft && <span className="text-[10px] text-muted-foreground">Verified source URLs</span>}
              </div>
              <ul className="flex flex-col divide-y">
                {sources.map((source) => (
                  <li key={source.url} className="py-2.5 first:pt-0 last:pb-0">
                    <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="text-xs font-medium text-primary hover:underline">
                      {source.title}<ExternalLink className="ml-1 inline size-3" aria-hidden="true" />
                    </a>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {source.publisher ?? source.sourceType}{source.publishedAt ? ` · ${new Date(source.publishedAt).toLocaleDateString()}` : ""}
                      {source.priority ? ` · priority ${source.priority}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
