import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { requireAuth, type AuthContext } from "../middleware/auth";
import { subscribeToNotifications } from "../services/notifications";

export const notificationRoutes = new Hono<{ Variables: { auth: AuthContext } }>();

notificationRoutes.get("/stream", requireAuth, (c) => {
  const userId = c.get("auth").user!.id;
  return streamSSE(c, async (stream) => {
    let closed = false;
    const unsubscribe = subscribeToNotifications(userId, (notification) => {
      if (!closed) void stream.writeSSE({ event: "notification", data: JSON.stringify(notification), id: notification.id });
    });
    stream.onAbort(() => { closed = true; unsubscribe(); });
    await stream.writeSSE({ event: "connected", data: JSON.stringify({ ok: true, ts: Date.now() }) });
    while (!closed && !stream.aborted) {
      await stream.sleep(20000);
      if (!closed && !stream.aborted) await stream.writeSSE({ event: "heartbeat", data: "{}", id: crypto.randomUUID() });
    }
    unsubscribe();
  });
});
