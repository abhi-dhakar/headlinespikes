import assert from "node:assert/strict";
import test from "node:test";

import { FixedWindowRateLimiter } from "./rate-limit";

test("fixed-window AI limiter counts per actor and returns a retry delay", () => {
  const limiter = new FixedWindowRateLimiter();
  const policy = { limit: 2, windowMs: 5_000 };
  assert.deepEqual(limiter.consume("editor-a:research", policy, 1_000), {
    allowed: true,
    remaining: 1,
    retryAfterSeconds: 4,
  });
  assert.equal(limiter.consume("editor-a:research", policy, 1_500).allowed, true);
  assert.deepEqual(limiter.consume("editor-a:research", policy, 2_000), {
    allowed: false,
    remaining: 0,
    retryAfterSeconds: 3,
  });
  assert.equal(limiter.consume("editor-b:research", policy, 2_000).allowed, true);
  assert.equal(limiter.consume("editor-a:research", policy, 5_000).allowed, true);
});
