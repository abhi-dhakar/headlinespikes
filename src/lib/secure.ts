import { timingSafeEqual } from "node:crypto";

/**
 * Constant-time string comparison for shared secrets — prevents timing
 * side-channels when validating the revalidation webhook token.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Compare against itself to keep the timing profile uniform.
    timingSafeEqual(bufA, bufA);
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
