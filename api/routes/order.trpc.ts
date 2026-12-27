import { z } from "zod";
import { createRouter, publicQuery, publicMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { purchaseOrders, workspaces, products, events, dismissedAlerts } from "@db/schema";
import { eq, and, desc, lt } from "drizzle-orm";

const MAX_EVENTS = 30;

function nowHHMMSS(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

async function appendEvent(db: any, workspaceId: string, text: string, tone: "info" | "ok" | "warn") {
  await db.insert(events).values({ workspaceId, at: nowHHMMSS(), text, tone });
  const kept = await db.select({ pk: events.pk }).from(events).where(eq(events.workspaceId, workspaceId)).orderBy(desc(events.pk)).limit(MAX_EVENTS);
  if (kept.length === MAX_EVENTS) {
    const minKeptPk = kept[kept.length - 1].pk;
    await db.delete(events).where(and(eq(events.workspaceId, workspaceId), lt(events.pk, minKeptPk)));
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const orderRouter = createRouter({
  list: publicQuery.input(z.object({ workspaceId: z.string() })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(purchaseOrders).where(eq(purchaseOrders.workspaceId, input.workspaceId)).orderBy(purchaseOrders.id);
  }),

  get: publicQuery.input(z.object({ workspaceId: z.string(), orderId: z.string() })).query(async ({ input }) => {
    const db = getDb();
    const [order] = await db.select().from(purchaseOrders).where(
      and(eq(purchaseOrders.workspaceId, input.workspaceId), eq(purchaseOrders.id, input.orderId))
    ).limit(1);
    if (!order) throw new Error("Order not found");
    return order;
  }),

  create: publicMutation.input(z.object({
    workspaceId: z.string(),
    supplierId: z.string(),
    productSku: z.string(),
    qty: z.number().int().positive(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    const [supplier] = await db.select().from(products).where(
      and(eq(products.workspaceId, input.workspaceId), eq(products.supplierId, input.supplierId))
    ).limit(1);
    if (!supplier) throw new Error("Unknown supplier");
    const [product] = await db.select().from(products).where(
      and(eq(products.workspaceId, input.workspaceId), eq(products.sku, input.productSku))
    ).limit(1);
    if (!product) throw new Error("Unknown product");

    const order = await db.transaction(async (tx) => {
      const [ws] = await tx.select().from(workspaces).where(eq(workspaces.id, input.workspaceId)).for("update").limit(1);
      const id = `PO-${ws.nextPoNum}`;
      const total = round2(input.qty * product.unitCost);
      await tx.insert(purchaseOrders).values({
        workspaceId: input.workspaceId,
        id,
        supplierId: input.supplierId,
        productSku: input.productSku,
        qty: input.qty,
        status: "pending",
        createdAt: nowHHMMSS(),
        total,
      });
      await tx.update(workspaces).set({ nextPoNum: ws.nextPoNum + 1 }).where(eq(workspaces.id, input.workspaceId));
      await appendEvent(tx, input.workspaceId, `${id} created — awaiting approval`, "info");
      const [row] = await tx.select().from(purchaseOrders).where(and(eq(purchaseOrders.workspaceId, input.workspaceId), eq(purchaseOrders.id, id))).limit(1);
      return row;
    });
    return order;
  }),

  approve: publicMutation.input(z.object({ workspaceId: z.string(), orderId: z.string() })).mutation(async ({ input }) => {
    const db = getDb();
    const result = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(purchaseOrders).where(
        and(eq(purchaseOrders.workspaceId, input.workspaceId), eq(purchaseOrders.id, input.orderId))
      ).for("update").limit(1);
      if (!order) throw new Error("Order not found");
      if (order.status !== "pending") throw new Error(`Order is ${order.status}, not pending`);
      await tx.update(purchaseOrders).set({ status: "approved" }).where(
        and(eq(purchaseOrders.workspaceId, input.workspaceId), eq(purchaseOrders.id, input.orderId))
      );
      await appendEvent(tx, input.workspaceId, `${input.orderId} approved`, "ok");
      return { ...order, status: "approved" as const };
    });
    return result;
  }),

  receive: publicMutation.input(z.object({ workspaceId: z.string(), orderId: z.string() })).mutation(async ({ input }) => {
    const db = getDb();
    const result = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(purchaseOrders).where(
        and(eq(purchaseOrders.workspaceId, input.workspaceId), eq(purchaseOrders.id, input.orderId))
      ).for("update").limit(1);
      if (!order) throw new Error("Order not found");
      if (order.status !== "approved") throw new Error(`Order is ${order.status}, not approved`);
      const [product] = await tx.select().from(products).where(
        and(eq(products.workspaceId, input.workspaceId), eq(products.sku, order.productSku))
      ).for("update").limit(1);
      if (!product) throw new Error("Product missing");
      const newStock = product.stock + order.qty;
      await tx.update(purchaseOrders).set({ status: "received" }).where(
        and(eq(purchaseOrders.workspaceId, input.workspaceId), eq(purchaseOrders.id, input.orderId))
      );
      await tx.update(products).set({ stock: newStock }).where(
        and(eq(products.workspaceId, input.workspaceId), eq(products.sku, order.productSku))
      );
      if (newStock >= product.reorderPoint) {
        await tx.delete(dismissedAlerts).where(
          and(eq(dismissedAlerts.workspaceId, input.workspaceId), eq(dismissedAlerts.sku, order.productSku))
        );
      }
      await appendEvent(tx, input.workspaceId, `${input.orderId} received — ${order.productSku} stock +${order.qty}`, "ok");
      return { ...order, status: "received" as const };
    });
    return result;
  }),
});
