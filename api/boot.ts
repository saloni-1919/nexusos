import { Hono } from "hono";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import { logger as honoLogger } from "hono/logger";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "./router";
import { createContext } from "./context";
import { log } from "./lib/logger";
import { env } from "./lib/env";
import { runWithRequestId } from "./lib/requestcontext";
import { handleClientLog } from "./lib/clientlog";
import { nexusRoutes } from "./routes/nexus";
import authRoutes from "./routes/auth";
import adminRoutes from "./routes/admin";
import { authMiddleware } from "./middleware/auth";
import { securityHeaders } from "./middleware/security";
import { rateLimitMiddleware } from "./middleware/ratelimit";
import { csrfMiddleware } from "./middleware/csrf";
import { notificationRoutes } from "./routes/notifications";
import { startBackgroundWorker } from "./services/jobs";
import { startSharedNotificationTransport } from "./services/notifications";

const app = new Hono();
startBackgroundWorker();
startSharedNotificationTransport();

// ── Security headers
app.use(securityHeaders());

// ── Rate limiting
app.use(rateLimitMiddleware());

// ── Request ID + correlation ─────────────────────────────────
app.use(async (c, next) => {
  const requestId = c.req.header("X-Request-Id") ?? crypto.randomUUID();
  c.header("X-Request-Id", requestId);
  runWithRequestId(requestId, () => {});
  await next();
});

// ── Access logging ───────────────────────────────────────────
app.use(honoLogger((str) => log.info(str)));

// ── CORS ─────────────────────────────────────────────────────
app.use(
  cors({
    origin: [
      "https://saloni-1919.github.io",
      "http://localhost:3000",
      "http://localhost:5173",
    ],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: [
      "Content-Type",
      "Authorization",
      "X-Request-Id",
      "X-Organization-Id",
      "X-Workspace-Id",
      "X-CSRF-Token",
    ],
    credentials: true,
    maxAge: 86400,
  }),
);

// ── Body limits ──────────────────────────────────────────────
app.use("/api/trpc/*", bodyLimit({ maxSize: 50 * 1024 * 1024 }));
app.use("/api/log", bodyLimit({ maxSize: 64 * 1024 }));

// ── Health ───────────────────────────────────────────────────
app.get("/api/health", (c) => c.json({ ok: true, ts: Date.now() }));

// ── Client log sink ──────────────────────────────────────────
app.post("/api/log", handleClientLog);

// ── CSRF protection for cookie-authenticated mutations ───────
app.use("/api/*", csrfMiddleware);

// ── Auth middleware for all /api/* routes ────────────────────
app.use("/api/*", authMiddleware);

// ── REST routes ──────────────────────────────────────────────
app.route("/api/auth", authRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api/notifications", notificationRoutes);
app.route("/api", nexusRoutes);

// ── tRPC ─────────────────────────────────────────────────────
app.use("/api/trpc/*", (c) =>
  fetchRequestHandler({
    req: c.req.raw,
    router: appRouter,
    createContext,
    endpoint: "/api/trpc",
  }),
);

// ── Static files (production) ────────────────────────────────
if (env.isProduction) {
  app.use("/*", serveStatic({ root: "./dist/public" }));
  app.get("*", serveStatic({ path: "./dist/public/index.html" }));

  const port = Number(process.env.PORT || 3000);
  serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, (info) => {
    log.info(`NexusOS production server listening on port ${info.port}`);
  });
}

export default app;
