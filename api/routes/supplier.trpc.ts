import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { suppliers, supplierProducts, products } from "@db/schema";
import { eq } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import { assertOrganizationMember } from "../services/tenant";

async function getSupplier(id: string, userId: string) {
  const [supplier] = await getDb().select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
  if (!supplier) throw new TRPCError({ code: "NOT_FOUND", message: "Supplier not found" });
  await assertOrganizationMember(userId, supplier.organizationId);
  return supplier;
}

export const supplierRouter = createRouter({
  list: authedQuery.input(z.object({
    organizationId: z.string(),
    search: z.string().optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    const all = await db.select().from(suppliers).where(eq(suppliers.organizationId, input.organizationId)).orderBy(suppliers.name);
    if (input.search) {
      return all.filter(s => s.name.toLowerCase().includes(input.search!.toLowerCase()));
    }
    return all;
  }),

  get: authedQuery.input(z.object({
    id: z.string(),
  })).query(async ({ input, ctx }) => {
    const db = getDb();
    const supplier = await getSupplier(input.id, ctx.auth.user!.id);
    const linkedProducts = await db.select({
      sp: supplierProducts,
      product: products,
    }).from(supplierProducts)
      .innerJoin(products, eq(supplierProducts.productId, products.id))
      .where(eq(supplierProducts.supplierId, input.id));
    return { supplier, products: linkedProducts };
  }),

  create: authedMutation.input(z.object({
    name: z.string().min(1),
    code: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    address: z.string().optional(),
    city: z.string().optional(),
    country: z.string().optional(),
    taxId: z.string().optional(),
    paymentTerms: z.string().optional(),
    leadTimeDays: z.number().optional(),
    organizationId: z.string(),
  })).mutation(async ({ input }) => {
    const db = getDb();
    const id = createId();
    await db.insert(suppliers).values({ id, ...input });
    return { id };
  }),

  update: authedMutation.input(z.object({
    id: z.string(),
    name: z.string().min(1).optional(),
    code: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    address: z.string().optional(),
    city: z.string().optional(),
    country: z.string().optional(),
    taxId: z.string().optional(),
    paymentTerms: z.string().optional(),
    leadTimeDays: z.number().optional(),
    isActive: z.boolean().optional(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await getSupplier(input.id, ctx.auth.user!.id);
    const { id, ...data } = input;
    await db.update(suppliers).set(data).where(eq(suppliers.id, id));
    return { ok: true };
  }),

  linkProduct: authedMutation.input(z.object({
    supplierId: z.string(),
    productId: z.string(),
    supplierSku: z.string().optional(),
    supplierPrice: z.number().optional(),
    minOrderQty: z.number().default(1),
    isPreferred: z.boolean().default(false),
    organizationId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const supplier = await getSupplier(input.supplierId, ctx.auth.user!.id);
    if (supplier.organizationId !== input.organizationId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Supplier is not in this organization" });
    }
    const [product] = await db.select({ id: products.id, organizationId: products.organizationId }).from(products)
      .where(eq(products.id, input.productId)).limit(1);
    if (!product || product.organizationId !== input.organizationId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Product is not in this organization" });
    }
    await db.insert(supplierProducts).values({
      id: createId(),
      ...input,
      supplierPrice: input.supplierPrice === undefined ? undefined : String(input.supplierPrice),
      minOrderQty: String(input.minOrderQty),
    }).onDuplicateKeyUpdate({ set: { supplierPrice: input.supplierPrice?.toString(), minOrderQty: String(input.minOrderQty) } });
    return { ok: true };
  }),

  delete: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await getSupplier(input.id, ctx.auth.user!.id);
    await db.update(suppliers).set({ isActive: false }).where(eq(suppliers.id, input.id));
    return { ok: true };
  }),
});
