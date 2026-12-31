import { useState } from "react";
import { trpc, type RouterOutputs } from "@/providers/trpc";

type Product = RouterOutputs["product"]["list"][number];
type StockMovementType = "in" | "out" | "adjustment";
import { useAuth } from "@/providers/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Search, Plus, Warehouse, ArrowUpDown, Archive } from "lucide-react";

export default function Products() {
  const { organizationId, workspaceId } = useAuth();
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("products");
  const [createOpen, setCreateOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [warehouseOpen, setWarehouseOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const utils = trpc.useUtils();
  const { data: products, isLoading } = trpc.product.list.useQuery(
    { organizationId: organizationId || "", search: search || undefined },
    { enabled: !!organizationId }
  );
  const { data: categories } = trpc.product.categories.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: warehousesList } = trpc.product.warehouses.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );

  const createProduct = trpc.product.create.useMutation({ onSuccess: () => { utils.product.list.invalidate(); setCreateOpen(false); } });
  const createCategory = trpc.product.createCategory.useMutation({ onSuccess: () => { utils.product.categories.invalidate(); setCategoryOpen(false); } });
  const createWarehouse = trpc.product.createWarehouse.useMutation({ onSuccess: () => { utils.product.warehouses.invalidate(); setWarehouseOpen(false); } });
  const adjustStock = trpc.product.adjustStock.useMutation({ onSuccess: () => { utils.product.list.invalidate(); setAdjustOpen(false); } });
  const archiveProduct = trpc.product.archive.useMutation({ onSuccess: () => utils.product.list.invalidate() });

  const [newProduct, setNewProduct] = useState({ sku: "", name: "", description: "", categoryId: "", unitCost: 0, unitPrice: 0, unitOfMeasure: "piece" });
  const [newCategory, setNewCategory] = useState({ name: "", description: "" });
  const [newWarehouse, setNewWarehouse] = useState({ name: "", code: "", address: "", city: "", country: "" });
  const [adjustData, setAdjustData] = useState<{ productId: string; warehouseId: string; quantity: number; type: StockMovementType; notes: string }>({ productId: "", warehouseId: "", quantity: 0, type: "in", notes: "" });

  if (!organizationId) return <div className="py-12 text-center text-slate-500">Select an organization first</div>;
  if (isLoading) return <div className="py-12 text-center">Loading products...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold">Inventory Management</h2>
        <div className="flex flex-wrap gap-2">
          <Dialog open={warehouseOpen} onOpenChange={setWarehouseOpen}>
            <DialogTrigger asChild><Button variant="outline" size="sm"><Warehouse className="w-4 h-4 mr-1" /> Warehouse</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New Warehouse</DialogTitle></DialogHeader>
              <div className="space-y-3 pt-4">
                <Input placeholder="Name" value={newWarehouse.name} onChange={e => setNewWarehouse(w => ({ ...w, name: e.target.value }))} />
                <Input placeholder="Code" value={newWarehouse.code} onChange={e => setNewWarehouse(w => ({ ...w, code: e.target.value }))} />
                <Input placeholder="City" value={newWarehouse.city} onChange={e => setNewWarehouse(w => ({ ...w, city: e.target.value }))} />
                <Input placeholder="Country" value={newWarehouse.country} onChange={e => setNewWarehouse(w => ({ ...w, country: e.target.value }))} />
                <Button onClick={() => createWarehouse.mutate({ ...newWarehouse, organizationId })} className="w-full">Create</Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={categoryOpen} onOpenChange={setCategoryOpen}>
            <DialogTrigger asChild><Button variant="outline" size="sm"><Plus className="w-4 h-4 mr-1" /> Category</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New Category</DialogTitle></DialogHeader>
              <div className="space-y-3 pt-4">
                <Input placeholder="Name" value={newCategory.name} onChange={e => setNewCategory(c => ({ ...c, name: e.target.value }))} />
                <Input placeholder="Description" value={newCategory.description} onChange={e => setNewCategory(c => ({ ...c, description: e.target.value }))} />
                <Button onClick={() => createCategory.mutate({ ...newCategory, organizationId })} className="w-full">Create</Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" /> Product</Button></DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader><DialogTitle>New Product</DialogTitle></DialogHeader>
              <div className="space-y-3 pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <Input placeholder="SKU" value={newProduct.sku} onChange={e => setNewProduct(p => ({ ...p, sku: e.target.value }))} />
                  <Input placeholder="Unit" value={newProduct.unitOfMeasure} onChange={e => setNewProduct(p => ({ ...p, unitOfMeasure: e.target.value }))} />
                </div>
                <Input placeholder="Product Name" value={newProduct.name} onChange={e => setNewProduct(p => ({ ...p, name: e.target.value }))} />
                <Input placeholder="Description" value={newProduct.description} onChange={e => setNewProduct(p => ({ ...p, description: e.target.value }))} />
                <Select value={newProduct.categoryId} onValueChange={v => setNewProduct(p => ({ ...p, categoryId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Category" /></SelectTrigger>
                  <SelectContent>{categories?.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
                <div className="grid grid-cols-2 gap-3">
                  <Input type="number" placeholder="Unit Cost" value={newProduct.unitCost} onChange={e => setNewProduct(p => ({ ...p, unitCost: parseFloat(e.target.value) || 0 }))} />
                  <Input type="number" placeholder="Unit Price" value={newProduct.unitPrice} onChange={e => setNewProduct(p => ({ ...p, unitPrice: parseFloat(e.target.value) || 0 }))} />
                </div>
                {!workspaceId && <p className="text-sm text-slate-500">Select a workspace before creating a product.</p>}
                <Button
                  onClick={() => { if (workspaceId) createProduct.mutate({ ...newProduct, organizationId, workspaceId }); }}
                  disabled={!workspaceId || createProduct.isPending}
                  className="w-full"
                >
                  {createProduct.isPending ? "Creating..." : "Create Product"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="products">Products</TabsTrigger>
          <TabsTrigger value="warehouses">Warehouses</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>

        <TabsContent value="products" className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <Input placeholder="Search products..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products?.map(p => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">{p.sku}</TableCell>
                      <TableCell className="font-medium">{p.name}</TableCell>
                      <TableCell>{categories?.find(c => c.id === p.categoryId)?.name || "—"}</TableCell>
                      <TableCell className="text-right">${p.unitCost}</TableCell>
                      <TableCell className="text-right">${p.unitPrice}</TableCell>
                      <TableCell>
                        <Badge variant={p.isActive ? "default" : "secondary"}>{p.isActive ? "Active" : "Archived"}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => { setSelectedProduct(p); setAdjustData({ ...adjustData, productId: p.id }); setAdjustOpen(true); }}>
                            <ArrowUpDown className="w-3 h-3 mr-1" /> Stock
                          </Button>
                          <Button size="sm" variant="ghost" aria-label={`Archive ${p.name}`} onClick={() => archiveProduct.mutate({ id: p.id })}>
                            <Archive className="w-3 h-3" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {products?.length === 0 && <p className="text-center text-sm text-slate-400 py-8">No products found</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="warehouses">
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Location</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {warehousesList?.map(w => (
                    <TableRow key={w.id}>
                      <TableCell className="font-mono text-xs">{w.code}</TableCell>
                      <TableCell className="font-medium">{w.name}</TableCell>
                      <TableCell>{w.city}, {w.country}</TableCell>
                      <TableCell><Badge variant={w.isActive ? "default" : "secondary"}>{w.isActive ? "Active" : "Inactive"}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {warehousesList?.length === 0 && <p className="text-center text-sm text-slate-400 py-8">No warehouses found</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="categories">
          <Card>
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {categories?.map(c => (
                  <div key={c.id} className="p-4 rounded-lg border">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-sm text-slate-500">{c.description || "No description"}</p>
                    <p className="text-xs text-slate-400 mt-2">{products?.filter(p => p.categoryId === c.id).length || 0} products</p>
                  </div>
                ))}
              </div>
              {categories?.length === 0 && <p className="text-center text-sm text-slate-400 py-8">No categories found</p>}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Stock Adjustment Dialog */}
      <Dialog open={adjustOpen} onOpenChange={setAdjustOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Adjust Stock — {selectedProduct?.name}</DialogTitle></DialogHeader>
          <div className="space-y-3 pt-4">
            <Select value={adjustData.warehouseId} onValueChange={v => setAdjustData(d => ({ ...d, warehouseId: v }))}>
              <SelectTrigger><SelectValue placeholder="Select warehouse" /></SelectTrigger>
              <SelectContent>{warehousesList?.map(w => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={adjustData.type} onValueChange={v => setAdjustData(d => ({ ...d, type: v as StockMovementType }))}>
              <SelectTrigger><SelectValue placeholder="Movement type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="in">Stock In</SelectItem>
                <SelectItem value="out">Stock Out</SelectItem>
                <SelectItem value="adjustment">Adjustment</SelectItem>
              </SelectContent>
            </Select>
            <Input type="number" placeholder="Quantity" value={adjustData.quantity} onChange={e => setAdjustData(d => ({ ...d, quantity: parseFloat(e.target.value) || 0 }))} />
            <Input placeholder="Notes" value={adjustData.notes} onChange={e => setAdjustData(d => ({ ...d, notes: e.target.value }))} />
            <Button onClick={() => adjustStock.mutate({ ...adjustData, organizationId })} className="w-full">Apply Adjustment</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
