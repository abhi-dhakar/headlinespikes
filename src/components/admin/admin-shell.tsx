"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  ChevronsLeft,
  ChevronsRight,
  Flame,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  Newspaper,
  PenSquare,
  Settings,
  Sparkles,
  X,
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { adminSignOut } from "@/app/admin/actions";
import { cn } from "@/lib/utils";
import type { AdminUser } from "@/auth";

/**
 * Admin panel shell — collapsible sidebar + top header.
 *
 * Desktop: sidebar collapses to an icon rail (persisted in localStorage).
 * Mobile: sidebar becomes a slide-over drawer opened from the header.
 */

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  /** Exact-match route (dashboard) vs prefix-match. */
  exact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard, exact: true },
  { label: "Articles", href: "/admin/articles", icon: Newspaper },
  { label: "AI Trends", href: "/admin/trends", icon: Flame },
  { label: "Hero Stories", href: "/admin/hero", icon: Sparkles },
  { label: "Categories", href: "/admin/categories", icon: FolderTree },
  { label: "Analytics", href: "/admin/analytics", icon: BarChart3 },
  { label: "Settings", href: "/admin/settings", icon: Settings, adminOnly: true },
];

const COLLAPSE_KEY = "hs-admin-sidebar-collapsed";

interface AdminShellProps {
  user: AdminUser;
  children: React.ReactNode;
}

export function AdminShell({ user, children }: AdminShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  // Restore collapse preference (after mount → no hydration mismatch).
  React.useEffect(() => {
    if (window.localStorage.getItem(COLLAPSE_KEY) === "1") setCollapsed(true);
  }, []);

  const toggleCollapsed = React.useCallback(() => {
    setCollapsed((value) => {
      window.localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1");
      return !value;
    });
  }, []);

  // Close the mobile drawer on navigation.
  React.useEffect(() => setMobileOpen(false), [pathname]);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user.role === "ADMIN",
  );

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className={cn("flex h-14 items-center border-b px-4", collapsed && "lg:justify-center lg:px-2")}>
        <Link href="/admin" className="flex items-center gap-2 overflow-hidden">
          <Flame className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <span className={cn("font-serif text-base font-black whitespace-nowrap", collapsed && "lg:hidden")}>
            Headline<span className="text-primary">Spikes</span>
          </span>
        </Link>
        <Badge variant="trending" className={cn("ml-auto shrink-0 text-[10px]", collapsed && "lg:hidden")}>
          {user.role}
        </Badge>
      </div>

      {/* Nav */}
      <nav aria-label="Admin" className="flex-1 overflow-y-auto p-2">
        <ul className="flex flex-col gap-1">
          {visibleItems.map((item) => {
            const active = isActive(item);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  title={item.label}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                    collapsed && "lg:justify-center lg:px-2",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className={cn("whitespace-nowrap", collapsed && "lg:hidden")}>
                    {item.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Public site link */}
      <div className="border-t p-2">
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          title="View public site"
          className={cn(
            "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
            collapsed && "lg:justify-center lg:px-2",
          )}
        >
          <Newspaper className="size-4 shrink-0" aria-hidden="true" />
          <span className={cn("whitespace-nowrap", collapsed && "lg:hidden")}>View site</span>
        </a>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh">
      {/* ── Desktop sidebar ─────────────────────────────────────────── */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 border-r bg-card transition-[width] duration-200 lg:block",
          collapsed ? "w-16" : "w-64",
        )}
        aria-label="Sidebar"
      >
        {sidebarContent}
      </aside>

      {/* ── Mobile drawer ───────────────────────────────────────────── */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="absolute inset-y-0 left-0 w-64 border-r bg-card shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute top-3 right-3 rounded-md p-1.5 text-muted-foreground hover:bg-accent"
              aria-label="Close menu"
            >
              <X className="size-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* ── Main column ─────────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-2 text-muted-foreground hover:bg-accent lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>

          <button
            type="button"
            onClick={toggleCollapsed}
            className="hidden rounded-md p-2 text-muted-foreground hover:bg-accent lg:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          </button>

          <div className="flex-1" />

          {/* Quick CTA */}
          <Link
            href="/admin/articles/new"
            className={buttonVariants({ size: "sm" })}
          >
            <PenSquare className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">New Article</span>
          </Link>

          <ThemeToggle />

          {/* Profile menu */}
          <DropdownMenu>
            <DropdownMenuTrigger
              className="rounded-full ring-offset-background focus-visible:ring-ring/50 focus-visible:ring-2 focus-visible:outline-none"
              aria-label="User menu"
            >
              <Avatar className="size-8">
                {user.image ? <AvatarImage src={user.image} alt="" /> : null}
                <AvatarFallback>
                  {(user.name ?? user.email ?? "?").slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <span className="block text-sm font-semibold">{user.name ?? "Admin user"}</span>
                <span className="block text-xs font-normal text-muted-foreground">{user.email}</span>
                <Badge variant="trending" className="mt-1.5">{user.role}</Badge>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/admin/settings" className={user.role !== "ADMIN" ? "pointer-events-none opacity-50" : ""}>
                  <Settings className="size-4" aria-hidden="true" />
                  Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  // signOut is a server action — submit via transition.
                  void adminSignOut();
                }}
              >
                <LogOut className="size-4" aria-hidden="true" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
