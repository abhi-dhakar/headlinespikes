import type { NextAuthConfig } from "next-auth";
import type { Role } from "@prisma/client";
import Credentials from "next-auth/providers/credentials";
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
 *  - Credentials (DEV ONLY — enabled by AUTH_DEV_LOGIN=true, validates
 *    against the seeded admin@/editor@ users with AUTH_DEV_PASSWORD).
 */

const googleEnabled = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
);

const devLoginEnabled =
  process.env.AUTH_DEV_LOGIN === "true" &&
  Boolean(process.env.AUTH_DEV_PASSWORD);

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
    ...(devLoginEnabled
      ? [
          Credentials({
            name: "Dev Login",
            credentials: {
              email: { label: "Email", type: "email" },
              password: { label: "Password", type: "password" },
            },
            async authorize(credentials) {
              // Dynamic import keeps Prisma out of the edge middleware bundle.
              const { prisma } = await import("@/lib/prisma");
              const email = String(credentials?.email ?? "")
                .toLowerCase()
                .trim();
              const password = String(credentials?.password ?? "");
              if (!email || password !== process.env.AUTH_DEV_PASSWORD) {
                return null;
              }
              const user = await prisma.user.findUnique({ where: { email } });
              if (!user) return null;
              return {
                id: user.id,
                email: user.email,
                name: user.name,
                image: user.image,
                role: user.role,
              };
            },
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
