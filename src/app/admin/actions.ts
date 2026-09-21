"use server";

import { createHash } from "node:crypto";

import { revalidatePath } from "next/cache";

import { signOut } from "@/auth";
import { requireAdmin, requireStaff } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import { sanitizeArticleHtml } from "@/lib/sanitize";
import { purgeCategoryCache, purgeStoryCache } from "@/lib/story-cache";
import { slugify } from "@/lib/utils";
import {
  articleFormSchema,
  bulkIdsSchema,
  bulkStatusSchema,
  categoryFormSchema,
  storyIdSchema,
  type ActionResult,
  type ArticleFormInput,
} from "@/lib/admin-validations";
import { generateArticleFromSource } from "@/lib/ai-writer";

/**
 * Server Actions for every admin mutation (create / update / delete /
 * status toggle / AI generation / revalidation / upload signing).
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

/** Author row backing admin-written stories (linked to the signed-in user). */
async function resolveAuthorId(userEmail: string | null, userName: string | null) {
  const email = userEmail?.toLowerCase() ?? "wire@headlinespikes.com";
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
        select: { id: true, slug: true, status: true, categoryId: true, category: { select: { slug: true } } },
      });
      if (!existing) return fail("Article not found.");

      const slug = await resolveUniqueSlug(desiredSlug, existing.id);
      const nowPublished =
        data.status === "PUBLISHED" && existing.status !== "PUBLISHED";

      const updated = await prisma.post.update({
        where: { id: existing.id },
        data: {
          title: data.title,
          slug,
          content,
          summary: data.summary,
          tldr: data.tldr.filter(Boolean),
          categoryId: data.categoryId,
          coverImage: data.coverImage?.trim() || null,
          status: data.status,
          scheduledAt,
          isTrending: data.isTrending,
          matchedKeywords: data.targetKeywords.filter(Boolean),
          ...(nowPublished ? { publishedAt: new Date() } : {}),
        },
        select: { id: true, slug: true, status: true },
      });

      purgeStoryCache({ slug: updated.slug });
      if (slug !== existing.slug) purgeStoryCache({ slug: existing.slug });
      purgeCategoryCache(existing.category.slug);
      return { ok: true, data: updated };
    }

    // ── Create ──
    const authorId = await resolveAuthorId(user.email, user.name);
    const slug = await resolveUniqueSlug(desiredSlug);
    const nowPublished = data.status === "PUBLISHED";

    const created = await prisma.post.create({
      data: {
        title: data.title,
        slug,
        content,
        summary: data.summary,
        tldr: data.tldr.filter(Boolean),
        categoryId: data.categoryId,
        authorId,
        coverImage: data.coverImage?.trim() || null,
        status: data.status,
        scheduledAt,
        isTrending: data.isTrending,
        matchedKeywords: data.targetKeywords.filter(Boolean),
        viewCount: 0,
        ...(nowPublished ? { publishedAt: new Date() } : {}),
      },
      select: { id: true, slug: true, status: true },
    });

    purgeStoryCache({ slug: created.slug });
    purgeCategoryCache();
    return { ok: true, data: created };
  } catch (error) {
    console.error("[admin] saveArticle failed:", error);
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
    return { ok: true, data: { slug: existing.slug, status: input.status } };
  } catch (error) {
    console.error("[admin] setStoryStatus failed:", error);
    return fail(prismaMessage(error));
  }
}

export async function rejectDraft(
  input: { id: string },
): Promise<ActionResult<{ id: string }>> {
  await requireStaff();
  const parsed = storyIdSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid article id.");

  try {
    const updated = await prisma.post.update({
      where: { id: parsed.data.id },
      data: { status: "REJECTED" },
      select: { id: true, slug: true },
    });
    purgeStoryCache({ slug: updated.slug });
    return { ok: true, data: { id: updated.id } };
  } catch (error) {
    console.error("[admin] rejectDraft failed:", error);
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
    return { ok: true, data: { count: result.count } };
  } catch (error) {
    console.error("[admin] bulkDelete failed:", error);
    return fail(prismaMessage(error));
  }
}

// ── Draft queue: AI generation ──────────────────────────────────────────────

export async function autoGenerateArticle(
  input: { id: string },
): Promise<ActionResult<{ generator: string }>> {
  await requireStaff();
  const parsed = storyIdSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid article id.");

  try {
    const post = await prisma.post.findUnique({
      where: { id: parsed.data.id },
      select: {
        id: true,
        title: true,
        summary: true,
        content: true,
        slug: true,
        status: true,
        matchedKeywords: true,
        sourceName: true,
        sourceUrl: true,
      },
    });
    if (!post) return fail("Draft not found.");
    if (post.status === "PUBLISHED") return fail("Story is already published.");

    const generated = await generateArticleFromSource({
      title: post.title,
      snippet: post.summary || post.content.slice(0, 600),
      keywords: post.matchedKeywords,
      sourceName: post.sourceName,
      sourceUrl: post.sourceUrl,
    });

    await prisma.post.update({
      where: { id: post.id },
      data: {
        title: generated.title,
        summary: generated.summary,
        tldr: generated.tldr,
        content: sanitizeArticleHtml(generated.contentHtml),
      },
    });

    purgeStoryCache({ slug: post.slug });
    return { ok: true, data: { generator: generated.generator } };
  } catch (error) {
    console.error("[admin] autoGenerateArticle failed:", error);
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
