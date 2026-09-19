/**
 * Site-wide constants — single source of truth for branding, URLs and
 * publisher metadata consumed by `generateMetadata`, JSON-LD and sitemaps.
 */

export const siteConfig = {
  name: "HeadlineSpikes",
  legalName: "HeadlineSpikes.com",
  description:
    "Breaking news, trending stories and sharp analysis — technology, politics, sports, business and science, updated around the clock.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://headlinespikes.com",
  ogImage: "/opengraph-image.png",
  logo: "/logo.png",
  locale: "en_IN",
  twitterHandle: "@headlinespikes",
  publisher: {
    name: "HeadlineSpikes.com",
    logo: {
      "@type": "ImageObject" as const,
      url: `${process.env.NEXT_PUBLIC_SITE_URL ?? "https://headlinespikes.com"}/logo.png`,
      width: 600,
      height: 60,
    },
  },
  /** Fallback hero used when a post has no cover image. */
  defaultCoverImage:
    "https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=1200&q=80",
} as const;

/** Absolute URL helper — keeps sitemap/JSON-LD/OG URLs consistent. */
export function absoluteUrl(path: string = "/"): string {
  const base = siteConfig.url.replace(/\/$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return suffix === "/" ? `${base}/` : `${base}${suffix}`;
}
