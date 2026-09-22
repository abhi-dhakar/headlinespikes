import type { NextAuthConfig } from "next-auth";
import type { Role } from "@prisma/client";
import Google from "next-auth/providers/google";

/**
 * Edge-safe NextAuth configuration (no Prisma / Node APIs at module scope).
 *
 * Shared by:
 *  - `src/middleware.ts`  (edge runtime — session check + RBAC redirects)
 *  - `src/auth.ts`        (node runtime — adds the Prisma adapter)
 *
 * Providers:
 *  - Google OAuth 2.0 (production path; hidden when env is unset)
 */

const googleEnabled = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
);

export const authConfig = {
  pages: {
    signIn: "/admin/login",
    error: "/admin/login",
  },
  session: { strategy: "jwt" },
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  providers: [
    ...(googleEnabled
      ? [
          Google({
            clientId: process.env.AUTH_GOOGLE_ID!,
            clientSecret: process.env.AUTH_GOOGLE_SECRET!,
          }),
        ]
      : []),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.role = (user as { role?: Role }).role ?? "EDITOR";
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = (token.uid as string) ?? "";
        session.user.role = (token.role as Role) ?? "EDITOR";
      }
      return session;
    },
    /** Middleware gate for every /admin/* request (matcher scoped). */
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const isLoggedIn = Boolean(auth?.user);
      const isLoginPage = pathname.startsWith("/admin/login");

      if (isLoginPage) {
        if (isLoggedIn) {
          return Response.redirect(new URL("/admin", request.url));
        }
        return true;
      }

      if (!isLoggedIn) return false; // → redirected to pages.signIn

      // RBAC: Settings is ADMIN-only.
      if (pathname.startsWith("/admin/settings")) {
        const role = (auth?.user as { role?: Role } | undefined)?.role;
        if (role !== "ADMIN") {
          return Response.redirect(new URL("/admin", request.url));
        }
      }

      return true;
    },
  },
} satisfies NextAuthConfig;
