import { EventEmitter } from "node:events";
import { createId } from "@paralleldrive/cuid2";
import { notifications } from "@db/schema";
import { getDb } from "../queries/connection";

export type RealtimeNotification = {
  id: string; userId: string; organizationId: string;
  type: "info" | "warning" | "error" | "success" | "approval" | "system";
  category: string; title: string; body?: string; actionUrl?: string; createdAt: Date;
};

const globalHub = globalThis as typeof globalThis & { __nexusNotificationHub?: EventEmitter };
const hub = globalHub.__nexusNotificationHub ?? new EventEmitter();
hub.setMaxListeners(200);
globalHub.__nexusNotificationHub = hub;

export function subscribeToNotifications(userId: string, listener: (notification: RealtimeNotification) => void) {
  const event = `notification:${userId}`;
  hub.on(event, listener);
  return () => hub.off(event, listener);
}

export function publishNotification(notification: RealtimeNotification) {
  hub.emit(`notification:${notification.userId}`, notification);
}

export async function createNotification(input: Omit<RealtimeNotification, "id" | "createdAt">) {
  const id = createId();
  await getDb().insert(notifications).values({ ...input, id });
  const notification = { ...input, id, createdAt: new Date() };
  publishNotification(notification);
  return notification;
}
