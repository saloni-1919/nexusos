import { useState } from 'react'
import { trpc } from '@/providers/trpc'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CheckCircle, Clock, Package, Plus } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export default function Orders() {
  const workspaceId = localStorage.getItem('nexus-workspace') || ''
  const utils = trpc.useUtils()
  const { data: orders, isLoading } = trpc.order.list.useQuery(
    { workspaceId },
    { enabled: !!workspaceId }
  )
  const { data: products } = trpc.product.list.useQuery(
    { workspaceId },
    { enabled: !!workspaceId }
  )
  const { data: suppliers } = trpc.supplier.list.useQuery(
    { workspaceId },
    { enabled: !!workspaceId }
  )

  const approve = trpc.order.approve.useMutation({ onSuccess: () => utils.order.list.invalidate({ workspaceId }) })
  const receive = trpc.order.receive.useMutation({ onSuccess: () => utils.order.list.invalidate({ workspaceId }) })
  const create = trpc.order.create.useMutation({ onSuccess: () => utils.order.list.invalidate({ workspaceId }) })

  const [newOrder, setNewOrder] = useState({ supplierId: '', productSku: '', qty: 1 })
  const [open, setOpen] = useState(false)

  if (!workspaceId) {
    return <div className="py-12 text-center text-slate-500">Create a workspace from the Dashboard first</div>
  }
  if (isLoading) return <div className="py-12 text-center">Loading...</div>

  const handleCreate = () => {
    if (!newOrder.supplierId || !newOrder.productSku || newOrder.qty < 1) return
    create.mutate({ workspaceId, ...newOrder }, { onSuccess: () => { setOpen(false); setNewOrder({ supplierId: '', productSku: '', qty: 1 }) } })
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Purchase Orders</h2>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="w-4 h-4 mr-1" /> New Order</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Purchase Order</DialogTitle></DialogHeader>
            <div className="space-y-4 pt-4">
              <div>
                <Label>Supplier</Label>
                <Select value={newOrder.supplierId} onValueChange={v => setNewOrder(o => ({ ...o, supplierId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select supplier" /></SelectTrigger>
                  <SelectContent>{suppliers?.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Product</Label>
                <Select value={newOrder.productSku} onValueChange={v => setNewOrder(o => ({ ...o, productSku: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select product" /></SelectTrigger>
                  <SelectContent>{products?.map((p: any) => <SelectItem key={p.sku} value={p.sku}>{p.name} ({p.sku})</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Quantity</Label>
                <Input type="number" min={1} value={newOrder.qty} onChange={e => setNewOrder(o => ({ ...o, qty: parseInt(e.target.value) || 1 }))} />
              </div>
              <Button onClick={handleCreate} disabled={create.isPending} className="w-full">
                {create.isPending ? 'Creating...' : 'Create Order'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders?.map((o: any) => (
                <TableRow key={o.id}>
                  <TableCell className="font-mono text-sm">{o.id}</TableCell>
                  <TableCell>{o.productSku}</TableCell>
                  <TableCell className="text-right">{o.qty}</TableCell>
                  <TableCell className="text-right">${o.total.toFixed(2)}</TableCell>
                  <TableCell>
                    <Badge variant={o.status === 'received' ? 'default' : o.status === 'approved' ? 'secondary' : 'outline'} className="capitalize">
                      {o.status === 'received' && <CheckCircle className="w-3 h-3 mr-1" />}
                      {o.status === 'pending' && <Clock className="w-3 h-3 mr-1" />}
                      {o.status === 'approved' && <Package className="w-3 h-3 mr-1" />}
                      {o.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-slate-500">{o.createdAt}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {o.status === 'pending' && (
                        <Button size="sm" variant="outline" onClick={() => approve.mutate({ workspaceId, orderId: o.id })} disabled={approve.isPending}>Approve</Button>
                      )}
                      {o.status === 'approved' && (
                        <Button size="sm" variant="outline" onClick={() => receive.mutate({ workspaceId, orderId: o.id })} disabled={receive.isPending}>Receive</Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
