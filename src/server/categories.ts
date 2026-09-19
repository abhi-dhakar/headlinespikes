import "server-only";

import { unstable_cache } from "next/cache";

import { CACHE_TAGS, REVALIDATE_INTERVALS } from "@/lib/cache-tags";
import { prisma } from "@/lib/prisma";
import type { CategoryDTO } from "@/types";

import { serializeCategory } from "./serializers";

/** All categories (nav, sitemap, archives). Cached for 1h, tag-invalidated. */
async function getCategoriesUncached(): Promise<CategoryDTO[]> {
  try {
    const categories = await prisma.category.findMany({
      orderBy: { name: "asc" },
    });
    return categories.map(serializeCategory);
  } catch (error) {
    console.error("[categories] getCategories failed:", error);
    return [];
  }
}

export const getCategories = () =>
  unstable_cache(getCategoriesUncached, ["categories"], {
    tags: [CACHE_TAGS.categories],
    revalidate: REVALIDATE_INTERVALS.categories,
  })();

/** Single category by slug (archive page header + metadata). */
async function getCategoryBySlugUncached(
  slug: string,
): Promise<CategoryDTO | null> {
  try {
    const category = await prisma.category.findUnique({ where: { slug } });
    return category ? serializeCategory(category) : null;
  } catch (error) {
    console.error(
      `[categories] getCategoryBySlug failed for "${slug}":`,
      error,
    );
    return null;
  }
}

export const getCategoryBySlug = (slug: string) =>
  unstable_cache(getCategoryBySlugUncached, ["category-by-slug", slug], {
    tags: [CACHE_TAGS.categories, CACHE_TAGS.category(slug)],
    revalidate: REVALIDATE_INTERVALS.categories,
  })(slug);
