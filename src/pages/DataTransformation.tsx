import { useState } from "react";
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import {
  Braces,
  Calculator,
  CirclePlay,
  Database,
  Download,
  Filter,
  GitMerge,
  Group,
  ListFilter,
  Play,
  Plus,
  Save,
  Table2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useSearchParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/providers/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { rowsToCsv } from "@/lib/bi";
import { DATA_SOURCE_LABELS, type DataRow } from "@contracts/bi";
import type { PipelineDefinition, TransformationNodeType } from "@contracts/transformation";
import "@xyflow/react/dist/style.css";

const NODE_TYPES: { type: TransformationNodeType; label: string; description: string; icon: typeof Database }[] = [
  { type: "source", label: "Source", description: "Operational data", icon: Database },
  { type: "filter", label: "Filter", description: "Keep matching rows", icon: Filter },
  { type: "select", label: "Select", description: "Choose columns", icon: ListFilter },
  { type: "calculated", label: "Calculate", description: "Derived column", icon: Calculator },
  { type: "aggregate", label: "Aggregate", description: "Group and measure", icon: Group },
  { type: "join", label: "Join", description: "Combine two inputs", icon: GitMerge },
  { type: "union", label: "Union", description: "Stack inputs", icon: Braces },
  { type: "output", label: "Output", description: "Limit and preview", icon: Table2 },
];

type FlowData = { label: string; kind: TransformationNodeType; config: Record<string, unknown> };
type FlowNode = Node<FlowData, "pipeline">;
type FlowEdge = Edge;

function PipelineNode({ data, selected }: NodeProps<FlowNode>) {
  const item = NODE_TYPES.find((node) => node.type === data.kind) ?? NODE_TYPES[0];
  const Icon = item.icon;
  return <div className={`w-40 rounded-lg border bg-[#1E1E24] text-[#E0E0E0] shadow-lg transition-colors ${selected ? "border-[#00AAFF] ring-2 ring-[#00AAFF]/25" : "border-[#4A4A5A]"}`}>
    {data.kind !== "source" && (data.kind === "join" ? <>
      <Handle id="left" type="target" position={Position.Left} style={{ top: "38%" }} className="!w-3 !h-3 !bg-[#00AAFF] !border-2 !border-[#1E1E24]" />
      <Handle id="right" type="target" position={Position.Left} style={{ top: "72%" }} className="!w-3 !h-3 !bg-[#7C7262] !border-2 !border-[#1E1E24]" />
    </> : <Handle id="input" type="target" position={Position.Left} className="!w-3 !h-3 !bg-[#00AAFF] !border-2 !border-[#1E1E24]" />)}
    <div className="flex items-center gap-2 p-3"><Icon className="w-4 h-4 text-[#00AAFF] shrink-0" /><div className="min-w-0"><p className="text-xs font-semibold truncate">{data.label}</p><p className="text-[10px] text-[#9A9AAB] truncate">{item.description}</p></div></div>
    <div className="px-3 pb-2 text-[10px] font-mono text-[#9A9AAB] truncate">{data.kind === "source" ? DATA_SOURCE_LABELS[(data.config.source as keyof typeof DATA_SOURCE_LABELS) || "sales"] : Object.values(data.config).slice(0, 2).map(String).join(" · ") || "Configure"}</div>
    {data.kind !== "output" && <Handle id="output" type="source" position={Position.Right} className="!w-3 !h-3 !bg-[#00AAFF] !border-2 !border-[#1E1E24]" />}
  </div>;
}

const nodeTypes = { pipeline: PipelineNode };

function defaultDefinition(): PipelineDefinition {
  return {
    nodes: [
      { id: "source-1", type: "source", position: { x: 40, y: 160 }, config: { source: "sales" } },
      { id: "aggregate-1", type: "aggregate", position: { x: 300, y: 160 }, config: { groupBy: "customer", measure: "revenue", aggregation: "sum", output: "revenue_sum" } },
      { id: "output-1", type: "output", position: { x: 560, y: 160 }, config: { limit: 200 } },
    ],
    edges: [
      { id: "edge-1", source: "source-1", target: "aggregate-1", targetHandle: "input" },
      { id: "edge-2", source: "aggregate-1", target: "output-1", targetHandle: "input" },
    ],
  };
}

function PipelineEditor({ pipeline, organizationId, onSaved }: {
  pipeline: { id: string; name: string; description: string | null; definition: PipelineDefinition; schedule: string | null };
  organizationId: string;
  onSaved: () => void;
}) {
  const initialNodes = pipeline.definition.nodes.map((node) => ({ id: node.id, type: "pipeline" as const, position: node.position, data: { label: NODE_TYPES.find((item) => item.type === node.type)?.label ?? node.type, kind: node.type, config: node.config } }));
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>(pipeline.definition.edges);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState(pipeline.name);
  const [description, setDescription] = useState(pipeline.description ?? "");
  const [schedule, setSchedule] = useState(pipeline.schedule ?? "");
  const [preview, setPreview] = useState<{ rows: DataRow[]; rowCount: number; durationMs: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const selected = nodes.find((node) => node.id === selectedId) ?? null;
  const utils = trpc.useUtils();

  const definition = (): PipelineDefinition => ({
    nodes: nodes.map((node) => ({ id: node.id, type: node.data.kind, position: node.position, config: node.data.config })),
    edges: edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target, sourceHandle: edge.sourceHandle ?? undefined, targetHandle: edge.targetHandle ?? undefined })),
  });
  const updateConfig = (key: string, value: unknown) => {
    if (!selectedId) return;
    setNodes((items) => items.map((node) => node.id === selectedId ? { ...node, data: { ...node.data, config: { ...node.data.config, [key]: value } } } : node));
    setDirty(true);
  };
  const addNode = (type: TransformationNodeType) => {
    const id = `${type}-${crypto.randomUUID().slice(0, 8)}`;
    const config: Record<string, unknown> = type === "source" ? { source: "sales" }
      : type === "filter" ? { field: "status", operator: "eq", value: "paid" }
        : type === "select" ? { columns: "date,customer,revenue" }
          : type === "calculated" ? { left: "revenue", right: "0.08", operator: "multiply", output: "tax" }
            : type === "aggregate" ? { groupBy: "customer", measure: "revenue", aggregation: "sum", output: "revenue_sum" }
              : type === "join" ? { leftKey: "customer", rightKey: "name", joinType: "inner" }
                : type === "output" ? { limit: 200 } : {};
    const index = nodes.length;
    setNodes((items) => [...items, { id, type: "pipeline", position: { x: 80 + (index % 4) * 220, y: 40 + Math.floor(index / 4) * 180 }, data: { label: NODE_TYPES.find((item) => item.type === type)?.label ?? type, kind: type, config } }]);
    setSelectedId(id);
    setDirty(true);
  };
  const save = trpc.transformation.update.useMutation({
    onSuccess: () => { setDirty(false); utils.transformation.list.invalidate(); toast.success("Pipeline saved"); onSaved(); },
    onError: (error) => toast.error(error.message),
  });
  const runPreview = trpc.transformation.preview.useMutation({
    onSuccess: (result) => { setPreview(result); toast.success(`Processed ${result.rowCount} rows in ${result.durationMs} ms`); },
    onError: (error) => { setPreview(null); toast.error(error.message); },
  });
  const execute = trpc.transformation.execute.useMutation({
    onSuccess: (result) => { setPreview(result); utils.transformation.executions.invalidate({ pipelineId: pipeline.id }); toast.success("Execution recorded"); },
    onError: (error) => toast.error(error.message),
  });
  const { data: executions } = trpc.transformation.executions.useQuery({ pipelineId: pipeline.id });

  return <div className="space-y-3">
    <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col xl:flex-row gap-3 xl:items-center shadow-sm">
      <div className="flex-1"><Input aria-label="Pipeline name" value={name} onChange={(event) => { setName(event.target.value); setDirty(true); }} className="border-0 shadow-none text-lg font-semibold px-1 focus-visible:ring-0" /><Input aria-label="Pipeline description" value={description} onChange={(event) => { setDescription(event.target.value); setDirty(true); }} className="border-0 shadow-none text-xs text-slate-500 dark:bg-transparent dark:text-slate-600 px-1 focus-visible:ring-0" /></div>
      <div className="flex flex-wrap gap-2">
        <Badge variant="outline" className="dark:text-slate-900">{dirty ? "Unsaved changes" : `${nodes.length} nodes · ${edges.length} connections`}</Badge>
        <Button variant="outline" size="sm" onClick={() => { if (dirty) toast.error("Save the pipeline before recording an execution"); else execute.mutate({ id: pipeline.id }); }} disabled={execute.isPending}><CirclePlay className="w-4 h-4 mr-1" /> Run & record</Button>
        <Button variant="outline" size="sm" onClick={() => runPreview.mutate({ organizationId, definition: definition() })} disabled={runPreview.isPending}><Play className="w-4 h-4 mr-1" />{runPreview.isPending ? "Processing…" : "Preview"}</Button>
        <Button size="sm" onClick={() => save.mutate({ id: pipeline.id, name: name.trim() || "Untitled pipeline", description, schedule: schedule || undefined, definition: definition() })} disabled={!dirty || save.isPending}><Save className="w-4 h-4 mr-1" /> Save</Button>
      </div>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-[180px_minmax(0,1fr)] xl:grid-cols-[180px_minmax(0,1fr)_280px] gap-3 items-start">
      <aside className="bg-[#1E1E24] text-[#E0E0E0] rounded-xl p-3" aria-label="Transformation node palette">
        <p className="text-xs font-semibold uppercase tracking-wider">Pipeline nodes</p><p className="text-[11px] text-[#9A9AAB] mt-1 mb-3">Tap to add, then connect the handles.</p>
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">{NODE_TYPES.map(({ type, label, icon: Icon }) => <button key={type} type="button" onClick={() => addNode(type)} className="min-h-11 px-2 py-2 rounded-lg border border-[#4A4A5A] bg-[#2A2A33] hover:border-[#00AAFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AAFF] flex items-center gap-2 text-xs"><Icon className="w-4 h-4 text-[#00AAFF]" /><span>{label}</span><Plus className="w-3 h-3 ml-auto text-[#9A9AAB]" /></button>)}</div>
      </aside>

      <div className="h-[590px] rounded-xl overflow-hidden border border-slate-300 bg-[#FAF9F6]">
        <ReactFlow<FlowNode, FlowEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={(changes) => { onNodesChange(changes); if (changes.toArray().some((change) => change.type !== "select")) setDirty(true); }}
          onEdgesChange={(changes) => { onEdgesChange(changes); setDirty(true); }}
          onConnect={(connection: Connection) => { setEdges((items) => addEdge({ ...connection, id: `edge-${crypto.randomUUID().slice(0, 8)}` }, items)); setDirty(true); }}
          onSelectionChange={({ nodes: selectedNodes }) => setSelectedId(selectedNodes[0]?.id ?? null)}
          fitView
          minZoom={0.35}
          maxZoom={1.5}
          deleteKeyCode={["Backspace", "Delete"]}
          onNodesDelete={() => { setSelectedId(null); setDirty(true); }}
          proOptions={{ hideAttribution: false }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#BCBCBC" />
          <Controls showInteractive />
          <MiniMap pannable zoomable nodeColor="#1E1E24" maskColor="rgb(250 249 246 / 70%)" />
        </ReactFlow>
      </div>

      <aside className="bg-white rounded-xl border border-slate-200 p-4" aria-label="Node inspector">
        <div className="flex items-center justify-between mb-4"><div><h2 className="text-sm font-semibold">Node inspector</h2><p className="text-xs text-slate-500 mt-0.5">{selected ? `${selected.data.label} · ${selected.id}` : "No node selected"}</p></div>{selected && <Button size="icon" variant="ghost" aria-label="Delete selected node" onClick={() => { setNodes((items) => items.filter((node) => node.id !== selected.id)); setEdges((items) => items.filter((edge) => edge.source !== selected.id && edge.target !== selected.id)); setSelectedId(null); setDirty(true); }}><Trash2 className="w-4 h-4" /></Button>}</div>
        {!selected ? <p className="text-sm text-slate-500 py-8 text-center">Select a node to configure its transformation.</p> : <div className="space-y-3">
          {selected.data.kind === "source" && <ConfigSelect label="Operational source" value={String(selected.data.config.source ?? "sales")} options={Object.entries(DATA_SOURCE_LABELS).map(([value, label]) => ({ value, label }))} onChange={(value) => updateConfig("source", value)} />}
          {selected.data.kind === "filter" && <><ConfigInput label="Field" value="field" config={selected.data.config} onChange={updateConfig} /><ConfigSelect label="Operator" value={String(selected.data.config.operator ?? "eq")} options={["eq", "neq", "gt", "gte", "lt", "lte", "contains", "isEmpty", "notEmpty"].map((value) => ({ value, label: value }))} onChange={(value) => updateConfig("operator", value)} /><ConfigInput label="Comparison value" value="value" config={selected.data.config} onChange={updateConfig} /></>}
          {selected.data.kind === "select" && <ConfigInput label="Columns (comma separated)" value="columns" config={selected.data.config} onChange={updateConfig} />}
          {selected.data.kind === "calculated" && <><ConfigInput label="Left field" value="left" config={selected.data.config} onChange={updateConfig} /><ConfigSelect label="Operation" value={String(selected.data.config.operator ?? "add")} options={["add", "subtract", "multiply", "divide"].map((value) => ({ value, label: value }))} onChange={(value) => updateConfig("operator", value)} /><ConfigInput label="Right field or number" value="right" config={selected.data.config} onChange={updateConfig} /><ConfigInput label="Output column" value="output" config={selected.data.config} onChange={updateConfig} /></>}
          {selected.data.kind === "aggregate" && <><ConfigInput label="Group by columns" value="groupBy" config={selected.data.config} onChange={updateConfig} /><ConfigInput label="Measure" value="measure" config={selected.data.config} onChange={updateConfig} /><ConfigSelect label="Aggregation" value={String(selected.data.config.aggregation ?? "sum")} options={["sum", "avg", "count", "min", "max"].map((value) => ({ value, label: value }))} onChange={(value) => updateConfig("aggregation", value)} /><ConfigInput label="Output column" value="output" config={selected.data.config} onChange={updateConfig} /></>}
          {selected.data.kind === "join" && <><ConfigInput label="Left key" value="leftKey" config={selected.data.config} onChange={updateConfig} /><ConfigInput label="Right key" value="rightKey" config={selected.data.config} onChange={updateConfig} /><ConfigSelect label="Join type" value={String(selected.data.config.joinType ?? "inner")} options={[{ value: "inner", label: "Inner join" }, { value: "left", label: "Left join" }]} onChange={(value) => updateConfig("joinType", value)} /><p className="text-[11px] text-slate-500">Connect the left input to the upper handle and the right input to the lower handle.</p></>}
          {selected.data.kind === "union" && <p className="text-sm text-slate-600">Connect two or more inputs. Rows are stacked in connection order; use Select afterward to align columns.</p>}
          {selected.data.kind === "output" && <ConfigInput label="Maximum rows" value="limit" config={selected.data.config} onChange={updateConfig} />}
          <label className="block text-xs font-medium text-slate-700 pt-3 border-t">Pipeline schedule (optional cron)<Input className="mt-1.5" placeholder="0 9 * * *" value={schedule} onChange={(event) => { setSchedule(event.target.value); setDirty(true); }} /></label>
        </div>}
      </aside>
    </div>

    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden" aria-label="Pipeline result preview">
      <header className="p-3 flex flex-wrap items-center gap-3 border-b"><div className="flex-1"><h2 className="text-sm font-semibold">Result preview</h2><p className="text-xs text-slate-500">{preview ? `${preview.rowCount} rows · ${preview.durationMs} ms` : "Run a preview to inspect transformed data."}</p></div>{preview && <Button variant="outline" size="sm" onClick={() => {
        const url = URL.createObjectURL(new Blob([rowsToCsv(preview.rows)], { type: "text/csv;charset=utf-8" }));
        const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${name.replaceAll(" ", "-").toLowerCase()}-result.csv`; anchor.click(); URL.revokeObjectURL(url);
      }}><Download className="w-4 h-4 mr-1" /> Export CSV</Button>}</header>
      <div className="max-h-80 overflow-auto">{preview ? preview.rows.length ? <ResultTable rows={preview.rows} /> : <p className="p-8 text-center text-sm text-slate-500">The pipeline returned no rows. Check filters and join keys.</p> : <p className="p-8 text-center text-sm text-slate-500">No preview yet.</p>}</div>
    </section>

    <section className="bg-white rounded-xl border border-slate-200 p-4"><h2 className="text-sm font-semibold mb-3">Execution history</h2>{executions?.length ? <div className="grid gap-2">{executions.map((execution) => <div key={execution.id} className="flex flex-wrap items-center gap-3 text-xs border-b last:border-0 pb-2"><Badge variant={execution.status === "completed" ? "default" : execution.status === "failed" ? "destructive" : "secondary"}>{execution.status}</Badge><span>{execution.rowCount ?? "—"} rows</span><span>{execution.durationMs ?? "—"} ms</span><span className="text-slate-500 ml-auto">{new Date(execution.startedAt).toLocaleString()}</span>{execution.error && <p className="w-full text-red-600">{execution.error}</p>}</div>)}</div> : <p className="text-sm text-slate-500">No recorded executions. Save the pipeline, then choose Run & record.</p>}</section>
  </div>;
}

function ConfigInput({ label, value, config, onChange }: { label: string; value: string; config: Record<string, unknown>; onChange: (key: string, value: unknown) => void }) {
  return <label className="block text-xs font-medium text-slate-700">{label}<Input className="mt-1.5" value={String(config[value] ?? "")} onChange={(event) => onChange(value, event.target.value)} /></label>;
}
function ConfigSelect({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  return <label className="block text-xs font-medium text-slate-700">{label}<Select value={value} onValueChange={onChange}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></label>;
}
function ResultTable({ rows }: { rows: DataRow[] }) {
  const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  return <table className="w-full text-xs border-collapse"><thead className="sticky top-0 bg-slate-50"><tr>{columns.map((column) => <th key={column} className="text-left p-2 border-b font-medium text-slate-600">{column}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{columns.map((column) => <td key={column} className="p-2 border-b border-slate-100 tabular-nums">{String(row[column] ?? "—")}</td>)}</tr>)}</tbody></table>;
}

export default function DataTransformation() {
  const { organizationId, workspaceId } = useAuth();
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("Sales performance pipeline");
  const utils = trpc.useUtils();
  const { data: pipelines, isLoading } = trpc.transformation.list.useQuery({ organizationId: organizationId || "", workspaceId: workspaceId || undefined }, { enabled: Boolean(organizationId) });
  const activeId = selectedId ?? params.get("pipeline") ?? pipelines?.[0]?.id ?? null;
  const { data: pipeline } = trpc.transformation.get.useQuery({ id: activeId || "" }, { enabled: Boolean(activeId) });
  const create = trpc.transformation.create.useMutation({
    onSuccess: ({ id }) => { utils.transformation.list.invalidate(); setSelectedId(id); setParams({ pipeline: id }); setCreateOpen(false); toast.success("Pipeline created"); },
    onError: (error) => toast.error(error.message),
  });
  const remove = trpc.transformation.remove.useMutation({ onSuccess: () => { utils.transformation.list.invalidate(); setSelectedId(null); setParams({}); toast.success("Pipeline deleted"); } });

  if (!organizationId || !workspaceId) return <div className="py-16 text-center text-slate-500">Select an organization and workspace to build pipelines.</div>;
  return <div className="space-y-4">
    <div className="flex flex-col md:flex-row md:items-center gap-3"><div className="flex-1"><h1 className="text-2xl font-bold text-slate-900">Data Transformation</h1><p className="text-sm text-slate-500 mt-1">Build reproducible ETL pipelines from operational data, then preview and export the result.</p></div><Button onClick={() => setCreateOpen(true)}><Plus className="w-4 h-4 mr-2" /> New pipeline</Button></div>
    {pipelines && pipelines.length > 0 && <div className="flex gap-2 overflow-x-auto pb-1">{pipelines.map((item) => <button key={item.id} onClick={() => { setSelectedId(item.id); setParams({ pipeline: item.id }); }} className={`shrink-0 min-h-10 px-3 rounded-lg border text-sm ${activeId === item.id ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200"}`}>{item.name}</button>)}</div>}
    {isLoading ? <div className="h-96 grid place-items-center text-slate-500">Loading pipelines…</div> : pipeline ? <><PipelineEditor key={pipeline.id} pipeline={{ ...pipeline, definition: pipeline.definition as PipelineDefinition }} organizationId={organizationId} onSaved={() => {}} /><div className="flex justify-end"><Button variant="ghost" size="sm" className="text-red-600" onClick={() => { if (window.confirm(`Delete “${pipeline.name}”?`)) remove.mutate({ id: pipeline.id }); }}><Trash2 className="w-4 h-4 mr-1" /> Delete pipeline</Button></div></> : <div className="min-h-[420px] grid place-items-center bg-white border rounded-xl text-center"><div><GitMerge className="w-12 h-12 text-slate-300 mx-auto mb-4" /><h2 className="text-lg font-semibold">No pipelines yet</h2><p className="text-sm text-slate-500 mt-1 mb-4">Start with a source, aggregate and output template.</p><Button onClick={() => setCreateOpen(true)}>Create pipeline</Button></div></div>}
    <Dialog open={createOpen} onOpenChange={setCreateOpen}><DialogContent><DialogHeader><DialogTitle>Create a transformation pipeline</DialogTitle></DialogHeader><div className="space-y-4 pt-2"><label className="block text-sm font-medium">Name<Input className="mt-1.5" value={newName} onChange={(event) => setNewName(event.target.value)} /></label><Button className="w-full" disabled={!newName.trim() || create.isPending} onClick={() => create.mutate({ name: newName.trim(), description: "Reusable operational transformation", organizationId, workspaceId, definition: defaultDefinition() })}>{create.isPending ? "Creating…" : "Create pipeline"}</Button></div></DialogContent></Dialog>
  </div>;
}
