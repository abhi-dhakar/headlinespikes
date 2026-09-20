import { NotFoundPanel } from "@/components/not-found-panel";
import { SiteChrome } from "@/components/site-chrome";

/**
 * Root 404.
 *
 * Next.js resolves this file for URLs that match no route at all (they never
 * enter the `(site)` group), so it has to bring the public chrome with it.
 * `notFound()` calls from inside public pages are handled by
 * `app/(site)/not-found.tsx` instead, which inherits that chrome from its
 * layout.
 */
export default function NotFound() {
  return (
    <SiteChrome>
      <NotFoundPanel />
    </SiteChrome>
  );
}
