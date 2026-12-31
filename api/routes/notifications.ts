import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { requireAuth, type AuthContext } from "../middleware/auth";
import { replayNotificationEvents, subscribeToNotifications, type RealtimeEvent } from "../services/notifications";

export const notificationRoutes = new Hono<{ Variables: { auth: AuthContext } }>();

notificationRoutes.get("/stream", requireAuth, (c) => {
  const userId = c.get("auth").user!.id;
  const lastEventHeader = c.req.header("Last-Event-ID");
  const lastEventId = lastEventHeader && /^\d+$/.test(lastEventHeader) ? Number(lastEventHeader) : null;
  return streamSSE(c, async (stream) => {
    let closed = false;
    const seen = new Set<string>();
    const send = (event: RealtimeEvent) => {
      if (closed || seen.has(event.notification.id)) return;
      seen.add(event.notification.id);
      void stream.writeSSE({
        event: "notification",
        data: JSON.stringify(event.notification),
        id: event.eventId > 0 ? String(event.eventId) : undefined,
      });
    };
    const unsubscribe = subscribeToNotifications(userId, send);
    stream.onAbort(() => { closed = true; unsubscribe(); });
    if (lastEventId !== null) {
      const replay = await replayNotificationEvents(userId, lastEventId, 500);
      replay.forEach(send);
    }
    await stream.writeSSE({ event: "connected", data: JSON.stringify({ ok: true, transport: "shared-db", ts: Date.now() }) });
    while (!closed && !stream.aborted) {
      await stream.sleep(20000);
      if (!closed && !stream.aborted) await stream.writeSSE({ event: "heartbeat", data: "{}" });
    }
    unsubscribe();
  });
});
