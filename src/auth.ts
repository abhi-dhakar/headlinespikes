import { PrismaAdapter } from "@auth/prisma-adapter";
import type { Role } from "@prisma/client";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { cache } from "react";

import { authConfig } from "@/auth.config";
import { prisma } from "@/lib/prisma";

const devLoginEnabled =
  process.env.AUTH_DEV_LOGIN === "true" &&
  Boolean(process.env.AUTH_DEV_PASSWORD);

/**
 * Full NextAuth instance (node runtime) — Prisma adapter persists users /
 * accounts / sessions; sessions themselves stay JWTs for edge middleware.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    ...authConfig.providers,
    ...(devLoginEnabled
      ? [
          Credentials({
            name: "Dev Login",
            credentials: {
              email: { label: "Email", type: "email" },
              password: { label: "Password", type: "password" },
            },
            async authorize(credentials) {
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
  adapter: PrismaAdapter(prisma),
});

export interface AdminUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  role: Role;
}

/** Cached per-render session lookup for RSC / server actions. */
export const getCurrentUser = cache(async (): Promise<AdminUser | null> => {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) return null;
  return {
    id: user.id,
    name: user.name ?? null,
    email: user.email ?? null,
    image: user.image ?? null,
    role: (user.role as Role) ?? "EDITOR",
  };
});
