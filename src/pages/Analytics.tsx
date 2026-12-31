import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/providers/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { BarChart3, ShoppingCart, Truck, Package, Users, DollarSign, TrendingUp, TrendingDown, type LucideIcon } from "lucide-react";

export default function Analytics() {
  const { organizationId } = useAuth();
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));

  const { data: sales } = trpc.analytics.sales.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: procurement } = trpc.analytics.procurement.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: inventory } = trpc.analytics.inventory.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: customers } = trpc.analytics.customers.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );

  if (!organizationId) return <div className="py-12 text-center text-slate-500 dark:text-slate-400">Select an organization first</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold flex items-center gap-2"><BarChart3 className="w-6 h-6 text-blue-600" /> Analytics</h2>
        <input type="month" aria-label="Analytics reporting period" value={period} onChange={e => setPeriod(e.target.value)} className="px-3 py-1.5 border rounded-md text-sm dark:bg-slate-800 dark:text-slate-100" />
      </div>

      <Tabs defaultValue="sales">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="sales">Sales</TabsTrigger>
          <TabsTrigger value="procurement">Procurement</TabsTrigger>
          <TabsTrigger value="inventory">Inventory</TabsTrigger>
          <TabsTrigger value="customers">Customers</TabsTrigger>
        </TabsList>

        <TabsContent value="sales" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <MetricCard title="Total Revenue" value={`$${(sales?.totalRevenue ?? 0).toFixed(2)}`} icon={DollarSign} trend="up" />
            <MetricCard title="Total Orders" value={sales?.totalOrders ?? 0} icon={ShoppingCart} />
            <MetricCard title="Avg Order Value" value={`$${(sales?.avgOrderValue ?? 0).toFixed(2)}`} icon={TrendingUp} />
          </div>
          <Card>
            <CardHeader><CardTitle className="text-base">Order Status Breakdown</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {sales?.byStatus && Object.entries(sales.byStatus).map(([status, count]) => (
                <div key={status} className="flex items-center gap-3">
                  <span className="text-sm w-24 capitalize">{status}</span>
                  <Progress aria-label={`Order status: ${status}`} value={sales.totalOrders > 0 ? (count as number / sales.totalOrders) * 100 : 0} className="flex-1" />
                  <span className="text-sm font-medium w-8 text-right">{count as number}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Top Products by Revenue</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-2">
                {sales?.topProducts.map((p, i: number) => (
                  <div key={i} className="flex items-center justify-between p-2 rounded hover:bg-slate-50">
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-500 dark:text-slate-400 w-4">{i + 1}</span>
                      <span className="text-sm font-medium">{p.name}</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-xs text-slate-500 dark:text-slate-400">{p.qty} units</span>
                      <span className="text-sm font-medium">${p.revenue.toFixed(2)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="procurement" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <MetricCard title="Total Spend" value={`$${(procurement?.totalSpend ?? 0).toFixed(2)}`} icon={DollarSign} trend="down" />
            <MetricCard title="Total POs" value={procurement?.totalOrders ?? 0} icon={Truck} />
            <MetricCard title="Active Suppliers" value={procurement?.supplierPerformance.length ?? 0} icon={Users} />
          </div>
          <Card>
            <CardHeader><CardTitle className="text-base">Supplier Performance</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-2">
                {procurement?.supplierPerformance.map((s, i: number) => (
                  <div key={i} className="flex items-center justify-between p-2 rounded hover:bg-slate-50">
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-500 dark:text-slate-400 w-4">{i + 1}</span>
                      <span className="text-sm font-medium">{s.name}</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-xs text-slate-500 dark:text-slate-400">{s.orders} orders</span>
                      <span className="text-sm font-medium">${s.spend.toFixed(2)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="inventory" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <MetricCard title="Total Items" value={inventory?.totalItems ?? 0} icon={Package} />
            <MetricCard title="Inventory Value" value={`$${(inventory?.totalValue ?? 0).toFixed(2)}`} icon={DollarSign} />
            <MetricCard title="Low Stock" value={inventory?.lowStockCount ?? 0} icon={TrendingDown} trend="down" />
            <MetricCard title="Overstock" value={inventory?.overStockCount ?? 0} icon={TrendingUp} trend="up" />
          </div>
          <Card>
            <CardHeader><CardTitle className="text-base">Recent Stock Movements</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {inventory?.movements.map((m, i: number) => (
                  <div key={i} className="flex items-center justify-between p-2 rounded hover:bg-slate-50 text-sm">
                    <Badge variant="outline" className="capitalize text-xs">{m.type}</Badge>
                    <span className="font-medium">{m.quantity}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{new Date(m.createdAt).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="customers" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <MetricCard title="Total Customers" value={customers?.totalCustomers ?? 0} icon={Users} />
            <MetricCard title="Avg Lifetime Value" value={`$${(customers?.avgLifetimeValue ?? 0).toFixed(2)}`} icon={DollarSign} />
            <MetricCard title="Segments" value={Object.keys(customers?.bySegment ?? {}).length} icon={BarChart3} />
          </div>
          <Card>
            <CardHeader><CardTitle className="text-base">Customer Segments</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {customers?.bySegment && Object.entries(customers.bySegment).map(([segment, count]) => (
                <div key={segment} className="flex items-center gap-3">
                  <span className="text-sm w-24 capitalize">{segment}</span>
                  <Progress aria-label={`Customer segment: ${segment}`} value={customers.totalCustomers > 0 ? (count as number / customers.totalCustomers) * 100 : 0} className="flex-1" />
                  <span className="text-sm font-medium w-8 text-right">{count as number}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Top Customers</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-2">
                {customers?.topCustomers.map((c, i: number) => (
                  <div key={i} className="flex items-center justify-between p-2 rounded hover:bg-slate-50">
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-500 dark:text-slate-400 w-4">{i + 1}</span>
                      <span className="text-sm font-medium">{c.name}</span>
                      <Badge variant="outline" className="text-xs capitalize">{c.segment}</Badge>
                    </div>
                    <span className="text-sm font-medium text-emerald-600">${Number(c.lifetimeValue).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MetricCard({ title, value, icon: Icon }: { title: string; value: string | number; icon: LucideIcon; trend?: "up" | "down" }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-3 mb-2">
          <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <span className="text-sm text-slate-500 dark:text-slate-400">{title}</span>
        </div>
        <p className="text-2xl font-bold">{value}</p>
      </CardContent>
    </Card>
  );
}
