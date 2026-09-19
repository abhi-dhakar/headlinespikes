import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";

/**
 * Sidebar search — a plain GET form to `/search`.
 * Works with JavaScript disabled and ships zero client bytes.
 */
export function SearchBox({ defaultValue = "" }: { defaultValue?: string }) {
  return (
    <form
      action="/search"
      method="get"
      role="search"
      className="relative"
      aria-label="Search articles"
    >
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder="Search headlines…"
        aria-label="Search headlines"
        className="h-10 rounded-full pr-24"
        maxLength={100}
      />
      <button
        type="submit"
        className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        Search
      </button>
    </form>
  );
}
