import { z } from "zod";
import { createRouter, publicQuery, publicMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { suppliers, products } from "@db/schema";
import { eq, and } from "drizzle-orm";

export const supplierRouter = createRouter({
  list: publicQuery.input(z.object({ workspaceId: z.string() })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(suppliers).where(eq(suppliers.workspaceId, input.workspaceId)).orderBy(suppliers.id);
  }),

  get: publicQuery.input(z.object({ workspaceId: z.string(), id: z.string() })).query(async ({ input }) => {
    const db = getDb();
    const [supplier] = await db.select().from(suppliers).where(and(eq(suppliers.workspaceId, input.workspaceId), eq(suppliers.id, input.id))).limit(1);
    if (!supplier) throw new Error("Supplier not found");
    return supplier;
  }),

  products: publicQuery.input(z.object({ workspaceId: z.string(), supplierId: z.string() })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(products).where(
      and(eq(products.workspaceId, input.workspaceId), eq(products.supplierId, input.supplierId))
    ).orderBy(products.sku);
  }),
});
