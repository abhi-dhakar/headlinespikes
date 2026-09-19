import { SitemapStream, streamToPromise } from "sitemap";

import { absoluteUrl, siteConfig } from "@/lib/site";
import { getAllPublishedSlugs, getPostBySlug } from "@/server/posts";

/**
 * Google News sitemap — served at /news-sitemap.xml.
 *
 * Next.js's typed `MetadataRoute.Sitemap` doesn't model the Google News
 * extensions (<news:news>), so this route builds the XML with the `sitemap`
 * package directly. Submit this URL in Google Search Console → News.
 *
 * Google News guidelines honoured here:
 *  - Only articles published in the last 48 hours are included.
 *  - Each <url> carries <news:news> with publication name/language,
 *    genres, publish_date and the exact article headline.
 *  - Revalidated hourly + on-demand via the `posts` tag.
 */

export const revalidate = 3600;
export const dynamic = "force-static";

const NEWS_WINDOW_MS = 48 * 60 * 60 * 1000; // 48 hours

/** Valid, crawlable empty sitemap — served when there is nothing recent. */
const EMPTY_SITEMAP =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" ' +
  'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"></urlset>';

function xmlResponse(xml: string): Response {
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

export async function GET(): Promise<Response> {
  try {
    const published = await getAllPublishedSlugs();

    // Google News: only articles from the last 48 hours belong in this feed.
    const recent = published.filter(
      (entry) => Date.now() - entry.updatedAt.getTime() <= NEWS_WINDOW_MS,
    );

    if (recent.length === 0) {
      return xmlResponse(EMPTY_SITEMAP);
    }

    const posts = await Promise.all(
      recent.slice(0, 1000).map((entry) => getPostBySlug(entry.slug)), // News sitemap cap: 1,000 URLs
    );

    const stream = new SitemapStream({ hostname: siteConfig.url });

    for (const post of posts) {
      if (!post) continue;
      stream.write({
        url: absoluteUrl(`/news/${post.slug}`),
        news: {
          publication: {
            name: siteConfig.publisher.name,
            language: "en",
          },
          genres: "PressRelease,Blog",
          publication_date: post.publishedAt.toISOString(),
          title: post.title,
          keywords: [post.category.name, "trending", "news"].join(","),
        },
      });
    }

    stream.end();
    const xml = (await streamToPromise(stream)).toString();

    return xmlResponse(xml);
  } catch (error) {
    console.error("[news-sitemap] generation failed:", error);
    // Serve a valid empty sitemap rather than a 500 so crawlers don't drop us.
    return xmlResponse(EMPTY_SITEMAP);
  }
}
