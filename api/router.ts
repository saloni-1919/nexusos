import { createRouter, publicQuery } from "./middleware";
import { workspaceRouter } from "./routes/workspace.trpc";
import { productRouter } from "./routes/product.trpc";
import { supplierRouter } from "./routes/supplier.trpc";
import { orderRouter } from "./routes/order.trpc";
import { analyticsRouter } from "./routes/analytics.trpc";
import { dataRouter } from "./routes/data.trpc";
import { workflowRouter } from "./routes/workflow.trpc";
import { notificationRouter } from "./routes/notification.trpc";
import { aiRouter } from "./routes/ai.trpc";
import { authRouter } from "./routes/auth.trpc";
import { adminRouter } from "./routes/admin.trpc";
import { customerRouter } from "./routes/customer.trpc";
import { financeRouter } from "./routes/finance.trpc";
import { dashboardRouter } from "./routes/dashboard.trpc";
import { biRouter } from "./routes/bi.trpc";
import { transformationRouter } from "./routes/transformation.trpc";
import { hrRouter } from "./routes/hr.trpc";
import { emailRouter } from "./routes/email.trpc";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  workspace: workspaceRouter,
  product: productRouter,
  supplier: supplierRouter,
  order: orderRouter,
  analytics: analyticsRouter,
  data: dataRouter,
  workflow: workflowRouter,
  notification: notificationRouter,
  ai: aiRouter,
  auth: authRouter,
  admin: adminRouter,
  customer: customerRouter,
  finance: financeRouter,
  dashboard: dashboardRouter,
  bi: biRouter,
  transformation: transformationRouter,
  hr: hrRouter,
  email: emailRouter,
});

export type AppRouter = typeof appRouter;
