import { JsonLd } from "@/components/json-ld";
import { SiteChrome } from "@/components/site-chrome";
import { buildOrganizationJsonLd } from "@/lib/seo";

/**
 * Layout for every public route (home, article, category, trending, search).
 *
 * Everything under `(site)` gets the website masthead + footer; `/admin/**`
 * is outside the group and therefore renders its own panel chrome only —
 * that is what keeps the site navbar out of the admin panel.
 */
export default function SiteLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {/* Site-level Organization + WebSite structured data */}
      <JsonLd data={buildOrganizationJsonLd()} />
      <SiteChrome>{children}</SiteChrome>
    </>
  );
}
