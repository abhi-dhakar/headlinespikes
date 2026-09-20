import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

/**
 * Public-facing chrome: sticky masthead (+ trending ticker) → main → footer.
 *
 * Used by `app/(site)/layout.tsx` for every public route and by the root
 * `not-found.tsx`, which handles unmatched URLs that never enter a route
 * group. The admin panel does NOT use this — that is the whole point of the
 * `(site)` group split.
 */
export function SiteChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
