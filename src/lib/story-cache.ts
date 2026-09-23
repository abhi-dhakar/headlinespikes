import { revalidatePath, revalidateTag } from "next/cache";

import { CACHE_TAGS } from "@/lib/cache-tags";

/**
 * Central cache-purge helper shared by server actions and the publish flow.
 *
 * Same tag vocabulary the `/api/revalidate` webhook uses — admin mutations
 * purge in-process (no HTTP hop), external systems use the webhook.
 * Wrapped in try/catch so callers never crash when invoked outside a
 * request scope (scripts, tests).
 */
export function purgeStoryCache(options: {
  slug?: string;
  categorySlug?: string;
} = {}): void {
  try {
    revalidateTag(CACHE_TAGS.posts);
    revalidateTag(CACHE_TAGS.trending);
    // The hero carousel is drawn from the posts table with its own tag.
    revalidateTag(CACHE_TAGS.hero);
    if (options.slug) revalidateTag(CACHE_TAGS.post(options.slug));
    if (options.categorySlug) revalidateTag(CACHE_TAGS.category(options.categorySlug));
  } catch (error) {
    console.warn("[cache] revalidateTag failed (outside request scope?):", error);
  }
}

/**
 * Purge only the homepage hero carousel (admin toggle / reorder / clear).
 * Cheaper than `purgeStoryCache()` — leaves article and category caches warm.
 */
export function purgeHeroCache(): void {
  try {
    revalidateTag(CACHE_TAGS.hero);
    try {
      revalidatePath("/");
    } catch {
      /* outside request scope — tag purge is enough */
    }
  } catch (error) {
    console.warn("[cache] hero revalidateTag failed (outside request scope?):", error);
  }
}

export function purgeCategoryCache(categorySlug?: string): void {
  try {
    revalidateTag(CACHE_TAGS.categories);
    if (categorySlug) revalidateTag(CACHE_TAGS.category(categorySlug));
  } catch (error) {
    console.warn("[cache] revalidateTag failed (outside request scope?):", error);
  }
}
