import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface SearchBoxProps {
  defaultValue?: string;
  placeholder?: string;
}

/**
 * Sidebar search — a plain GET form to `/search`.
 * Works with JavaScript disabled and ships zero client bytes.
 */
export function SearchBox({ 
  defaultValue = "", 
  placeholder = "Search headlines…" 
}: SearchBoxProps) {
  return (
    <form
      action="/search"
      method="get"
      role="search"
      aria-label="Search articles"
      className="group relative flex items-center w-full max-w-sm"
    >
      {/* Search Icon */}
      <Search
        className="pointer-events-none absolute left-3 size-4 text-muted-foreground transition-colors group-focus-within:text-foreground"
        aria-hidden="true"
      />

      {/* Search Input */}
      <Input
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder={placeholder}
        aria-label="Search query"
        maxLength={100}
        className="h-10 w-full rounded-full pl-9 pr-20 text-sm shadow-xs transition-shadow focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-0"
      />

      {/* Submit Button */}
      <Button
        type="submit"
        size="sm"
        className="absolute right-1 h-8 rounded-full px-3 text-xs font-medium shadow-none"
      >
        Search
      </Button>
    </form>
  );
}