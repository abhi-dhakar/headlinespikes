import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/site";

/** /robots.txt — allows everything, points crawlers at both sitemaps. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/"],
      },
      // Google News bot gets explicit access to article routes.
      {
        userAgent: "Googlebot-News",
        allow: "/",
      },
    ],
    sitemap: [absoluteUrl("/sitemap.xml"), absoluteUrl("/news-sitemap.xml")],
    host: siteUrl(),
  };
}

function siteUrl(): string {
  return absoluteUrl("/");
}
