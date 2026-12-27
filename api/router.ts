import { createRouter, publicQuery, publicMutation, authedQuery, authedMutation, adminQuery, adminMutation } from "./middleware";
import { workspaceRouter } from "./routes/workspace.trpc";
import { productRouter } from "./routes/product.trpc";
import { supplierRouter } from "./routes/supplier.trpc";
import { orderRouter } from "./routes/order.trpc";
import { analyticsRouter } from "./routes/analytics.trpc";
import { aiRouter } from "./routes/ai.trpc";
import { authRouter } from "./routes/auth.trpc";
import { adminRouter } from "./routes/admin.trpc";
import { customerRouter } from "./routes/customer.trpc";
import { financeRouter } from "./routes/finance.trpc";
import { dashboardRouter } from "./routes/dashboard.trpc";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  workspace: workspaceRouter,
  product: productRouter,
  supplier: supplierRouter,
  order: orderRouter,
  analytics: analyticsRouter,
  ai: aiRouter,
  auth: authRouter,
  admin: adminRouter,
  customer: customerRouter,
  finance: financeRouter,
  dashboard: dashboardRouter,
});

export type AppRouter = typeof appRouter;
