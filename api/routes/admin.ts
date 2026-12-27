import { Hono } from "hono";
import { requireSuperAdmin } from "../middleware/auth";
import { getDb } from "../queries/connection";
import {
  users, sessions, organizations, memberships, roles, auditLogs,
  products, suppliers, purchaseOrders, customers, salesOrders,
  datasets, dashboards, workflows, aiUsage, notifications,
} from "@db/schema";
import { eq, desc, count, sql, and, gte } from "drizzle-orm";

const admin = new Hono();

admin.use("/*", requireSuperAdmin);

// ── Platform Overview ────────────────────────────────────────
admin.get("/overview", async (c) => {
  const db = getDb();
  const [
    [userCount], [orgCount], [sessionCount], [productCount],
    [orderCount], [datasetCount], [dashboardCount], [workflowCount],
  ] = await Promise.all([
    db.select({ count: count() }).from(users),
    db.select({ count: count() }).from(organizations),
    db.select({ count: count() }).from(sessions).where(eq(sessions.revokedAt, sql`NULL`)),
    db.select({ count: count() }).from(products),
    db.select({ count: count() }).from(purchaseOrders),
    db.select({ count: count() }).from(datasets),
    db.select({ count: count() }).from(dashboards),
    db.select({ count: count() }).from(workflows),
  ]);

  const recentUsers = await db.select().from(users).orderBy(desc(users.createdAt)).limit(5);
  const recentOrgs = await db.select().from(organizations).orderBy(desc(organizations.createdAt)).limit(5);
  const recentAudit = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(10);

  return c.json({
    stats: {
      users: userCount.count,
      organizations: orgCount.count,
      activeSessions: sessionCount.count,
      products: productCount.count,
      purchaseOrders: orderCount.count,
      datasets: datasetCount.count,
      dashboards: dashboardCount.count,
      workflows: workflowCount.count,
    },
    recentUsers: recentUsers.map(u => ({ id: u.id, email: u.email, name: u.name, status: u.status, createdAt: u.createdAt })),
    recentOrganizations: recentOrgs.map(o => ({ id: o.id, name: o.name, slug: o.slug, plan: o.plan, status: o.status, createdAt: o.createdAt })),
    recentAudit: recentAudit.map(a => ({
      id: a.id,
      action: a.action,
      resourceType: a.resourceType,
      outcome: a.outcome,
      createdAt: a.createdAt,
      ipAddress: a.ipAddress,
    })),
  });
});

// ── User Management ──────────────────────────────────────────
admin.get("/users", async (c) => {
  const db = getDb();
  const page = parseInt(c.req.query("page") || "1");
  const limit = parseInt(c.req.query("limit") || "20");
  const search = c.req.query("search");

  let query = db.select().from(users).orderBy(desc(users.createdAt));
  const allUsers = await query;

  let filtered = allUsers;
  if (search) {
    const s = search.toLowerCase();
    filtered = allUsers.filter(u =>
      u.email.toLowerCase().includes(s) ||
      (u.name && u.name.toLowerCase().includes(s))
    );
  }

  const total = filtered.length;
  const start = (page - 1) * limit;
  const paginated = filtered.slice(start, start + limit);

  return c.json({
    items: paginated.map(u => ({
      id: u.id,
      email: u.email,
      name: u.name,
      status: u.status,
      emailVerified: u.emailVerified,
      mfaEnabled: u.mfaEnabled,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
    })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

admin.get("/users/:id", async (c) => {
  const db = getDb();
  const id = c.req.param("id");
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) return c.json({ error: "User not found" }, 404);

  const userSessions = await db.select().from(sessions).where(eq(sessions.userId, id)).orderBy(desc(sessions.createdAt)).limit(10);
  const userOrgs = await db.select({
    membership: memberships,
    organization: organizations,
    role: roles,
  }).from(memberships)
    .innerJoin(organizations, eq(memberships.organizationId, organizations.id))
    .innerJoin(roles, eq(memberships.roleId, roles.id))
    .where(eq(memberships.userId, id));

  return c.json({
    user: { id: user.id, email: user.email, name: user.name, status: user.status, createdAt: user.createdAt },
    sessions: userSessions.map(s => ({ id: s.id, deviceInfo: s.deviceInfo, ipAddress: s.ipAddress, expiresAt: s.expiresAt, revokedAt: s.revokedAt })),
    organizations: userOrgs.map(o => ({
      id: o.organization.id,
      name: o.organization.name,
      role: o.role.name,
      acceptedAt: o.membership.acceptedAt,
    })),
  });
});

admin.patch("/users/:id/status", async (c) => {
  const db = getDb();
  const id = c.req.param("id");
  const body = await c.req.json();
  await db.update(users).set({ status: body.status }).where(eq(users.id, id));
  return c.json({ ok: true });
});

// ── Organization Management ──────────────────────────────────
admin.get("/organizations", async (c) => {
  const db = getDb();
  const page = parseInt(c.req.query("page") || "1");
  const limit = parseInt(c.req.query("limit") || "20");

  const allOrgs = await db.select().from(organizations).orderBy(desc(organizations.createdAt));
  const total = allOrgs.length;
  const start = (page - 1) * limit;
  const paginated = allOrgs.slice(start, start + limit);

  return c.json({
    items: paginated.map(o => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      plan: o.plan,
      status: o.status,
      maxUsers: o.maxUsers,
      maxWorkspaces: o.maxWorkspaces,
      createdAt: o.createdAt,
    })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

admin.get("/organizations/:id", async (c) => {
  const db = getDb();
  const id = c.req.param("id");
  const [org] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
  if (!org) return c.json({ error: "Organization not found" }, 404);

  const orgMembers = await db.select({
    membership: memberships,
    user: users,
    role: roles,
  }).from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .innerJoin(roles, eq(memberships.roleId, roles.id))
    .where(eq(memberships.organizationId, id));

  return c.json({
    organization: org,
    members: orgMembers.map(m => ({
      id: m.user.id,
      email: m.user.email,
      name: m.user.name,
      role: m.role.name,
      acceptedAt: m.membership.acceptedAt,
    })),
  });
});

admin.patch("/organizations/:id/status", async (c) => {
  const db = getDb();
  const id = c.req.param("id");
  const body = await c.req.json();
  await db.update(organizations).set({ status: body.status }).where(eq(organizations.id, id));
  return c.json({ ok: true });
});

admin.patch("/organizations/:id/plan", async (c) => {
  const db = getDb();
  const id = c.req.param("id");
  const body = await c.req.json();
  await db.update(organizations).set({
    plan: body.plan,
    maxUsers: body.maxUsers,
    maxWorkspaces: body.maxWorkspaces,
    maxStorage: body.maxStorage,
  }).where(eq(organizations.id, id));
  return c.json({ ok: true });
});

// ── Audit Logs ───────────────────────────────────────────────
admin.get("/audit-logs", async (c) => {
  const db = getDb();
  const page = parseInt(c.req.query("page") || "1");
  const limit = parseInt(c.req.query("limit") || "50");
  const action = c.req.query("action");
  const outcome = c.req.query("outcome");

  let query = db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt));
  const allLogs = await query;

  let filtered = allLogs;
  if (action) filtered = filtered.filter(l => l.action === action);
  if (outcome) filtered = filtered.filter(l => l.outcome === outcome);

  const total = filtered.length;
  const start = (page - 1) * limit;
  const paginated = filtered.slice(start, start + limit);

  return c.json({
    items: paginated,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

// ── AI Usage ─────────────────────────────────────────────────
admin.get("/ai-usage", async (c) => {
  const db = getDb();
  const days = parseInt(c.req.query("days") || "30");
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const usage = await db.select().from(aiUsage)
    .where(gte(aiUsage.createdAt, since))
    .orderBy(desc(aiUsage.createdAt));

  const totalTokens = usage.reduce((sum, u) => sum + (u.tokensInput || 0) + (u.tokensOutput || 0), 0);
  const totalCost = usage.reduce((sum, u) => sum + Number(u.costUsd || 0), 0);

  return c.json({
    summary: { totalRequests: usage.length, totalTokens, totalCost: totalCost.toFixed(6) },
    items: usage.slice(0, 100),
  });
});

// ── System Config ────────────────────────────────────────────
admin.get("/system-config", async (c) => {
  const db = getDb();
  const configs = await db.select().from(sql`system_config`);
  return c.json({ items: configs });
});

// ── Feature Flags ────────────────────────────────────────────
admin.get("/feature-flags", async (c) => {
  const db = getDb();
  const flags = await db.select().from(sql`feature_flags`);
  return c.json({ items: flags });
});

export default admin;
