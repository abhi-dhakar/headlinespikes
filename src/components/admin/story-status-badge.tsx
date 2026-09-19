import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type StoryStatusValue = "DRAFT" | "SCHEDULED" | "PUBLISHED" | "REJECTED";

const STATUS_STYLES: Record<StoryStatusValue, string> = {
  DRAFT: "bg-muted text-muted-foreground ring-1 ring-border",
  SCHEDULED:
    "bg-amber-500/15 text-amber-600 ring-1 ring-amber-500/30 dark:text-amber-400",
  PUBLISHED:
    "bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/30 dark:text-emerald-400",
  REJECTED: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
};

export function StoryStatusBadge({
  status,
  className,
}: {
  status: StoryStatusValue;
  className?: string;
}) {
  return (
    <Badge
      variant="secondary"
      className={cn(STATUS_STYLES[status], "capitalize", className)}
    >
      {status.toLowerCase()}
    </Badge>
  );
}
