"use client";

import * as React from "react";
import { Check, Link2 } from "lucide-react";

import { cn } from "@/lib/utils";

interface SocialShareBarProps {
  /** Absolute canonical URL of the article. */
  url: string;
  title: string;
}

/* Brand glyphs as inline SVG (lucide deprecated brand icons) — simple-icons paths, CC0. */
function XIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function FacebookIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

function LinkedInIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.225 0z" />
    </svg>
  );
}

/**
 * Sticky social sharing bar.
 *
 *  - Desktop (lg+): vertical rail floating left of the article column.
 *  - Mobile/tablet: horizontal bar docked to the bottom of the viewport.
 *
 * Copy Link uses the async Clipboard API with a 2 s "Copied" confirmation and
 * degrades silently where clipboard access is denied.
 */
export function SocialShareBar({ url, title }: SocialShareBarProps) {
  const [copied, setCopied] = React.useState(false);

  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);

  const targets = [
    {
      key: "x",
      label: "Share on X",
      href: `https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`,
      icon: <XIcon className="size-4" />,
    },
    {
      key: "facebook",
      label: "Share on Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      icon: <FacebookIcon className="size-4" />,
    },
    {
      key: "linkedin",
      label: "Share on LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
      icon: <LinkedInIcon className="size-4" />,
    },
  ] as const;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Legacy fallback for non-secure contexts / denied permissions.
      const area = document.createElement("textarea");
      area.value = url;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } catch {
        /* nothing else we can do */
      }
      document.body.removeChild(area);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  const buttonBase =
    "inline-flex size-10 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-all hover:scale-105 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

  return (
    <>
      {/* Desktop vertical rail */}
      <aside
        aria-label="Share this article"
        className="fixed top-1/2 left-4 z-40 hidden -translate-y-1/2 flex-col gap-3 lg:flex xl:left-[max(1rem,calc(50%-42rem))]"
      >
        {targets.map((target) => (
          <a
            key={target.key}
            href={target.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={target.label}
            title={target.label}
            className={buttonBase}
          >
            {target.icon}
          </a>
        ))}
        <button
          type="button"
          onClick={copyLink}
          aria-label="Copy link to article"
          title="Copy link"
          className={cn(buttonBase, copied && "border-primary text-primary")}
        >
          {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
        </button>
      </aside>

      {/* Mobile bottom dock */}
      <div
        aria-label="Share this article"
        role="toolbar"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-3 border-t bg-background/95 px-4 py-2.5 backdrop-blur lg:hidden"
      >
        {targets.map((target) => (
          <a
            key={target.key}
            href={target.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={target.label}
            className={cn(buttonBase, "size-11")}
          >
            {target.icon}
          </a>
        ))}
        <button
          type="button"
          onClick={copyLink}
          aria-label={copied ? "Link copied" : "Copy link to article"}
          className={cn(buttonBase, "size-11", copied && "border-primary text-primary")}
        >
          {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
        </button>
        {copied && (
          <span role="status" className="text-sm font-medium text-primary">
            Copied!
          </span>
        )}
      </div>
    </>
  );
}
