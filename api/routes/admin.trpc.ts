import { z } from "zod";
import { createRouter, adminQuery, adminMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { users, sessions, organizations, memberships, roles, auditLogs, products, purchaseOrders, datasets, dashboards, workflows, aiUsage } from "@db/schema";
import { eq, desc, count, sql, gte } from "drizzle-orm";
import fs from "node:fs/promises";
import { logFilePath } from "../lib/logger";
import { scrubValue } from "../lib/scrub";

const adminUserSelection = {
  id: users.id,
  email: users.email,
  name: users.name,
  avatarUrl: users.avatarUrl,
  emailVerified: users.emailVerified,
  mfaEnabled: users.mfaEnabled,
  status: users.status,
  lastLoginAt: users.lastLoginAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

const adminSessionSelection = {
  id: sessions.id,
  userId: sessions.userId,
  deviceInfo: sessions.deviceInfo,
  ipAddress: sessions.ipAddress,
  expiresAt: sessions.expiresAt,
  revokedAt: sessions.revokedAt,
  createdAt: sessions.createdAt,
};

export const adminRouter = createRouter({
  overview: adminQuery.query(async () => {
    const db = getDb();
    const [
      [userCount], [orgCount], [sessionCount], [productCount],
      [orderCount], [datasetCount], [dashboardCount], [workflowCount],
    ] = await Promise.all([
      db.select({ count: count() }).from(users),
      db.select({ count: count() }).from(organizations),
      db.select({ count: count() }).from(sessions).where(sql`${sessions.revokedAt} IS NULL`),
      db.select({ count: count() }).from(products),
      db.select({ count: count() }).from(purchaseOrders),
      db.select({ count: count() }).from(datasets),
      db.select({ count: count() }).from(dashboards),
      db.select({ count: count() }).from(workflows),
    ]);

    const recentUsers = await db.select(adminUserSelection).from(users).orderBy(desc(users.createdAt)).limit(5);
    const recentOrgs = await db.select().from(organizations).orderBy(desc(organizations.createdAt)).limit(5);
    const recentAudit = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(10);

    return {
      stats: {
        users: Number(userCount?.count ?? 0),
        organizations: Number(orgCount?.count ?? 0),
        activeSessions: Number(sessionCount?.count ?? 0),
        products: Number(productCount?.count ?? 0),
        purchaseOrders: Number(orderCount?.count ?? 0),
        datasets: Number(datasetCount?.count ?? 0),
        dashboards: Number(dashboardCount?.count ?? 0),
        workflows: Number(workflowCount?.count ?? 0),
      },
      recentUsers,
      recentOrganizations: recentOrgs,
      recentAudit,
    };
  }),

  users: adminQuery.input(z.object({
    page: z.number().default(1),
    limit: z.number().default(20),
    search: z.string().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    const allUsers = await db.select(adminUserSelection).from(users).orderBy(desc(users.createdAt));
    let filtered = allUsers;
    if (input.search) {
      const s = input.search.toLowerCase();
      filtered = allUsers.filter(u => u.email.toLowerCase().includes(s) || (u.name && u.name.toLowerCase().includes(s)));
    }
    const total = filtered.length;
    const start = (input.page - 1) * input.limit;
    return { items: filtered.slice(start, start + input.limit), pagination: { page: input.page, limit: input.limit, total, pages: Math.ceil(total / input.limit) } };
  }),

  userDetail: adminQuery.input(z.object({ id: z.string() })).query(async ({ input }) => {
    const db = getDb();
    const [user] = await db.select(adminUserSelection).from(users).where(eq(users.id, input.id)).limit(1);
    if (!user) throw new Error("User not found");
    const userSessions = await db.select(adminSessionSelection).from(sessions).where(eq(sessions.userId, input.id)).orderBy(desc(sessions.createdAt)).limit(10);
    const userOrgs = await db.select({ membership: memberships, organization: organizations, role: roles })
      .from(memberships)
      .innerJoin(organizations, eq(memberships.organizationId, organizations.id))
      .innerJoin(roles, eq(memberships.roleId, roles.id))
      .where(eq(memberships.userId, input.id));
    return { user, sessions: userSessions, organizations: userOrgs };
  }),

  updateUserStatus: adminMutation.input(z.object({
    id: z.string(),
    status: z.enum(["active", "suspended", "deleted"]),
  })).mutation(async ({ input }) => {
    const db = getDb();
    await db.update(users).set({ status: input.status }).where(eq(users.id, input.id));
    return { ok: true };
  }),

  organizations: adminQuery.input(z.object({
    page: z.number().default(1),
    limit: z.number().default(20),
  })).query(async ({ input }) => {
    const db = getDb();
    const allOrgs = await db.select().from(organizations).orderBy(desc(organizations.createdAt));
    const total = allOrgs.length;
    const start = (input.page - 1) * input.limit;
    return { items: allOrgs.slice(start, start + input.limit), pagination: { page: input.page, limit: input.limit, total, pages: Math.ceil(total / input.limit) } };
  }),

  updateOrgStatus: adminMutation.input(z.object({
    id: z.string(),
    status: z.enum(["active", "suspended", "deleted"]),
  })).mutation(async ({ input }) => {
    const db = getDb();
    await db.update(organizations).set({ status: input.status }).where(eq(organizations.id, input.id));
    return { ok: true };
  }),

  updateOrgPlan: adminMutation.input(z.object({
    id: z.string(),
    plan: z.enum(["free", "starter", "professional", "enterprise"]),
    maxUsers: z.number(),
    maxWorkspaces: z.number(),
    maxStorage: z.number(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    await db.update(organizations).set({
      plan: input.plan,
      maxUsers: input.maxUsers,
      maxWorkspaces: input.maxWorkspaces,
      maxStorage: input.maxStorage,
    }).where(eq(organizations.id, input.id));
    return { ok: true };
  }),

  auditLogs: adminQuery.input(z.object({
    page: z.number().default(1),
    limit: z.number().default(50),
  })).query(async ({ input }) => {
    const db = getDb();
    const allLogs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt));
    const total = allLogs.length;
    const start = (input.page - 1) * input.limit;
    return { items: allLogs.slice(start, start + input.limit), pagination: { page: input.page, limit: input.limit, total, pages: Math.ceil(total / input.limit) } };
  }),

  systemMetrics: adminQuery.query(async () => {
    const memory = process.memoryUsage();
    const databaseStarted = performance.now();
    let databaseConnected = false;
    let databaseError: string | null = null;
    try {
      await getDb().select({ id: users.id }).from(users).limit(1);
      databaseConnected = true;
    } catch (error) {
      databaseError = error instanceof Error ? error.message.slice(0, 300) : "Database check failed";
    }
    return {
      checkedAt: new Date(),
      process: {
        uptimeSeconds: Math.floor(process.uptime()),
        rssMb: Math.round(memory.rss / 104857.6) / 10,
        heapUsedMb: Math.round(memory.heapUsed / 104857.6) / 10,
        heapTotalMb: Math.round(memory.heapTotal / 104857.6) / 10,
        externalMb: Math.round(memory.external / 104857.6) / 10,
        nodeVersion: process.version,
        platform: process.platform,
      },
      database: { connected: databaseConnected, latencyMs: Math.round((performance.now() - databaseStarted) * 100) / 100, error: databaseError },
      email: { configured: Boolean(process.env.SENDGRID_API_KEY && process.env.SENDGRID_FROM_EMAIL) },
    };
  }),

  runtimeLogs: adminQuery.input(z.object({
    level: z.enum(["all", "debug", "info", "warn", "error"]).default("all"),
    search: z.string().max(200).optional(), limit: z.number().int().min(1).max(200).default(100),
  })).query(async ({ input }) => {
    let text = "";
    try {
      const handle = await fs.open(logFilePath, "r");
      try {
        const stat = await handle.stat();
        const size = Math.min(stat.size, 512 * 1024);
        const buffer = Buffer.alloc(size);
        await handle.read(buffer, 0, size, Math.max(0, stat.size - size));
        text = buffer.toString("utf8");
      } finally { await handle.close(); }
    } catch { return { items: [], fileAvailable: false }; }
    const search = input.search?.trim().toLowerCase();
    const items = text.split("\n").filter(Boolean).flatMap((line) => {
      try {
        const value = JSON.parse(line) as Record<string, unknown>;
        const level = String(value.level ?? "info");
        if (input.level !== "all" && level !== input.level) return [];
        if (search && !line.toLowerCase().includes(search)) return [];
        return [{
          ts: String(value.ts ?? ""), level, source: String(value.source ?? "server"),
          requestId: value.requestId ? String(value.requestId) : null,
          msg: String(scrubValue(value.msg) ?? "").slice(0, 4000),
          stack: value.stack ? String(scrubValue(value.stack)).slice(0, 8000) : null,
        }];
      } catch { return []; }
    });
    return { items: items.slice(-input.limit).reverse(), fileAvailable: true };
  }),

  aiUsage: adminQuery.input(z.object({
    days: z.number().default(30),
  })).query(async ({ input }) => {
    const db = getDb();
    const since = new Date(Date.now() - input.days * 24 * 60 * 60 * 1000);
    const usage = await db.select().from(aiUsage).where(gte(aiUsage.createdAt, since)).orderBy(desc(aiUsage.createdAt));
    const totalTokens = usage.reduce((sum, u) => sum + (u.tokensInput || 0) + (u.tokensOutput || 0), 0);
    const totalCost = usage.reduce((sum, u) => sum + Number(u.costUsd || 0), 0);
    return { summary: { totalRequests: usage.length, totalTokens, totalCost: totalCost.toFixed(6) }, items: usage.slice(0, 100) };
  }),
});
