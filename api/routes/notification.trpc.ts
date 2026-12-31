import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { notifications } from "@db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { createNotification } from "../services/notifications";
import { assertOrganizationMember } from "../services/tenant";
import { TRPCError } from "@trpc/server";

export const notificationRouter = createRouter({
  list: authedQuery.input(z.object({
    unreadOnly: z.boolean().default(false),
    limit: z.number().int().min(1).max(100).default(20),
  })).query(async ({ input, ctx }) => {
    const db = getDb();
    let query = db.select().from(notifications)
      .where(eq(notifications.userId, ctx.auth.user!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(input.limit);
    if (input.unreadOnly) {
      query = db.select().from(notifications)
        .where(and(eq(notifications.userId, ctx.auth.user!.id), eq(notifications.isRead, false)))
        .orderBy(desc(notifications.createdAt))
        .limit(input.limit);
    }
    return query;
  }),

  unreadCount: authedQuery.query(async ({ ctx }) => {
    const db = getDb();
    const result = await db.select({ count: sql<number>`count(*)` }).from(notifications)
      .where(and(eq(notifications.userId, ctx.auth.user!.id), eq(notifications.isRead, false)));
    return { count: result[0]?.count ?? 0 };
  }),

  markRead: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [notification] = await db.select({ id: notifications.id }).from(notifications)
      .where(and(eq(notifications.id, input.id), eq(notifications.userId, ctx.auth.user!.id))).limit(1);
    if (!notification) throw new TRPCError({ code: "NOT_FOUND", message: "Notification not found" });
    await db.update(notifications).set({ isRead: true, readAt: new Date() })
      .where(eq(notifications.id, notification.id));
    return { ok: true };
  }),

  markAllRead: authedMutation.mutation(async ({ ctx }) => {
    const db = getDb();
    await db.update(notifications).set({ isRead: true, readAt: new Date() }).where(eq(notifications.userId, ctx.auth.user!.id));
    return { ok: true };
  }),

  create: authedMutation.input(z.object({
    userId: z.string().min(1),
    organizationId: z.string().min(1),
    type: z.enum(["info", "warning", "error", "success", "approval", "system"]),
    category: z.string().min(1).max(50),
    title: z.string().min(1).max(255),
    body: z.string().max(5000).optional(),
    actionUrl: z.string().max(1000).optional(),
  })).mutation(async ({ input, ctx }) => {
    await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    await assertOrganizationMember(input.userId, input.organizationId);
    const notification = await createNotification(input);
    return { id: notification.id };
  }),
});
