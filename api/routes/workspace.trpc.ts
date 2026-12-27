import { z } from "zod";
import { createRouter, publicQuery, publicMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { workspaces, suppliers, products, purchaseOrders, events, dismissedAlerts } from "@db/schema";
import { eq, and, asc, desc, inArray, lt } from "drizzle-orm";

const SEED_SUPPLIERS = [
  { id: "SUP-01", name: "Nordvik Components" },
  { id: "SUP-02", name: "Atlas Packaging Co" },
  { id: "SUP-03", name: "Meridian Metals" },
];

const SEED_PRODUCTS = [
  { sku: "WDG-A", name: "Widget A", stock: 34, reorderPoint: 50, unitCost: 42.0, supplierId: "SUP-01" },
  { sku: "WDG-B", name: "Widget B", stock: 120, reorderPoint: 60, unitCost: 28.5, supplierId: "SUP-01" },
  { sku: "GDG-X", name: "Gadget X", stock: 12, reorderPoint: 40, unitCost: 96.75, supplierId: "SUP-03" },
  { sku: "CMP-Z", name: "Component Z", stock: 210, reorderPoint: 80, unitCost: 11.2, supplierId: "SUP-02" },
];

const SEED_ORDERS = [
  { id: "PO-1018", supplierId: "SUP-01", productSku: "WDG-B", qty: 100, status: "approved" as const, source: "seed" as const, createdAt: "09:05:22", total: 2850.0 },
  { id: "PO-1019", supplierId: "SUP-03", productSku: "GDG-X", qty: 40, status: "pending" as const, source: "seed" as const, createdAt: "10:03:15", total: 3870.0 },
];

const SEED_EVENTS = [
  { at: "09:12:40", text: "PO-1018 approved by Finance", tone: "ok" as const },
  { at: "10:03:15", text: "PO-1019 created — awaiting approval", tone: "info" as const },
];

const SEED_NEXT_PO_NUM = 1020;
const MAX_EVENTS = 30;

function nowHHMMSS(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

async function clearWorkspaceData(db: any, workspaceId: string) {
  await db.delete(suppliers).where(eq(suppliers.workspaceId, workspaceId));
  await db.delete(products).where(eq(products.workspaceId, workspaceId));
  await db.delete(purchaseOrders).where(eq(purchaseOrders.workspaceId, workspaceId));
  await db.delete(events).where(eq(events.workspaceId, workspaceId));
  await db.delete(dismissedAlerts).where(eq(dismissedAlerts.workspaceId, workspaceId));
}

async function seedWorkspaceData(db: any, workspaceId: string) {
  await clearWorkspaceData(db, workspaceId);
  await db.insert(suppliers).values(SEED_SUPPLIERS.map((s) => ({ ...s, workspaceId })));
  await db.insert(products).values(SEED_PRODUCTS.map((p) => ({ ...p, workspaceId })));
  await db.insert(purchaseOrders).values(SEED_ORDERS.map((o) => ({ ...o, workspaceId })));
  await db.insert(events).values(SEED_EVENTS.map((e) => ({ ...e, workspaceId })));
  await db.update(workspaces).set({ nextPoNum: SEED_NEXT_PO_NUM }).where(eq(workspaces.id, workspaceId));
}

async function appendEvent(db: any, workspaceId: string, text: string, tone: "info" | "ok" | "warn") {
  await db.insert(events).values({ workspaceId, at: nowHHMMSS(), text, tone });
  const kept = await db.select({ pk: events.pk }).from(events).where(eq(events.workspaceId, workspaceId)).orderBy(desc(events.pk)).limit(MAX_EVENTS);
  if (kept.length === MAX_EVENTS) {
    const minKeptPk = kept[kept.length - 1].pk;
    await db.delete(events).where(and(eq(events.workspaceId, workspaceId), lt(events.pk, minKeptPk)));
  }
}

async function getState(db: any, workspaceId: string) {
  const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  if (!ws) return null;
  const [sups, prods, orders, evs, dismissed] = await Promise.all([
    db.select().from(suppliers).where(eq(suppliers.workspaceId, workspaceId)).orderBy(asc(suppliers.pk)),
    db.select().from(products).where(eq(products.workspaceId, workspaceId)).orderBy(asc(products.pk)),
    db.select().from(purchaseOrders).where(eq(purchaseOrders.workspaceId, workspaceId)).orderBy(asc(purchaseOrders.pk)),
    db.select().from(events).where(eq(events.workspaceId, workspaceId)).orderBy(desc(events.pk)).limit(MAX_EVENTS),
    db.select().from(dismissedAlerts).where(eq(dismissedAlerts.workspaceId, workspaceId)).orderBy(asc(dismissedAlerts.pk)),
  ]);
  return {
    suppliers: sups.map((s: any) => ({ id: s.id, name: s.name })),
    products: prods.map((p: any) => ({ sku: p.sku, name: p.name, stock: p.stock, reorderPoint: p.reorderPoint, unitCost: p.unitCost, supplierId: p.supplierId })),
    orders: orders.map((o: any) => ({ id: o.id, supplierId: o.supplierId, productSku: o.productSku, qty: o.qty, status: o.status, createdAt: o.createdAt, total: o.total })),
    events: evs.map((e: any) => ({ at: e.at, text: e.text, tone: e.tone })),
    dismissedAlerts: dismissed.map((d: any) => d.sku),
    nextPoNum: ws.nextPoNum,
  };
}

export const workspaceRouter = createRouter({
  create: publicMutation.mutation(async () => {
    const db = getDb();
    const id = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(workspaces).values({ id, nextPoNum: SEED_NEXT_PO_NUM });
      await seedWorkspaceData(tx, id);
    });
    const state = await getState(db, id);
    return { id, state };
  }),

  get: publicQuery.input(z.object({ id: z.string() })).query(async ({ input }) => {
    const db = getDb();
    const state = await getState(db, input.id);
    if (!state) throw new Error("Workspace not found");
    return state;
  }),

  reset: publicMutation.input(z.object({ id: z.string() })).mutation(async ({ input }) => {
    const db = getDb();
    const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, input.id)).limit(1);
    if (!ws) throw new Error("Workspace not found");
    await db.transaction(async (tx) => {
      await seedWorkspaceData(tx, input.id);
      await appendEvent(tx, input.id, "Workspace reset to demo dataset", "info");
    });
    return getState(db, input.id);
  }),
});
