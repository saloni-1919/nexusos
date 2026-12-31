import { trpc } from "@/providers/trpc";
import { useAuth } from "@/providers/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Package, Truck, ClipboardList, ShoppingCart, Users, DollarSign, AlertTriangle, Warehouse, Activity, type LucideIcon
} from "lucide-react";

export default function Dashboard() {
  const { organizationId, workspaceId } = useAuth();

  const { data: overview, isLoading } = trpc.dashboard.overview.useQuery(
    { organizationId: organizationId || "", workspaceId: workspaceId || undefined },
    { enabled: !!organizationId, refetchInterval: 30000 }
  );
  const { data: alerts } = trpc.dashboard.alerts.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId, refetchInterval: 30000 }
  );

  if (!organizationId) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center space-y-4">
            <Activity className="w-12 h-12 text-slate-300 mx-auto" />
            <h3 className="text-lg font-medium">Welcome to NexusOS</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">Select an organization from the sidebar to view your dashboard.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading) return <div className="py-12 text-center">Loading dashboard...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold">Dashboard</h2>
          <p className="text-sm text-slate-500">Real-time business overview</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
          <Activity className="w-4 h-4 mr-1" /> Refresh
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <KpiCard title="Products" value={overview?.counts.products ?? 0} icon={Package} color="text-blue-600 dark:text-blue-400" bg="bg-blue-50" />
        <KpiCard title="Suppliers" value={overview?.counts.suppliers ?? 0} icon={Truck} color="text-amber-600" bg="bg-amber-50" />
        <KpiCard title="Customers" value={overview?.counts.customers ?? 0} icon={Users} color="text-violet-600" bg="bg-violet-50" />
        <KpiCard title="Purchase Orders" value={overview?.counts.purchaseOrders ?? 0} icon={ClipboardList} color="text-rose-600 dark:text-rose-400" bg="bg-rose-50" />
        <KpiCard title="Sales Orders" value={overview?.counts.salesOrders ?? 0} icon={ShoppingCart} color="text-emerald-700 dark:text-emerald-400" bg="bg-emerald-50" />
        <KpiCard title="Inventory Value" value={`$${(overview?.inventory.totalValue ?? 0).toFixed(0)}`} icon={Warehouse} color="text-cyan-600" bg="bg-cyan-50" />
      </div>

      {/* Financial + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Financial Summary */}
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><DollarSign className="w-4 h-4" /> Financial Summary — {overview?.financial.period}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500 dark:text-slate-400">Revenue</span>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">${overview?.financial.revenue.toFixed(2) ?? "0.00"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500 dark:text-slate-400">Expenses</span>
              <span className="font-medium text-rose-600 dark:text-rose-400">${overview?.financial.expenses.toFixed(2) ?? "0.00"}</span>
            </div>
            <div className="border-t pt-2 flex items-center justify-between">
              <span className="text-sm font-medium">Net Profit</span>
              <span className={`font-bold ${(overview?.financial.profit ?? 0) >= 0 ? "text-blue-600 dark:text-blue-400" : "text-rose-600 dark:text-rose-400"}`}>
                ${overview?.financial.profit.toFixed(2) ?? "0.00"}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Low Stock Alerts */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" /> Low Stock Alerts
              {alerts?.lowStock.length ? <Badge variant="destructive" className="ml-2">{alerts.lowStock.length}</Badge> : null}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-48 overflow-y-auto">
            {alerts?.lowStock.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">All stock levels healthy</p>}
            {alerts?.lowStock.map((item, i) => (
              <div key={i} className="flex items-center justify-between p-2 rounded bg-amber-50 border border-amber-100">
                <div>
                  <p className="text-sm font-medium">{item.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{item.sku}</p>
                </div>
                <Badge variant="outline" className="text-xs text-amber-700">{item.quantity} / {item.reorderPoint}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Pending Approvals */}
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><ClipboardList className="w-4 h-4" /> Pending Approvals</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">Purchase Orders</p>
              {alerts?.pendingPOs.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">None pending</p>}
              {alerts?.pendingPOs.map(po => (
                <div key={po.id} className="flex items-center justify-between text-sm">
                  <span>{po.number}</span>
                  <span className="font-medium">${po.total}</span>
                </div>
              ))}
            </div>
            <div className="border-t pt-2">
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">Sales Orders</p>
              {alerts?.pendingSOs.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">None pending</p>}
              {alerts?.pendingSOs.map(so => (
                <div key={so.id} className="flex items-center justify-between text-sm">
                  <span>{so.number}</span>
                  <span className="font-medium">${so.total}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Recent Purchase Orders</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow><TableHead>PO #</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {overview?.recentPOs.map(po => (
                  <TableRow key={po.id}>
                    <TableCell className="font-mono text-xs">{po.number}</TableCell>
                    <TableCell><Badge variant="outline" className="capitalize text-xs">{po.status}</Badge></TableCell>
                    <TableCell className="text-right">${po.total}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {overview?.recentPOs.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-4">No recent POs</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Recent Sales Orders</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow><TableHead>SO #</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {overview?.recentSOs.map(so => (
                  <TableRow key={so.id}>
                    <TableCell className="font-mono text-xs">{so.number}</TableCell>
                    <TableCell><Badge variant="outline" className="capitalize text-xs">{so.status}</Badge></TableCell>
                    <TableCell className="text-right">${so.total}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {overview?.recentSOs.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-4">No recent SOs</p>}
          </CardContent>
        </Card>
      </div>

      {/* Top Customers */}
      <Card>
        <CardHeader><CardTitle className="text-base">Top Customers by Lifetime Value</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {overview?.topCustomers.map(c => (
              <div key={c.id} className="p-4 rounded-lg border text-center">
                <p className="font-medium text-sm">{c.name}</p>
                <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">${Number(c.lifetimeValue).toFixed(2)}</p>
              </div>
            ))}
          </div>
          {overview?.topCustomers.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-4">No customer data</p>}
        </CardContent>
      </Card>
    </div>
  );
}

function KpiCard({ title, value, icon: Icon, color, bg }: { title: string; value: string | number; icon: LucideIcon; color: string; bg: string }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-3">
          <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${bg}`}>
            <Icon className={`w-4 h-4 ${color}`} />
          </div>
          <div>
            <p className="text-xl font-bold">{value}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{title}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
