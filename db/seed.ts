import { getDb } from "../api/queries/connection";
import {
  workspaces,
  suppliers,
  products,
  purchaseOrders,
  events,
  dismissedAlerts,
  pilotRequests,
} from "./schema";
import { eq } from "drizzle-orm";

const SEED_SUPPLIERS = [
  { id: "SUP-01", name: "Nordvik Components" },
  { id: "SUP-02", name: "Atlas Packaging Co" },
  { id: "SUP-03", name: "Meridian Metals" },
];

const SEED_PRODUCTS = [
  { sku: "WDG-A", name: "Widget A", stock: 34, reorderPoint: 50, unitCost: 42.0, supplierId: "SUP-01" },
  { sku: "WDG-B", name: "Widget B", stock: 120, reorderPoint: 60, unitCost: 28.5, supplierId: "SUP-01" },
  { sku: "GDG-X", name: "Gadget X", stock: 12, reorderPoint: 40, unitCost: 96.75, supplierId: "SUP-03" },
  { sku: "CMP-Z", name: "Component Z", stock: 210, reorderPoint: 80, unitCost: 11.2, supplierId: "SUP-02" },
];

const SEED_ORDERS = [
  { id: "PO-1018", supplierId: "SUP-01", productSku: "WDG-B", qty: 100, status: "approved" as const, source: "seed" as const, createdAt: "09:05:22", total: 2850.0 },
  { id: "PO-1019", supplierId: "SUP-03", productSku: "GDG-X", qty: 40, status: "pending" as const, source: "seed" as const, createdAt: "10:03:15", total: 3870.0 },
];

const SEED_EVENTS = [
  { at: "09:12:40", text: "PO-1018 approved by Finance", tone: "ok" as const },
  { at: "10:03:15", text: "PO-1019 created — awaiting approval", tone: "info" as const },
];

async function seed() {
  const db = getDb();
  console.log("Seeding database...");

  // Create a demo workspace
  const workspaceId = "demo-workspace-001";

  // Clean existing demo data
  await db.delete(dismissedAlerts).where(eq(dismissedAlerts.workspaceId, workspaceId));
  await db.delete(events).where(eq(events.workspaceId, workspaceId));
  await db.delete(purchaseOrders).where(eq(purchaseOrders.workspaceId, workspaceId));
  await db.delete(products).where(eq(products.workspaceId, workspaceId));
  await db.delete(suppliers).where(eq(suppliers.workspaceId, workspaceId));
  await db.delete(workspaces).where(eq(workspaces.id, workspaceId));

  // Insert workspace
  await db.insert(workspaces).values({ id: workspaceId, nextPoNum: 1020 });

  // Insert suppliers
  await db.insert(suppliers).values(
    SEED_SUPPLIERS.map((s) => ({ ...s, workspaceId }))
  );

  // Insert products
  await db.insert(products).values(
    SEED_PRODUCTS.map((p) => ({ ...p, workspaceId }))
  );

  // Insert orders
  await db.insert(purchaseOrders).values(
    SEED_ORDERS.map((o) => ({ ...o, workspaceId }))
  );

  // Insert events (oldest first)
  await db.insert(events).values(
    SEED_EVENTS.map((e) => ({ ...e, workspaceId }))
  );

  // Seed a few pilot requests for demo
  await db.delete(pilotRequests);
  await db.insert(pilotRequests).values([
    {
      id: "pilot-001",
      name: "Alice Chen",
      company: "TechFlow Inc",
      email: "alice@techflow.io",
      teamSize: "11-50",
      stack: ["React", "Node.js", "PostgreSQL"],
      notes: "Looking for inventory management solution",
    },
    {
      id: "pilot-002",
      name: "Bob Martinez",
      company: "BuildRight Corp",
      email: "bob@buildright.com",
      teamSize: "51-200",
      stack: ["Vue", "Python", "MySQL"],
      notes: "Need supplier tracking across 3 warehouses",
    },
  ]);

  console.log("✅ Seeding complete.");
  console.log(`   Workspace: ${workspaceId}`);
  console.log(`   Suppliers: ${SEED_SUPPLIERS.length}`);
  console.log(`   Products: ${SEED_PRODUCTS.length}`);
  console.log(`   Orders: ${SEED_ORDERS.length}`);
  console.log(`   Pilot requests: 2`);
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
