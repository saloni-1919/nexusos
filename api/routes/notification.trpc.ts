import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { notifications } from "@db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

export const notificationRouter = createRouter({
  list: authedQuery.input(z.object({
    unreadOnly: z.boolean().default(false),
    limit: z.number().default(20),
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
  })).mutation(async ({ input }) => {
    const db = getDb();
    await db.update(notifications).set({ isRead: true, readAt: new Date() }).where(eq(notifications.id, input.id));
    return { ok: true };
  }),

  markAllRead: authedMutation.mutation(async ({ ctx }) => {
    const db = getDb();
    await db.update(notifications).set({ isRead: true, readAt: new Date() }).where(eq(notifications.userId, ctx.auth.user!.id));
    return { ok: true };
  }),

  create: authedMutation.input(z.object({
    userId: z.string(),
    type: z.enum(["info", "warning", "error", "success", "approval", "system"]),
    category: z.string(),
    title: z.string(),
    body: z.string().optional(),
    actionUrl: z.string().optional(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    const id = createId();
    await db.insert(notifications).values({ id, ...input, organizationId: input.userId }); // simplified
    return { id };
  }),
});
