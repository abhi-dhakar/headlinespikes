import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

/**
 * 404 body, shared by `app/(site)/not-found.tsx` (notFound() thrown by a
 * public route — rendered inside the site chrome) and the root
 * `app/not-found.tsx` (unmatched URL — wraps this in <SiteChrome/>).
 */
export function NotFoundPanel() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
      <p className="font-serif text-7xl font-black text-primary/30">404</p>
      <h1 className="font-serif text-3xl font-bold">Story not found</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        The article you are looking for was removed, renamed, or never existed.
        Try the trending board instead.
      </p>
      <div className="flex gap-3">
        <Link href="/" className={buttonVariants()}>
          Back home
        </Link>
        <Link href="/trending" className={buttonVariants({ variant: "outline" })}>
          See what&apos;s trending
        </Link>
      </div>
    </div>
  );
}
