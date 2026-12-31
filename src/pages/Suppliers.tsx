import { useState } from "react";
import { trpc, type RouterOutputs } from "@/providers/trpc";

type Supplier = RouterOutputs["supplier"]["list"][number];
import { useAuth } from "@/providers/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Search, Plus, Truck, Archive } from "lucide-react";

export default function Suppliers() {
  const { organizationId } = useAuth();
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);

  const utils = trpc.useUtils();
  const { data: suppliers, isLoading } = trpc.supplier.list.useQuery(
    { organizationId: organizationId || "", search: search || undefined },
    { enabled: !!organizationId }
  );

  const createSupplier = trpc.supplier.create.useMutation({ onSuccess: () => { utils.supplier.list.invalidate(); setCreateOpen(false); } });
  const archiveSupplier = trpc.supplier.delete.useMutation({ onSuccess: () => utils.supplier.list.invalidate() });

  const [newSupplier, setNewSupplier] = useState({ name: "", code: "", email: "", phone: "", address: "", city: "", country: "", taxId: "", paymentTerms: "", leadTimeDays: 0 });

  if (!organizationId) return <div className="py-12 text-center text-slate-500 dark:text-slate-400">Select an organization first</div>;
  if (isLoading) return <div className="py-12 text-center">Loading suppliers...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold">Suppliers</h2>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" /> Add Supplier</Button></DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>New Supplier</DialogTitle></DialogHeader>
            <div className="space-y-3 pt-4">
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="Name" value={newSupplier.name} onChange={e => setNewSupplier(s => ({ ...s, name: e.target.value }))} />
                <Input placeholder="Code" value={newSupplier.code} onChange={e => setNewSupplier(s => ({ ...s, code: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="Email" value={newSupplier.email} onChange={e => setNewSupplier(s => ({ ...s, email: e.target.value }))} />
                <Input placeholder="Phone" value={newSupplier.phone} onChange={e => setNewSupplier(s => ({ ...s, phone: e.target.value }))} />
              </div>
              <Input placeholder="Address" value={newSupplier.address} onChange={e => setNewSupplier(s => ({ ...s, address: e.target.value }))} />
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="City" value={newSupplier.city} onChange={e => setNewSupplier(s => ({ ...s, city: e.target.value }))} />
                <Input placeholder="Country" value={newSupplier.country} onChange={e => setNewSupplier(s => ({ ...s, country: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="Tax ID" value={newSupplier.taxId} onChange={e => setNewSupplier(s => ({ ...s, taxId: e.target.value }))} />
                <Input placeholder="Payment Terms" value={newSupplier.paymentTerms} onChange={e => setNewSupplier(s => ({ ...s, paymentTerms: e.target.value }))} />
              </div>
              <Input type="number" placeholder="Lead Time (days)" value={newSupplier.leadTimeDays} onChange={e => setNewSupplier(s => ({ ...s, leadTimeDays: parseInt(e.target.value) || 0 }))} />
              <Button onClick={() => createSupplier.mutate({ ...newSupplier, organizationId })} className="w-full">Create Supplier</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-slate-400" />
        <Input placeholder="Search suppliers..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {suppliers?.map(s => (
          <Card key={s.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => { setSelectedSupplier(s); setDetailOpen(true); }}>
            <CardContent className="pt-6">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center">
                    <Truck className="w-5 h-5 text-amber-600" />
                  </div>
                  <div>
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">{s.code}</p>
                  </div>
                </div>
                <Badge variant={s.isActive ? "default" : "secondary"} className="text-xs">{s.isActive ? "Active" : "Inactive"}</Badge>
              </div>
              <div className="mt-3 space-y-1 text-sm text-slate-500 dark:text-slate-400">
                <p>{s.email}</p>
                <p>{s.city}, {s.country}</p>
                {s.leadTimeDays && <p>Lead time: {s.leadTimeDays} days</p>}
              </div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="ghost" aria-label={`Archive ${s.name}`} onClick={e => { e.stopPropagation(); archiveSupplier.mutate({ id: s.id }); }}>
                  <Archive className="w-3 h-3" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      {suppliers?.length === 0 && <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">No suppliers found</p>}

      {/* Detail Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{selectedSupplier?.name}</DialogTitle></DialogHeader>
          <div className="space-y-2 text-sm">
            <p><span className="font-medium">Code:</span> {selectedSupplier?.code}</p>
            <p><span className="font-medium">Email:</span> {selectedSupplier?.email}</p>
            <p><span className="font-medium">Phone:</span> {selectedSupplier?.phone}</p>
            <p><span className="font-medium">Address:</span> {selectedSupplier?.address}</p>
            <p><span className="font-medium">Tax ID:</span> {selectedSupplier?.taxId}</p>
            <p><span className="font-medium">Payment Terms:</span> {selectedSupplier?.paymentTerms}</p>
            <p><span className="font-medium">Lead Time:</span> {selectedSupplier?.leadTimeDays} days</p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
