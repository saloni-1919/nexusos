import type { DataRow, DataSource } from "@contracts/bi";
import type { PipelineDefinition, TransformationNode } from "@contracts/transformation";

const stringConfig = (node: TransformationNode, key: string, fallback = "") => {
  const value = node.config[key];
  return typeof value === "string" ? value : fallback;
};
const numberConfig = (node: TransformationNode, key: string, fallback: number) => {
  const value = Number(node.config[key]);
  return Number.isFinite(value) ? value : fallback;
};

function compare(left: unknown, operator: string, right: string) {
  const leftText = String(left ?? "");
  const leftNumber = Number(left);
  const rightNumber = Number(right);
  const numeric = leftText.trim() !== "" && right.trim() !== "" && Number.isFinite(leftNumber) && Number.isFinite(rightNumber);
  switch (operator) {
    case "neq": return leftText.toLowerCase() !== right.toLowerCase();
    case "gt": return numeric ? leftNumber > rightNumber : leftText > right;
    case "gte": return numeric ? leftNumber >= rightNumber : leftText >= right;
    case "lt": return numeric ? leftNumber < rightNumber : leftText < right;
    case "lte": return numeric ? leftNumber <= rightNumber : leftText <= right;
    case "contains": return leftText.toLowerCase().includes(right.toLowerCase());
    case "isEmpty": return leftText.trim() === "";
    case "notEmpty": return leftText.trim() !== "";
    default: return leftText.toLowerCase() === right.toLowerCase();
  }
}

function applyCalculated(rows: DataRow[], node: TransformationNode) {
  const output = stringConfig(node, "output", "calculated");
  const left = stringConfig(node, "left");
  const right = stringConfig(node, "right");
  const operator = stringConfig(node, "operator", "add");
  if (!left || !right) throw new Error(`Calculated node ${node.id} requires left and right fields`);
  return rows.map((row) => {
    const leftNumber = Number(row[left]);
    const rightValue = row[right] === undefined ? Number(right) : Number(row[right]);
    if (!Number.isFinite(leftNumber) || !Number.isFinite(rightValue)) return { ...row, [output]: null };
    const value = operator === "subtract" ? leftNumber - rightValue
      : operator === "multiply" ? leftNumber * rightValue
        : operator === "divide" ? rightValue === 0 ? null : leftNumber / rightValue
          : leftNumber + rightValue;
    return { ...row, [output]: value === null ? null : Math.round(value * 10000) / 10000 };
  });
}

function applyAggregate(rows: DataRow[], node: TransformationNode) {
  const groupFields = stringConfig(node, "groupBy").split(",").map((field) => field.trim()).filter(Boolean);
  const measure = stringConfig(node, "measure");
  const aggregation = stringConfig(node, "aggregation", "count");
  const output = stringConfig(node, "output", `${measure || "rows"}_${aggregation}`);
  const groups = new Map<string, { keys: DataRow; values: number[] }>();
  for (const row of rows) {
    const keys = Object.fromEntries(groupFields.map((field) => [field, row[field] ?? "Unspecified"]));
    const key = JSON.stringify(keys);
    const group = groups.get(key) ?? { keys, values: [] };
    group.values.push(aggregation === "count" ? 1 : Number(row[measure]) || 0);
    groups.set(key, group);
  }
  return Array.from(groups.values(), ({ keys, values }) => {
    const sum = values.reduce((total, value) => total + value, 0);
    const value = aggregation === "avg" ? sum / Math.max(values.length, 1)
      : aggregation === "min" ? Math.min(...values)
        : aggregation === "max" ? Math.max(...values)
          : sum;
    return { ...keys, [output]: Math.round(value * 10000) / 10000 };
  });
}

function applyJoin(inputs: DataRow[][], node: TransformationNode) {
  if (inputs.length !== 2) throw new Error(`Join node ${node.id} requires exactly two inputs`);
  const [leftRows, rightRows] = inputs;
  const leftKey = stringConfig(node, "leftKey");
  const rightKey = stringConfig(node, "rightKey", leftKey);
  if (!leftKey || !rightKey) throw new Error(`Join node ${node.id} requires leftKey and rightKey`);
  const joinType = stringConfig(node, "joinType", "inner");
  const rightIndex = new Map<string, DataRow[]>();
  for (const row of rightRows) {
    const key = String(row[rightKey] ?? "");
    rightIndex.set(key, [...(rightIndex.get(key) ?? []), row]);
  }
  const output: DataRow[] = [];
  for (const left of leftRows) {
    const matches = rightIndex.get(String(left[leftKey] ?? "")) ?? [];
    if (matches.length === 0 && joinType === "left") output.push({ ...left });
    for (const right of matches) {
      const merged: DataRow = { ...left };
      for (const [key, value] of Object.entries(right)) {
        const outputKey = key in left && key !== rightKey ? `right_${key}` : key;
        merged[outputKey] = value;
      }
      output.push(merged);
    }
  }
  return output;
}

export async function runPipeline(
  definition: PipelineDefinition,
  loadSource: (source: DataSource) => Promise<DataRow[]>,
): Promise<DataRow[]> {
  const nodes = new Map(definition.nodes.map((node) => [node.id, node]));
  const indegree = new Map(definition.nodes.map((node) => [node.id, 0]));
  const outgoing = new Map<string, string[]>();
  for (const edge of definition.edges) {
    if (!nodes.has(edge.source) || !nodes.has(edge.target)) throw new Error("Pipeline contains an edge to a missing node");
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), edge.target]);
  }
  const queue = definition.nodes.filter((node) => indegree.get(node.id) === 0).map((node) => node.id);
  const ordered: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    ordered.push(id);
    for (const target of outgoing.get(id) ?? []) {
      const next = (indegree.get(target) ?? 0) - 1;
      indegree.set(target, next);
      if (next === 0) queue.push(target);
    }
  }
  if (ordered.length !== definition.nodes.length) throw new Error("Pipeline contains a cycle");

  const results = new Map<string, DataRow[]>();
  for (const id of ordered) {
    const node = nodes.get(id)!;
    const incoming = definition.edges.filter((edge) => edge.target === id);
    const orderedInputs = node.type === "join"
      ? ["left", "right"].map((handle) => incoming.find((edge) => edge.targetHandle === handle))
      : incoming;
    const inputs = orderedInputs.map((edge) => edge ? results.get(edge.source) ?? [] : []);
    if (node.type === "source") {
      const source = stringConfig(node, "source", "sales") as DataSource;
      if (!["sales", "procurement", "inventory", "customers"].includes(source)) throw new Error(`Unknown source: ${source}`);
      results.set(id, await loadSource(source));
    } else if (node.type === "filter") {
      if (inputs.length !== 1) throw new Error(`Filter node ${id} requires one input`);
      results.set(id, inputs[0].filter((row) => compare(row[stringConfig(node, "field")], stringConfig(node, "operator", "eq"), stringConfig(node, "value"))));
    } else if (node.type === "select") {
      if (inputs.length !== 1) throw new Error(`Select node ${id} requires one input`);
      const columns = stringConfig(node, "columns").split(",").map((column) => column.trim()).filter(Boolean);
      if (!columns.length) throw new Error(`Select node ${id} requires at least one column`);
      results.set(id, inputs[0].map((row) => Object.fromEntries(columns.map((column) => [column, row[column] ?? null]))));
    } else if (node.type === "calculated") {
      if (inputs.length !== 1) throw new Error(`Calculated node ${id} requires one input`);
      results.set(id, applyCalculated(inputs[0], node));
    } else if (node.type === "aggregate") {
      if (inputs.length !== 1) throw new Error(`Aggregate node ${id} requires one input`);
      results.set(id, applyAggregate(inputs[0], node));
    } else if (node.type === "join") {
      if (incoming.length !== 2 || orderedInputs.some((edge) => !edge)) {
        throw new Error(`Join node ${id} requires one connection to each of its left and right handles`);
      }
      results.set(id, applyJoin(inputs, node));
    } else if (node.type === "union") {
      if (inputs.length < 2) throw new Error(`Union node ${id} requires at least two inputs`);
      results.set(id, inputs.flat());
    } else if (node.type === "output") {
      if (inputs.length !== 1) throw new Error(`Output node ${id} requires one input`);
      results.set(id, inputs[0].slice(0, Math.max(1, Math.min(1000, numberConfig(node, "limit", 200)))));
    }
  }
  const outputNode = definition.nodes.find((node) => node.type === "output");
  const resultId = outputNode?.id ?? ordered[ordered.length - 1];
  return resultId ? results.get(resultId) ?? [] : [];
}
