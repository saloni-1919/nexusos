import { relations } from "drizzle-orm";
import {
  users, sessions, loginHistory, passwordResets, emailVerifications,
  organizations, memberships, invitations, workspaces,
  roles, permissions, rolePermissions,
  products, productCategories, warehouses, inventoryBalances, stockMovements,
  suppliers, supplierProducts, purchaseRequisitions, purchaseRequisitionItems,
  purchaseOrders, purchaseOrderItems, goodsReceipts,
  customers, salesOrders, salesOrderItems,
  chartOfAccounts, journalEntries, journalLines,
  dataConnections, datasets,
  dashboards, charts, metrics,
  aiConversations, aiMessages, unstructuredAnalyses, aiUsage,
  workflows, workflowExecutions,
  notifications, auditLogs,
} from "./schema";

// Auth
export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  loginHistory: many(loginHistory),
  memberships: many(memberships),
  invitationsSent: many(invitations),
  ownedOrganizations: many(organizations),
  aiConversations: many(aiConversations),
  notifications: many(notifications),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const loginHistoryRelations = relations(loginHistory, ({ one }) => ({
  user: one(users, { fields: [loginHistory.userId], references: [users.id] }),
}));

// Organizations
export const organizationsRelations = relations(organizations, ({ one, many }) => ({
  owner: one(users, { fields: [organizations.ownerId], references: [users.id] }),
  memberships: many(memberships),
  invitations: many(invitations),
  workspaces: many(workspaces),
}));

export const membershipsRelations = relations(memberships, ({ one }) => ({
  user: one(users, { fields: [memberships.userId], references: [users.id] }),
  organization: one(organizations, { fields: [memberships.organizationId], references: [organizations.id] }),
  role: one(roles, { fields: [memberships.roleId], references: [roles.id] }),
}));

export const invitationsRelations = relations(invitations, ({ one }) => ({
  organization: one(organizations, { fields: [invitations.organizationId], references: [organizations.id] }),
  invitedByUser: one(users, { fields: [invitations.invitedBy], references: [users.id] }),
}));

export const workspacesRelations = relations(workspaces, ({ one }) => ({
  organization: one(organizations, { fields: [workspaces.organizationId], references: [organizations.id] }),
  createdByUser: one(users, { fields: [workspaces.createdBy], references: [users.id] }),
}));

// RBAC
export const rolesRelations = relations(roles, ({ many }) => ({
  permissions: many(rolePermissions),
  memberships: many(memberships),
}));

export const permissionsRelations = relations(permissions, ({ many }) => ({
  roles: many(rolePermissions),
}));

export const rolePermissionsRelations = relations(rolePermissions, ({ one }) => ({
  role: one(roles, { fields: [rolePermissions.roleId], references: [roles.id] }),
  permission: one(permissions, { fields: [rolePermissions.permissionId], references: [permissions.id] }),
}));

// Products & Inventory
export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(productCategories, { fields: [products.categoryId], references: [productCategories.id] }),
  inventoryBalances: many(inventoryBalances),
  stockMovements: many(stockMovements),
}));

export const productCategoriesRelations = relations(productCategories, ({ one, many }) => ({
  parent: one(productCategories, { fields: [productCategories.parentId], references: [productCategories.id] }),
  children: many(productCategories),
  products: many(products),
}));

export const warehousesRelations = relations(warehouses, ({ many }) => ({
  inventoryBalances: many(inventoryBalances),
}));

export const inventoryBalancesRelations = relations(inventoryBalances, ({ one }) => ({
  product: one(products, { fields: [inventoryBalances.productId], references: [products.id] }),
  warehouse: one(warehouses, { fields: [inventoryBalances.warehouseId], references: [warehouses.id] }),
}));

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  product: one(products, { fields: [stockMovements.productId], references: [products.id] }),
  warehouse: one(warehouses, { fields: [stockMovements.warehouseId], references: [warehouses.id] }),
}));

// Suppliers & Procurement
export const suppliersRelations = relations(suppliers, ({ many }) => ({
  supplierProducts: many(supplierProducts),
  purchaseOrders: many(purchaseOrders),
}));

export const supplierProductsRelations = relations(supplierProducts, ({ one }) => ({
  supplier: one(suppliers, { fields: [supplierProducts.supplierId], references: [suppliers.id] }),
  product: one(products, { fields: [supplierProducts.productId], references: [products.id] }),
}));

export const purchaseRequisitionsRelations = relations(purchaseRequisitions, ({ many }) => ({
  items: many(purchaseRequisitionItems),
}));

export const purchaseRequisitionItemsRelations = relations(purchaseRequisitionItems, ({ one }) => ({
  requisition: one(purchaseRequisitions, { fields: [purchaseRequisitionItems.requisitionId], references: [purchaseRequisitions.id] }),
  product: one(products, { fields: [purchaseRequisitionItems.productId], references: [products.id] }),
}));

export const purchaseOrdersRelations = relations(purchaseOrders, ({ one, many }) => ({
  supplier: one(suppliers, { fields: [purchaseOrders.supplierId], references: [suppliers.id] }),
  items: many(purchaseOrderItems),
  goodsReceipts: many(goodsReceipts),
}));

export const purchaseOrderItemsRelations = relations(purchaseOrderItems, ({ one }) => ({
  purchaseOrder: one(purchaseOrders, { fields: [purchaseOrderItems.purchaseOrderId], references: [purchaseOrders.id] }),
  product: one(products, { fields: [purchaseOrderItems.productId], references: [products.id] }),
}));

export const goodsReceiptsRelations = relations(goodsReceipts, ({ one }) => ({
  purchaseOrder: one(purchaseOrders, { fields: [goodsReceipts.purchaseOrderId], references: [purchaseOrders.id] }),
  warehouse: one(warehouses, { fields: [goodsReceipts.warehouseId], references: [warehouses.id] }),
}));

// Customers & Sales
export const customersRelations = relations(customers, ({ many }) => ({
  salesOrders: many(salesOrders),
}));

export const salesOrdersRelations = relations(salesOrders, ({ one, many }) => ({
  customer: one(customers, { fields: [salesOrders.customerId], references: [customers.id] }),
  items: many(salesOrderItems),
}));

export const salesOrderItemsRelations = relations(salesOrderItems, ({ one }) => ({
  salesOrder: one(salesOrders, { fields: [salesOrderItems.salesOrderId], references: [salesOrders.id] }),
  product: one(products, { fields: [salesOrderItems.productId], references: [products.id] }),
}));

// Finance
export const chartOfAccountsRelations = relations(chartOfAccounts, ({ one, many }) => ({
  parent: one(chartOfAccounts, { fields: [chartOfAccounts.parentId], references: [chartOfAccounts.id] }),
  children: many(chartOfAccounts),
}));

export const journalEntriesRelations = relations(journalEntries, ({ many }) => ({
  lines: many(journalLines),
}));

export const journalLinesRelations = relations(journalLines, ({ one }) => ({
  journalEntry: one(journalEntries, { fields: [journalLines.journalEntryId], references: [journalEntries.id] }),
  account: one(chartOfAccounts, { fields: [journalLines.accountId], references: [chartOfAccounts.id] }),
}));

// Data
export const dataConnectionsRelations = relations(dataConnections, ({ many }) => ({
  datasets: many(datasets),
}));

export const datasetsRelations = relations(datasets, ({ one, many }) => ({
  connection: one(dataConnections, { fields: [datasets.sourceId], references: [dataConnections.id] }),
  charts: many(charts),
  metrics: many(metrics),
}));

// Analytics
export const dashboardsRelations = relations(dashboards, ({ many }) => ({
  charts: many(charts),
}));

export const chartsRelations = relations(charts, ({ one }) => ({
  dashboard: one(dashboards, { fields: [charts.dashboardId], references: [dashboards.id] }),
  dataset: one(datasets, { fields: [charts.datasetId], references: [datasets.id] }),
}));

export const metricsRelations = relations(metrics, ({ one }) => ({
  dataset: one(datasets, { fields: [metrics.datasetId], references: [datasets.id] }),
}));

// AI
export const aiConversationsRelations = relations(aiConversations, ({ one, many }) => ({
  user: one(users, { fields: [aiConversations.userId], references: [users.id] }),
  messages: many(aiMessages),
}));

export const aiMessagesRelations = relations(aiMessages, ({ one }) => ({
  conversation: one(aiConversations, { fields: [aiMessages.conversationId], references: [aiConversations.id] }),
}));

// Workflows
export const workflowsRelations = relations(workflows, ({ many }) => ({
  executions: many(workflowExecutions),
}));

export const workflowExecutionsRelations = relations(workflowExecutions, ({ one }) => ({
  workflow: one(workflows, { fields: [workflowExecutions.workflowId], references: [workflows.id] }),
}));

// Notifications
export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, { fields: [notifications.userId], references: [users.id] }),
}));

// Audit
export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, { fields: [auditLogs.actorId], references: [users.id] }),
}));
