import type { Metadata } from "next";

import { absoluteUrl, siteConfig } from "@/lib/site";
import { readingTime, stripHtmlTags } from "@/lib/utils";
import type { PostWithRelationsDTO } from "@/types";

// ── JSON-LD: NewsArticle ────────────────────────────────────────────────────

/**
 * Builds the Google `NewsArticle` structured-data object for an article.
 * Fully dynamic: headline, description, images, dates, author and section all
 * come from the post row, so every `/news/[slug]` route ships accurate
 * schema.org markup (eligible for Top Stories / Publisher Center).
 */
export function buildNewsArticleJsonLd(post: PostWithRelationsDTO) {
  const url = absoluteUrl(`/news/${post.slug}`);
  const image = post.coverImage ?? siteConfig.defaultCoverImage;

  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "@id": url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    headline: post.title.slice(0, 110),
    description: post.metaDescription ?? post.summary,
    image: [image],
    datePublished: post.publishedAt.toISOString(),
    dateModified: post.updatedAt.toISOString(),
    articleSection: [post.category.name],
    wordCount: stripHtmlTags(post.content).trim().split(/\s+/).filter(Boolean).length,
    inLanguage: "en-IN",
    isAccessibleForFree: true,
    author: [
      {
        "@type": "Person",
        name: post.author.name,
        url: absoluteUrl(`/authors/${post.author.id}`),
        ...(post.author.avatar ? { image: post.author.avatar } : {}),
      },
    ],
    publisher: {
      "@type": "Organization",
      name: siteConfig.publisher.name,
      logo: siteConfig.publisher.logo,
      url: siteConfig.url,
    },
    // Approximate reading duration in ISO-8601 (e.g. "PT3M").
    timeRequired: `PT${readingTime(post.content)}M`,
  } satisfies Record<string, unknown>;
}

/** Breadcrumb trail JSON-LD for article and category routes. */
export function buildBreadcrumbJsonLd(
  trail: Array<{ name: string; path: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  } satisfies Record<string, unknown>;
}

/** Site-level Organization + WebSite (with SearchAction) JSON-LD. */
export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteConfig.url}/#organization`,
        name: siteConfig.legalName,
        url: siteConfig.url,
        logo: siteConfig.publisher.logo,
        sameAs: [`https://twitter.com/${siteConfig.twitterHandle.slice(1)}`],
      },
      {
        "@type": "WebSite",
        "@id": `${siteConfig.url}/#website`,
        url: siteConfig.url,
        name: siteConfig.name,
        publisher: { "@id": `${siteConfig.url}/#organization` },
        inLanguage: "en-IN",
      },
    ],
  } satisfies Record<string, unknown>;
}

// ── Metadata helpers ────────────────────────────────────────────────────────

/** Default metadata merged into the root layout. */
export const defaultMetadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} — Trending News, Fast`,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  keywords: [
    "trending news",
    "breaking news",
    "India news",
    "technology",
    "politics",
    "sports",
    "business",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: siteConfig.name,
    title: `${siteConfig.name} — Trending News, Fast`,
    description: siteConfig.description,
    url: siteConfig.url,
    locale: siteConfig.locale,
    images: [{ url: siteConfig.ogImage, width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteConfig.name} — Trending News, Fast`,
    description: siteConfig.description,
    creator: siteConfig.twitterHandle,
    images: [siteConfig.ogImage],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

/** Per-article metadata (called from `generateMetadata`). */
export function buildPostMetadata(post: PostWithRelationsDTO): Metadata {
  const url = absoluteUrl(`/news/${post.slug}`);
  const image = post.coverImage ?? siteConfig.defaultCoverImage;

  const seoTitle = post.seoTitle?.trim() || post.title;
  const description = post.metaDescription?.trim() || post.summary;

  return {
    title: seoTitle,
    description,
    alternates: { canonical: url },
    keywords: [post.category.name, "trending news"],
    authors: [{ name: post.author.name }],
    openGraph: {
      type: "article",
      url,
      title: seoTitle,
      description,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
      publishedTime: post.publishedAt.toISOString(),
      modifiedTime: post.updatedAt.toISOString(),
      section: post.category.name,
      authors: [post.author.name],
      images: [{ url: image, width: 1200, height: 630, alt: post.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: seoTitle,
      description,
      images: [image],
    },
  };
}
