import { trpc } from '@/providers/trpc'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Truck, Package } from 'lucide-react'

export default function Suppliers() {
  const workspaceId = localStorage.getItem('nexus-workspace') || ''
  const { data: suppliers, isLoading } = trpc.supplier.list.useQuery(
    { workspaceId },
    { enabled: !!workspaceId }
  )
  const { data: products } = trpc.product.list.useQuery(
    { workspaceId },
    { enabled: !!workspaceId }
  )

  if (!workspaceId) {
    return <div className="py-12 text-center text-slate-500">Create a workspace from the Dashboard first</div>
  }
  if (isLoading) return <div className="py-12 text-center">Loading...</div>

  const productCountBySupplier = (supplierId: string) =>
    products?.filter((p: any) => p.supplierId === supplierId).length ?? 0

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Suppliers</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {suppliers?.map((s: any) => (
          <Card key={s.id}>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center">
                  <Truck className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <CardTitle className="text-base">{s.name}</CardTitle>
                  <CardDescription className="font-mono text-xs">{s.id}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Package className="w-4 h-4" />
                <span>{productCountBySupplier(s.id)} products supplied</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
