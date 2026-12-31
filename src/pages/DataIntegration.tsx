import { useMemo, useState } from "react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/providers/auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Activity, Clock3, Database, Eye, FileSpreadsheet, Globe, Link2, Play, Plus, RefreshCw, Settings2, Trash2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

const CONNECTION_ICONS: Record<string, LucideIcon> = {
  mysql: Database, postgres: Database, rest_api: Globe, json: FileSpreadsheet, csv: FileSpreadsheet,
};
const CONNECTION_COLORS: Record<string, string> = {
  mysql: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  postgres: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
  rest_api: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  json: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  csv: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
};

type ConnectionType = "mysql" | "postgres" | "rest_api" | "json" | "csv";
type DatasetSourceType = "file" | "database" | "api" | "connection";
type ConnectionItem = {
  id: string;
  name: string;
  type: string;
  config: Record<string, unknown>;
  isActive: boolean;
  lastSyncAt: Date | null;
  lastSyncStatus: "success" | "failed" | "pending" | null;
  lastSyncError: string | null;
  lastSyncRowCount: number | null;
  lastSyncDurationMs: number | null;
  refreshSchedule: string | null;
  refreshEnabled: boolean;
};
const emptyConnection = {
  name: "", type: "rest_api" as ConnectionType, url: "", format: "json", dataPath: "items",
  pagination: "none", pageSize: "100", host: "", port: "", database: "", schema: "", table: "",
  columns: "", username: "", password: "", bearerToken: "", incrementalColumn: "",
  incrementalParam: "", incrementalValuePath: "", recordKeyPath: "", refreshMode: "full",
  refreshSchedule: "", refreshEnabled: false,
};

function displayValue(value: unknown) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function DataIntegration() {
  const { organizationId, workspaceId } = useAuth();
  const [activeTab, setActiveTab] = useState("connections");
  const [connOpen, setConnOpen] = useState(false);
  const [datasetOpen, setDatasetOpen] = useState(false);
  const [historyConnection, setHistoryConnection] = useState<ConnectionItem | null>(null);
  const [previewDataset, setPreviewDataset] = useState<{ id: string; name: string } | null>(null);
  const [previewSnapshot, setPreviewSnapshot] = useState<string>("");
  const [scheduleConnection, setScheduleConnection] = useState<ConnectionItem | null>(null);
  const [scheduleForm, setScheduleForm] = useState({ cron: "", enabled: false, mode: "full" });
  const [refreshTargets, setRefreshTargets] = useState<Record<string, string>>({});
  const [newConn, setNewConn] = useState(emptyConnection);
  const [newDataset, setNewDataset] = useState<{ name: string; description: string; sourceType: DatasetSourceType; sourceId: string; tags: string[] }>({
    name: "", description: "", sourceType: "connection", sourceId: "", tags: [],
  });

  const utils = trpc.useUtils();
  const connectionsQuery = trpc.data.connections.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId, refetchInterval: 5_000 },
  );
  const datasetsQuery = trpc.data.datasets.useQuery(
    { organizationId: organizationId || "" }, { enabled: !!organizationId },
  );
  const connections = connectionsQuery.data as ConnectionItem[] | undefined;
  const datasetsList = datasetsQuery.data;
  const historyQuery = trpc.data.ingestionHistory.useQuery(
    { connectionId: historyConnection?.id || "" },
    { enabled: !!historyConnection, refetchInterval: 2_000 },
  );
  const versionsQuery = trpc.data.datasetVersions.useQuery(
    { id: previewDataset?.id || "" }, { enabled: !!previewDataset },
  );
  const previewQuery = trpc.data.datasetPreview.useQuery(
    { id: previewDataset?.id || "", snapshotId: previewSnapshot || undefined, limit: 50 },
    { enabled: !!previewDataset },
  );

  const invalidateData = () => {
    void utils.data.connections.invalidate();
    void utils.data.datasets.invalidate();
    void utils.data.ingestionHistory.invalidate();
    void utils.data.datasetVersions.invalidate();
    void utils.data.datasetPreview.invalidate();
  };
  const createConn = trpc.data.createConnection.useMutation({
    onSuccess: () => {
      toast.success("Connection saved with encrypted credentials");
      setConnOpen(false);
      setNewConn(emptyConnection);
      invalidateData();
    },
    onError: (error) => toast.error(error.message),
  });
  const createDataset = trpc.data.createDataset.useMutation({
    onSuccess: () => { toast.success("Dataset created"); setDatasetOpen(false); invalidateData(); },
    onError: (error) => toast.error(error.message),
  });
  const deleteConn = trpc.data.deleteConnection.useMutation({
    onSuccess: () => { toast.success("Connection disabled"); invalidateData(); },
    onError: (error) => toast.error(error.message),
  });
  const testConn = trpc.data.testConnection.useMutation({
    onSuccess: (result) => {
      if (result.success) toast.success(result.message);
      else toast.error(result.message);
      invalidateData();
    },
    onError: (error) => toast.error(error.message),
  });
  const refreshConn = trpc.data.refreshConnection.useMutation({
    onSuccess: (result) => {
      toast.success(result.created ? "Refresh queued" : "Existing refresh returned");
      invalidateData();
    },
    onError: (error) => toast.error(error.message),
  });
  const updateConn = trpc.data.updateConnection.useMutation({
    onSuccess: () => { toast.success("Schedule saved"); setScheduleConnection(null); invalidateData(); },
    onError: (error) => toast.error(error.message),
  });

  const activeConnections = useMemo(() => (connections || []).filter((connection) => connection.isActive), [connections]);
  const previewColumns = useMemo(() => {
    const first = previewQuery.data?.rows[0]?.data;
    return first ? Object.keys(first).slice(0, 10) : [];
  }, [previewQuery.data]);

  if (!organizationId) return <div className="py-12 text-center text-slate-500 dark:text-slate-400">Select an organization first</div>;

  const submitConnection = () => {
    if (!workspaceId) return;
    const sql = ["mysql", "postgres"].includes(newConn.type);
    const config = sql ? {
      host: newConn.host,
      port: newConn.port ? Number(newConn.port) : undefined,
      database: newConn.database,
      schema: newConn.schema || undefined,
      table: newConn.table,
      columns: newConn.columns ? newConn.columns.split(",").map((column) => column.trim()).filter(Boolean) : undefined,
      incrementalColumn: newConn.incrementalColumn || undefined,
      refreshMode: newConn.refreshMode,
    } : {
      url: newConn.url,
      format: newConn.format,
      dataPath: newConn.dataPath || undefined,
      pagination: newConn.pagination,
      pageSize: Number(newConn.pageSize),
      incrementalParam: newConn.incrementalParam || undefined,
      incrementalValuePath: newConn.incrementalValuePath || undefined,
      recordKeyPath: newConn.recordKeyPath || undefined,
      refreshMode: newConn.refreshMode,
    };
    const credentials = sql
      ? { username: newConn.username, password: newConn.password }
      : newConn.bearerToken ? { bearerToken: newConn.bearerToken } : {};
    createConn.mutate({
      name: newConn.name, type: newConn.type, config, credentials,
      organizationId, workspaceId, refreshSchedule: newConn.refreshSchedule || null,
      refreshEnabled: newConn.refreshEnabled,
    });
  };

  const openSchedule = (connection: ConnectionItem) => {
    setScheduleConnection(connection);
    setScheduleForm({ cron: connection.refreshSchedule || "", enabled: connection.refreshEnabled, mode: "full" });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2"><Database className="w-6 h-6 text-blue-600" /> Data Integration</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Validated ingestion, durable snapshots, and refresh monitoring.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Dialog open={datasetOpen} onOpenChange={setDatasetOpen}>
            <DialogTrigger asChild><Button variant="outline" size="sm"><Plus className="w-4 h-4 mr-1" /> Dataset</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New Dataset</DialogTitle><DialogDescription>Link a dataset to a validated connection for persistent refreshes.</DialogDescription></DialogHeader>
              <div className="space-y-3 pt-4">
                <Label htmlFor="dataset-name">Name</Label>
                <Input id="dataset-name" value={newDataset.name} onChange={(event) => setNewDataset((value) => ({ ...value, name: event.target.value }))} />
                <Label htmlFor="dataset-description">Description</Label>
                <Textarea id="dataset-description" value={newDataset.description} onChange={(event) => setNewDataset((value) => ({ ...value, description: event.target.value }))} />
                <Label>Source</Label>
                <Select value={newDataset.sourceType} onValueChange={(value) => setNewDataset((current) => ({ ...current, sourceType: value as DatasetSourceType }))}>
                  <SelectTrigger aria-label="Dataset source type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="connection">Existing Connection</SelectItem>
                    <SelectItem value="file">File Upload</SelectItem>
                    <SelectItem value="database">Database</SelectItem>
                    <SelectItem value="api">API</SelectItem>
                  </SelectContent>
                </Select>
                {newDataset.sourceType === "connection" && (
                  <Select value={newDataset.sourceId} onValueChange={(value) => setNewDataset((current) => ({ ...current, sourceId: value }))}>
                    <SelectTrigger aria-label="Source connection"><SelectValue placeholder="Select a connection" /></SelectTrigger>
                    <SelectContent>{activeConnections.map((connection) => <SelectItem key={connection.id} value={connection.id}>{connection.name}</SelectItem>)}</SelectContent>
                  </Select>
                )}
                <Button
                  onClick={() => { if (workspaceId) createDataset.mutate({ ...newDataset, organizationId, workspaceId, sourceId: newDataset.sourceId || undefined }); }}
                  disabled={!workspaceId || !newDataset.name || (newDataset.sourceType === "connection" && !newDataset.sourceId) || createDataset.isPending}
                  className="w-full"
                >{createDataset.isPending ? "Creating…" : "Create Dataset"}</Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={connOpen} onOpenChange={setConnOpen}>
            <DialogTrigger asChild><Button size="sm"><Link2 className="w-4 h-4 mr-1" /> Connection</Button></DialogTrigger>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
              <DialogHeader><DialogTitle>New Data Connection</DialogTitle><DialogDescription>Credentials are encrypted on the server and never returned to the browser.</DialogDescription></DialogHeader>
              <div className="grid gap-4 pt-4 sm:grid-cols-2">
                <div className="space-y-2"><Label htmlFor="connection-name">Name</Label><Input id="connection-name" value={newConn.name} onChange={(event) => setNewConn((value) => ({ ...value, name: event.target.value }))} /></div>
                <div className="space-y-2"><Label>Type</Label><Select value={newConn.type} onValueChange={(value) => setNewConn((current) => ({ ...current, type: value as ConnectionType }))}><SelectTrigger aria-label="Connection type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="rest_api">REST API</SelectItem><SelectItem value="json">JSON over HTTP</SelectItem><SelectItem value="csv">CSV over HTTP</SelectItem><SelectItem value="mysql">MySQL / MariaDB</SelectItem><SelectItem value="postgres">PostgreSQL</SelectItem></SelectContent></Select></div>
                {["rest_api", "json", "csv"].includes(newConn.type) ? (
                  <>
                    <div className="space-y-2 sm:col-span-2"><Label htmlFor="connection-url">HTTPS endpoint</Label><Input id="connection-url" type="url" placeholder="https://api.example.com/events" value={newConn.url} onChange={(event) => setNewConn((value) => ({ ...value, url: event.target.value }))} /></div>
                    {newConn.type === "rest_api" && <div className="space-y-2"><Label>Format</Label><Select value={newConn.format} onValueChange={(value) => setNewConn((current) => ({ ...current, format: value }))}><SelectTrigger aria-label="Response format"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="json">JSON</SelectItem><SelectItem value="csv">CSV</SelectItem></SelectContent></Select></div>}
                    <div className="space-y-2"><Label htmlFor="data-path">Row array path</Label><Input id="data-path" placeholder="items" value={newConn.dataPath} onChange={(event) => setNewConn((value) => ({ ...value, dataPath: event.target.value }))} /></div>
                    <div className="space-y-2"><Label>Pagination</Label><Select value={newConn.pagination} onValueChange={(value) => setNewConn((current) => ({ ...current, pagination: value }))}><SelectTrigger aria-label="Pagination mode"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Single request</SelectItem><SelectItem value="page">Page number</SelectItem><SelectItem value="cursor">Cursor</SelectItem></SelectContent></Select></div>
                    <div className="space-y-2"><Label htmlFor="page-size">Page size</Label><Input id="page-size" type="number" min={1} max={1000} value={newConn.pageSize} onChange={(event) => setNewConn((value) => ({ ...value, pageSize: event.target.value }))} /></div>
                    <div className="space-y-2 sm:col-span-2"><Label htmlFor="bearer-token">Bearer token (optional)</Label><Input id="bearer-token" type="password" autoComplete="new-password" value={newConn.bearerToken} onChange={(event) => setNewConn((value) => ({ ...value, bearerToken: event.target.value }))} /></div>
                    <div className="space-y-2"><Label htmlFor="incremental-param">Incremental query parameter</Label><Input id="incremental-param" placeholder="since" value={newConn.incrementalParam} onChange={(event) => setNewConn((value) => ({ ...value, incrementalParam: event.target.value }))} /></div>
                    <div className="space-y-2"><Label htmlFor="incremental-path">Checkpoint row path</Label><Input id="incremental-path" placeholder="id" value={newConn.incrementalValuePath} onChange={(event) => setNewConn((value) => ({ ...value, incrementalValuePath: event.target.value }))} /></div>
                    <div className="space-y-2 sm:col-span-2"><Label htmlFor="record-key">Record key path (incremental deduplication)</Label><Input id="record-key" placeholder="id" value={newConn.recordKeyPath} onChange={(event) => setNewConn((value) => ({ ...value, recordKeyPath: event.target.value }))} /></div>
                  </>
                ) : (
                  <>
                    <div className="space-y-2"><Label htmlFor="database-host">Host</Label><Input id="database-host" value={newConn.host} onChange={(event) => setNewConn((value) => ({ ...value, host: event.target.value }))} /></div>
                    <div className="space-y-2"><Label htmlFor="database-port">Port</Label><Input id="database-port" type="number" placeholder={newConn.type === "mysql" ? "3306" : "5432"} value={newConn.port} onChange={(event) => setNewConn((value) => ({ ...value, port: event.target.value }))} /></div>
                    <div className="space-y-2"><Label htmlFor="database-name">Database</Label><Input id="database-name" value={newConn.database} onChange={(event) => setNewConn((value) => ({ ...value, database: event.target.value }))} /></div>
                    <div className="space-y-2"><Label htmlFor="database-schema">Schema (optional)</Label><Input id="database-schema" value={newConn.schema} onChange={(event) => setNewConn((value) => ({ ...value, schema: event.target.value }))} /></div>
                    <div className="space-y-2"><Label htmlFor="database-table">Table</Label><Input id="database-table" value={newConn.table} onChange={(event) => setNewConn((value) => ({ ...value, table: event.target.value }))} /></div>
                    <div className="space-y-2"><Label htmlFor="database-columns">Columns (comma-separated)</Label><Input id="database-columns" placeholder="id, name, created_at" value={newConn.columns} onChange={(event) => setNewConn((value) => ({ ...value, columns: event.target.value }))} /></div>
                    <div className="space-y-2"><Label htmlFor="database-user">Username</Label><Input id="database-user" autoComplete="off" value={newConn.username} onChange={(event) => setNewConn((value) => ({ ...value, username: event.target.value }))} /></div>
                    <div className="space-y-2"><Label htmlFor="database-password">Password</Label><Input id="database-password" type="password" autoComplete="new-password" value={newConn.password} onChange={(event) => setNewConn((value) => ({ ...value, password: event.target.value }))} /></div>
                    <div className="space-y-2 sm:col-span-2"><Label htmlFor="database-incremental">Incremental column (optional)</Label><Input id="database-incremental" placeholder="updated_at" value={newConn.incrementalColumn} onChange={(event) => setNewConn((value) => ({ ...value, incrementalColumn: event.target.value }))} /></div>
                  </>
                )}
                <div className="space-y-2"><Label htmlFor="refresh-cron">Refresh cron (optional)</Label><Input id="refresh-cron" placeholder="0 * * * *" value={newConn.refreshSchedule} onChange={(event) => setNewConn((value) => ({ ...value, refreshSchedule: event.target.value }))} /></div>
                <div className="flex items-center justify-between rounded-md border p-3"><Label htmlFor="refresh-enabled">Enable schedule</Label><Switch id="refresh-enabled" checked={newConn.refreshEnabled} onCheckedChange={(checked) => setNewConn((value) => ({ ...value, refreshEnabled: checked }))} /></div>
                <p className="text-xs text-slate-500 dark:text-slate-400 sm:col-span-2">Reads are bounded to 5,000 new rows, 25 pages, 5 MiB per response, and 30 seconds. SQL sources use fixed read-only SELECT statements with validated identifiers.</p>
                <Button onClick={submitConnection} disabled={!workspaceId || !newConn.name || createConn.isPending} className="w-full sm:col-span-2">{createConn.isPending ? "Saving…" : "Save Connection"}</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList><TabsTrigger value="connections">Connections</TabsTrigger><TabsTrigger value="datasets">Datasets</TabsTrigger></TabsList>
        <TabsContent value="connections">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {connections?.map((connection) => {
              const Icon = CONNECTION_ICONS[connection.type] || Database;
              const linked = (datasetsList || []).filter((dataset) => dataset.sourceId === connection.id && dataset.status !== "archived");
              const target = refreshTargets[connection.id] || linked[0]?.id || "";
              return (
                <Card key={connection.id}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3"><div className={`flex h-10 w-10 items-center justify-center rounded-lg ${CONNECTION_COLORS[connection.type] || "bg-slate-100"}`}><Icon className="h-5 w-5" /></div><div><CardTitle className="text-base">{connection.name}</CardTitle><CardDescription className="capitalize">{connection.type.replaceAll("_", " ")}</CardDescription></div></div>
                      <Badge variant={connection.lastSyncStatus === "failed" ? "destructive" : connection.lastSyncStatus === "pending" ? "secondary" : connection.isActive ? "default" : "outline"}>{connection.lastSyncStatus || (connection.isActive ? "Configured" : "Inactive")}</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="rounded-md bg-slate-50 p-2 dark:bg-slate-900"><p className="font-semibold text-sm">{connection.lastSyncRowCount ?? "—"}</p><p className="text-slate-500">Rows</p></div>
                      <div className="rounded-md bg-slate-50 p-2 dark:bg-slate-900"><p className="font-semibold text-sm">{connection.lastSyncDurationMs ? `${connection.lastSyncDurationMs} ms` : "—"}</p><p className="text-slate-500">Duration</p></div>
                      <div className="rounded-md bg-slate-50 p-2 dark:bg-slate-900"><p className="font-semibold text-sm">{connection.refreshEnabled ? "On" : "Off"}</p><p className="text-slate-500">Schedule</p></div>
                    </div>
                    {connection.lastSyncError && <p role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">{connection.lastSyncError}</p>}
                    {linked.length > 0 && <Select value={target} onValueChange={(value) => setRefreshTargets((current) => ({ ...current, [connection.id]: value }))}><SelectTrigger aria-label={`Refresh dataset for ${connection.name}`}><SelectValue placeholder="Dataset to refresh" /></SelectTrigger><SelectContent>{linked.map((dataset) => <SelectItem key={dataset.id} value={dataset.id}>{dataset.name}</SelectItem>)}</SelectContent></Select>}
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => testConn.mutate({ id: connection.id })} disabled={testConn.isPending}><Play className="mr-1 h-3.5 w-3.5" /> Test</Button>
                      <Button size="sm" onClick={() => target && refreshConn.mutate({ id: connection.id, datasetId: target, mode: "full" })} disabled={!target || refreshConn.isPending}><RefreshCw className="mr-1 h-3.5 w-3.5" /> Refresh</Button>
                      <Button size="sm" variant="ghost" onClick={() => setHistoryConnection(connection)}><Activity className="mr-1 h-3.5 w-3.5" /> History</Button>
                      <Button size="sm" variant="ghost" aria-label={`Schedule ${connection.name}`} onClick={() => openSchedule(connection)}><Settings2 className="h-3.5 w-3.5" /></Button>
                      <Button size="sm" variant="ghost" aria-label={`Disable ${connection.name}`} onClick={() => deleteConn.mutate({ id: connection.id })}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                    {!linked.length && <p className="text-xs text-slate-500">Create a linked dataset before refreshing.</p>}
                  </CardContent>
                </Card>
              );
            })}
          </div>
          {connections?.length === 0 && <Card><CardContent className="py-12 text-center text-sm text-slate-500">No connections configured. Add a REST, JSON, CSV, MySQL, or PostgreSQL source.</CardContent></Card>}
        </TabsContent>
        <TabsContent value="datasets">
          <Card><CardContent className="pt-6"><div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Source</TableHead><TableHead>Version</TableHead><TableHead>Rows</TableHead><TableHead>Columns</TableHead><TableHead>Status</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
            <TableBody>{datasetsList?.map((dataset) => <TableRow key={dataset.id}>
              <TableCell><p className="text-sm font-medium">{dataset.name}</p><p className="text-xs text-slate-500">{dataset.description || "No description"}</p></TableCell>
              <TableCell><Badge variant="outline" className="text-xs capitalize">{dataset.sourceType}</Badge></TableCell><TableCell>{dataset.version}</TableCell><TableCell>{dataset.rowCount ?? "—"}</TableCell><TableCell>{dataset.columnCount ?? "—"}</TableCell>
              <TableCell><Badge variant={dataset.status === "error" ? "destructive" : dataset.status === "active" ? "default" : "secondary"} className="text-xs capitalize">{dataset.status}</Badge></TableCell>
              <TableCell><Button size="sm" variant="ghost" aria-label={`Preview ${dataset.name}`} onClick={() => { setPreviewDataset({ id: dataset.id, name: dataset.name }); setPreviewSnapshot(""); }}><Eye className="h-4 w-4" /></Button></TableCell>
            </TableRow>)}</TableBody>
          </Table></div>{datasetsList?.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No datasets found</p>}</CardContent></Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!historyConnection} onOpenChange={(open) => !open && setHistoryConnection(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl"><DialogHeader><DialogTitle>Refresh history — {historyConnection?.name}</DialogTitle><DialogDescription>Queued, running, successful, and failed attempts remain visible.</DialogDescription></DialogHeader>
          <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Started</TableHead><TableHead>Mode</TableHead><TableHead>Status</TableHead><TableHead>Rows</TableHead><TableHead>Pages</TableHead><TableHead>Duration</TableHead><TableHead>Details</TableHead></TableRow></TableHeader><TableBody>
            {historyQuery.data?.map((item) => <TableRow key={item.id}><TableCell className="text-xs">{item.startedAt ? new Date(item.startedAt).toLocaleString() : "Queued"}</TableCell><TableCell className="capitalize">{item.mode}</TableCell><TableCell><Badge variant={item.status === "failed" ? "destructive" : item.status === "succeeded" ? "default" : "secondary"}>{item.status}</Badge></TableCell><TableCell>{item.rowCount ?? "—"}</TableCell><TableCell>{item.pageCount ?? "—"}</TableCell><TableCell>{item.durationMs ? `${item.durationMs} ms` : "—"}</TableCell><TableCell className="max-w-xs text-xs">{item.error || (item.schemaDrift ? `Schema +${(item.schemaDrift.added as unknown[] | undefined)?.length || 0} / −${(item.schemaDrift.removed as unknown[] | undefined)?.length || 0}` : "—")}</TableCell></TableRow>)}
          </TableBody></Table></div>{historyQuery.data?.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No refresh attempts yet.</p>}
        </DialogContent>
      </Dialog>

      <Dialog open={!!previewDataset} onOpenChange={(open) => { if (!open) { setPreviewDataset(null); setPreviewSnapshot(""); } }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-6xl"><DialogHeader><DialogTitle>Data preview — {previewDataset?.name}</DialogTitle><DialogDescription>Read rows from any retained snapshot.</DialogDescription></DialogHeader>
          {!!versionsQuery.data?.length && <Select value={previewSnapshot || versionsQuery.data[0]?.id} onValueChange={setPreviewSnapshot}><SelectTrigger aria-label="Dataset snapshot"><SelectValue /></SelectTrigger><SelectContent>{versionsQuery.data.map((version) => <SelectItem key={version.id} value={version.id}>Version {version.version} — {version.rowCount} rows ({version.mode})</SelectItem>)}</SelectContent></Select>}
          {previewQuery.isLoading ? <p className="py-8 text-center text-sm text-slate-500">Loading preview…</p> : previewQuery.data?.rows.length ? <div className="overflow-auto rounded-md border"><Table><TableHeader><TableRow>{previewColumns.map((column) => <TableHead key={column}>{column}</TableHead>)}</TableRow></TableHeader><TableBody>{previewQuery.data.rows.map((row) => <TableRow key={row.rowIndex}>{previewColumns.map((column) => <TableCell key={column} className="max-w-xs truncate text-xs">{displayValue(row.data[column])}</TableCell>)}</TableRow>)}</TableBody></Table></div> : <p className="py-8 text-center text-sm text-slate-500">No snapshot rows. Refresh the linked connection first.</p>}
        </DialogContent>
      </Dialog>

      <Dialog open={!!scheduleConnection} onOpenChange={(open) => !open && setScheduleConnection(null)}>
        <DialogContent><DialogHeader><DialogTitle>Refresh schedule — {scheduleConnection?.name}</DialogTitle><DialogDescription>Use a standard five-field cron expression. Scheduled runs are deduplicated by their scheduled minute.</DialogDescription></DialogHeader>
          <div className="space-y-4"><div className="space-y-2"><Label htmlFor="edit-schedule">Cron expression</Label><Input id="edit-schedule" placeholder="0 * * * *" value={scheduleForm.cron} onChange={(event) => setScheduleForm((value) => ({ ...value, cron: event.target.value }))} /></div>
            <div className="space-y-2"><Label>Refresh mode</Label><Select value={scheduleForm.mode} onValueChange={(value) => setScheduleForm((current) => ({ ...current, mode: value }))}><SelectTrigger aria-label="Scheduled refresh mode"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="full">Full refresh</SelectItem><SelectItem value="incremental">Incremental refresh</SelectItem></SelectContent></Select></div>
            <div className="flex items-center justify-between"><Label htmlFor="edit-schedule-enabled">Enabled</Label><Switch id="edit-schedule-enabled" checked={scheduleForm.enabled} onCheckedChange={(checked) => setScheduleForm((value) => ({ ...value, enabled: checked }))} /></div>
            <Button className="w-full" disabled={!scheduleConnection || updateConn.isPending} onClick={() => { if (!scheduleConnection) return; const current = connections?.find((item) => item.id === scheduleConnection.id); updateConn.mutate({ id: scheduleConnection.id, config: { ...current?.config, refreshMode: scheduleForm.mode }, refreshSchedule: scheduleForm.cron || null, refreshEnabled: scheduleForm.enabled }); }}>Save schedule</Button>
            <p className="flex items-center gap-2 text-xs text-slate-500"><Clock3 className="h-3.5 w-3.5" /> Incremental mode requires the connector’s checkpoint configuration.</p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
