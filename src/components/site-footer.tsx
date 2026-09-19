import Link from "next/link";
import { Flame } from "lucide-react";

import { siteConfig } from "@/lib/site";

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t bg-muted/40">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-10 text-sm text-muted-foreground md:flex-row md:justify-between">
        <div className="flex items-center gap-2">
          <Flame className="size-4 text-primary" aria-hidden="true" />
          <span className="font-semibold text-foreground">
            {siteConfig.legalName}
          </span>
          <span>© {year}</span>
        </div>
        <nav aria-label="Footer">
          <ul className="flex items-center gap-4">
            <li>
              <Link href="/sitemap.xml" className="hover:text-foreground">
                Sitemap
              </Link>
            </li>
            <li>
              <Link href="/news-sitemap.xml" className="hover:text-foreground">
                News Sitemap
              </Link>
            </li>
            <li>
              <Link href="/robots.txt" className="hover:text-foreground">
                Robots
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
