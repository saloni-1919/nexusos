import { desc, eq } from "drizzle-orm";
import type { DataRow, DataSource } from "@contracts/bi";
import {
  customers,
  inventoryBalances,
  products,
  purchaseOrders,
  salesOrders,
  suppliers,
} from "@db/schema";
import { getDb } from "../queries/connection";

export async function getOperationalData(source: DataSource, organizationId: string): Promise<DataRow[]> {
  const db = getDb();
  if (source === "sales") {
    const rows = await db.select({ order: salesOrders, customer: customers }).from(salesOrders)
      .innerJoin(customers, eq(salesOrders.customerId, customers.id))
      .where(eq(salesOrders.organizationId, organizationId))
      .orderBy(desc(salesOrders.createdAt)).limit(1000);
    return rows.map(({ order, customer }) => ({
      date: order.createdAt.toISOString().slice(0, 10),
      order: order.soNumber,
      customer: customer.name,
      status: order.status,
      revenue: Number(order.total),
    }));
  }
  if (source === "procurement") {
    const rows = await db.select({ order: purchaseOrders, supplier: suppliers }).from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .where(eq(purchaseOrders.organizationId, organizationId))
      .orderBy(desc(purchaseOrders.createdAt)).limit(1000);
    return rows.map(({ order, supplier }) => ({
      date: order.createdAt.toISOString().slice(0, 10),
      order: order.poNumber,
      supplier: supplier.name,
      status: order.status,
      spend: Number(order.total),
    }));
  }
  if (source === "inventory") {
    const rows = await db.select({ product: products, balance: inventoryBalances }).from(inventoryBalances)
      .innerJoin(products, eq(inventoryBalances.productId, products.id))
      .where(eq(inventoryBalances.organizationId, organizationId))
      .orderBy(products.name).limit(1000);
    return rows.map(({ product, balance }) => ({
      product: product.name,
      sku: product.sku,
      quantity: Number(balance.quantity),
      reorderPoint: Number(balance.reorderPoint),
      inventoryValue: Number(balance.quantity) * Number(product.unitCost),
    }));
  }
  const rows = await db.select().from(customers)
    .where(eq(customers.organizationId, organizationId))
    .orderBy(desc(customers.lifetimeValue)).limit(1000);
  return rows.map((customer) => ({
    name: customer.name,
    segment: customer.segment || "Unsegmented",
    status: customer.isActive ? "Active" : "Inactive",
    lifetimeValue: Number(customer.lifetimeValue || 0),
    creditLimit: Number(customer.creditLimit || 0),
  }));
}
