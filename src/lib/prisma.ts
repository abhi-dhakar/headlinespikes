import { PrismaClient } from "@prisma/client";

/**
 * PrismaClient singleton.
 *
 * In development, Next.js hot-reloading would otherwise create a new client
 * (and connection pool) on every module re-evaluation. The global reference
 * keeps a single pool alive across reloads.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "warn", "error"]
        : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
