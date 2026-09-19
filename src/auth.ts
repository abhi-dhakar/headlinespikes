import { PrismaAdapter } from "@auth/prisma-adapter";
import type { Role } from "@prisma/client";
import NextAuth from "next-auth";
import { cache } from "react";

import { authConfig } from "@/auth.config";
import { prisma } from "@/lib/prisma";

/**
 * Full NextAuth instance (node runtime) — Prisma adapter persists users /
 * accounts / sessions; sessions themselves stay JWTs for edge middleware.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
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
