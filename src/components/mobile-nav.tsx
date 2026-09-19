"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

import type { CategoryDTO } from "@/types";

interface MobileNavProps {
  categories: CategoryDTO[];
}

/**
 * Hamburger menu for < md screens. Panel drops below the sticky header
 * (absolute, so it never shifts page content → zero CLS) and closes on
 * navigation or Escape.
 */
export function MobileNav({ categories }: MobileNavProps) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();

  // Close on route change.
  React.useEffect(() => setOpen(false), [pathname]);

  // Close on Escape.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        aria-expanded={open}
        aria-controls="mobile-nav-panel"
        aria-label={open ? "Close menu" : "Open menu"}
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>

      {open && (
        <nav
          id="mobile-nav-panel"
          aria-label="Mobile"
          className="absolute inset-x-0 top-full z-50 border-b bg-background shadow-lg"
        >
          <ul className="mx-auto flex max-w-6xl flex-col px-4 py-2">
            <li>
              <Link
                href="/"
                className="block rounded-md px-3 py-2.5 text-sm font-medium hover:bg-accent"
              >
                Home
              </Link>
            </li>
            <li>
              <Link
                href="/trending"
                className="block rounded-md px-3 py-2.5 text-sm font-semibold text-primary hover:bg-accent"
              >
                🔥 Trending
              </Link>
            </li>
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  href={`/category/${category.slug}`}
                  className="block rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
