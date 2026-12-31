import type { Aggregation, DashboardWidget, DataRow, DataSource } from "@contracts/bi";

export const SOURCE_FIELDS: Record<DataSource, { dimensions: string[]; measures: string[] }> = {
  sales: { dimensions: ["date", "order", "customer", "status"], measures: ["revenue"] },
  procurement: { dimensions: ["date", "order", "supplier", "status"], measures: ["spend"] },
  inventory: { dimensions: ["product", "sku"], measures: ["quantity", "reorderPoint", "inventoryValue"] },
  customers: { dimensions: ["name", "segment", "status"], measures: ["lifetimeValue", "creditLimit"] },
};

export const DEFAULT_WIDGET: Omit<DashboardWidget, "id" | "x" | "y"> = {
  title: "Revenue by customer",
  type: "bar",
  source: "sales",
  dimension: "customer",
  measure: "revenue",
  aggregation: "sum",
  color: "#0064E6",
  w: 6,
  h: 4,
};

export function aggregateRows(rows: DataRow[], dimension: string, measure: string, aggregation: Aggregation) {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const key = String(row[dimension] ?? "Unspecified");
    const values = groups.get(key) ?? [];
    values.push(aggregation === "count" ? 1 : Number(row[measure] ?? 0) || 0);
    groups.set(key, values);
  }
  return Array.from(groups, ([name, values]) => {
    const sum = values.reduce((total, value) => total + value, 0);
    const value = aggregation === "sum" || aggregation === "count"
      ? sum
      : aggregation === "avg"
        ? sum / Math.max(values.length, 1)
        : aggregation === "min"
          ? Math.min(...values)
          : Math.max(...values);
    return { name, value: Math.round(value * 100) / 100 };
  }).sort((a, b) => b.value - a.value).slice(0, 30);
}

export function filterRows(rows: DataRow[], search: string) {
  const query = search.trim().toLowerCase();
  if (!query) return rows;
  return rows.filter((row) => Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query)));
}

export function rowsToCsv(rows: DataRow[]) {
  const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  return [columns.map(escape).join(","), ...rows.map((row) => columns.map((column) => escape(row[column])).join(","))].join("\n");
}
