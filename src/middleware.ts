import NextAuth from "next-auth";

import { authConfig } from "@/auth.config";

/**
 * Auth + RBAC gate for the admin panel.
 *
 * Matcher is scoped to /admin/* so the public news site keeps its zero-
 * middleware, fully-static ISR performance. The `authorized` callback in
 * auth.config.ts handles: unauthenticated → /admin/login, logged-in on the
 * login page → /admin, and EDITOR on /admin/settings → /admin.
 */
export default NextAuth(authConfig).auth;

export const config = {
  matcher: ["/admin/:path*"],
};
