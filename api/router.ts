import { createRouter, publicQuery, publicMutation } from "./middleware";
import { workspaceRouter } from "./routes/workspace.trpc";
import { productRouter } from "./routes/product.trpc";
import { supplierRouter } from "./routes/supplier.trpc";
import { orderRouter } from "./routes/order.trpc";
import { analyticsRouter } from "./routes/analytics.trpc";
import { aiRouter } from "./routes/ai.trpc";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  workspace: workspaceRouter,
  product: productRouter,
  supplier: supplierRouter,
  order: orderRouter,
  analytics: analyticsRouter,
  ai: aiRouter,
});

export type AppRouter = typeof appRouter;
