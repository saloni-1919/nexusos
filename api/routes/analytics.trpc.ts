import { z } from "zod";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { products, purchaseOrders, suppliers } from "@db/schema";
import { eq, and, sql } from "drizzle-orm";

export const analyticsRouter = createRouter({
  dashboard: publicQuery.input(z.object({ workspaceId: z.string() })).query(async ({ input }) => {
    const db = getDb();
    const [productStats] = await db.select({
      total: sql<number>`count(*)`,
      lowStock: sql<number>`sum(case when ${products.stock} < ${products.reorderPoint} then 1 else 0 end)`,
      totalValue: sql<number>`sum(${products.stock} * ${products.unitCost})`,
    }).from(products).where(eq(products.workspaceId, input.workspaceId));

    const [orderStats] = await db.select({
      total: sql<number>`count(*)`,
      pending: sql<number>`sum(case when ${purchaseOrders.status} = 'pending' then 1 else 0 end)`,
      approved: sql<number>`sum(case when ${purchaseOrders.status} = 'approved' then 1 else 0 end)`,
      received: sql<number>`sum(case when ${purchaseOrders.status} = 'received' then 1 else 0 end)`,
      totalSpend: sql<number>`sum(${purchaseOrders.total})`,
    }).from(purchaseOrders).where(eq(purchaseOrders.workspaceId, input.workspaceId));

    const supplierStats = await db.select({
      id: suppliers.id,
      name: suppliers.name,
      productCount: sql<number>`count(${products.sku})`,
    }).from(suppliers)
      .leftJoin(products, and(eq(products.workspaceId, input.workspaceId), eq(products.supplierId, suppliers.id)))
      .where(eq(suppliers.workspaceId, input.workspaceId))
      .groupBy(suppliers.id, suppliers.name);

    return {
      products: {
        total: Number(productStats?.total ?? 0),
        lowStock: Number(productStats?.lowStock ?? 0),
        totalValue: Number(productStats?.totalValue ?? 0),
      },
      orders: {
        total: Number(orderStats?.total ?? 0),
        pending: Number(orderStats?.pending ?? 0),
        approved: Number(orderStats?.approved ?? 0),
        received: Number(orderStats?.received ?? 0),
        totalSpend: Number(orderStats?.totalSpend ?? 0),
      },
      suppliers: supplierStats.map((s: any) => ({
        id: s.id,
        name: s.name,
        productCount: Number(s.productCount ?? 0),
      })),
    };
  }),

  lowStock: publicQuery.input(z.object({ workspaceId: z.string() })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(products).where(
      and(eq(products.workspaceId, input.workspaceId), sql`${products.stock} < ${products.reorderPoint}`)
    ).orderBy(products.sku);
  }),
});
