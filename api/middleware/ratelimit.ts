import type { Context, Next } from "hono";

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const store = new Map<string, RateLimitEntry>();
const WINDOW_MS = 60 * 1000; // 1 minute
const MAX_REQUESTS = 100; // per minute

export function rateLimitMiddleware() {
  return async (c: Context, next: Next) => {
    const address = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip") || "local";
    const key = `${address}:${c.req.path}`;
    const now = Date.now();

    let entry = store.get(key);
    if (!entry || entry.resetAt < now) {
      entry = { count: 0, resetAt: now + WINDOW_MS };
    }

    entry.count++;
    store.set(key, entry);

    c.header("X-RateLimit-Limit", String(MAX_REQUESTS));
    c.header("X-RateLimit-Remaining", String(Math.max(0, MAX_REQUESTS - entry.count)));

    if (entry.count > MAX_REQUESTS) {
      return c.json({ error: { code: "RATE_LIMITED", message: "Too many requests" } }, 429);
    }

    await next();
  };
}
