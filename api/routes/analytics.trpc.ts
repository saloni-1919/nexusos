import { z } from "zod";
import { createRouter, authedQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { products, inventoryBalances, suppliers, purchaseOrders, purchaseOrderItems, salesOrders, salesOrderItems, customers, stockMovements, chartOfAccounts, journalEntries, journalLines } from "@db/schema";
import { eq, and, sql, desc, count, gte } from "drizzle-orm";

export const analyticsRouter = createRouter({
  sales: authedQuery.input(z.object({
    organizationId: z.string(),
    period: z.string().optional(), // YYYY-MM
  })).query(async ({ input }) => {
    const db = getDb();
    const soFilter = eq(salesOrders.organizationId, input.organizationId);
    const allSOs = await db.select().from(salesOrders).where(soFilter);

    const totalRevenue = allSOs.filter(o => o.status === "paid" || o.status === "delivered" || o.status === "invoiced").reduce((s, o) => s + Number(o.total), 0);
    const totalOrders = allSOs.length;
    const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
    const byStatus = Object.fromEntries(
      ["draft", "pending", "confirmed", "processing", "shipped", "delivered", "invoiced", "paid", "cancelled"].map(s => [s, allSOs.filter(o => o.status === s).length])
    );

    // Top products by sales
    const soItems = await db.select({
      soi: salesOrderItems,
      so: salesOrders,
      product: products,
    }).from(salesOrderItems)
      .innerJoin(salesOrders, eq(salesOrderItems.salesOrderId, salesOrders.id))
      .innerJoin(products, eq(salesOrderItems.productId, products.id))
      .where(eq(salesOrders.organizationId, input.organizationId));

    const productSales: Record<string, { name: string; qty: number; revenue: number }> = {};
    for (const row of soItems) {
      const pid = row.product.id;
      if (!productSales[pid]) productSales[pid] = { name: row.product.name, qty: 0, revenue: 0 };
      productSales[pid].qty += Number(row.soi.quantity);
      productSales[pid].revenue += Number(row.soi.lineTotal);
    }

    return { totalRevenue, totalOrders, avgOrderValue, byStatus, topProducts: Object.values(productSales).sort((a, b) => b.revenue - a.revenue).slice(0, 10) };
  }),

  procurement: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const allPOs = await db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, input.organizationId));
    const totalSpend = allPOs.filter(o => o.status !== "cancelled" && o.status !== "rejected").reduce((s, o) => s + Number(o.total), 0);
    const totalOrders = allPOs.length;
    const byStatus = Object.fromEntries(
      ["draft", "pending", "approved", "sent", "partial", "received", "cancelled", "rejected"].map(s => [s, allPOs.filter(o => o.status === s).length])
    );

    // Supplier performance
    const supplierSpend: Record<string, { name: string; spend: number; orders: number }> = {};
    const sups = await db.select().from(suppliers).where(eq(suppliers.organizationId, input.organizationId));
    for (const po of allPOs) {
      const s = sups.find(su => su.id === po.supplierId);
      if (!s) continue;
      if (!supplierSpend[s.id]) supplierSpend[s.id] = { name: s.name, spend: 0, orders: 0 };
      supplierSpend[s.id].spend += Number(po.total);
      supplierSpend[s.id].orders += 1;
    }

    return { totalSpend, totalOrders, byStatus, supplierPerformance: Object.values(supplierSpend).sort((a, b) => b.spend - a.spend) };
  }),

  inventory: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const inv = await db.select({
      product: products,
      balance: inventoryBalances,
    }).from(inventoryBalances)
      .innerJoin(products, eq(inventoryBalances.productId, products.id))
      .where(eq(products.organizationId, input.organizationId));

    const totalItems = inv.length;
    const totalValue = inv.reduce((s, i) => s + (Number(i.balance.quantity) * Number(i.product.unitCost)), 0);
    const lowStock = inv.filter(i => Number(i.balance.quantity) < Number(i.balance.reorderPoint));
    const overStock = inv.filter(i => Number(i.balance.quantity) > Number(i.balance.reorderPoint) * 3);

    // Stock movements
    const movements = await db.select().from(stockMovements).where(eq(stockMovements.organizationId, input.organizationId)).orderBy(desc(stockMovements.createdAt)).limit(20);

    return { totalItems, totalValue, lowStockCount: lowStock.length, overStockCount: overStock.length, movements: movements.map(m => ({ type: m.type, quantity: m.quantity, createdAt: m.createdAt })) };
  }),

  customers: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const allCustomers = await db.select().from(customers).where(eq(customers.organizationId, input.organizationId));
    const totalCustomers = allCustomers.length;
    const bySegment = Object.fromEntries(
      [...new Set(allCustomers.map(c => c.segment).filter(Boolean))].map(seg => [seg, allCustomers.filter(c => c.segment === seg).length])
    );
    const avgLifetimeValue = totalCustomers > 0 ? allCustomers.reduce((s, c) => s + Number(c.lifetimeValue), 0) / totalCustomers : 0;
    const topCustomers = allCustomers.sort((a, b) => Number(b.lifetimeValue) - Number(a.lifetimeValue)).slice(0, 10);

    return { totalCustomers, bySegment, avgLifetimeValue, topCustomers: topCustomers.map(c => ({ id: c.id, name: c.name, lifetimeValue: c.lifetimeValue, segment: c.segment })) };
  }),

  financial: authedQuery.input(z.object({
    organizationId: z.string(),
    fromPeriod: z.string(),
    toPeriod: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const { profitAndLoss, balanceSheet } = await import("./finance.trpc");
    // We can't easily call other routers, so duplicate the logic
    const accounts = await db.select().from(chartOfAccounts).where(eq(chartOfAccounts.organizationId, input.organizationId));
    const entries = await db.select().from(journalEntries).where(
      and(eq(journalEntries.organizationId, input.organizationId), eq(journalEntries.isPosted, true), gte(journalEntries.period, input.fromPeriod), lte(journalEntries.period, input.toPeriod))
    );
    const entryIds = entries.map(e => e.id);
    const lines = entryIds.length > 0
      ? await db.select().from(journalLines).where(sql`${journalLines.journalEntryId} IN (${entryIds.join(",")})`)
      : [];

    let revenue = 0, expenses = 0, assets = 0, liabilities = 0, equity = 0;
    for (const line of lines) {
      const account = accounts.find(a => a.id === line.accountId);
      if (!account) continue;
      if (account.type === "revenue") revenue += Number(line.credit) - Number(line.debit);
      else if (account.type === "expense") expenses += Number(line.debit) - Number(line.credit);
      else if (account.type === "asset") assets += Number(line.debit) - Number(line.credit);
      else if (account.type === "liability") liabilities += Number(line.credit) - Number(line.debit);
      else if (account.type === "equity") equity += Number(line.credit) - Number(line.debit);
    }

    return { revenue, expenses, netIncome: revenue - expenses, assets, liabilities, equity };
  }),
});
