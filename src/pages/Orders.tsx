import { useState } from "react";
import { trpc, type RouterOutputs } from "@/providers/trpc";

type BadgeVariant = "default" | "secondary" | "destructive" | "outline";
type PurchaseOrderItem = { productId: string; quantity: number; unitPrice: number };
type PurchaseOrder = RouterOutputs["order"]["list"][number];
import { useAuth } from "@/providers/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Truck } from "lucide-react";

const STATUS_COLORS: Record<string, BadgeVariant> = {
  draft: "secondary", pending: "outline", approved: "default", sent: "default",
  partial: "secondary", received: "default", cancelled: "destructive", rejected: "destructive",
};

export default function Orders() {
  const { organizationId, workspaceId } = useAuth();
  const [activeTab, setActiveTab] = useState("orders");
  const [createOpen, setCreateOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<PurchaseOrder | null>(null);

  const utils = trpc.useUtils();
  const { data: orders } = trpc.order.list.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: requisitions } = trpc.order.requisitions.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: suppliers } = trpc.supplier.list.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: products } = trpc.product.list.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: warehouses } = trpc.product.warehouses.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );

  const createOrder = trpc.order.create.useMutation({ onSuccess: () => { utils.order.list.invalidate(); setCreateOpen(false); } });
  const updateStatus = trpc.order.updateStatus.useMutation({ onSuccess: () => utils.order.list.invalidate() });
  const receiveOrder = trpc.order.receive.useMutation({ onSuccess: () => { utils.order.list.invalidate(); setReceiveOpen(false); } });

  const [newOrder, setNewOrder] = useState<{ poNumber: string; supplierId: string; items: PurchaseOrderItem[]; notes: string; currency: string }>({ poNumber: "", supplierId: "", items: [], notes: "", currency: "USD" });
  const [receiveData, setReceiveData] = useState({ warehouseId: "" });

  if (!organizationId) return <div className="py-12 text-center text-slate-500">Select an organization first</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold">Procurement</h2>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" /> Purchase Order</Button></DialogTrigger>
          <DialogContent className="max-w-xl">
            <DialogHeader><DialogTitle>New Purchase Order</DialogTitle></DialogHeader>
            <div className="space-y-3 pt-4">
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="PO Number" value={newOrder.poNumber} onChange={e => setNewOrder(o => ({ ...o, poNumber: e.target.value }))} />
                <Select value={newOrder.supplierId} onValueChange={v => setNewOrder(o => ({ ...o, supplierId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Supplier" /></SelectTrigger>
                  <SelectContent>{suppliers?.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                {newOrder.items.map((item, i) => (
                  <div key={i} className="flex gap-2">
                    <Select value={item.productId} onValueChange={v => {
                      const items = [...newOrder.items];
                      items[i].productId = v;
                      setNewOrder(o => ({ ...o, items }));
                    }}>
                      <SelectTrigger className="flex-1"><SelectValue placeholder="Product" /></SelectTrigger>
                      <SelectContent>{products?.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Input type="number" placeholder="Qty" className="w-20" value={item.quantity} onChange={e => {
                      const items = [...newOrder.items];
                      items[i].quantity = parseFloat(e.target.value) || 0;
                      setNewOrder(o => ({ ...o, items }));
                    }} />
                    <Input type="number" placeholder="Price" className="w-24" value={item.unitPrice} onChange={e => {
                      const items = [...newOrder.items];
                      items[i].unitPrice = parseFloat(e.target.value) || 0;
                      setNewOrder(o => ({ ...o, items }));
                    }} />
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={() => setNewOrder(o => ({ ...o, items: [...o.items, { productId: "", quantity: 1, unitPrice: 0 }] }))}>
                  <Plus className="w-3 h-3 mr-1" /> Add Item
                </Button>
              </div>
              <Input placeholder="Notes" value={newOrder.notes} onChange={e => setNewOrder(o => ({ ...o, notes: e.target.value }))} />
              {!workspaceId && <p className="text-sm text-slate-500">Select a workspace before creating a purchase order.</p>}
              <Button
                onClick={() => { if (workspaceId) createOrder.mutate({ ...newOrder, organizationId, workspaceId }); }}
                disabled={!workspaceId || createOrder.isPending}
                className="w-full"
              >
                {createOrder.isPending ? "Creating..." : "Create PO"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="orders">Purchase Orders</TabsTrigger>
          <TabsTrigger value="requisitions">Requisitions</TabsTrigger>
        </TabsList>

        <TabsContent value="orders">
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>PO Number</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders?.map(o => (
                    <TableRow key={o.id}>
                      <TableCell className="font-mono text-xs">{o.poNumber}</TableCell>
                      <TableCell>{suppliers?.find(s => s.id === o.supplierId)?.name || o.supplierId}</TableCell>
                      <TableCell className="text-right">${o.total} {o.currency}</TableCell>
                      <TableCell>
                        <Badge variant={STATUS_COLORS[o.status] || "outline"} className="capitalize text-xs">{o.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {o.status === "draft" && (
                            <Button size="sm" variant="outline" onClick={() => updateStatus.mutate({ id: o.id, status: "pending" })}>Submit</Button>
                          )}
                          {o.status === "pending" && (
                            <Button size="sm" variant="outline" onClick={() => updateStatus.mutate({ id: o.id, status: "approved" })}>Approve</Button>
                          )}
                          {o.status === "approved" && (
                            <Button size="sm" variant="outline" onClick={() => { setSelectedOrder(o); setReceiveOpen(true); }}>
                              <Truck className="w-3 h-3 mr-1" /> Receive
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {orders?.length === 0 && <p className="text-center text-sm text-slate-400 py-8">No purchase orders</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="requisitions">
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>PR Number</TableHead><TableHead>Status</TableHead><TableHead>Created</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {requisitions?.map(r => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs">{r.prNumber}</TableCell>
                      <TableCell><Badge variant="outline" className="capitalize text-xs">{r.status}</Badge></TableCell>
                      <TableCell className="text-sm text-slate-500">{new Date(r.createdAt).toLocaleDateString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {requisitions?.length === 0 && <p className="text-center text-sm text-slate-400 py-8">No requisitions</p>}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Receive Dialog */}
      <Dialog open={receiveOpen} onOpenChange={setReceiveOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Receive PO — {selectedOrder?.poNumber}</DialogTitle></DialogHeader>
          <div className="space-y-3 pt-4">
            <Select value={receiveData.warehouseId} onValueChange={v => setReceiveData(d => ({ ...d, warehouseId: v }))}>
              <SelectTrigger><SelectValue placeholder="Receiving warehouse" /></SelectTrigger>
              <SelectContent>{warehouses?.map(w => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
            <Button
              onClick={() => {
                if (selectedOrder) receiveOrder.mutate({ id: selectedOrder.id, warehouseId: receiveData.warehouseId, items: [] });
              }}
              disabled={!selectedOrder || !receiveData.warehouseId}
              className="w-full"
            >Confirm Receipt</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
