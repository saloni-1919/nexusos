import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { purchaseOrders, purchaseOrderItems, purchaseRequisitions, purchaseRequisitionItems, goodsReceipts, suppliers, inventoryBalances, stockMovements, products, warehouses } from "@db/schema";
import { eq, and, desc } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import { assertOrganizationMember, assertWorkspaceAccess } from "../services/tenant";

async function getPurchaseOrder(id: string, userId: string) {
  const [order] = await getDb().select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
  if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
  await assertOrganizationMember(userId, order.organizationId);
  return order;
}

async function getRequisition(id: string, userId: string) {
  const [requisition] = await getDb().select().from(purchaseRequisitions).where(eq(purchaseRequisitions.id, id)).limit(1);
  if (!requisition) throw new TRPCError({ code: "NOT_FOUND", message: "Requisition not found" });
  await assertOrganizationMember(userId, requisition.organizationId);
  return requisition;
}

export const orderRouter = createRouter({
  // Purchase Requisitions
  requisitions: authedQuery.input(z.object({
    organizationId: z.string(),
    status: z.enum(["draft", "pending", "approved", "rejected", "converted"]).optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    const query = db.select().from(purchaseRequisitions).where(eq(purchaseRequisitions.organizationId, input.organizationId));
    const all = await query.orderBy(desc(purchaseRequisitions.createdAt));
    if (input.status) return all.filter(r => r.status === input.status);
    return all;
  }),

  createRequisition: authedMutation.input(z.object({
    prNumber: z.string().min(1),
    items: z.array(z.object({
      productId: z.string(),
      quantity: z.number().positive(),
      notes: z.string().optional(),
    })),
    notes: z.string().optional(),
    organizationId: z.string(),
    workspaceId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    for (const item of input.items) {
      const [product] = await db.select({ id: products.id }).from(products).where(and(
        eq(products.id, item.productId), eq(products.organizationId, input.organizationId),
        eq(products.workspaceId, input.workspaceId),
      )).limit(1);
      if (!product) throw new TRPCError({ code: "BAD_REQUEST", message: "A product is not in this workspace" });
    }
    const id = createId();
    await db.transaction(async (tx) => {
      await tx.insert(purchaseRequisitions).values({
        id, prNumber: input.prNumber, requestedBy: ctx.auth.user!.id,
        notes: input.notes, organizationId: input.organizationId, workspaceId: input.workspaceId,
      });
      for (const item of input.items) {
        await tx.insert(purchaseRequisitionItems).values({
          id: createId(), requisitionId: id, productId: item.productId, quantity: String(item.quantity), notes: item.notes,
        });
      }
    });
    return { id };
  }),

  approveRequisition: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await getRequisition(input.id, ctx.auth.user!.id);
    await db.update(purchaseRequisitions).set({ status: "approved" }).where(eq(purchaseRequisitions.id, input.id));
    return { ok: true };
  }),

  // Purchase Orders
  list: authedQuery.input(z.object({
    organizationId: z.string(),
    status: z.string().optional(),
    supplierId: z.string().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    let all = await db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, input.organizationId)).orderBy(desc(purchaseOrders.createdAt));
    if (input.status) all = all.filter(o => o.status === input.status);
    if (input.supplierId) all = all.filter(o => o.supplierId === input.supplierId);
    return all;
  }),

  get: authedQuery.input(z.object({
    id: z.string(),
  })).query(async ({ input, ctx }) => {
    const db = getDb();
    const order = await getPurchaseOrder(input.id, ctx.auth.user!.id);
    const items = await db.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, input.id));
    const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, order.supplierId)).limit(1);
    return { order, items, supplier };
  }),

  create: authedMutation.input(z.object({
    poNumber: z.string().min(1),
    supplierId: z.string(),
    requisitionId: z.string().optional(),
    items: z.array(z.object({
      productId: z.string(),
      quantity: z.number().positive(),
      unitPrice: z.number().positive(),
      notes: z.string().optional(),
    })),
    expectedDelivery: z.string().optional(),
    notes: z.string().optional(),
    currency: z.string().default("USD"),
    organizationId: z.string(),
    workspaceId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await assertWorkspaceAccess(ctx.auth.user!.id, input.organizationId, input.workspaceId);
    const [supplier] = await db.select({ id: suppliers.id }).from(suppliers).where(and(
      eq(suppliers.id, input.supplierId), eq(suppliers.organizationId, input.organizationId),
    )).limit(1);
    if (!supplier) throw new TRPCError({ code: "BAD_REQUEST", message: "Supplier is not in this organization" });
    if (input.requisitionId) {
      const requisition = await getRequisition(input.requisitionId, ctx.auth.user!.id);
      if (requisition.organizationId !== input.organizationId || requisition.workspaceId !== input.workspaceId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Requisition is not in this workspace" });
      }
    }
    for (const item of input.items) {
      const [product] = await db.select({ id: products.id }).from(products).where(and(
        eq(products.id, item.productId), eq(products.organizationId, input.organizationId),
        eq(products.workspaceId, input.workspaceId),
      )).limit(1);
      if (!product) throw new TRPCError({ code: "BAD_REQUEST", message: "A product is not in this workspace" });
    }
    const id = createId();
    let subtotal = 0;
    const lineItems = input.items.map(item => {
      const lineTotal = item.quantity * item.unitPrice;
      subtotal += lineTotal;
      return { ...item, lineTotal };
    });
    const taxAmount = subtotal * 0.08; // 8% tax default
    const total = subtotal + taxAmount;

    await db.transaction(async (tx) => {
      await tx.insert(purchaseOrders).values({
        id, poNumber: input.poNumber, supplierId: input.supplierId,
        requisitionId: input.requisitionId, subtotal: String(subtotal),
        taxAmount: String(taxAmount), total: String(total),
        currency: input.currency, expectedDelivery: input.expectedDelivery ? new Date(input.expectedDelivery) : null,
        notes: input.notes, organizationId: input.organizationId, workspaceId: input.workspaceId,
        createdBy: ctx.auth.user!.id,
      });
      for (const item of lineItems) {
        await tx.insert(purchaseOrderItems).values({
          id: createId(), purchaseOrderId: id, productId: item.productId,
          quantity: String(item.quantity), unitPrice: String(item.unitPrice),
          lineTotal: String(item.lineTotal), notes: item.notes,
        });
      }
    });
    return { id };
  }),

  updateStatus: authedMutation.input(z.object({
    id: z.string(),
    status: z.enum(["draft", "pending", "approved", "sent", "partial", "received", "cancelled", "rejected"]),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await getPurchaseOrder(input.id, ctx.auth.user!.id);
    await db.update(purchaseOrders).set({ status: input.status }).where(eq(purchaseOrders.id, input.id));
    return { ok: true };
  }),

  receive: authedMutation.input(z.object({
    id: z.string(),
    warehouseId: z.string(),
    items: z.array(z.object({
      itemId: z.string(),
      receivedQty: z.number().positive(),
    })),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const order = await getPurchaseOrder(input.id, ctx.auth.user!.id);
    const [warehouse] = await db.select({ id: warehouses.id }).from(warehouses).where(and(
      eq(warehouses.id, input.warehouseId), eq(warehouses.organizationId, order.organizationId),
    )).limit(1);
    if (!warehouse) throw new TRPCError({ code: "BAD_REQUEST", message: "Warehouse is not in this organization" });

    await db.transaction(async (tx) => {
      for (const received of input.items) {
        const [item] = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.id, received.itemId)).limit(1);
        if (!item || item.purchaseOrderId !== order.id) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "A receipt item is not in this order" });
        }

        const newReceived = Number(item.receivedQty) + received.receivedQty;
        await tx.update(purchaseOrderItems).set({ receivedQty: String(newReceived) }).where(eq(purchaseOrderItems.id, received.itemId));

        // Update inventory
        const [inv] = await tx.select().from(inventoryBalances).where(
          and(eq(inventoryBalances.productId, item.productId), eq(inventoryBalances.warehouseId, input.warehouseId))
        ).limit(1);
        if (inv) {
          const newQty = Number(inv.quantity) + received.receivedQty;
          await tx.update(inventoryBalances).set({ quantity: String(newQty) }).where(eq(inventoryBalances.id, inv.id));
        } else {
          await tx.insert(inventoryBalances).values({
            id: createId(), productId: item.productId, warehouseId: input.warehouseId,
            quantity: String(received.receivedQty), reserved: "0", damaged: "0",
            reorderPoint: "0", reorderQty: "0", organizationId: order.organizationId,
          });
        }

        // Stock movement
        await tx.insert(stockMovements).values({
          id: createId(), productId: item.productId, warehouseId: input.warehouseId,
          type: "receipt", quantity: String(received.receivedQty),
          referenceType: "purchase_order", referenceId: input.id,
          createdBy: ctx.auth.user!.id, organizationId: order.organizationId,
        });
      }

      // Update PO status if fully received
      const allItems = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, input.id));
      const allReceived = allItems.every(i => Number(i.receivedQty) >= Number(i.quantity));
      if (allReceived) {
        await tx.update(purchaseOrders).set({ status: "received" }).where(eq(purchaseOrders.id, input.id));
      } else {
        await tx.update(purchaseOrders).set({ status: "partial" }).where(eq(purchaseOrders.id, input.id));
      }
    });

    return { ok: true };
  }),

  // Goods Receipts
  receipts: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(goodsReceipts).where(eq(goodsReceipts.organizationId, input.organizationId)).orderBy(desc(goodsReceipts.createdAt));
  }),
});
