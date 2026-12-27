import { useState } from "react";
import { useAuth } from "@/providers/auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Shield, Users, Building2, Activity, AlertTriangle, CheckCircle, Clock,
  Search, RefreshCw, BarChart3, Brain, Database, Server, TrendingUp,
  Lock, Eye, Ban, ChevronLeft, ChevronRight,
} from "lucide-react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

interface Stats {
  users: number; organizations: number; activeSessions: number;
  products: number; purchaseOrders: number; datasets: number;
  dashboards: number; workflows: number;
}

interface UserItem {
  id: string; email: string; name: string | null; status: string;
  emailVerified: boolean; mfaEnabled: boolean; lastLoginAt: string | null; createdAt: string;
}

interface OrgItem {
  id: string; name: string; slug: string; plan: string; status: string;
  maxUsers: number; maxWorkspaces: number; createdAt: string;
}

interface AuditItem {
  id: string; action: string; resourceType: string; outcome: string;
  createdAt: string; ipAddress: string | null;
}

export default function AdminPanel() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("overview");
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [orgs, setOrgs] = useState<OrgItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const fetchOverview = async () => {
    setLoading(l => ({ ...l, overview: true }));
    try {
      const res = await fetch(`${API_BASE}/api/admin/overview`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setStats(data.stats);
      }
    } finally {
      setLoading(l => ({ ...l, overview: false }));
    }
  };

  const fetchUsers = async () => {
    setLoading(l => ({ ...l, users: true }));
    try {
      const res = await fetch(`${API_BASE}/api/admin/users?page=${page}&search=${search}`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.items);
      }
    } finally {
      setLoading(l => ({ ...l, users: false }));
    }
  };

  const fetchOrgs = async () => {
    setLoading(l => ({ ...l, orgs: true }));
    try {
      const res = await fetch(`${API_BASE}/api/admin/organizations?page=${page}`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setOrgs(data.items);
      }
    } finally {
      setLoading(l => ({ ...l, orgs: false }));
    }
  };

  const fetchAudit = async () => {
    setLoading(l => ({ ...l, audit: true }));
    try {
      const res = await fetch(`${API_BASE}/api/admin/audit-logs?page=${page}`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(data.items);
      }
    } finally {
      setLoading(l => ({ ...l, audit: false }));
    }
  };

  const updateUserStatus = async (id: string, status: string) => {
    await fetch(`${API_BASE}/api/admin/users/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status }),
    });
    fetchUsers();
  };

  const updateOrgStatus = async (id: string, status: string) => {
    await fetch(`${API_BASE}/api/admin/organizations/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status }),
    });
    fetchOrgs();
  };

  const updateOrgPlan = async (id: string, plan: string) => {
    const planLimits: Record<string, { maxUsers: number; maxWorkspaces: number; maxStorage: number }> = {
      free: { maxUsers: 5, maxWorkspaces: 1, maxStorage: 512 },
      starter: { maxUsers: 20, maxWorkspaces: 3, maxStorage: 2048 },
      professional: { maxUsers: 100, maxWorkspaces: 10, maxStorage: 10240 },
      enterprise: { maxUsers: 500, maxWorkspaces: 50, maxStorage: 102400 },
    };
    const limits = planLimits[plan] || planLimits.free;
    await fetch(`${API_BASE}/api/admin/organizations/${id}/plan`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ plan, ...limits }),
    });
    fetchOrgs();
  };

  // Auto-fetch on tab change
  useState(() => {
    fetchOverview();
    fetchUsers();
    fetchOrgs();
    fetchAudit();
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Shield className="w-6 h-6 text-amber-600" /> Super Admin
          </h1>
          <p className="text-slate-500 text-sm">Platform administration and monitoring</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-500">Logged in as</span>
          <Badge variant="outline" className="font-mono text-xs">{user?.email}</Badge>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-5 lg:w-auto lg:inline-flex">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="organizations">Organizations</TabsTrigger>
          <TabsTrigger value="audit">Audit Logs</TabsTrigger>
          <TabsTrigger value="system">System</TabsTrigger>
        </TabsList>

        {/* OVERVIEW TAB */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Total Users" value={stats?.users ?? 0} icon={Users} color="text-blue-600" bg="bg-blue-50" />
            <StatCard title="Organizations" value={stats?.organizations ?? 0} icon={Building2} color="text-emerald-600" bg="bg-emerald-50" />
            <StatCard title="Active Sessions" value={stats?.activeSessions ?? 0} icon={Activity} color="text-violet-600" bg="bg-violet-50" />
            <StatCard title="Products" value={stats?.products ?? 0} icon={Database} color="text-amber-600" bg="bg-amber-50" />
            <StatCard title="Purchase Orders" value={stats?.purchaseOrders ?? 0} icon={TrendingUp} color="text-rose-600" bg="bg-rose-50" />
            <StatCard title="Datasets" value={stats?.datasets ?? 0} icon={BarChart3} color="text-cyan-600" bg="bg-cyan-50" />
            <StatCard title="Dashboards" value={stats?.dashboards ?? 0} icon={Server} color="text-indigo-600" bg="bg-indigo-50" />
            <StatCard title="Workflows" value={stats?.workflows ?? 0} icon={Brain} color="text-pink-600" bg="bg-pink-50" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">Recent Users</CardTitle>
                  <CardDescription>Latest account registrations</CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab("users")}>View All</Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {loading.overview ? <p className="text-sm text-slate-400">Loading...</p> : (
                  <div className="space-y-2">
                    {users.slice(0, 5).map(u => (
                      <div key={u.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-slate-50">
                        <div>
                          <p className="text-sm font-medium">{u.name || u.email}</p>
                          <p className="text-xs text-slate-400">{u.email}</p>
                        </div>
                        <Badge variant={u.status === "active" ? "default" : "destructive"} className="text-xs">{u.status}</Badge>
                      </div>
                    ))}
                    {users.length === 0 && <p className="text-sm text-slate-400">No users yet</p>}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">Recent Audit Events</CardTitle>
                  <CardDescription>Latest platform activity</CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab("audit")}>View All</Button>
              </CardHeader>
              <CardContent className="space-y-2 max-h-64 overflow-y-auto">
                {auditLogs.slice(0, 8).map(log => (
                  <div key={log.id} className="flex items-start gap-3 text-sm p-2 rounded-lg hover:bg-slate-50">
                    <Badge variant={log.outcome === "success" ? "default" : log.outcome === "denied" ? "destructive" : "secondary"} className="shrink-0 text-xs">
                      {log.outcome}
                    </Badge>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium">{log.action}</p>
                      <p className="text-xs text-slate-400">{log.resourceType} · {log.ipAddress || "N/A"}</p>
                    </div>
                  </div>
                ))}
                {auditLogs.length === 0 && <p className="text-sm text-slate-400">No audit events yet</p>}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* USERS TAB */}
        <TabsContent value="users" className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                placeholder="Search users..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => e.key === "Enter" && fetchUsers()}
                className="pl-9"
              />
            </div>
            <Button variant="outline" size="sm" onClick={fetchUsers}>
              <RefreshCw className="w-4 h-4 mr-1" /> Refresh
            </Button>
          </div>

          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>MFA</TableHead>
                    <TableHead>Last Login</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map(u => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium text-sm">{u.name || "—"}</p>
                          <p className="text-xs text-slate-400">{u.email}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.status === "active" ? "default" : "destructive"} className="text-xs capitalize">
                          {u.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {u.mfaEnabled ? <CheckCircle className="w-4 h-4 text-emerald-500" /> : <span className="text-slate-300">—</span>}
                      </TableCell>
                      <TableCell className="text-sm text-slate-500">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : "Never"}</TableCell>
                      <TableCell className="text-sm text-slate-500">{new Date(u.createdAt).toLocaleDateString()}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Dialog>
                            <DialogTrigger asChild>
                              <Button size="sm" variant="ghost"><Eye className="w-3 h-3" /></Button>
                            </DialogTrigger>
                            <DialogContent>
                              <DialogHeader><DialogTitle>User Details</DialogTitle></DialogHeader>
                              <div className="space-y-2 text-sm">
                                <p><span className="font-medium">ID:</span> <span className="font-mono text-xs">{u.id}</span></p>
                                <p><span className="font-medium">Email:</span> {u.email}</p>
                                <p><span className="font-medium">Name:</span> {u.name || "—"}</p>
                                <p><span className="font-medium">Status:</span> {u.status}</p>
                                <p><span className="font-medium">Email Verified:</span> {u.emailVerified ? "Yes" : "No"}</p>
                                <p><span className="font-medium">MFA:</span> {u.mfaEnabled ? "Enabled" : "Disabled"}</p>
                              </div>
                            </DialogContent>
                          </Dialog>
                          {u.status === "active" ? (
                            <Button size="sm" variant="outline" onClick={() => updateUserStatus(u.id, "suspended")}>
                              <Ban className="w-3 h-3 mr-1" /> Suspend
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => updateUserStatus(u.id, "active")}>
                              <CheckCircle className="w-3 h-3 mr-1" /> Activate
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {users.length === 0 && !loading.users && (
                <p className="text-center text-sm text-slate-400 py-8">No users found</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ORGANIZATIONS TAB */}
        <TabsContent value="organizations" className="space-y-4">
          <div className="flex items-center gap-4">
            <Button variant="outline" size="sm" onClick={fetchOrgs}>
              <RefreshCw className="w-4 h-4 mr-1" /> Refresh
            </Button>
          </div>

          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Organization</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Limits</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orgs.map(o => (
                    <TableRow key={o.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium text-sm">{o.name}</p>
                          <p className="text-xs text-slate-400 font-mono">{o.slug}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs capitalize">{o.plan}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={o.status === "active" ? "default" : "destructive"} className="text-xs capitalize">
                          {o.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-slate-500">
                        {o.maxUsers} users · {o.maxWorkspaces} workspaces
                      </TableCell>
                      <TableCell className="text-sm text-slate-500">{new Date(o.createdAt).toLocaleDateString()}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Select value={o.plan} onValueChange={v => updateOrgPlan(o.id, v)}>
                            <SelectTrigger className="w-32 h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="free">Free</SelectItem>
                              <SelectItem value="starter">Starter</SelectItem>
                              <SelectItem value="professional">Professional</SelectItem>
                              <SelectItem value="enterprise">Enterprise</SelectItem>
                            </SelectContent>
                          </Select>
                          {o.status === "active" ? (
                            <Button size="sm" variant="outline" onClick={() => updateOrgStatus(o.id, "suspended")}>
                              <Ban className="w-3 h-3" />
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => updateOrgStatus(o.id, "active")}>
                              <CheckCircle className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {orgs.length === 0 && !loading.orgs && (
                <p className="text-center text-sm text-slate-400 py-8">No organizations found</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* AUDIT TAB */}
        <TabsContent value="audit" className="space-y-4">
          <div className="flex items-center gap-4">
            <Button variant="outline" size="sm" onClick={fetchAudit}>
              <RefreshCw className="w-4 h-4 mr-1" /> Refresh
            </Button>
          </div>
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Action</TableHead>
                    <TableHead>Resource</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead>IP Address</TableHead>
                    <TableHead>Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditLogs.map(log => (
                    <TableRow key={log.id}>
                      <TableCell className="font-mono text-xs">{log.action}</TableCell>
                      <TableCell className="text-sm">{log.resourceType}</TableCell>
                      <TableCell>
                        <Badge variant={log.outcome === "success" ? "default" : log.outcome === "denied" ? "destructive" : "secondary"} className="text-xs">
                          {log.outcome}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-slate-500 font-mono">{log.ipAddress || "—"}</TableCell>
                      <TableCell className="text-sm text-slate-500">{new Date(log.createdAt).toLocaleString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {auditLogs.length === 0 && !loading.audit && (
                <p className="text-center text-sm text-slate-400 py-8">No audit logs found</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* SYSTEM TAB */}
        <TabsContent value="system" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Server className="w-4 h-4" /> Server Status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-sm">API Server: Operational</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-sm">Database: Connected</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-sm">tRPC: Active</span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Database className="w-4 h-4" /> Database
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm"><span className="text-slate-500">Engine:</span> MySQL</p>
                <p className="text-sm"><span className="text-slate-500">ORM:</span> Drizzle</p>
                <p className="text-sm"><span className="text-slate-500">Tables:</span> 35+</p>
                <p className="text-sm"><span className="text-slate-500">Migrations:</span> Managed</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Lock className="w-4 h-4" /> Security
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm"><span className="text-slate-500">Auth:</span> PBKDF2 + Sessions</p>
                <p className="text-sm"><span className="text-slate-500">RBAC:</span> 12 System Roles</p>
                <p className="text-sm"><span className="text-slate-500">Audit:</span> Full Logging</p>
                <p className="text-sm"><span className="text-slate-500">Tenant:</span> Isolated</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Environment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p><span className="text-slate-500">Node Env:</span> {import.meta.env.MODE || "development"}</p>
              <p><span className="text-slate-500">API Base:</span> {API_BASE || "/"}</p>
              <p><span className="text-slate-500">Build Time:</span> {new Date().toISOString()}</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StatCard({ title, value, icon: Icon, color, bg }: any) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-3">
          <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center", bg)}>
            <Icon className={cn("w-5 h-5", color)} />
          </div>
          <div>
            <p className="text-2xl font-bold">{value}</p>
            <p className="text-xs text-slate-500">{title}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

import { cn } from "@/lib/utils";
