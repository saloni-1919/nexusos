import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/providers/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Users, ShoppingCart } from "lucide-react";

type BadgeVariant = "default" | "secondary" | "destructive" | "outline";
type SalesOrderItem = { productId: string; quantity: number; unitPrice: number; discount: number };

const SO_STATUS_COLORS: Record<string, BadgeVariant> = {
  draft: "secondary", pending: "outline", confirmed: "default", processing: "default",
  shipped: "default", delivered: "default", invoiced: "secondary", paid: "default",
  cancelled: "destructive", returned: "destructive",
};

export default function Customers() {
  const { organizationId, workspaceId } = useAuth();
  const [activeTab, setActiveTab] = useState("customers");
  const [createOpen, setCreateOpen] = useState(false);
  const [soOpen, setSoOpen] = useState(false);

  const utils = trpc.useUtils();
  const { data: customers } = trpc.customer.list.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: salesOrders } = trpc.customer.salesOrders.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: products } = trpc.product.list.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );

  const createCustomer = trpc.customer.create.useMutation({ onSuccess: () => { utils.customer.list.invalidate(); setCreateOpen(false); } });
  const createSO = trpc.customer.createSalesOrder.useMutation({ onSuccess: () => { utils.customer.salesOrders.invalidate(); setSoOpen(false); } });

  const [newCustomer, setNewCustomer] = useState({ name: "", email: "", phone: "", address: "", city: "", country: "", segment: "" });
  const [newSO, setNewSO] = useState<{ soNumber: string; customerId: string; items: SalesOrderItem[]; currency: string }>({ soNumber: "", customerId: "", items: [], currency: "USD" });

  if (!organizationId) return <div className="py-12 text-center text-slate-500">Select an organization first</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold">Sales & CRM</h2>
        <div className="flex flex-wrap gap-2">
          <Dialog open={soOpen} onOpenChange={setSoOpen}>
            <DialogTrigger asChild><Button variant="outline" size="sm"><ShoppingCart className="w-4 h-4 mr-1" /> Sales Order</Button></DialogTrigger>
            <DialogContent className="max-w-xl">
              <DialogHeader><DialogTitle>New Sales Order</DialogTitle></DialogHeader>
              <div className="space-y-3 pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <Input placeholder="SO Number" value={newSO.soNumber} onChange={e => setNewSO(o => ({ ...o, soNumber: e.target.value }))} />
                  <Select value={newSO.customerId} onValueChange={v => setNewSO(o => ({ ...o, customerId: v }))}>
                    <SelectTrigger><SelectValue placeholder="Customer" /></SelectTrigger>
                    <SelectContent>{customers?.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                {newSO.items.map((item, i) => (
                  <div key={i} className="flex gap-2">
                    <Select value={item.productId} onValueChange={v => { const items = [...newSO.items]; items[i].productId = v; setNewSO(o => ({ ...o, items })); }}>
                      <SelectTrigger className="flex-1"><SelectValue placeholder="Product" /></SelectTrigger>
                      <SelectContent>{products?.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Input type="number" placeholder="Qty" className="w-20" value={item.quantity} onChange={e => { const items = [...newSO.items]; items[i].quantity = parseFloat(e.target.value) || 0; setNewSO(o => ({ ...o, items })); }} />
                    <Input type="number" placeholder="Price" className="w-24" value={item.unitPrice} onChange={e => { const items = [...newSO.items]; items[i].unitPrice = parseFloat(e.target.value) || 0; setNewSO(o => ({ ...o, items })); }} />
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={() => setNewSO(o => ({ ...o, items: [...o.items, { productId: "", quantity: 1, unitPrice: 0, discount: 0 }] }))}>
                  <Plus className="w-3 h-3 mr-1" /> Add Item
                </Button>
                {!workspaceId && <p className="text-sm text-slate-500">Select a workspace before creating a sales order.</p>}
                <Button
                  onClick={() => { if (workspaceId) createSO.mutate({ ...newSO, organizationId, workspaceId }); }}
                  disabled={!workspaceId || createSO.isPending}
                  className="w-full"
                >
                  {createSO.isPending ? "Creating..." : "Create SO"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" /> Customer</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New Customer</DialogTitle></DialogHeader>
              <div className="space-y-3 pt-4">
                <Input placeholder="Name" value={newCustomer.name} onChange={e => setNewCustomer(c => ({ ...c, name: e.target.value }))} />
                <Input placeholder="Email" value={newCustomer.email} onChange={e => setNewCustomer(c => ({ ...c, email: e.target.value }))} />
                <Input placeholder="Phone" value={newCustomer.phone} onChange={e => setNewCustomer(c => ({ ...c, phone: e.target.value }))} />
                <Input placeholder="City" value={newCustomer.city} onChange={e => setNewCustomer(c => ({ ...c, city: e.target.value }))} />
                <Input placeholder="Country" value={newCustomer.country} onChange={e => setNewCustomer(c => ({ ...c, country: e.target.value }))} />
                <Select value={newCustomer.segment} onValueChange={v => setNewCustomer(c => ({ ...c, segment: v }))}>
                  <SelectTrigger><SelectValue placeholder="Segment" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="enterprise">Enterprise</SelectItem>
                    <SelectItem value="midmarket">Mid-Market</SelectItem>
                    <SelectItem value="smb">SMB</SelectItem>
                    <SelectItem value="consumer">Consumer</SelectItem>
                  </SelectContent>
                </Select>
                <Button onClick={() => createCustomer.mutate({ ...newCustomer, organizationId })} className="w-full">Create Customer</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="customers">Customers</TabsTrigger>
          <TabsTrigger value="orders">Sales Orders</TabsTrigger>
        </TabsList>

        <TabsContent value="customers">
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Segment</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {customers?.map(c => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">{c.name}</TableCell>
                      <TableCell className="text-sm">{c.email}</TableCell>
                      <TableCell><Badge variant="outline" className="text-xs capitalize">{c.segment}</Badge></TableCell>
                      <TableCell><Badge variant={c.isActive ? "default" : "secondary"} className="text-xs">{c.isActive ? "Active" : "Inactive"}</Badge></TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" aria-label={`View orders for ${c.name}`} onClick={() => setActiveTab("orders")}><Users className="w-3 h-3" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {customers?.length === 0 && <p className="text-center text-sm text-slate-400 py-8">No customers found</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="orders">
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>SO Number</TableHead><TableHead>Customer</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {salesOrders?.map(o => (
                    <TableRow key={o.id}>
                      <TableCell className="font-mono text-xs">{o.soNumber}</TableCell>
                      <TableCell>{customers?.find(c => c.id === o.customerId)?.name || o.customerId}</TableCell>
                      <TableCell className="text-right">${o.total} {o.currency}</TableCell>
                      <TableCell><Badge variant={SO_STATUS_COLORS[o.status] || "outline"} className="capitalize text-xs">{o.status}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {salesOrders?.length === 0 && <p className="text-center text-sm text-slate-400 py-8">No sales orders</p>}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
