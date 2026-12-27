import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { products, productCategories, warehouses, inventoryBalances, stockMovements, suppliers, supplierProducts } from "@db/schema";
import { eq, and, desc, like, sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

export const productRouter = createRouter({
  // Categories
  categories: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(productCategories).where(eq(productCategories.organizationId, input.organizationId)).orderBy(productCategories.name);
  }),

  createCategory: authedMutation.input(z.object({
    organizationId: z.string(),
    name: z.string().min(1),
    description: z.string().optional(),
    parentId: z.string().optional(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const id = createId();
    await db.insert(productCategories).values({
      id, name: input.name, description: input.description, parentId: input.parentId, organizationId: input.organizationId,
    });
    return { id };
  }),

  // Products
  list: authedQuery.input(z.object({
    organizationId: z.string(),
    workspaceId: z.string().optional(),
    search: z.string().optional(),
    categoryId: z.string().optional(),
    isActive: z.boolean().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    let query = db.select().from(products).where(eq(products.organizationId, input.organizationId));
    if (input.workspaceId) query = db.select().from(products).where(and(eq(products.organizationId, input.organizationId), eq(products.workspaceId, input.workspaceId))) as any;
    const all = await db.select().from(products).where(eq(products.organizationId, input.organizationId)).orderBy(products.name);
    let filtered = all;
    if (input.search) filtered = filtered.filter(p => p.name.toLowerCase().includes(input.search!.toLowerCase()) || p.sku.toLowerCase().includes(input.search!.toLowerCase()));
    if (input.categoryId) filtered = filtered.filter(p => p.categoryId === input.categoryId);
    if (input.isActive !== undefined) filtered = filtered.filter(p => p.isActive === input.isActive);
    return filtered;
  }),

  get: authedQuery.input(z.object({
    id: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const [product] = await db.select().from(products).where(eq(products.id, input.id)).limit(1);
    if (!product) throw new Error("Product not found");
    const inventory = await db.select().from(inventoryBalances).where(eq(inventoryBalances.productId, input.id));
    const supplierLinks = await db.select().from(supplierProducts).where(eq(supplierProducts.productId, input.id));
    return { product, inventory, supplierLinks };
  }),

  create: authedMutation.input(z.object({
    sku: z.string().min(1),
    name: z.string().min(1),
    description: z.string().optional(),
    categoryId: z.string().optional(),
    unitOfMeasure: z.string().default("piece"),
    unitCost: z.number().default(0),
    unitPrice: z.number().default(0),
    barcode: z.string().optional(),
    organizationId: z.string(),
    workspaceId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const id = createId();
    await db.insert(products).values({
      id, ...input,
    });
    return { id };
  }),

  update: authedMutation.input(z.object({
    id: z.string(),
    sku: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    description: z.string().optional(),
    categoryId: z.string().optional(),
    unitOfMeasure: z.string().optional(),
    unitCost: z.number().optional(),
    unitPrice: z.number().optional(),
    barcode: z.string().optional(),
    isActive: z.boolean().optional(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    const { id, ...data } = input;
    await db.update(products).set(data).where(eq(products.id, id));
    return { ok: true };
  }),

  archive: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    await db.update(products).set({ isActive: false }).where(eq(products.id, input.id));
    return { ok: true };
  }),

  // Warehouses
  warehouses: authedQuery.input(z.object({
    organizationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(warehouses).where(eq(warehouses.organizationId, input.organizationId)).orderBy(warehouses.name);
  }),

  createWarehouse: authedMutation.input(z.object({
    name: z.string().min(1),
    code: z.string().min(1),
    address: z.string().optional(),
    city: z.string().optional(),
    country: z.string().optional(),
    organizationId: z.string(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    const id = createId();
    await db.insert(warehouses).values({ id, ...input });
    return { id };
  }),

  // Inventory
  inventory: authedQuery.input(z.object({
    productId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(inventoryBalances).where(eq(inventoryBalances.productId, input.productId));
  }),

  adjustStock: authedMutation.input(z.object({
    productId: z.string(),
    warehouseId: z.string(),
    quantity: z.number(),
    type: z.enum(["in", "out", "adjustment"]),
    notes: z.string().optional(),
    organizationId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [existing] = await db.select().from(inventoryBalances).where(
      and(eq(inventoryBalances.productId, input.productId), eq(inventoryBalances.warehouseId, input.warehouseId))
    ).limit(1);

    if (existing) {
      const newQty = Number(existing.quantity) + input.quantity;
      if (newQty < 0) throw new Error("Insufficient stock");
      await db.update(inventoryBalances).set({ quantity: String(newQty) }).where(eq(inventoryBalances.id, existing.id));
    } else {
      if (input.quantity < 0) throw new Error("Cannot create negative inventory");
      await db.insert(inventoryBalances).values({
        id: createId(),
        productId: input.productId,
        warehouseId: input.warehouseId,
        quantity: String(input.quantity),
        reserved: "0",
        damaged: "0",
        reorderPoint: "0",
        reorderQty: "0",
        organizationId: input.organizationId,
      });
    }

    await db.insert(stockMovements).values({
      id: createId(),
      productId: input.productId,
      warehouseId: input.warehouseId,
      type: input.type,
      quantity: String(Math.abs(input.quantity)),
      notes: input.notes,
      createdBy: ctx.auth.user!.id,
      organizationId: input.organizationId,
    });

    return { ok: true };
  }),

  stockMovements: authedQuery.input(z.object({
    organizationId: z.string(),
    productId: z.string().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    if (input.productId) {
      return db.select().from(stockMovements).where(
        and(eq(stockMovements.organizationId, input.organizationId), eq(stockMovements.productId, input.productId))
      ).orderBy(desc(stockMovements.createdAt));
    }
    return db.select().from(stockMovements).where(eq(stockMovements.organizationId, input.organizationId)).orderBy(desc(stockMovements.createdAt));
  }),
});
