import { trpc } from '@/providers/trpc'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { BarChart3, DollarSign, Package, ShoppingCart } from 'lucide-react'

export default function Analytics() {
  const workspaceId = localStorage.getItem('nexus-workspace') || ''
  const { data: analytics, isLoading } = trpc.analytics.dashboard.useQuery(
    { workspaceId },
    { enabled: !!workspaceId }
  )
  const { data: lowStock } = trpc.analytics.lowStock.useQuery(
    { workspaceId },
    { enabled: !!workspaceId }
  )

  if (!workspaceId) {
    return <div className="py-12 text-center text-slate-500">Create a workspace from the Dashboard first</div>
  }
  if (isLoading || !analytics) return <div className="py-12 text-center">Loading analytics...</div>

  const orderProgress = analytics.orders.total > 0
    ? Math.round((analytics.orders.received / analytics.orders.total) * 100)
    : 0

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Analytics</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard title="Total Products" value={analytics.products.total} icon={Package} subtitle={`${analytics.products.lowStock} low stock`} />
        <MetricCard title="Total Orders" value={analytics.orders.total} icon={ShoppingCart} subtitle={`${analytics.orders.pending} pending`} />
        <MetricCard title="Total Spend" value={`$${analytics.orders.totalSpend.toLocaleString()}`} icon={DollarSign} />
        <MetricCard title="Inventory Value" value={`$${analytics.products.totalValue.toLocaleString()}`} icon={BarChart3} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Order Fulfillment</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex justify-between text-sm">
              <span>Received</span>
              <span className="font-medium">{orderProgress}%</span>
            </div>
            <Progress value={orderProgress} />
            <div className="grid grid-cols-3 gap-4 text-center pt-2">
              <div><p className="text-2xl font-bold text-violet-600">{analytics.orders.pending}</p><p className="text-xs text-slate-500">Pending</p></div>
              <div><p className="text-2xl font-bold text-blue-600">{analytics.orders.approved}</p><p className="text-xs text-slate-500">Approved</p></div>
              <div><p className="text-2xl font-bold text-emerald-600">{analytics.orders.received}</p><p className="text-xs text-slate-500">Received</p></div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Supplier Breakdown</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {analytics.suppliers.map((s: any) => (
              <div key={s.id} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Badge variant="outline" className="font-mono text-xs">{s.id}</Badge>
                  <span className="text-sm">{s.name}</span>
                </div>
                <span className="text-sm font-medium">{s.productCount} products</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Low Stock Items</CardTitle><CardDescription>Products requiring attention</CardDescription></CardHeader>
        <CardContent>
          {lowStock?.length === 0 ? (
            <p className="text-sm text-slate-400">All stock levels are healthy</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {lowStock?.map((p: any) => (
                <div key={p.sku} className="p-3 rounded-lg border border-rose-200 bg-rose-50">
                  <p className="font-medium text-sm">{p.name}</p>
                  <p className="text-xs text-slate-500">{p.sku} &middot; {p.supplierId}</p>
                  <p className="text-xs text-rose-600 mt-1">Stock: {p.stock} / Reorder: {p.reorderPoint}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function MetricCard({ title, value, icon: Icon, subtitle }: any) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-3 mb-2">
          <Icon className="w-4 h-4 text-slate-400" />
          <span className="text-sm text-slate-500">{title}</span>
        </div>
        <p className="text-2xl font-bold">{value}</p>
        {subtitle && <p className="text-xs text-slate-400 mt-1">{subtitle}</p>}
      </CardContent>
    </Card>
  )
}
