import { useState } from 'react'
import { trpc } from '@/providers/trpc'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { AlertCircle, CheckCircle, Clock, Package, RotateCcw, Truck } from 'lucide-react'
import { cn } from '@/lib/utils'

export default function Dashboard() {
  const [workspaceId, setWorkspaceId] = useState(localStorage.getItem('nexus-workspace') || '')
  const [inputId, setInputId] = useState('')

  const utils = trpc.useUtils()
  const create = trpc.workspace.create.useMutation({
    onSuccess: (data) => {
      localStorage.setItem('nexus-workspace', data.id)
      setWorkspaceId(data.id)
      utils.workspace.get.invalidate({ id: data.id })
    },
  })
  const reset = trpc.workspace.reset.useMutation({
    onSuccess: () => utils.workspace.get.invalidate({ id: workspaceId }),
  })
  const { data: state, isLoading } = trpc.workspace.get.useQuery(
    { id: workspaceId },
    { enabled: !!workspaceId }
  )

  if (!workspaceId) {
    return (
      <div className="max-w-md mx-auto space-y-6 py-12">
        <div className="text-center space-y-2">
          <h2 className="text-2xl font-bold">Get Started</h2>
          <p className="text-slate-500">Create a new workspace or enter an existing ID</p>
        </div>
        <Card>
          <CardContent className="pt-6 space-y-4">
            <Button onClick={() => create.mutate()} className="w-full" disabled={create.isPending}>
              {create.isPending ? 'Creating...' : 'Create New Workspace'}
            </Button>
            <div className="relative">
              <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
              <div className="relative flex justify-center text-xs uppercase"><span className="bg-white px-2 text-slate-500">or</span></div>
            </div>
            <div className="flex gap-2">
              <input
                value={inputId}
                onChange={(e) => setInputId(e.target.value)}
                placeholder="Workspace ID"
                className="flex-1 px-3 py-2 border rounded-md text-sm"
              />
              <Button variant="outline" onClick={() => { if (inputId) { setWorkspaceId(inputId); localStorage.setItem('nexus-workspace', inputId) } }}>
                Load
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (isLoading || !state) {
    return <div className="py-12 text-center text-slate-500">Loading workspace...</div>
  }

  const lowStock = state.products.filter((p: any) => p.stock < p.reorderPoint)
  const pendingOrders = state.orders.filter((o: any) => o.status === 'pending')
  const approvedOrders = state.orders.filter((o: any) => o.status === 'approved')

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Dashboard</h2>
          <p className="text-sm text-slate-500 font-mono">{workspaceId}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => reset.mutate({ id: workspaceId })} disabled={reset.isPending}>
            <RotateCcw className="w-3 h-3 mr-1" /> Reset
          </Button>
          <Button variant="ghost" size="sm" onClick={() => { setWorkspaceId(''); localStorage.removeItem('nexus-workspace') }}>
            Switch
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard title="Products" value={state.products.length} icon={Package} color="text-emerald-600" bg="bg-emerald-50" />
        <StatCard title="Suppliers" value={state.suppliers.length} icon={Truck} color="text-amber-600" bg="bg-amber-50" />
        <StatCard title="Pending Orders" value={pendingOrders.length} icon={Clock} color="text-violet-600" bg="bg-violet-50" />
        <StatCard title="Low Stock" value={lowStock.length} icon={AlertCircle} color="text-rose-600" bg="bg-rose-50" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Events Feed</CardTitle><CardDescription>Recent activity</CardDescription></CardHeader>
          <CardContent className="space-y-2 max-h-80 overflow-y-auto">
            {state.events.length === 0 && <p className="text-sm text-slate-400">No events yet</p>}
            {state.events.map((e: any, i: number) => (
              <div key={i} className="flex items-start gap-3 text-sm">
                <Badge variant={e.tone === 'ok' ? 'default' : e.tone === 'warn' ? 'destructive' : 'secondary'} className="shrink-0 text-xs">
                  {e.tone}
                </Badge>
                <div>
                  <p>{e.text}</p>
                  <p className="text-xs text-slate-400">{e.at}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Low Stock Alerts</CardTitle><CardDescription>Products below reorder point</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {lowStock.length === 0 && <p className="text-sm text-slate-400 flex items-center gap-2"><CheckCircle className="w-4 h-4 text-emerald-500" /> All stock levels healthy</p>}
            {lowStock.map((p: any) => (
              <div key={p.sku} className="flex items-center justify-between p-2 rounded-lg bg-rose-50 border border-rose-100">
                <div>
                  <p className="font-medium text-sm">{p.name} <span className="text-slate-400">({p.sku})</span></p>
                  <p className="text-xs text-rose-600">Stock: {p.stock} / Reorder: {p.reorderPoint}</p>
                </div>
                {state.dismissedAlerts.includes(p.sku) ? (
                  <Badge variant="outline" className="text-xs">Dismissed</Badge>
                ) : (
                  <Badge variant="destructive" className="text-xs">Alert</Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function StatCard({ title, value, icon: Icon, color, bg }: any) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-4">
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
  )
}
