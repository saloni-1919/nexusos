import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createMiddleware } from "hono/factory";
import { getCookie, setCookie } from "hono/cookie";
import type { Context } from "hono";
import { env } from "../lib/env";

const COOKIE_NAME = "nexus_csrf";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function signature(value: string) {
  return createHmac("sha256", env.appSecret).update(value).digest("base64url");
}

export function issueCsrfToken() {
  const value = randomBytes(32).toString("base64url");
  return `${value}.${signature(value)}`;
}

export function verifyCsrfToken(token?: string | null) {
  if (!token) return false;
  const [value, provided] = token.split(".");
  if (!value || !provided) return false;
  const expected = signature(value);
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function setCsrfCookie(c: Context, token: string) {
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: false,
    secure: env.isProduction,
    sameSite: "lax",
    maxAge: 60 * 60 * 24,
    path: "/",
  });
}

export const csrfMiddleware = createMiddleware(async (c, next) => {
  if (SAFE_METHODS.has(c.req.method) || c.req.path === "/api/log") return next();

  const authorization = c.req.header("Authorization") ?? "";
  if (/^Bearer\s+\S+/i.test(authorization)) return next();

  // Anonymous credential-less endpoints do not have ambient authority to protect.
  if (!getCookie(c, "nexus_session")) return next();

  const cookieToken = getCookie(c, COOKIE_NAME);
  const headerToken = c.req.header("X-CSRF-Token");
  if (
    !verifyCsrfToken(cookieToken) ||
    !headerToken ||
    headerToken !== cookieToken
  ) {
    return c.json(
      { error: { code: "CSRF_REJECTED", message: "Invalid or missing CSRF token" } },
      403,
    );
  }

  const origin = c.req.header("Origin");
  if (origin) {
    const requestOrigin = new URL(c.req.url).origin;
    const forwardedProtocol = c.req.header("X-Forwarded-Proto")?.split(",")[0]?.trim();
    const host = c.req.header("X-Forwarded-Host")?.split(",")[0]?.trim() || c.req.header("Host");
    const effectiveOrigin = forwardedProtocol && host ? `${forwardedProtocol}://${host}` : requestOrigin;
    if (origin !== effectiveOrigin) {
      return c.json(
        { error: { code: "CSRF_REJECTED", message: "Cross-site request rejected" } },
        403,
      );
    }
  }

  await next();
});
