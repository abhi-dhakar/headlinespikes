import { PrismaClient } from "@prisma/client";

import { prisma as mockPrisma } from "@/lib/prisma.mock";

/**
 * PrismaClient singleton.
 *
 * In development, Next.js hot-reloading would otherwise create a new client
 * (and connection pool) on every module re-evaluation. The global reference
 * keeps a single pool alive across reloads.
 *
 * ⚠️ TEMPORARY: when MOCK_DB=1 (sandbox preview, no Postgres available) the
 * fake client from `prisma.mock.ts` is served instead — see that file.
 * Delete the branch + mock when a real DATABASE_URL is wired up.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  (process.env.MOCK_DB === "1"
    ? mockPrisma
    : new PrismaClient({
        log:
          process.env.NODE_ENV === "development"
            ? ["query", "warn", "error"]
            : ["warn", "error"],
      }));

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
