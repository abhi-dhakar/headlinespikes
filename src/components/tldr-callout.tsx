import { Zap } from "lucide-react";

interface TldrCalloutProps {
  /** Up to 3 bullet points (resolved server-side via `deriveTldrPoints`). */
  points: string[];
}

/**
 * "TL;DR" callout pinned to the top of every article — the 3-bullet summary
 * readers see before committing to the full story.
 */
export function TldrCallout({ points }: TldrCalloutProps) {
  if (points.length === 0) return null;

  return (
    <aside
      aria-labelledby="tldr-heading"
      className="my-6 rounded-r-xl border-y border-r border-primary/25 bg-primary/5 py-4 pr-5 pl-4"
      style={{ borderLeft: "4px solid var(--color-primary)" }}
    >
      <div className="mb-2.5 flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Zap className="size-3.5" aria-hidden="true" />
        </span>
        <h2 id="tldr-heading" className="font-serif text-base font-black tracking-wide uppercase">
          TL;DR
        </h2>
      </div>
      <ul className="flex flex-col gap-2">
        {points.map((point, index) => (
          <li key={index} className="flex items-start gap-2.5 text-sm leading-relaxed font-medium text-foreground/90 sm:text-[0.9375rem]">
            <span aria-hidden="true" className="mt-[0.45rem] size-1.5 shrink-0 rounded-full bg-primary" />
            {point}
          </li>
        ))}
      </ul>
    </aside>
  );
}
