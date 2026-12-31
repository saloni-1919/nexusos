import { useMemo, useRef, useState } from "react";
import GridLayout, { useContainerWidth, type Layout } from "react-grid-layout";
import {
  AreaChart,
  BarChart3,
  Copy,
  Download,
  Edit3,
  Eye,
  FileJson,
  GripVertical,
  LayoutDashboard,
  LineChart,
  PieChart,
  Plus,
  Save,
  Share2,
  Table2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useSearchParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/providers/auth";
import ChartWidget from "@/components/bi/ChartWidget";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DEFAULT_WIDGET, SOURCE_FIELDS, filterRows, rowsToCsv } from "@/lib/bi";
import { DATA_SOURCE_LABELS, type DashboardLayout, type DashboardWidget, type DataSource } from "@contracts/bi";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

const CHART_TYPES = [
  { value: "bar", label: "Bar", icon: BarChart3 },
  { value: "line", label: "Line", icon: LineChart },
  { value: "area", label: "Area", icon: AreaChart },
  { value: "pie", label: "Pie", icon: PieChart },
  { value: "metric", label: "KPI", icon: LayoutDashboard },
  { value: "table", label: "Table", icon: Table2 },
] as const;

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function WidgetCanvas({ widget, organizationId, search, editing, selected, onSelect, onRemove }: {
  widget: DashboardWidget;
  organizationId: string;
  search: string;
  editing: boolean;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const { data, isLoading, error } = trpc.bi.sourceData.useQuery(
    { organizationId, source: widget.source },
    { staleTime: 30_000 },
  );
  const rows = useMemo(() => filterRows(data ?? [], search), [data, search]);
  return <section
    aria-label={widget.title}
    onClick={onSelect}
    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") onSelect(); }}
    tabIndex={0}
    className={cn("bg-white rounded-xl border overflow-hidden flex flex-col shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600", selected && editing ? "border-blue-600 ring-1 ring-blue-600" : "border-slate-200")}
  >
    <header className="min-h-12 px-3 py-2 flex items-center gap-2 border-b border-slate-100">
      {editing && <GripVertical className="widget-drag-handle w-4 h-4 text-slate-400 cursor-grab active:cursor-grabbing shrink-0" aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-slate-800 truncate">{widget.title}</h3>
        <p className="text-[11px] text-slate-500">{DATA_SOURCE_LABELS[widget.source]} · {widget.aggregation} {widget.measure}</p>
      </div>
      {editing && <button type="button" aria-label={`Remove ${widget.title}`} onClick={(event) => { event.stopPropagation(); onRemove(); }} className="w-8 h-8 grid place-items-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><Trash2 className="w-3.5 h-3.5" /></button>}
    </header>
    <div className="flex-1 min-h-0">
      {isLoading ? <div className="h-full grid place-items-center text-sm text-slate-500">Loading operational data…</div>
        : error ? <div className="h-full grid place-items-center text-sm text-red-600 px-4 text-center">{error.message}</div>
          : <ChartWidget widget={widget} rows={rows} />}
    </div>
  </section>;
}

function ExportDataButton({ widget, organizationId, search }: { widget: DashboardWidget; organizationId: string; search: string }) {
  const { data, isFetching } = trpc.bi.sourceData.useQuery({ organizationId, source: widget.source });
  return <Button variant="outline" className="w-full" disabled={isFetching || !data?.length} onClick={() => {
    const rows = filterRows(data ?? [], search);
    downloadFile(`${widget.title.replaceAll(" ", "-").toLowerCase()}.csv`, rowsToCsv(rows), "text/csv;charset=utf-8");
    toast.success(`Exported ${rows.length} rows`);
  }}><Download className="w-4 h-4 mr-2" /> Export source data</Button>;
}

function DashboardEditor({ dashboard, organizationId, onSaved }: {
  dashboard: { id: string; name: string; description: string | null; isPublic: boolean; version: number; layout: DashboardLayout };
  organizationId: string;
  onSaved: () => void;
}) {
  const [widgets, setWidgets] = useState<DashboardWidget[]>(dashboard.layout.widgets);
  const { width, mounted, containerRef } = useContainerWidth({ measureBeforeMount: true });
  const [search, setSearch] = useState(dashboard.layout.filters.search);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(true);
  const [dirty, setDirty] = useState(false);
  const draggedType = useRef<DashboardWidget["type"] | null>(null);
  const [name, setName] = useState(dashboard.name);
  const [description, setDescription] = useState(dashboard.description ?? "");
  const selected = widgets.find((widget) => widget.id === selectedId) ?? null;
  const utils = trpc.useUtils();
  const update = trpc.bi.update.useMutation({
    onSuccess: () => {
      setDirty(false);
      toast.success("Dashboard saved");
      utils.bi.list.invalidate();
      utils.bi.get.invalidate({ id: dashboard.id });
      onSaved();
    },
    onError: (error) => toast.error(error.message),
  });

  const addWidget = (type: DashboardWidget["type"], position?: { x: number; y: number }) => {
    const id = crypto.randomUUID();
    const preset = type === "metric" ? { ...DEFAULT_WIDGET, title: "Total revenue", w: 4, h: 3 }
      : type === "table" ? { ...DEFAULT_WIDGET, title: "Sales order register", w: 8, h: 4 }
        : { ...DEFAULT_WIDGET, title: `${type[0].toUpperCase()}${type.slice(1)} analysis`, w: 6, h: 4 };
    const widget: DashboardWidget = {
      ...preset,
      id,
      type,
      x: position?.x ?? 0,
      y: position?.y ?? (widgets.length ? Math.max(...widgets.map((item) => item.y + item.h)) : 0),
    };
    setWidgets((items) => [...items, widget]);
    setSelectedId(id);
    setDirty(true);
  };

  const updateSelected = (patch: Partial<DashboardWidget>) => {
    if (!selectedId) return;
    setWidgets((items) => items.map((widget) => widget.id === selectedId ? { ...widget, ...patch } : widget));
    setDirty(true);
  };

  const changeSource = (source: DataSource) => {
    const fields = SOURCE_FIELDS[source];
    updateSelected({ source, dimension: fields.dimensions[0], measure: fields.measures[0] });
  };

  const save = () => update.mutate({
    id: dashboard.id,
    name: name.trim() || "Untitled dashboard",
    description: description.trim() || undefined,
    layout: { widgets, filters: { search } },
  });

  const share = async () => {
    const url = new URL(window.location.href);
    url.hash = `/bi?dashboard=${dashboard.id}`;
    try { await navigator.clipboard.writeText(url.toString()); toast.success("Organization dashboard link copied"); }
    catch { toast.error("Could not access the clipboard"); }
    if (!dashboard.isPublic) update.mutate({ id: dashboard.id, isPublic: true });
  };

  return <div className="space-y-3">
    <div className="flex flex-col xl:flex-row xl:items-center gap-3 bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
      <div className="flex-1 min-w-0">
        <Input aria-label="Dashboard name" value={name} onChange={(event) => { setName(event.target.value); setDirty(true); }} className="border-0 shadow-none text-lg font-semibold px-1 focus-visible:ring-0" />
        <Input aria-label="Dashboard description" value={description} onChange={(event) => { setDescription(event.target.value); setDirty(true); }} placeholder="Add a decision-oriented description" className="border-0 shadow-none text-xs text-slate-500 dark:bg-transparent dark:text-slate-600 px-1 focus-visible:ring-0" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="dark:text-slate-900">v{dashboard.version}{dirty ? " · Unsaved" : ""}</Badge>
        <Button variant="outline" size="sm" onClick={() => setEditing((value) => !value)}>{editing ? <Eye className="w-4 h-4 mr-1" /> : <Edit3 className="w-4 h-4 mr-1" />}{editing ? "Preview" : "Edit"}</Button>
        <Button variant="outline" size="sm" onClick={() => downloadFile(`${name.replaceAll(" ", "-").toLowerCase()}.json`, JSON.stringify({ name, description, layout: { widgets, filters: { search } } }, null, 2), "application/json")}><FileJson className="w-4 h-4 mr-1" /> Export</Button>
        <Button variant="outline" size="sm" onClick={share}><Share2 className="w-4 h-4 mr-1" /> Share</Button>
        <Button size="sm" disabled={!dirty || update.isPending} onClick={save}><Save className="w-4 h-4 mr-1" />{update.isPending ? "Saving…" : "Save"}</Button>
      </div>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-[180px_minmax(0,1fr)] xl:grid-cols-[180px_minmax(0,1fr)_280px] gap-3 items-start">
      {editing && <aside className="bg-[#1E1E24] text-[#E0E0E0] rounded-xl p-3 lg:sticky lg:top-20" aria-label="Visualization palette">
        <div className="mb-3"><p className="text-xs font-semibold uppercase tracking-wider">Visualizations</p><p className="text-[11px] text-[#9A9AAB] mt-1">Drag onto the canvas or tap to add.</p></div>
        <div className="grid grid-cols-3 lg:grid-cols-2 gap-2">
          {CHART_TYPES.map(({ value, label, icon: Icon }) => <button
            type="button"
            key={value}
            draggable
            onDragStart={(event) => { draggedType.current = value; event.dataTransfer.setData("application/nexus-widget", value); event.dataTransfer.effectAllowed = "copy"; }}
            onClick={() => addWidget(value)}
            className="min-h-16 px-2 py-3 rounded-lg border border-[#4A4A5A] bg-[#2A2A33] hover:border-[#00AAFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AAFF] transition-colors flex flex-col items-center justify-center gap-1.5 text-xs"
          ><Icon className="w-4 h-4 text-[#00AAFF]" />{label}</button>)}
        </div>
        <div className="hidden xl:block mt-5 pt-4 border-t border-[#4A4A5A]">
          <p className="text-xs font-semibold mb-2">Canvas guide</p>
          <p className="text-[11px] leading-5 text-[#9A9AAB]">Move widgets by their grip. Resize from the bottom-right corner. Select a widget to configure its data.</p>
        </div>
      </aside>}

      <div ref={containerRef} className={cn("min-w-0 rounded-xl border border-dashed p-2 md:p-3 min-h-[560px] bi-canvas", editing ? "border-slate-300" : "border-transparent")}>
        <div className="mb-3 flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-2">
          <Input aria-label="Filter all dashboard data" placeholder="Filter every visualization…" value={search} onChange={(event) => { setSearch(event.target.value); setDirty(true); }} className="h-9 border-0 shadow-none focus-visible:ring-0" />
          {search && <Button size="sm" variant="ghost" onClick={() => { setSearch(""); setDirty(true); }}>Clear</Button>}
        </div>
        {widgets.length === 0 ? <div className="min-h-[440px] grid place-items-center text-center">
          <div><LayoutDashboard className="w-10 h-10 text-slate-400 mx-auto mb-3" /><h3 className="font-semibold text-slate-800">Build a decision surface</h3><p className="text-sm text-slate-500 mt-1 max-w-sm">Add a visualization, choose its operational source, then arrange the canvas around the questions your team needs to answer.</p>{!editing && <Button className="mt-4" onClick={() => setEditing(true)}>Start editing</Button>}</div>
        </div> : mounted && <GridLayout
          width={width}
          className="layout"
          layout={widgets.map((widget) => ({ i: widget.id, x: widget.x, y: widget.y, w: widget.w, h: widget.h }))}
          gridConfig={{ cols: 12, rowHeight: 72, margin: [12, 12], containerPadding: [0, 0] }}
          dragConfig={{ enabled: editing, handle: ".widget-drag-handle" }}
          resizeConfig={{ enabled: editing }}
          dropConfig={{ enabled: editing, defaultItem: { i: "__dropping-elem__", w: 6, h: 4 } }}
          onDrop={(_layout, item) => {
            const transfer = draggedType.current;
            if (transfer) addWidget(transfer, { x: item?.x ?? 0, y: item?.y ?? 0 });
            draggedType.current = null;
          }}
          onDropDragOver={() => draggedType.current ? { w: 6, h: 4 } : false}
          onLayoutChange={(items: Layout) => setWidgets((current) => current.map((widget) => {
            const item = items.find((entry) => entry.i === widget.id);
            return item ? { ...widget, x: item.x, y: item.y, w: item.w, h: item.h } : widget;
          }))}
          onDragStop={() => setDirty(true)}
          onResizeStop={() => setDirty(true)}
        >
          {widgets.map((widget) => <div key={widget.id} data-grid={{ i: widget.id, x: widget.x, y: widget.y, w: widget.w, h: widget.h }}>
            <WidgetCanvas widget={widget} organizationId={organizationId} search={search} editing={editing} selected={selectedId === widget.id} onSelect={() => setSelectedId(widget.id)} onRemove={() => { setWidgets((items) => items.filter((item) => item.id !== widget.id)); if (selectedId === widget.id) setSelectedId(null); setDirty(true); }} />
          </div>)}
        </GridLayout>}
      </div>

      {editing && <aside className="bg-white rounded-xl border border-slate-200 p-4 xl:sticky xl:top-20" aria-label="Widget inspector">
        <div className="flex items-center justify-between mb-4"><div><h2 className="text-sm font-semibold text-slate-900">Inspector</h2><p className="text-xs text-slate-500 mt-0.5">Selected visualization</p></div>{selected && <Button size="icon" variant="ghost" aria-label="Duplicate widget" onClick={() => { const copy = { ...selected, id: crypto.randomUUID(), title: `${selected.title} copy`, y: selected.y + selected.h }; setWidgets((items) => [...items, copy]); setSelectedId(copy.id); setDirty(true); }}><Copy className="w-4 h-4" /></Button>}</div>
        {!selected ? <p className="text-sm text-slate-500 py-8 text-center">Select a widget on the canvas to configure it.</p> : <div className="space-y-4">
          <label className="block text-xs font-medium text-slate-700">Title<Input className="mt-1.5" value={selected.title} onChange={(event) => updateSelected({ title: event.target.value })} /></label>
          <label className="block text-xs font-medium text-slate-700">Data source<Select value={selected.source} onValueChange={(value) => changeSource(value as DataSource)}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(DATA_SOURCE_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></label>
          <label className="block text-xs font-medium text-slate-700">Visualization<Select value={selected.type} onValueChange={(value) => updateSelected({ type: value as DashboardWidget["type"] })}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent>{CHART_TYPES.map((type) => <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>)}</SelectContent></Select></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-700">Dimension<Select value={selected.dimension} onValueChange={(value) => updateSelected({ dimension: value })}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent>{SOURCE_FIELDS[selected.source].dimensions.map((field) => <SelectItem key={field} value={field}>{field}</SelectItem>)}</SelectContent></Select></label>
            <label className="block text-xs font-medium text-slate-700">Measure<Select value={selected.measure} onValueChange={(value) => updateSelected({ measure: value })}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent>{SOURCE_FIELDS[selected.source].measures.map((field) => <SelectItem key={field} value={field}>{field}</SelectItem>)}</SelectContent></Select></label>
          </div>
          <label className="block text-xs font-medium text-slate-700">Aggregation<Select value={selected.aggregation} onValueChange={(value) => updateSelected({ aggregation: value as DashboardWidget["aggregation"] })}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent>{["sum", "avg", "count", "min", "max"].map((value) => <SelectItem key={value} value={value}>{value.toUpperCase()}</SelectItem>)}</SelectContent></Select></label>
          <label className="flex items-center justify-between text-xs font-medium text-slate-700">Series color<input aria-label="Series color" type="color" value={selected.color} onChange={(event) => updateSelected({ color: event.target.value })} className="w-12 h-9 cursor-pointer rounded border border-slate-300 bg-white" /></label>
          <ExportDataButton widget={selected} organizationId={organizationId} search={search} />
        </div>}
      </aside>}
    </div>
  </div>;
}

export default function BIDashboardBuilder() {
  const { organizationId, workspaceId } = useAuth();
  const [params, setParams] = useSearchParams();
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("Executive overview");
  const [newDescription, setNewDescription] = useState("Revenue, spend, inventory and customer health in one view.");
  const [localSelected, setLocalSelected] = useState<string | null>(null);
  const utils = trpc.useUtils();
  const { data: dashboards, isLoading } = trpc.bi.list.useQuery(
    { organizationId: organizationId || "", workspaceId: workspaceId || undefined },
    { enabled: Boolean(organizationId) },
  );
  const selectedId = localSelected ?? params.get("dashboard") ?? dashboards?.[0]?.id ?? null;
  const { data: dashboard, isLoading: dashboardLoading } = trpc.bi.get.useQuery(
    { id: selectedId || "" },
    { enabled: Boolean(selectedId) },
  );
  const create = trpc.bi.create.useMutation({
    onSuccess: ({ id }) => {
      utils.bi.list.invalidate();
      setLocalSelected(id);
      setParams({ dashboard: id });
      setCreateOpen(false);
      toast.success("Dashboard created");
    },
    onError: (error) => toast.error(error.message),
  });
  const remove = trpc.bi.remove.useMutation({
    onSuccess: () => { utils.bi.list.invalidate(); setLocalSelected(null); setParams({}); toast.success("Dashboard deleted"); },
  });

  if (!organizationId || !workspaceId) return <div className="py-16 text-center text-slate-500">Select an organization and workspace to build dashboards.</div>;
  return <div className="space-y-4">
    <div className="flex flex-col md:flex-row md:items-center gap-3">
      <div className="flex-1"><h1 className="text-2xl font-bold text-slate-900">BI Dashboard Builder</h1><p className="text-sm text-slate-500 mt-1">Compose live operational data into reusable, shareable decision surfaces.</p></div>
      <Button onClick={() => setCreateOpen(true)}><Plus className="w-4 h-4 mr-2" /> New dashboard</Button>
    </div>
    {dashboards && dashboards.length > 0 && <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Saved dashboards">
      {dashboards.map((item) => <button key={item.id} role="tab" aria-selected={selectedId === item.id} onClick={() => { setLocalSelected(item.id); setParams({ dashboard: item.id }); }} className={cn("shrink-0 min-h-10 px-3 rounded-lg border text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600", selectedId === item.id ? "bg-blue-600 border-blue-600 text-white" : "bg-white border-slate-200 text-slate-600 hover:border-slate-400")}>{item.name}</button>)}
    </div>}
    {isLoading || dashboardLoading ? <div className="h-96 grid place-items-center text-slate-500">Loading dashboards…</div>
      : dashboard ? <DashboardEditor key={dashboard.id} dashboard={{ ...dashboard, layout: dashboard.layout as DashboardLayout }} organizationId={organizationId} onSaved={() => {}} />
        : <div className="min-h-[420px] grid place-items-center bg-white border border-slate-200 rounded-xl text-center"><div><LayoutDashboard className="w-12 h-12 text-slate-300 mx-auto mb-4" /><h2 className="text-lg font-semibold">No dashboards yet</h2><p className="text-sm text-slate-500 mt-1 mb-4">Create your first dashboard to start composing live charts.</p><Button onClick={() => setCreateOpen(true)}><Plus className="w-4 h-4 mr-2" /> Create dashboard</Button></div></div>}
    {dashboard && <div className="flex justify-end"><Button variant="ghost" size="sm" className="text-red-600 hover:text-red-700" onClick={() => { if (window.confirm(`Delete “${dashboard.name}”? This cannot be undone.`)) remove.mutate({ id: dashboard.id }); }}><Trash2 className="w-4 h-4 mr-1" /> Delete current dashboard</Button></div>}

    <Dialog open={createOpen} onOpenChange={setCreateOpen}>
      <DialogContent>
        <DialogHeader><DialogTitle>Create a dashboard</DialogTitle></DialogHeader>
        <div className="space-y-4 pt-2">
          <label className="block text-sm font-medium">Name<Input className="mt-1.5" value={newName} onChange={(event) => setNewName(event.target.value)} /></label>
          <label className="block text-sm font-medium">Description<Textarea className="mt-1.5" value={newDescription} onChange={(event) => setNewDescription(event.target.value)} /></label>
          <Button className="w-full" disabled={!newName.trim() || create.isPending} onClick={() => create.mutate({ name: newName.trim(), description: newDescription.trim(), organizationId, workspaceId })}>{create.isPending ? "Creating…" : "Create dashboard"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  </div>;
}
