import { describe, expect, it, vi } from "vitest";
import type { DataRow, DataSource } from "@contracts/bi";
import type { PipelineDefinition } from "@contracts/transformation";
import { runPipeline } from "../../api/services/transformationEngine";

const sourceRows: Record<DataSource, DataRow[]> = {
  sales: [
    { id: "s1", customer: "Acme", revenue: 100, status: "paid" },
    { id: "s2", customer: "Acme", revenue: 50, status: "pending" },
    { id: "s3", customer: "Globex", revenue: 25, status: "paid" },
  ],
  procurement: [{ id: "p1", supplier: "Supply Co", spend: 10, status: "approved" }],
  inventory: [{ id: "i1", product: "Widget", quantity: 4 }],
  customers: [
    { id: "c1", name: "Acme", segment: "Enterprise" },
    { id: "c2", name: "Globex", segment: "Growth" },
  ],
};
const loadSource = vi.fn(async (source: DataSource) => structuredClone(sourceRows[source]));
const position = { x: 0, y: 0 };

function definition(nodes: PipelineDefinition["nodes"], edges: PipelineDefinition["edges"]): PipelineDefinition {
  return { nodes, edges };
}

describe("transformation engine", () => {
  it("filters, calculates and aggregates rows in topological order", async () => {
    const result = await runPipeline(definition([
      { id: "source", type: "source", position, config: { source: "sales" } },
      { id: "filter", type: "filter", position, config: { field: "status", operator: "eq", value: "paid" } },
      { id: "tax", type: "calculated", position, config: { left: "revenue", right: "0.1", operator: "multiply", output: "tax" } },
      { id: "aggregate", type: "aggregate", position, config: { groupBy: "customer", measure: "tax", aggregation: "sum", output: "tax_total" } },
      { id: "output", type: "output", position, config: { limit: 10 } },
    ], [
      { id: "e1", source: "source", target: "filter" },
      { id: "e2", source: "filter", target: "tax" },
      { id: "e3", source: "tax", target: "aggregate" },
      { id: "e4", source: "aggregate", target: "output" },
    ]), loadSource);
    expect(result).toEqual([
      { customer: "Acme", tax_total: 10 },
      { customer: "Globex", tax_total: 2.5 },
    ]);
  });

  it("uses left and right handles for joins regardless of edge order", async () => {
    const result = await runPipeline(definition([
      { id: "sales", type: "source", position, config: { source: "sales" } },
      { id: "customers", type: "source", position, config: { source: "customers" } },
      { id: "join", type: "join", position, config: { leftKey: "customer", rightKey: "name", joinType: "left" } },
      { id: "select", type: "select", position, config: { columns: "customer,segment,revenue" } },
    ], [
      { id: "right", source: "customers", target: "join", targetHandle: "right" },
      { id: "left", source: "sales", target: "join", targetHandle: "left" },
      { id: "out", source: "join", target: "select" },
    ]), loadSource);
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ customer: "Acme", segment: "Enterprise", revenue: 100 });
  });

  it("unions multiple inputs and selects a stable column set", async () => {
    const result = await runPipeline(definition([
      { id: "sales", type: "source", position, config: { source: "sales" } },
      { id: "procurement", type: "source", position, config: { source: "procurement" } },
      { id: "union", type: "union", position, config: {} },
      { id: "select", type: "select", position, config: { columns: "id,status" } },
    ], [
      { id: "e1", source: "sales", target: "union" },
      { id: "e2", source: "procurement", target: "union" },
      { id: "e3", source: "union", target: "select" },
    ]), loadSource);
    expect(result).toHaveLength(4);
    expect(result[3]).toEqual({ id: "p1", status: "approved" });
  });

  it("rejects cycles and malformed joins", async () => {
    const cyclic = definition([
      { id: "a", type: "filter", position, config: {} },
      { id: "b", type: "filter", position, config: {} },
    ], [
      { id: "ab", source: "a", target: "b" },
      { id: "ba", source: "b", target: "a" },
    ]);
    await expect(runPipeline(cyclic, loadSource)).rejects.toThrow("cycle");

    const malformedJoin = definition([
      { id: "sales", type: "source", position, config: { source: "sales" } },
      { id: "join", type: "join", position, config: { leftKey: "customer", rightKey: "name" } },
    ], [{ id: "left", source: "sales", target: "join", targetHandle: "left" }]);
    await expect(runPipeline(malformedJoin, loadSource)).rejects.toThrow("left and right handles");
  });
});
