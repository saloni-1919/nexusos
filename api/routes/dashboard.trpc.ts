import { z } from "zod";
import { createRouter, authedQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { products, inventoryBalances, suppliers, purchaseOrders, salesOrders, customers, journalEntries, chartOfAccounts, journalLines } from "@db/schema";
import { eq, and, sql, desc, count, gte } from "drizzle-orm";

export const dashboardRouter = createRouter({
  overview: authedQuery.input(z.object({
    organizationId: z.string(),
    workspaceId: z.string().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    const orgFilter = eq(products.organizationId, input.organizationId);

    const [
      [productCount], [supplierCount], [poCount], [soCount], [customerCount],
      inventory, lowStock, recentPOs, recentSOs, topCustomers,
    ] = await Promise.all([
      db.select({ count: count() }).from(products).where(orgFilter),
      db.select({ count: count() }).from(suppliers).where(eq(suppliers.organizationId, input.organizationId)),
      db.select({ count: count() }).from(purchaseOrders).where(eq(purchaseOrders.organizationId, input.organizationId)),
      db.select({ count: count() }).from(salesOrders).where(eq(salesOrders.organizationId, input.organizationId)),
      db.select({ count: count() }).from(customers).where(eq(customers.organizationId, input.organizationId)),
      db.select({
        totalQty: sql<number>`sum(${inventoryBalances.quantity})`,
        totalValue: sql<number>`sum(${inventoryBalances.quantity} * ${products.unitCost})`,
      }).from(inventoryBalances).innerJoin(products, eq(inventoryBalances.productId, products.id)).where(eq(products.organizationId, input.organizationId)),
      db.select().from(inventoryBalances).innerJoin(products, eq(inventoryBalances.productId, products.id))
        .where(and(eq(products.organizationId, input.organizationId), sql`${inventoryBalances.quantity} < ${inventoryBalances.reorderPoint}`)),
      db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, input.organizationId)).orderBy(desc(purchaseOrders.createdAt)).limit(5),
      db.select().from(salesOrders).where(eq(salesOrders.organizationId, input.organizationId)).orderBy(desc(salesOrders.createdAt)).limit(5),
      db.select().from(customers).where(eq(customers.organizationId, input.organizationId)).orderBy(desc(customers.lifetimeValue)).limit(5),
    ]);

    // Financial summary from journal entries
    const currentPeriod = new Date().toISOString().slice(0, 7);
    const jeEntries = await db.select().from(journalEntries).where(
      and(eq(journalEntries.organizationId, input.organizationId), eq(journalEntries.period, currentPeriod), eq(journalEntries.isPosted, true))
    );
    const jeIds = jeEntries.map(e => e.id);
    const jeLines = jeIds.length > 0
      ? await db.select().from(journalLines).where(sql`${journalLines.journalEntryId} IN (${jeIds.join(",")})`)
      : [];

    let revenue = 0, expenses = 0;
    const accounts = await db.select().from(chartOfAccounts).where(eq(chartOfAccounts.organizationId, input.organizationId));
    for (const line of jeLines) {
      const account = accounts.find(a => a.id === line.accountId);
      if (!account) continue;
      if (account.type === "revenue") revenue += Number(line.credit) - Number(line.debit);
      else if (account.type === "expense") expenses += Number(line.debit) - Number(line.credit);
    }

    return {
      counts: {
        products: Number(productCount?.count ?? 0),
        suppliers: Number(supplierCount?.count ?? 0),
        purchaseOrders: Number(poCount?.count ?? 0),
        salesOrders: Number(soCount?.count ?? 0),
        customers: Number(customerCount?.count ?? 0),
      },
      inventory: {
        totalQuantity: Number(inventory[0]?.totalQty ?? 0),
        totalValue: Number(inventory[0]?.totalValue ?? 0),
        lowStockCount: lowStock.length,
      },
      financial: { revenue, expenses, profit: revenue - expenses, period: currentPeriod },
      recentPOs: recentPOs.map(po => ({ id: po.id, number: po.poNumber, status: po.status, total: po.total })),
      recentSOs: recentSOs.map(so => ({ id: so.id, number: so.soNumber, status: so.status, total: so.total })),
      topCustomers: topCustomers.map(c => ({ id: c.id, name: c.name, lifetimeValue: c.lifetimeValue })),
    };
  }),

  alerts: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const lowStock = await db.select({
      product: products,
      inventory: inventoryBalances,
    }).from(inventoryBalances)
      .innerJoin(products, eq(inventoryBalances.productId, products.id))
      .where(and(eq(products.organizationId, input.organizationId), sql`${inventoryBalances.quantity} < ${inventoryBalances.reorderPoint}`));

    const pendingPOs = await db.select().from(purchaseOrders).where(
      and(eq(purchaseOrders.organizationId, input.organizationId), eq(purchaseOrders.status, "pending"))
    );
    const pendingSOs = await db.select().from(salesOrders).where(
      and(eq(salesOrders.organizationId, input.organizationId), eq(salesOrders.status, "pending"))
    );

    return {
      lowStock: lowStock.map(ls => ({ sku: ls.product.sku, name: ls.product.name, quantity: ls.inventory.quantity, reorderPoint: ls.inventory.reorderPoint })),
      pendingPOs: pendingPOs.map(po => ({ id: po.id, number: po.poNumber, total: po.total })),
      pendingSOs: pendingSOs.map(so => ({ id: so.id, number: so.soNumber, total: so.total })),
    };
  }),
});
