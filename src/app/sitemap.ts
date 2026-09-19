import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/site";
import { getCategories } from "@/server/categories";
import { getAllPublishedSlugs } from "@/server/posts";

/**
 * XML sitemap — served at /sitemap.xml.
 *
 * Statically generated and revalidated whenever the `posts` or `categories`
 * cache tags are purged by /api/revalidate (plus a 1 h floor), so newly
 * published articles appear in the sitemap without a deploy.
 */
export const revalidate = 3600;
export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [postEntries, categories] = await Promise.all([
    getAllPublishedSlugs(),
    getCategories(),
  ]);

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: absoluteUrl("/"),
      lastModified: new Date(),
      changeFrequency: "hourly",
      priority: 1.0,
    },
    {
      url: absoluteUrl("/trending"),
      lastModified: new Date(),
      changeFrequency: "hourly",
      priority: 0.9,
    },
  ];

  const categoryEntries: MetadataRoute.Sitemap = categories.map((category) => ({
    url: absoluteUrl(`/category/${category.slug}`),
    lastModified: new Date(),
    changeFrequency: "daily",
    priority: 0.7,
  }));

  const postEntriesMapped: MetadataRoute.Sitemap = postEntries.map((post) => ({
    url: absoluteUrl(`/news/${post.slug}`),
    lastModified: post.updatedAt,
    changeFrequency: "daily",
    priority: 0.8,
  }));

  return [...staticEntries, ...categoryEntries, ...postEntriesMapped];
}
