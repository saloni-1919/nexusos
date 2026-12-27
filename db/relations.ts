import { relations } from "drizzle-orm";
import {
  workspaces,
  suppliers,
  products,
  purchaseOrders,
  events,
  dismissedAlerts,
} from "./schema";

export const workspacesRelations = relations(workspaces, ({ many }) => ({
  suppliers: many(suppliers),
  products: many(products),
  purchaseOrders: many(purchaseOrders),
  events: many(events),
  dismissedAlerts: many(dismissedAlerts),
}));

export const suppliersRelations = relations(suppliers, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [suppliers.workspaceId],
    references: [workspaces.id],
  }),
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [products.workspaceId],
    references: [workspaces.id],
  }),
  supplier: one(suppliers, {
    fields: [products.supplierId, products.workspaceId],
    references: [suppliers.id, suppliers.workspaceId],
  }),
  purchaseOrders: many(purchaseOrders),
}));

export const purchaseOrdersRelations = relations(purchaseOrders, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [purchaseOrders.workspaceId],
    references: [workspaces.id],
  }),
  product: one(products, {
    fields: [purchaseOrders.productSku, purchaseOrders.workspaceId],
    references: [products.sku, products.workspaceId],
  }),
}));

export const eventsRelations = relations(events, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [events.workspaceId],
    references: [workspaces.id],
  }),
}));

export const dismissedAlertsRelations = relations(dismissedAlerts, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [dismissedAlerts.workspaceId],
    references: [workspaces.id],
  }),
}));
