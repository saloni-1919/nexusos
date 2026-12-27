import { trpc } from '@/providers/trpc'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { AlertTriangle, RotateCcw, EyeOff } from 'lucide-react'

export default function Products() {
  const workspaceId = localStorage.getItem('nexus-workspace') || ''
  const utils = trpc.useUtils()
  const { data: products, isLoading } = trpc.product.list.useQuery(
    { workspaceId },
    { enabled: !!workspaceId }
  )
  const reorder = trpc.product.reorder.useMutation({
    onSuccess: () => utils.product.list.invalidate({ workspaceId }),
  })
  const dismiss = trpc.product.dismissAlert.useMutation({
    onSuccess: () => utils.product.list.invalidate({ workspaceId }),
  })

  if (!workspaceId) {
    return <div className="py-12 text-center text-slate-500">Create a workspace from the Dashboard first</div>
  }
  if (isLoading) return <div className="py-12 text-center">Loading...</div>

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Products</h2>
      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>SKU</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                <TableHead className="text-right">Reorder Point</TableHead>
                <TableHead className="text-right">Unit Cost</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products?.map((p: any) => {
                const isLow = p.stock < p.reorderPoint
                return (
                  <TableRow key={p.sku}>
                    <TableCell className="font-mono text-sm">{p.sku}</TableCell>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell className="text-right">{p.stock}</TableCell>
                    <TableCell className="text-right">{p.reorderPoint}</TableCell>
                    <TableCell className="text-right">${p.unitCost.toFixed(2)}</TableCell>
                    <TableCell>{p.supplierId}</TableCell>
                    <TableCell>
                      {isLow ? (
                        <Badge variant="destructive" className="gap-1"><AlertTriangle className="w-3 h-3" /> Low</Badge>
                      ) : (
                        <Badge variant="outline" className="text-emerald-600 border-emerald-200 bg-emerald-50">Healthy</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        {isLow && (
                          <Button size="sm" variant="outline" onClick={() => reorder.mutate({ workspaceId, sku: p.sku })} disabled={reorder.isPending}>
                            <RotateCcw className="w-3 h-3 mr-1" /> Reorder
                          </Button>
                        )}
                        {isLow && (
                          <Button size="sm" variant="ghost" onClick={() => dismiss.mutate({ workspaceId, sku: p.sku })} disabled={dismiss.isPending}>
                            <EyeOff className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
