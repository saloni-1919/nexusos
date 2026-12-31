import { describe, expect, it } from "vitest";
import { aggregateRows, filterRows, rowsToCsv } from "@/lib/bi";

const rows = [
  { customer: "Acme", region: "North", revenue: 100 },
  { customer: "Acme", region: "South", revenue: 50 },
  { customer: "Globex", region: "North", revenue: 25 },
];

describe("BI data helpers", () => {
  it("aggregates sums, averages, counts, minimums and maximums", () => {
    expect(aggregateRows(rows, "customer", "revenue", "sum")).toEqual([
      { name: "Acme", value: 150 },
      { name: "Globex", value: 25 },
    ]);
    expect(aggregateRows(rows, "customer", "revenue", "avg")).toEqual([
      { name: "Acme", value: 75 },
      { name: "Globex", value: 25 },
    ]);
    expect(aggregateRows(rows, "region", "revenue", "count")).toEqual([
      { name: "North", value: 2 },
      { name: "South", value: 1 },
    ]);
    expect(aggregateRows(rows, "customer", "revenue", "min").find((row) => row.name === "Globex")).toEqual({ name: "Globex", value: 25 });
    expect(aggregateRows(rows, "customer", "revenue", "max")[0]).toEqual({ name: "Acme", value: 100 });
  });

  it("filters across all fields without changing the source rows", () => {
    const original = structuredClone(rows);
    expect(filterRows(rows, "south")).toEqual([rows[1]]);
    expect(filterRows(rows, " 25 ")).toEqual([rows[2]]);
    expect(filterRows(rows, "")).toHaveLength(3);
    expect(rows).toEqual(original);
  });

  it("exports all columns and escapes CSV content", () => {
    const csv = rowsToCsv([{ name: 'Acme "North"', note: "a,b", value: null }, { name: "Globex", value: 2 }]);
    expect(csv).toContain('"name","note","value"');
    expect(csv).toContain('"Acme ""North""","a,b",""');
    expect(csv).toContain('"Globex","","2"');
  });
});
