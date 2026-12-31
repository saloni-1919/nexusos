import { Hono } from "hono";
import { and, asc, desc, eq, inArray, lt } from "drizzle-orm";
import { getDb } from "../queries/connection";
import {
  demoWorkspaces as workspaces,
  demoSuppliers as suppliers,
  demoProducts as products,
  demoOrders as purchaseOrders,
  events,
  dismissedAlerts,
  pilotRequests,
} from "@db/schema";

// ---------------------------------------------------------------------------
// NexusOS REST API — anonymous-workspace operations core + pilot intake.
// Plain REST (not tRPC): the caller is an external cross-origin SPA.
// Error envelope everywhere: { error: { code, message } }.
// ---------------------------------------------------------------------------

export const nexusRoutes = new Hono();

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type AnyDb = Db | Tx;

function nowHHMMSS(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function apiError(code: string, message: string) {
  return { error: { code, message } };
}

// ----- seed data ------------------------------------------------------------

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

// ----- helpers ---------------------------------------------------------------

async function clearWorkspaceData(db: AnyDb, workspaceId: string) {
  await db.delete(suppliers).where(eq(suppliers.workspaceId, workspaceId));
  await db.delete(products).where(eq(products.workspaceId, workspaceId));
  await db.delete(purchaseOrders).where(eq(purchaseOrders.workspaceId, workspaceId));
  await db.delete(events).where(eq(events.workspaceId, workspaceId));
  await db.delete(dismissedAlerts).where(eq(dismissedAlerts.workspaceId, workspaceId));
}

async function seedWorkspaceData(db: AnyDb, workspaceId: string) {
  await clearWorkspaceData(db, workspaceId);
  await db
    .insert(suppliers)
    .values(SEED_SUPPLIERS.map((s) => ({ ...s, workspaceId })));
  await db
    .insert(products)
    .values(SEED_PRODUCTS.map((p) => ({ ...p, workspaceId })));
  await db
    .insert(purchaseOrders)
    .values(SEED_ORDERS.map((o) => ({ ...o, workspaceId })));
  // Insert oldest first so ascending pk = chronological order.
  await db
    .insert(events)
    .values(SEED_EVENTS.map((e) => ({ ...e, workspaceId })));
  await db
    .update(workspaces)
    .set({ nextPoNum: SEED_NEXT_PO_NUM })
    .where(eq(workspaces.id, workspaceId));
}

async function appendEvent(db: AnyDb, workspaceId: string, text: string, tone: "info" | "ok" | "warn") {
  await db.insert(events).values({ workspaceId, at: nowHHMMSS(), text, tone });
  // Keep only the newest MAX_EVENTS rows (pk is monotonic).
  const kept = await db
    .select({ pk: events.pk })
    .from(events)
    .where(eq(events.workspaceId, workspaceId))
    .orderBy(desc(events.pk))
    .limit(MAX_EVENTS);
  if (kept.length === MAX_EVENTS) {
    const minKeptPk = kept[kept.length - 1].pk;
    await db
      .delete(events)
      .where(and(eq(events.workspaceId, workspaceId), lt(events.pk, minKeptPk)));
  }
}

async function getState(db: AnyDb, workspaceId: string) {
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
    suppliers: sups.map((s) => ({ id: s.id, name: s.name })),
    products: prods.map((p) => ({
      sku: p.sku,
      name: p.name,
      stock: p.stock,
      reorderPoint: p.reorderPoint,
      unitCost: p.unitCost,
      supplierId: p.supplierId,
    })),
    orders: orders.map((o) => ({
      id: o.id,
      supplierId: o.supplierId,
      productSku: o.productSku,
      qty: o.qty,
      status: o.status,
      createdAt: o.createdAt,
      total: o.total,
    })),
    events: evs.map((e) => ({ at: e.at, text: e.text, tone: e.tone })),
    dismissedAlerts: dismissed.map((d) => d.sku),
    nextPoNum: ws.nextPoNum,
  };
}

function orderJson(o: typeof purchaseOrders.$inferSelect) {
  return {
    id: o.id,
    supplierId: o.supplierId,
    productSku: o.productSku,
    qty: o.qty,
    status: o.status,
    createdAt: o.createdAt,
    total: o.total,
  };
}

async function workspaceExists(db: AnyDb, id: string): Promise<boolean> {
  const [ws] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, id)).limit(1);
  return !!ws;
}

async function readJsonBody(c: { req: { json: () => Promise<unknown> } }): Promise<Record<string, unknown> | null> {
  try {
    const body = await c.req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
    return null;
  } catch {
    return null;
  }
}

// ----- routes ----------------------------------------------------------------

nexusRoutes.get("/health", (c) => c.json({ ok: true }, 200));

// Create + seed a workspace.
nexusRoutes.post("/workspaces", async (c) => {
  const db = getDb();
  const id = crypto.randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(workspaces).values({ id, nextPoNum: SEED_NEXT_PO_NUM });
    await seedWorkspaceData(tx, id);
  });
  const state = await getState(db, id);
  return c.json({ id, state }, 201);
});

// Full workspace state.
nexusRoutes.get("/workspaces/:id", async (c) => {
  const db = getDb();
  const state = await getState(db, c.req.param("id"));
  if (!state) return c.json(apiError("WORKSPACE_NOT_FOUND", "Unknown workspace id"), 404);
  return c.json(state, 200);
});

// Re-seed the workspace.
nexusRoutes.post("/workspaces/:id/reset", async (c) => {
  const db = getDb();
  const id = c.req.param("id");
  if (!(await workspaceExists(db, id))) {
    return c.json(apiError("WORKSPACE_NOT_FOUND", "Unknown workspace id"), 404);
  }
  await db.transaction(async (tx) => {
    await seedWorkspaceData(tx, id);
    await appendEvent(tx, id, "Workspace reset to demo dataset", "info");
  });
  const state = await getState(db, id);
  return c.json({ state }, 200);
});

// Create a purchase order.
nexusRoutes.post("/workspaces/:id/orders", async (c) => {
  const db = getDb();
  const workspaceId = c.req.param("id");
  if (!(await workspaceExists(db, workspaceId))) {
    return c.json(apiError("WORKSPACE_NOT_FOUND", "Unknown workspace id"), 404);
  }
  const body = await readJsonBody(c);
  if (!body) return c.json(apiError("INVALID_BODY", "Request body must be a JSON object"), 400);
  const { supplierId, productSku, qty } = body;
  if (typeof supplierId !== "string" || !supplierId || typeof productSku !== "string" || !productSku) {
    return c.json(apiError("INVALID_BODY", "supplierId and productSku are required strings"), 400);
  }
  if (typeof qty !== "number" || !Number.isInteger(qty) || qty <= 0) {
    return c.json(apiError("INVALID_QTY", "qty must be a positive integer"), 400);
  }
  const [supplier] = await db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.workspaceId, workspaceId), eq(suppliers.id, supplierId)))
    .limit(1);
  if (!supplier) return c.json(apiError("UNKNOWN_SUPPLIER", `Unknown supplier: ${supplierId}`), 400);
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.workspaceId, workspaceId), eq(products.sku, productSku)))
    .limit(1);
  if (!product) return c.json(apiError("UNKNOWN_PRODUCT", `Unknown product: ${productSku}`), 400);

  const order = await db.transaction(async (tx) => {
    // Lock the workspace row so concurrent PO ids stay sequential.
    const [ws] = await tx.select().from(workspaces).where(eq(workspaces.id, workspaceId)).for("update").limit(1);
    const id = `PO-${ws.nextPoNum}`;
    const total = round2(qty * product.unitCost);
    await tx.insert(purchaseOrders).values({
      workspaceId,
      id,
      supplierId,
      productSku,
      qty,
      status: "pending",
      createdAt: nowHHMMSS(),
      total,
    });
    await tx.update(workspaces).set({ nextPoNum: ws.nextPoNum + 1 }).where(eq(workspaces.id, workspaceId));
    await appendEvent(tx, workspaceId, `${id} created — awaiting approval`, "info");
    const [row] = await tx
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.id, id)))
      .limit(1);
    return row;
  });
  const state = await getState(db, workspaceId);
  return c.json({ order: orderJson(order), state }, 201);
});

// Approve a pending order.
nexusRoutes.post("/workspaces/:id/orders/:orderId/approve", async (c) => {
  const db = getDb();
  const workspaceId = c.req.param("id");
  const orderId = c.req.param("orderId");
  if (!(await workspaceExists(db, workspaceId))) {
    return c.json(apiError("WORKSPACE_NOT_FOUND", "Unknown workspace id"), 404);
  }
  const result = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.id, orderId)))
      .for("update")
      .limit(1);
    if (!order) return { error: apiError("ORDER_NOT_FOUND", `Unknown order: ${orderId}`), status: 404 as const };
    if (order.status !== "pending") {
      return { error: apiError("INVALID_STATE", `Order ${orderId} is ${order.status}, not pending`), status: 409 as const };
    }
    await tx
      .update(purchaseOrders)
      .set({ status: "approved" })
      .where(and(eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.id, orderId)));
    await appendEvent(tx, workspaceId, `${orderId} approved`, "ok");
    return { order: { ...order, status: "approved" as const } };
  });
  if ("error" in result) return c.json(result.error, result.status);
  const state = await getState(db, workspaceId);
  return c.json({ order: orderJson(result.order), state }, 200);
});

// Receive an approved order — atomic: status + stock increment + alert re-arm.
nexusRoutes.post("/workspaces/:id/orders/:orderId/receive", async (c) => {
  const db = getDb();
  const workspaceId = c.req.param("id");
  const orderId = c.req.param("orderId");
  if (!(await workspaceExists(db, workspaceId))) {
    return c.json(apiError("WORKSPACE_NOT_FOUND", "Unknown workspace id"), 404);
  }
  const result = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.id, orderId)))
      .for("update")
      .limit(1);
    if (!order) return { error: apiError("ORDER_NOT_FOUND", `Unknown order: ${orderId}`), status: 404 as const };
    if (order.status !== "approved") {
      return { error: apiError("INVALID_STATE", `Order ${orderId} is ${order.status}, not approved`), status: 409 as const };
    }
    const [product] = await tx
      .select()
      .from(products)
      .where(and(eq(products.workspaceId, workspaceId), eq(products.sku, order.productSku)))
      .for("update")
      .limit(1);
    if (!product) {
      // Data integrity failure — abort the whole transaction, no partial apply.
      throw new Error(`Product ${order.productSku} missing for workspace ${workspaceId}`);
    }
    const newStock = product.stock + order.qty;
    await tx
      .update(purchaseOrders)
      .set({ status: "received" })
      .where(and(eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.id, orderId)));
    await tx
      .update(products)
      .set({ stock: newStock })
      .where(and(eq(products.workspaceId, workspaceId), eq(products.sku, order.productSku)));
    // Re-arm: a dismissal lapses once stock is back at or above the reorder point.
    if (newStock >= product.reorderPoint) {
      await tx
        .delete(dismissedAlerts)
        .where(and(eq(dismissedAlerts.workspaceId, workspaceId), eq(dismissedAlerts.sku, order.productSku)));
    }
    await appendEvent(tx, workspaceId, `${orderId} received — ${order.productSku} stock +${order.qty}`, "ok");
    return { order: { ...order, status: "received" as const } };
  });
  if ("error" in result) return c.json(result.error, result.status);
  const state = await getState(db, workspaceId);
  return c.json({ order: orderJson(result.order), state }, 200);
});

// Dismiss a low-stock alert for a product.
nexusRoutes.post("/workspaces/:id/alerts/:sku/dismiss", async (c) => {
  const db = getDb();
  const workspaceId = c.req.param("id");
  const sku = c.req.param("sku");
  if (!(await workspaceExists(db, workspaceId))) {
    return c.json(apiError("WORKSPACE_NOT_FOUND", "Unknown workspace id"), 404);
  }
  const [product] = await db
    .select({ sku: products.sku })
    .from(products)
    .where(and(eq(products.workspaceId, workspaceId), eq(products.sku, sku)))
    .limit(1);
  if (!product) return c.json(apiError("PRODUCT_NOT_FOUND", `Unknown product: ${sku}`), 404);
  await db.transaction(async (tx) => {
    await tx
      .insert(dismissedAlerts)
      .values({ workspaceId, sku })
      .onDuplicateKeyUpdate({ set: { sku } });
    await appendEvent(tx, workspaceId, `Low-stock alert dismissed for ${sku}`, "info");
  });
  const state = await getState(db, workspaceId);
  return c.json({ state }, 200);
});

// Corrective reorder: approval-gated PO for the shortfall from the preferred supplier.
nexusRoutes.post("/workspaces/:id/reorder/:sku", async (c) => {
  const db = getDb();
  const workspaceId = c.req.param("id");
  const sku = c.req.param("sku");
  if (!(await workspaceExists(db, workspaceId))) {
    return c.json(apiError("WORKSPACE_NOT_FOUND", "Unknown workspace id"), 404);
  }
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.workspaceId, workspaceId), eq(products.sku, sku)))
    .limit(1);
  if (!product) return c.json(apiError("PRODUCT_NOT_FOUND", `Unknown product: ${sku}`), 404);
  if (product.stock >= product.reorderPoint) {
    return c.json(
      apiError("NOT_BELOW_REORDER_POINT", `${sku} stock (${product.stock}) is not below its reorder point (${product.reorderPoint})`),
      409,
    );
  }
  // Open-PO guard: an open (pending/approved) PO created during this session
  // blocks a duplicate corrective reorder. The two seeded orders (demo
  // backdrop, e.g. pending PO-1019 for GDG-X) are excluded — otherwise the
  // seed itself would make the very first reorder impossible.
  const open = await db
    .select({ id: purchaseOrders.id })
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.workspaceId, workspaceId),
        eq(purchaseOrders.productSku, sku),
        inArray(purchaseOrders.status, ["pending", "approved"]),
        inArray(purchaseOrders.source, ["manual", "reorder"]),
      ),
    )
    .limit(1);
  if (open.length > 0) {
    return c.json(apiError("OPEN_PO_EXISTS", `An open purchase order (${open[0].id}) already exists for ${sku}`), 409);
  }
  const qty = Math.max(product.reorderPoint * 2 - product.stock, 1);
  const order = await db.transaction(async (tx) => {
    const [ws] = await tx.select().from(workspaces).where(eq(workspaces.id, workspaceId)).for("update").limit(1);
    const id = `PO-${ws.nextPoNum}`;
    const total = round2(qty * product.unitCost);
    await tx.insert(purchaseOrders).values({
      workspaceId,
      id,
      supplierId: product.supplierId,
      productSku: sku,
      qty,
      status: "pending",
      source: "reorder",
      createdAt: nowHHMMSS(),
      total,
    });
    await tx.update(workspaces).set({ nextPoNum: ws.nextPoNum + 1 }).where(eq(workspaces.id, workspaceId));
    await appendEvent(tx, workspaceId, `Reorder ${id} created for ${sku} — ${qty} units below reorder point`, "warn");
    const [row] = await tx
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.id, id)))
      .limit(1);
    return row;
  });
  const state = await getState(db, workspaceId);
  return c.json({ order: orderJson(order), state }, 201);
});

// ----- pilot intake ------------------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

nexusRoutes.post("/pilot-requests", async (c) => {
  const db = getDb();
  const body = await readJsonBody(c);
  if (!body) return c.json(apiError("INVALID_BODY", "Request body must be a JSON object"), 400);
  const { name, company, email, teamSize, stack, notes } = body;
  if (typeof name !== "string" || !name.trim() || typeof company !== "string" || !company.trim()) {
    return c.json(apiError("VALIDATION_ERROR", "name and company are required"), 400);
  }
  if (typeof email !== "string" || !EMAIL_RE.test(email)) {
    return c.json(apiError("VALIDATION_ERROR", "A valid email is required"), 400);
  }
  const id = crypto.randomUUID();
  await db.insert(pilotRequests).values({
    id,
    name: name.trim(),
    company: company.trim(),
    email: email.trim(),
    teamSize: typeof teamSize === "string" ? teamSize : "",
    stack: Array.isArray(stack) ? stack.filter((s): s is string => typeof s === "string") : [],
    notes: typeof notes === "string" ? notes : "",
  });
  return c.json({ id }, 201);
});

nexusRoutes.get("/pilot-requests", async (c) => {
  const adminToken = process.env.ADMIN_TOKEN;
  const header = c.req.header("authorization") ?? "";
  const expected = adminToken ? `Bearer ${adminToken}` : "";
  if (!expected || header !== expected) {
    return c.json(apiError("UNAUTHORIZED", "A valid admin bearer token is required"), 401);
  }
  const db = getDb();
  const rows = await db.select().from(pilotRequests).orderBy(desc(pilotRequests.createdAt));
  return c.json(
    {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        company: r.company,
        email: r.email,
        teamSize: r.teamSize,
        stack: r.stack,
        notes: r.notes,
        createdAt: r.createdAt.toISOString(),
      })),
    },
    200,
  );
});
