import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { customers, salesOrders, salesOrderItems, products, inventoryBalances } from "@db/schema";
import { eq, and, desc } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

export const customerRouter = createRouter({
  list: authedQuery.input(z.object({
    organizationId: z.string(),
    search: z.string().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    const all = await db.select().from(customers).where(eq(customers.organizationId, input.organizationId)).orderBy(customers.name);
    if (input.search) return all.filter(c => c.name.toLowerCase().includes(input.search!.toLowerCase()));
    return all;
  }),

  get: authedQuery.input(z.object({
    id: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const [customer] = await db.select().from(customers).where(eq(customers.id, input.id)).limit(1);
    if (!customer) throw new Error("Customer not found");
    const orders = await db.select().from(salesOrders).where(eq(salesOrders.customerId, input.id)).orderBy(desc(salesOrders.createdAt));
    return { customer, orders };
  }),

  create: authedMutation.input(z.object({
    name: z.string().min(1),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    address: z.string().optional(),
    city: z.string().optional(),
    country: z.string().optional(),
    taxId: z.string().optional(),
    creditLimit: z.number().optional(),
    segment: z.string().optional(),
    organizationId: z.string(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    const id = createId();
    await db.insert(customers).values({ id, ...input });
    return { id };
  }),

  update: authedMutation.input(z.object({
    id: z.string(),
    name: z.string().min(1).optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    address: z.string().optional(),
    city: z.string().optional(),
    country: z.string().optional(),
    taxId: z.string().optional(),
    creditLimit: z.number().optional(),
    segment: z.string().optional(),
    isActive: z.boolean().optional(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    const { id, ...data } = input;
    await db.update(customers).set(data).where(eq(customers.id, id));
    return { ok: true };
  }),

  // Sales Orders
  salesOrders: authedQuery.input(z.object({
    organizationId: z.string(),
    status: z.string().optional(),
    customerId: z.string().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    let all = await db.select().from(salesOrders).where(eq(salesOrders.organizationId, input.organizationId)).orderBy(desc(salesOrders.createdAt));
    if (input.status) all = all.filter(o => o.status === input.status);
    if (input.customerId) all = all.filter(o => o.customerId === input.customerId);
    return all;
  }),

  getSalesOrder: authedQuery.input(z.object({
    id: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const [order] = await db.select().from(salesOrders).where(eq(salesOrders.id, input.id)).limit(1);
    if (!order) throw new Error("Order not found");
    const items = await db.select().from(salesOrderItems).where(eq(salesOrderItems.salesOrderId, input.id));
    const [customer] = await db.select().from(customers).where(eq(customers.id, order.customerId)).limit(1);
    return { order, items, customer };
  }),

  createSalesOrder: authedMutation.input(z.object({
    soNumber: z.string().min(1),
    customerId: z.string(),
    items: z.array(z.object({
      productId: z.string(),
      quantity: z.number().positive(),
      unitPrice: z.number().positive(),
      discount: z.number().default(0),
    })),
    shippingAddress: z.string().optional(),
    notes: z.string().optional(),
    currency: z.string().default("USD"),
    organizationId: z.string(),
    workspaceId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const id = createId();
    let subtotal = 0;
    const lineItems = input.items.map(item => {
      const lineTotal = item.quantity * item.unitPrice - item.discount;
      subtotal += lineTotal;
      return { ...item, lineTotal };
    });
    const taxAmount = subtotal * 0.08;
    const total = subtotal + taxAmount;

    await db.transaction(async (tx) => {
      await tx.insert(salesOrders).values({
        id, soNumber: input.soNumber, customerId: input.customerId,
        subtotal: String(subtotal), taxAmount: String(taxAmount),
        total: String(total), currency: input.currency,
        shippingAddress: input.shippingAddress, notes: input.notes,
        organizationId: input.organizationId, workspaceId: input.workspaceId,
        createdBy: ctx.auth.user!.id,
      });
      for (const item of lineItems) {
        await tx.insert(salesOrderItems).values({
          id: createId(), salesOrderId: id, productId: item.productId,
          quantity: String(item.quantity), unitPrice: String(item.unitPrice),
          lineTotal: String(item.lineTotal), discount: String(item.discount),
        });
      }
    });
    return { id };
  }),

  updateSalesStatus: authedMutation.input(z.object({
    id: z.string(),
    status: z.enum(["draft", "pending", "confirmed", "processing", "shipped", "delivered", "invoiced", "paid", "cancelled", "returned"]),
  })).mutation(async ({ input }) => {
    const db = getDb();
    await db.update(salesOrders).set({ status: input.status }).where(eq(salesOrders.id, input.id));
    return { ok: true };
  }),

  fulfill: authedMutation.input(z.object({
    id: z.string(),
    warehouseId: z.string(),
    items: z.array(z.object({
      itemId: z.string(),
      fulfilledQty: z.number().positive(),
    })),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [order] = await db.select().from(salesOrders).where(eq(salesOrders.id, input.id)).limit(1);
    if (!order) throw new Error("Order not found");

    await db.transaction(async (tx) => {
      for (const fulfilled of input.items) {
        const [item] = await tx.select().from(salesOrderItems).where(eq(salesOrderItems.id, fulfilled.itemId)).limit(1);
        if (!item) continue;

        const newFulfilled = Number(item.fulfilledQty) + fulfilled.fulfilledQty;
        await tx.update(salesOrderItems).set({ fulfilledQty: String(newFulfilled) }).where(eq(salesOrderItems.id, fulfilled.itemId));

        // Reserve/deduct inventory
        const [inv] = await tx.select().from(inventoryBalances).where(
          and(eq(inventoryBalances.productId, item.productId), eq(inventoryBalances.warehouseId, input.warehouseId))
        ).limit(1);
        if (inv) {
          const newQty = Number(inv.quantity) - fulfilled.fulfilledQty;
          if (newQty < 0) throw new Error("Insufficient stock");
          await tx.update(inventoryBalances).set({ quantity: String(newQty) }).where(eq(inventoryBalances.id, inv.id));
        }
      }

      const allItems = await tx.select().from(salesOrderItems).where(eq(salesOrderItems.salesOrderId, input.id));
      const allFulfilled = allItems.every(i => Number(i.fulfilledQty) >= Number(i.quantity));
      if (allFulfilled) {
        await tx.update(salesOrders).set({ status: "delivered" }).where(eq(salesOrders.id, input.id));
      } else {
        await tx.update(salesOrders).set({ status: "processing" }).where(eq(salesOrders.id, input.id));
      }
    });

    return { ok: true };
  }),
});
