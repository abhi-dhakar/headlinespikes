"use server";

import { createHash } from "node:crypto";

import { revalidatePath } from "next/cache";

import { signOut } from "@/auth";
import { requireAdmin, requireStaff } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import { sanitizeArticleHtml } from "@/lib/sanitize";
import { purgeCategoryCache, purgeHeroCache, purgeStoryCache } from "@/lib/story-cache";
import { slugify } from "@/lib/utils";
import {
  articleFormSchema,
  bulkIdsSchema,
  bulkStatusSchema,
  categoryFormSchema,
  heroReorderSchema,
  heroToggleSchema,
  storyIdSchema,
  type ActionResult,
  type ArticleFormInput,
} from "@/lib/admin-validations";

/**
 * Server Actions for every admin mutation (create / update / delete /
 * status toggle / revalidation / upload signing).
 *
 * Each action: RBAC guard → Zod validation → DB write → cache purge →
 * typed ActionResult. The UI layer adds optimistic updates + toasts.
 */

function fail(error: string): ActionResult<never> {
  return { ok: false, error };
}

/** Sign out of the admin panel (profile menu). */
export async function adminSignOut(): Promise<void> {
  await signOut({ redirectTo: "/admin/login" });
}

function prismaMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  ) {
    return "A record with that unique value already exists.";
  }
  return error instanceof Error ? error.message : "Unexpected database error.";
}

/** Unique slug — appends -2, -3, … then a time suffix in pathological cases. */
async function resolveUniqueSlug(
  desired: string,
  excludeId?: string,
): Promise<string> {
  const base = desired || "article";
  for (let i = 0; i < 6; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const clash = await prisma.post.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!clash || clash.id === excludeId) return candidate;
  }
  return `${base.slice(0, 300)}-${Date.now().toString(36)}`;
}

/** Next free carousel slot — curated stories are ordered 0..n-1. */
async function nextHeroOrder(): Promise<number> {
  const { _max } = await prisma.post.aggregate({
    where: { showInHero: true },
    _max: { heroOrder: true },
  });
  return (_max.heroOrder ?? -1) + 1;
}

/** Author row backing admin-written stories (linked to the signed-in user). */
async function resolveAuthorId(userEmail: string | null, userName: string | null) {
  const email = userEmail?.toLowerCase() ?? "author@headlinespikes.com";
  const author = await prisma.author.upsert({
    where: { email },
    update: {},
    create: {
      email,
      name: userName ?? email.split("@")[0]!,
      bio: "HeadlineSpikes newsroom.",
      avatar: null,
    },
    select: { id: true },
  });
  return author.id;
}

// ── Create / update article ─────────────────────────────────────────────────

export async function saveArticle(
  input: ArticleFormInput,
): Promise<ActionResult<{ id: string; slug: string; status: string }>> {
  const user = await requireStaff();
  const parsed = articleFormSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      parsed.error.issues.map((i) => `${i.path.join(".") || "form"}: ${i.message}`).join(" · "),
    );
  }
  const data = parsed.data;

  try {
    const content = sanitizeArticleHtml(data.content ?? "");
    const scheduledAt =
      data.status === "SCHEDULED" && data.scheduledAt
        ? new Date(data.scheduledAt)
        : null;
    const desiredSlug =
      data.slug && data.slug.trim() ? data.slug.trim() : slugify(data.title);

    if (data.id) {
      // ── Update ──
      const existing = await prisma.post.findUnique({
        where: { id: data.id },
        select: {
          id: true,
          slug: true,
          status: true,
          showInHero: true,
          categoryId: true,
          category: { select: { slug: true } },
        },
      });
      if (!existing) return fail("Article not found.");

      const slug = await resolveUniqueSlug(desiredSlug, existing.id);
      const nowPublished =
        data.status === "PUBLISHED" && existing.status !== "PUBLISHED";

      // Hero carousel position only changes when the toggle actually flips.
      let heroOrder: number | null | undefined;
      if (data.showInHero && !existing.showInHero) {
        heroOrder = await nextHeroOrder();
      } else if (!data.showInHero && existing.showInHero) {
        heroOrder = null;
      }

      const updated = await prisma.post.update({
        where: { id: existing.id },
        data: {
          title: data.title,
          slug,
          content,
          subtitle: data.subtitle,
          summary: data.summary,
          seoTitle: data.seoTitle?.trim() || null,
          metaDescription: data.metaDescription?.trim() || null,
          tldr: data.tldr.filter(Boolean),
          categoryId: data.categoryId,
          coverImage: data.coverImage?.trim() || null,
          status: data.status,
          scheduledAt,
          isTrending: data.isTrending,
          showInHero: data.showInHero,
          ...(heroOrder !== undefined ? { heroOrder } : {}),
          matchedKeywords: data.targetKeywords.filter(Boolean),
          tags: data.tags.filter(Boolean),
          ...(nowPublished ? { publishedAt: new Date() } : {}),
        },
        select: { id: true, slug: true, status: true },
      });

      purgeStoryCache({ slug: updated.slug });
      if (slug !== existing.slug) purgeStoryCache({ slug: existing.slug });
      purgeCategoryCache(existing.category.slug);
      if (heroOrder !== undefined) purgeHeroCache();
      return { ok: true, data: updated };
    }

    // ── Create ──
    const authorId = await resolveAuthorId(user.email, user.name);
    const slug = await resolveUniqueSlug(desiredSlug);
    const nowPublished = data.status === "PUBLISHED";
    const heroOrder = data.showInHero ? await nextHeroOrder() : null;

    const created = await prisma.post.create({
      data: {
        title: data.title,
        slug,
        content,
        subtitle: data.subtitle,
        summary: data.summary,
        seoTitle: data.seoTitle?.trim() || null,
        metaDescription: data.metaDescription?.trim() || null,
        tldr: data.tldr.filter(Boolean),
        categoryId: data.categoryId,
        authorId,
        coverImage: data.coverImage?.trim() || null,
        status: data.status,
        scheduledAt,
        isTrending: data.isTrending,
        showInHero: data.showInHero,
        heroOrder,
        matchedKeywords: data.targetKeywords.filter(Boolean),
        tags: data.tags.filter(Boolean),
        viewCount: 0,
        ...(nowPublished ? { publishedAt: new Date() } : {}),
      },
      select: { id: true, slug: true, status: true },
    });

    purgeStoryCache({ slug: created.slug });
    purgeCategoryCache();
    if (data.showInHero) purgeHeroCache();
    return { ok: true, data: created };
  } catch (error) {
    console.error("[admin] saveArticle failed:", error);
    return fail(prismaMessage(error));
  }
}

/** Discard only an unpublished, AI-linked draft from the newsroom workflow. */
export async function discardAiArticleDraft(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  await requireStaff();
  const parsed = storyIdSchema.safeParse({ id });
  if (!parsed.success) return fail("Invalid article id.");
  try {
    const article = await prisma.post.findUnique({
      where: { id: parsed.data.id },
      select: {
        id: true,
        slug: true,
        status: true,
        trendId: true,
        category: { select: { slug: true } },
      },
    });
    if (!article) return fail("Article not found.");
    if (article.status !== "DRAFT" || !article.trendId) {
      return fail("Only an unpublished AI-generated draft can be discarded here.");
    }
    const trend = await prisma.trend.findUnique({
      where: { id: article.trendId },
      select: { id: true, researchedAt: true, lastAnalyzedAt: true },
    });
    await prisma.post.delete({ where: { id: article.id } });
    if (trend) {
      await prisma.trend.update({
        where: { id: trend.id },
        data: {
          status: trend.researchedAt ? "RESEARCHED" : trend.lastAnalyzedAt ? "ANALYZED" : "NEW",
          generationStartedAt: null,
        },
      });
    }
    purgeStoryCache({ slug: article.slug });
    purgeCategoryCache(article.category.slug);
    purgeHeroCache();
    return { ok: true, data: { id: article.id } };
  } catch (error) {
    console.error("[admin] discardAiArticleDraft failed:", error);
    return fail(prismaMessage(error));
  }
}

// ── Status transitions ──────────────────────────────────────────────────────

export async function setStoryStatus(
  input: { id: string; status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "REJECTED"; scheduledAt?: string | null },
): Promise<ActionResult<{ slug: string; status: string }>> {
  await requireStaff();
  try {
    const existing = await prisma.post.findUnique({
      where: { id: input.id },
      select: { id: true, slug: true, status: true },
    });
    if (!existing) return fail("Article not found.");

    const scheduledAt =
      input.status === "SCHEDULED" && input.scheduledAt
        ? new Date(input.scheduledAt)
        : null;
    if (input.status === "SCHEDULED" && (!scheduledAt || Number.isNaN(scheduledAt.getTime()))) {
      return fail("Scheduling requires a valid date/time.");
    }

    await prisma.post.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        scheduledAt,
        ...(input.status === "PUBLISHED" && existing.status !== "PUBLISHED"
          ? { publishedAt: new Date() }
          : {}),
      },
    });

    purgeStoryCache({ slug: existing.slug });
    purgeHeroCache(); // publishing / unpublishing changes the hero line-up
    return { ok: true, data: { slug: existing.slug, status: input.status } };
  } catch (error) {
    console.error("[admin] setStoryStatus failed:", error);
    return fail(prismaMessage(error));
  }
}

// ── Bulk operations (articles table) ────────────────────────────────────────

export async function bulkSetStatus(
  input: { ids: string[]; status: "DRAFT" | "SCHEDULED" | "PUBLISHED" },
): Promise<ActionResult<{ count: number }>> {
  await requireStaff();
  const parsed = bulkStatusSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid bulk status request.");

  try {
    const result = await prisma.post.updateMany({
      where: { id: { in: parsed.data.ids } },
      data: {
        status: parsed.data.status,
        scheduledAt: null,
        ...(parsed.data.status === "PUBLISHED" ? { publishedAt: new Date() } : {}),
      },
    });
    purgeStoryCache();
    purgeCategoryCache();
    purgeHeroCache();
    return { ok: true, data: { count: result.count } };
  } catch (error) {
    console.error("[admin] bulkSetStatus failed:", error);
    return fail(prismaMessage(error));
  }
}

export async function bulkDelete(
  input: { ids: string[] },
): Promise<ActionResult<{ count: number }>> {
  await requireStaff();
  const parsed = bulkIdsSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid bulk delete request.");

  try {
    // ViewEvents cascade; nothing else references posts.
    const result = await prisma.post.deleteMany({
      where: { id: { in: parsed.data.ids } },
    });
    purgeStoryCache();
    purgeCategoryCache();
    purgeHeroCache();
    return { ok: true, data: { count: result.count } };
  } catch (error) {
    console.error("[admin] bulkDelete failed:", error);
    return fail(prismaMessage(error));
  }
}

// ── Homepage hero carousel curation ─────────────────────────────────────────

/**
 * Add / remove one story from the homepage hero carousel.
 *
 * Enabling appends the story as the last slide (`heroOrder = max + 1`);
 * disabling clears its position. Only curated stories render in the hero —
 * when the selection is empty the homepage falls back to top trending.
 */
export async function setHeroStory(
  input: { id: string; showInHero: boolean },
): Promise<ActionResult<{ id: string; showInHero: boolean; title: string }>> {
  await requireStaff();
  const parsed = heroToggleSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid hero selection.");

  try {
    const post = await prisma.post.findUnique({
      where: { id: parsed.data.id },
      select: { id: true, title: true, showInHero: true },
    });
    if (!post) return fail("Article not found.");

    const heroOrder = parsed.data.showInHero ? await nextHeroOrder() : null;

    await prisma.post.update({
      where: { id: post.id },
      data: { showInHero: parsed.data.showInHero, heroOrder },
    });

    purgeHeroCache();
    return {
      ok: true,
      data: { id: post.id, showInHero: parsed.data.showInHero, title: post.title },
    };
  } catch (error) {
    console.error("[admin] setHeroStory failed:", error);
    return fail(prismaMessage(error));
  }
}

/** Swap a hero slide with its neighbour (`up` = earlier, `down` = later). */
export async function reorderHeroStory(
  input: { id: string; direction: "up" | "down" },
): Promise<ActionResult<{ id: string }>> {
  await requireStaff();
  const parsed = heroReorderSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid hero reorder request.");

  try {
    const slides = await prisma.post.findMany({
      where: { showInHero: true },
      orderBy: [{ heroOrder: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }],
      select: { id: true },
      take: 12,
    });

    const index = slides.findIndex((slide) => slide.id === parsed.data.id);
    if (index === -1) return fail("That story is not in the hero carousel.");

    const target = parsed.data.direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= slides.length) {
      return { ok: true, data: { id: parsed.data.id } }; // already at the edge
    }

    const order = slides.map((slide) => slide.id);
    [order[index], order[target]] = [order[target]!, order[index]!];

    // Persist compact positions 0..n-1 so future inserts/reorders stay stable.
    await prisma.$transaction(
      order.map((id, position) =>
        prisma.post.update({ where: { id }, data: { heroOrder: position } }),
      ),
    );

    purgeHeroCache();
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    console.error("[admin] reorderHeroStory failed:", error);
    return fail(prismaMessage(error));
  }
}

/** Empty the curation set — the hero then falls back to top trending. */
export async function clearHeroStories(): Promise<ActionResult<{ count: number }>> {
  await requireStaff();
  try {
    const result = await prisma.post.updateMany({
      where: { showInHero: true },
      data: { showInHero: false, heroOrder: null },
    });
    purgeHeroCache();
    return { ok: true, data: { count: result.count } };
  } catch (error) {
    console.error("[admin] clearHeroStories failed:", error);
    return fail(prismaMessage(error));
  }
}

// ── Categories ──────────────────────────────────────────────────────────────

export async function createCategory(
  input: { name: string; slug?: string },
): Promise<ActionResult<{ id: string; name: string; slug: string }>> {
  await requireStaff();
  const parsed = categoryFormSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid category.");
  }

  try {
    const slug =
      parsed.data.slug && parsed.data.slug.trim()
        ? parsed.data.slug.trim()
        : slugify(parsed.data.name);
    const category = await prisma.category.create({
      data: { name: parsed.data.name, slug },
      select: { id: true, name: true, slug: true },
    });
    purgeCategoryCache();
    return { ok: true, data: category };
  } catch (error) {
    console.error("[admin] createCategory failed:", error);
    return fail(prismaMessage(error));
  }
}

export async function deleteCategory(
  input: { id: string },
): Promise<ActionResult<{ id: string }>> {
  await requireAdmin(); // destructive platform-level op
  const parsed = storyIdSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid category id.");

  try {
    await prisma.category.delete({ where: { id: parsed.data.id } });
    purgeCategoryCache();
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      (error as { code?: unknown }).code === "P2003"
    ) {
      return fail("Category still has articles — move or delete them first.");
    }
    return fail(prismaMessage(error));
  }
}

// ── Revalidation ("Trigger Revalidation" button) ────────────────────────────

export async function triggerRevalidation(
  input: { slug?: string } = {},
): Promise<ActionResult<{ purgedAt: string }>> {
  await requireStaff();
  try {
    purgeStoryCache({ slug: input.slug });
    purgeCategoryCache();
    purgeHeroCache();
    // Belt & braces: also purge the fully-rendered route caches.
    try {
      revalidatePath("/");
      revalidatePath("/trending");
      if (input.slug) revalidatePath(`/news/${input.slug}`);
    } catch {
      /* paths outside request scope — tags already purged */
    }
    return { ok: true, data: { purgedAt: new Date().toISOString() } };
  } catch (error) {
    console.error("[admin] triggerRevalidation failed:", error);
    return fail(error instanceof Error ? error.message : "Revalidation failed.");
  }
}

// ── Cloudinary signed upload ────────────────────────────────────────────────

/** Destination folder for admin featured-image uploads (slash = subfolder). */
const CLOUDINARY_UPLOAD_FOLDER = "headlinespikes/covers";

export async function createUploadSignature(): Promise<
  ActionResult<{
    cloudName: string;
    apiKey: string;
    /**
     * Exactly the parameters covered by `signature` — the client must send
     * these back to Cloudinary verbatim. Any parameter sent that is not signed
     * (or signed but not sent) makes Cloudinary reject the upload with
     * "Invalid signature".
     */
    signedParams: Record<string, string>;
    signature: string;
  } | null>
> {
  await requireStaff();

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloudName || !apiKey || !apiSecret) {
    // Not configured → UI falls back to plain URL input.
    return { ok: true, data: null };
  }

  // Cloudinary signature: every upload parameter except `file`, `api_key`,
  // `signature`, `cloud_name` and `resource_type` MUST be included — sorted
  // by key, serialized `key=value&key=value`, API secret appended with no
  // separator, then SHA-1. Signing `timestamp` alone while also sending
  // `folder` (as this used to do) is rejected as "Invalid signature".
  const signedParams: Record<string, string> = {
    folder: CLOUDINARY_UPLOAD_FOLDER,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const stringToSign = Object.keys(signedParams)
    .sort()
    .map((key) => `${key}=${signedParams[key]}`)
    .join("&");
  const signature = createHash("sha1")
    .update(`${stringToSign}${apiSecret}`)
    .digest("hex");

  return { ok: true, data: { cloudName, apiKey, signedParams, signature } };
}
