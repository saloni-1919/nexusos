import { EventEmitter } from "node:events";
import { and, asc, desc, eq, gt, lt } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { notificationEvents, notifications } from "@db/schema";
import { getDb } from "../queries/connection";
import { log } from "../lib/logger";

export type RealtimeNotification = {
  id: string; userId: string; organizationId: string;
  type: "info" | "warning" | "error" | "success" | "approval" | "system";
  category: string; title: string; body?: string; actionUrl?: string; createdAt: Date;
};
export type RealtimeEvent = { eventId: number; notification: RealtimeNotification };

const globalHub = globalThis as typeof globalThis & {
  __nexusNotificationHub?: EventEmitter;
  __nexusNotificationCursor?: number;
  __nexusNotificationTimer?: ReturnType<typeof setInterval>;
  __nexusNotificationPolling?: boolean;
  __nexusNotificationRecent?: Map<string, number>;
};
const hub = globalHub.__nexusNotificationHub ?? new EventEmitter();
hub.setMaxListeners(500);
globalHub.__nexusNotificationHub = hub;
const recent = globalHub.__nexusNotificationRecent ?? new Map<string, number>();
globalHub.__nexusNotificationRecent = recent;

function deliver(event: RealtimeEvent) {
  const key = event.notification.id;
  if (recent.has(key)) return;
  recent.set(key, Date.now());
  if (recent.size > 10_000) {
    const threshold = Date.now() - 60 * 60 * 1000;
    for (const [id, createdAt] of recent) {
      if (createdAt < threshold || recent.size > 10_000) recent.delete(id);
      if (recent.size <= 10_000) break;
    }
  }
  hub.emit(`notification:${event.notification.userId}`, event);
}

export function subscribeToNotifications(userId: string, listener: (event: RealtimeEvent) => void) {
  const event = `notification:${userId}`;
  hub.on(event, listener);
  return () => hub.off(event, listener);
}

export function publishNotification(notification: RealtimeNotification, eventId = 0) {
  deliver({ eventId, notification });
}

function fromRow(row: typeof notificationEvents.$inferSelect): RealtimeEvent {
  const payload = row.payload as unknown as Omit<RealtimeNotification, "createdAt"> & { createdAt: string | Date };
  return {
    eventId: row.id,
    notification: { ...payload, createdAt: new Date(payload.createdAt) },
  };
}

export async function latestNotificationEventId() {
  const [latest] = await getDb().select({ id: notificationEvents.id }).from(notificationEvents)
    .orderBy(desc(notificationEvents.id)).limit(1);
  return latest?.id ?? 0;
}

export async function replayNotificationEvents(userId: string, afterId: number, limit = 100) {
  const rows = await getDb().select().from(notificationEvents).where(and(
    eq(notificationEvents.userId, userId), gt(notificationEvents.id, Math.max(0, afterId)),
  )).orderBy(asc(notificationEvents.id)).limit(Math.min(500, Math.max(1, limit)));
  return rows.map(fromRow);
}

export async function pollSharedNotifications() {
  const db = getDb();
  if (globalHub.__nexusNotificationCursor === undefined) {
    globalHub.__nexusNotificationCursor = await latestNotificationEventId();
  }
  let processed = 0;
  while (processed < 2_000) {
    const rows = await db.select().from(notificationEvents)
      .where(gt(notificationEvents.id, globalHub.__nexusNotificationCursor))
      .orderBy(asc(notificationEvents.id)).limit(500);
    if (!rows.length) break;
    for (const row of rows) {
      globalHub.__nexusNotificationCursor = row.id;
      deliver(fromRow(row));
      processed += 1;
    }
    if (rows.length < 500) break;
  }
  return processed;
}

export async function pruneNotificationEvents(olderThan = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)) {
  const result = await getDb().delete(notificationEvents).where(lt(notificationEvents.createdAt, olderThan));
  return Number(result[0]?.affectedRows ?? 0);
}

export function startSharedNotificationTransport() {
  if (globalHub.__nexusNotificationTimer) return;
  let cycles = 0;
  const poll = async () => {
    if (globalHub.__nexusNotificationPolling) return;
    globalHub.__nexusNotificationPolling = true;
    try {
      await pollSharedNotifications();
      cycles += 1;
      if (cycles % 300 === 0) await pruneNotificationEvents();
    } catch (error) {
      if (cycles % 30 === 0) log.error("shared notification poll failed", { error: error instanceof Error ? error.message : String(error) });
    } finally {
      globalHub.__nexusNotificationPolling = false;
    }
  };
  globalHub.__nexusNotificationTimer = setInterval(() => { void poll(); }, 1_000);
  globalHub.__nexusNotificationTimer.unref();
  void poll();
}

export async function createNotification(input: Omit<RealtimeNotification, "id" | "createdAt">) {
  const id = createId();
  const notification = { ...input, id, createdAt: new Date() };
  const db = getDb();
  let eventId = 0;
  await db.transaction(async (tx) => {
    await tx.insert(notifications).values({ ...input, id });
    const [event] = await tx.insert(notificationEvents).values({
      notificationId: id,
      userId: input.userId,
      organizationId: input.organizationId,
      payload: notification,
    }).$returningId();
    eventId = event.id;
  });
  publishNotification(notification, eventId);
  return notification;
}
