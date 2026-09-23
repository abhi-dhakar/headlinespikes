"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Flame } from "lucide-react";

import type { CategoryDTO } from "@/types";

interface SiteHeaderLinksProps {
  categories: CategoryDTO[];
}

export function SiteHeaderCategories({ categories }: SiteHeaderLinksProps) {
  const pathname = usePathname();
  const listRef = useRef<HTMLUListElement>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [indicator, setIndicator] = useState({ left: 0, width: 0, visible: false });

  useEffect(() => {
    const activeCategory = categories.find(
      (category) => pathname === `/category/${category.slug}`,
    );
    const activeLink = activeCategory
      ? linkRefs.current[activeCategory.slug]
      : null;
    const list = listRef.current;

    if (!activeLink || !list) {
      setIndicator((current) => ({ ...current, visible: false }));
      return;
    }

    setIndicator({
      left: activeLink.offsetLeft + 12,
      width: activeLink.offsetWidth - 24,
      visible: true,
    });
  }, [categories, pathname]);

  return (
    <nav aria-label="Categories" className="hidden md:block">
      <ul ref={listRef} className="relative flex items-center gap-1 text-sm font-medium">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 h-0.5 rounded-full bg-primary transition-[left,width,opacity] duration-300 ease-out"
          style={{
            left: indicator.left,
            opacity: indicator.visible ? 1 : 0,
            width: indicator.width,
          }}
        />
        {categories.map((category) => {
          const active = pathname === `/category/${category.slug}`;

          return (
            <li key={category.id}>
              <Link
                href={`/category/${category.slug}`}
                aria-current={active ? "page" : undefined}
                ref={(element) => {
                  linkRefs.current[category.slug] = element;
                }}
                className={`relative flex items-center rounded-md px-3 py-1.5 text-foreground transition-colors hover:text-primary ${active ? "text-primary" : ""}`}
              >
                {category.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SiteHeaderTrending() {
  const active = usePathname() === "/trending";

  return (
    <Link
      href="/trending"
      aria-label="View trending stories"
      aria-current={active ? "page" : undefined}
      className={`group relative mr-1 hidden items-center gap-2 rounded-full border border-primary/25 bg-primary/6 py-1 pl-1 pr-3 text-sm font-semibold text-foreground shadow-sm transition-all hover:border-primary/50 hover:bg-primary/10 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:inline-flex ${active ? "text-primary after:absolute after:-bottom-1 after:left-3 after:right-3 after:h-0.5 after:rounded-full after:bg-primary" : ""}`}
    >
      <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:scale-105">
        <Flame className="size-3.5" aria-hidden="true" />
      </span>
      <span>Trending</span>
    </Link>
  );
}
