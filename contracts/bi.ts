import { z } from "zod";

export const dataSourceSchema = z.enum(["sales", "procurement", "inventory", "customers"]);
export const chartTypeSchema = z.enum(["bar", "line", "area", "pie", "metric", "table"]);
export const aggregationSchema = z.enum(["sum", "avg", "count", "min", "max"]);

export const dashboardWidgetSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(160),
  type: chartTypeSchema,
  source: dataSourceSchema,
  dimension: z.string().min(1),
  measure: z.string().min(1),
  aggregation: aggregationSchema,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  x: z.number().int().min(0).max(11),
  y: z.number().int().min(0),
  w: z.number().int().min(2).max(12),
  h: z.number().int().min(2).max(12),
});

export const dashboardLayoutSchema = z.object({
  widgets: z.array(dashboardWidgetSchema).max(40),
  filters: z.object({ search: z.string().max(200).default("") }).default({ search: "" }),
});

export type DataSource = z.infer<typeof dataSourceSchema>;
export type ChartType = z.infer<typeof chartTypeSchema>;
export type Aggregation = z.infer<typeof aggregationSchema>;
export type DashboardWidget = z.infer<typeof dashboardWidgetSchema>;
export type DashboardLayout = z.infer<typeof dashboardLayoutSchema>;
export type DataRow = Record<string, string | number | null>;

export const DATA_SOURCE_LABELS: Record<DataSource, string> = {
  sales: "Sales orders",
  procurement: "Procurement",
  inventory: "Inventory",
  customers: "Customers",
};
