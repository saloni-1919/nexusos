import { z } from "zod";
import { createRouter, publicQuery, publicMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { products, purchaseOrders, workspaces, events, dismissedAlerts } from "@db/schema";
import { eq, and, desc, inArray, lt } from "drizzle-orm";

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

export const productRouter = createRouter({
  list: publicQuery.input(z.object({ workspaceId: z.string() })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(products).where(eq(products.workspaceId, input.workspaceId)).orderBy(products.sku);
  }),

  get: publicQuery.input(z.object({ workspaceId: z.string(), sku: z.string() })).query(async ({ input }) => {
    const db = getDb();
    const [product] = await db.select().from(products).where(and(eq(products.workspaceId, input.workspaceId), eq(products.sku, input.sku))).limit(1);
    if (!product) throw new Error("Product not found");
    return product;
  }),

  reorder: publicMutation.input(z.object({ workspaceId: z.string(), sku: z.string() })).mutation(async ({ input }) => {
    const db = getDb();
    const [product] = await db.select().from(products).where(and(eq(products.workspaceId, input.workspaceId), eq(products.sku, input.sku))).limit(1);
    if (!product) throw new Error("Product not found");
    if (product.stock >= product.reorderPoint) {
      throw new Error(`Stock (${product.stock}) is not below reorder point (${product.reorderPoint})`);
    }
    const open = await db.select({ id: purchaseOrders.id }).from(purchaseOrders).where(
      and(
        eq(purchaseOrders.workspaceId, input.workspaceId),
        eq(purchaseOrders.productSku, input.sku),
        inArray(purchaseOrders.status, ["pending", "approved"]),
        inArray(purchaseOrders.source, ["manual", "reorder"]),
      )
    ).limit(1);
    if (open.length > 0) throw new Error(`Open PO already exists: ${open[0].id}`);

    const qty = Math.max(product.reorderPoint * 2 - product.stock, 1);
    const order = await db.transaction(async (tx) => {
      const [ws] = await tx.select().from(workspaces).where(eq(workspaces.id, input.workspaceId)).for("update").limit(1);
      const id = `PO-${ws.nextPoNum}`;
      const total = round2(qty * product.unitCost);
      await tx.insert(purchaseOrders).values({
        workspaceId: input.workspaceId,
        id,
        supplierId: product.supplierId,
        productSku: input.sku,
        qty,
        status: "pending",
        source: "reorder",
        createdAt: nowHHMMSS(),
        total,
      });
      await tx.update(workspaces).set({ nextPoNum: ws.nextPoNum + 1 }).where(eq(workspaces.id, input.workspaceId));
      await appendEvent(tx, input.workspaceId, `Auto-reorder ${id} created for ${input.sku} (${qty} units)`, "info");
      const [row] = await tx.select().from(purchaseOrders).where(and(eq(purchaseOrders.workspaceId, input.workspaceId), eq(purchaseOrders.id, id))).limit(1);
      return row;
    });
    return { order, product };
  }),

  dismissAlert: publicMutation.input(z.object({ workspaceId: z.string(), sku: z.string() })).mutation(async ({ input }) => {
    const db = getDb();
    const [product] = await db.select({ sku: products.sku }).from(products).where(and(eq(products.workspaceId, input.workspaceId), eq(products.sku, input.sku))).limit(1);
    if (!product) throw new Error("Product not found");
    await db.transaction(async (tx) => {
      await tx.insert(dismissedAlerts).values({ workspaceId: input.workspaceId, sku: input.sku }).onDuplicateKeyUpdate({ set: { sku: input.sku } });
      await appendEvent(tx, input.workspaceId, `Low-stock alert dismissed for ${input.sku}`, "info");
    });
    return { success: true };
  }),
});
