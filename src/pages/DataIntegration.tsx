import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/providers/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Database, FileSpreadsheet, Globe, Cloud, Plus, Link2, Trash2, type LucideIcon } from "lucide-react";

const CONNECTION_ICONS: Record<string, LucideIcon> = {
  mysql: Database, postgres: Database, sqlite: Database,
  csv: FileSpreadsheet, excel: FileSpreadsheet, json: FileSpreadsheet,
  s3: Cloud, rest_api: Globe, google_sheets: FileSpreadsheet,
};

const CONNECTION_COLORS: Record<string, string> = {
  mysql: "bg-blue-50 text-blue-700", postgres: "bg-indigo-50 text-indigo-700",
  sqlite: "bg-slate-50 text-slate-700", csv: "bg-emerald-50 text-emerald-700",
  excel: "bg-emerald-50 text-emerald-700", json: "bg-amber-50 text-amber-700",
  s3: "bg-orange-50 text-orange-700", rest_api: "bg-violet-50 text-violet-700",
  google_sheets: "bg-green-50 text-green-700",
};

export default function DataIntegration() {
  const { organizationId, workspaceId } = useAuth();
  const [activeTab, setActiveTab] = useState("connections");
  const [connOpen, setConnOpen] = useState(false);
  const [datasetOpen, setDatasetOpen] = useState(false);

  const utils = trpc.useUtils();
  const { data: connections } = trpc.data.connections.useQuery(
    { organizationId: organizationId || "" }, { enabled: !!organizationId }
  );
  const { data: datasetsList } = trpc.data.datasets.useQuery(
    { organizationId: organizationId || "" }, { enabled: !!organizationId }
  );

  const createConn = trpc.data.createConnection.useMutation({ onSuccess: () => { utils.data.connections.invalidate(); setConnOpen(false); } });
  const createDataset = trpc.data.createDataset.useMutation({ onSuccess: () => { utils.data.datasets.invalidate(); setDatasetOpen(false); } });
  const deleteConn = trpc.data.deleteConnection.useMutation({ onSuccess: () => utils.data.connections.invalidate() });

  type ConnectionType = "mysql" | "postgres" | "sqlite" | "csv" | "excel" | "json" | "s3" | "rest_api" | "google_sheets";
  type DatasetSourceType = "file" | "database" | "api" | "connection";
  const [newConn, setNewConn] = useState<{ name: string; type: ConnectionType; config: Record<string, unknown> }>({ name: "", type: "csv", config: {} });
  const [newDataset, setNewDataset] = useState<{ name: string; description: string; sourceType: DatasetSourceType; sourceId: string; tags: string[] }>({ name: "", description: "", sourceType: "file", sourceId: "", tags: [] });

  if (!organizationId) return <div className="py-12 text-center text-slate-500 dark:text-slate-400">Select an organization first</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold flex items-center gap-2"><Database className="w-6 h-6 text-blue-600" /> Data Integration</h2>
        <div className="flex flex-wrap gap-2">
          <Dialog open={datasetOpen} onOpenChange={setDatasetOpen}>
            <DialogTrigger asChild><Button variant="outline" size="sm"><Plus className="w-4 h-4 mr-1" /> Dataset</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New Dataset</DialogTitle></DialogHeader>
              <div className="space-y-3 pt-4">
                <Input placeholder="Dataset Name" value={newDataset.name} onChange={e => setNewDataset(d => ({ ...d, name: e.target.value }))} />
                <Textarea placeholder="Description" value={newDataset.description} onChange={e => setNewDataset(d => ({ ...d, description: e.target.value }))} />
                <Select value={newDataset.sourceType} onValueChange={v => setNewDataset(d => ({ ...d, sourceType: v as DatasetSourceType }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="file">File Upload</SelectItem>
                    <SelectItem value="database">Database</SelectItem>
                    <SelectItem value="api">API</SelectItem>
                    <SelectItem value="connection">Existing Connection</SelectItem>
                  </SelectContent>
                </Select>
                {!workspaceId && <p className="text-sm text-slate-500 dark:text-slate-400">Select a workspace before creating a dataset.</p>}
                <Button
                  onClick={() => { if (workspaceId) createDataset.mutate({ ...newDataset, organizationId, workspaceId }); }}
                  disabled={!workspaceId || createDataset.isPending}
                  className="w-full"
                >
                  {createDataset.isPending ? "Creating..." : "Create Dataset"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={connOpen} onOpenChange={setConnOpen}>
            <DialogTrigger asChild><Button size="sm"><Link2 className="w-4 h-4 mr-1" /> Connection</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New Data Connection</DialogTitle></DialogHeader>
              <div className="space-y-3 pt-4">
                <Input placeholder="Connection Name" value={newConn.name} onChange={e => setNewConn(c => ({ ...c, name: e.target.value }))} />
                <Select value={newConn.type} onValueChange={v => setNewConn(c => ({ ...c, type: v as ConnectionType }))}>
                  <SelectTrigger><SelectValue placeholder="Source Type" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mysql">MySQL</SelectItem>
                    <SelectItem value="postgres">PostgreSQL</SelectItem>
                    <SelectItem value="sqlite">SQLite</SelectItem>
                    <SelectItem value="csv">CSV File</SelectItem>
                    <SelectItem value="excel">Excel</SelectItem>
                    <SelectItem value="json">JSON</SelectItem>
                    <SelectItem value="s3">Amazon S3</SelectItem>
                    <SelectItem value="rest_api">REST API</SelectItem>
                    <SelectItem value="google_sheets">Google Sheets</SelectItem>
                  </SelectContent>
                </Select>
                {!workspaceId && <p className="text-sm text-slate-500 dark:text-slate-400">Select a workspace before creating a connection.</p>}
                <Button
                  onClick={() => { if (workspaceId) createConn.mutate({ ...newConn, organizationId, workspaceId }); }}
                  disabled={!workspaceId || createConn.isPending}
                  className="w-full"
                >
                  {createConn.isPending ? "Creating..." : "Create Connection"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="connections">Connections</TabsTrigger>
          <TabsTrigger value="datasets">Datasets</TabsTrigger>
        </TabsList>

        <TabsContent value="connections">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {connections?.map(c => {
              const Icon = CONNECTION_ICONS[c.type] || Database;
              return (
                <Card key={c.id}>
                  <CardContent className="pt-6">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${CONNECTION_COLORS[c.type] || "bg-slate-50"}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="font-medium">{c.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">{c.type.replace("_", " ")}</p>
                        </div>
                      </div>
                      <Badge variant={c.isActive ? "default" : "secondary"} className="text-xs">{c.isActive ? "Active" : "Inactive"}</Badge>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => deleteConn.mutate({ id: c.id })}><Trash2 className="w-3 h-3" /></Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
          {connections?.length === 0 && <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">No connections configured</p>}
        </TabsContent>

        <TabsContent value="datasets">
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Name</TableHead><TableHead>Source</TableHead><TableHead>Rows</TableHead><TableHead>Columns</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {datasetsList?.map(ds => (
                    <TableRow key={ds.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium text-sm">{ds.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{ds.description || "No description"}</p>
                        </div>
                      </TableCell>
                      <TableCell><Badge variant="outline" className="capitalize text-xs">{ds.sourceType}</Badge></TableCell>
                      <TableCell>{ds.rowCount ?? "—"}</TableCell>
                      <TableCell>{ds.columnCount ?? "—"}</TableCell>
                      <TableCell><Badge variant={ds.status === "active" ? "default" : "secondary"} className="text-xs capitalize">{ds.status}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {datasetsList?.length === 0 && <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">No datasets found</p>}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
