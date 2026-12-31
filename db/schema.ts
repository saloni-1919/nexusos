import {
  mysqlTable,
  varchar,
  text,
  int,
  bigint,
  decimal,
  double,
  timestamp,
  boolean,
  json,
  mysqlEnum,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/mysql-core";

// ── 1. AUTH & IDENTITY ──────────────────────────────────────

export const users = mysqlTable("users", {
  id: varchar("id", { length: 36 }).primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }),
  name: varchar("name", { length: 255 }),
  avatarUrl: text("avatar_url"),
  emailVerified: boolean("email_verified").notNull().default(false),
  mfaEnabled: boolean("mfa_enabled").notNull().default(false),
  mfaSecret: varchar("mfa_secret", { length: 255 }),
  status: mysqlEnum("status", ["active", "suspended", "deleted"]).notNull().default("active"),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("users_email_idx").on(table.email),
  index("users_status_idx").on(table.status),
]);

export const sessions = mysqlTable("sessions", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  token: varchar("token", { length: 512 }).notNull().unique(),
  refreshToken: varchar("refresh_token", { length: 512 }).notNull().unique(),
  deviceInfo: text("device_info"),
  ipAddress: varchar("ip_address", { length: 45 }),
  expiresAt: timestamp("expires_at").notNull(),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("sessions_user_idx").on(table.userId),
  index("sessions_token_idx").on(table.token),
  index("sessions_expires_idx").on(table.expiresAt),
]);

export const loginHistory = mysqlTable("login_history", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  ipAddress: varchar("ip_address", { length: 45 }),
  deviceInfo: text("device_info"),
  success: boolean("success").notNull(),
  failureReason: text("failure_reason"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("login_history_user_idx").on(table.userId),
  index("login_history_created_idx").on(table.createdAt),
]);

export const passwordResets = mysqlTable("password_resets", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  token: varchar("token", { length: 255 }).notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const emailVerifications = mysqlTable("email_verifications", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  token: varchar("token", { length: 255 }).notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("email_verification_user_idx").on(table.userId),
  index("email_verification_expiry_idx").on(table.expiresAt),
]);

export const mfaChallenges = mysqlTable("mfa_challenges", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  attempts: int("attempts").notNull().default(0),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  deviceInfo: text("device_info"),
  ipAddress: varchar("ip_address", { length: 45 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("mfa_challenge_user_idx").on(table.userId),
  index("mfa_challenge_expiry_idx").on(table.expiresAt),
]);

export const mfaRecoveryCodes = mysqlTable("mfa_recovery_codes", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  codeHash: varchar("code_hash", { length: 64 }).notNull().unique(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("mfa_recovery_user_idx").on(table.userId),
]);

// ── 2. ORGANIZATIONS & MULTI-TENANCY ────────────────────────

export const organizations = mysqlTable("organizations", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 255 }).notNull().unique(),
  description: text("description"),
  logoUrl: text("logo_url"),
  primaryColor: varchar("primary_color", { length: 7 }),
  website: varchar("website", { length: 255 }),
  timezone: varchar("timezone", { length: 50 }).notNull().default("UTC"),
  currency: varchar("currency", { length: 3 }).notNull().default("USD"),
  status: mysqlEnum("status", ["active", "suspended", "deleted"]).notNull().default("active"),
  plan: mysqlEnum("plan", ["free", "starter", "professional", "enterprise"]).notNull().default("free"),
  maxWorkspaces: int("max_workspaces").notNull().default(3),
  maxUsers: int("max_users").notNull().default(10),
  maxStorage: int("max_storage_mb").notNull().default(1024),
  ownerId: varchar("owner_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("orgs_slug_idx").on(table.slug),
  index("orgs_owner_idx").on(table.ownerId),
  index("orgs_status_idx").on(table.status),
]);

export const memberships = mysqlTable("memberships", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  roleId: varchar("role_id", { length: 36 }).notNull(),
  invitedBy: varchar("invited_by", { length: 36 }),
  acceptedAt: timestamp("accepted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("membership_user_org_idx").on(table.userId, table.organizationId),
  index("membership_org_idx").on(table.organizationId),
  index("membership_user_idx").on(table.userId),
]);

export const invitations = mysqlTable("invitations", {
  id: varchar("id", { length: 36 }).primaryKey(),
  email: varchar("email", { length: 255 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  roleId: varchar("role_id", { length: 36 }).notNull(),
  invitedBy: varchar("invited_by", { length: 36 }).notNull(),
  token: varchar("token", { length: 255 }).notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  acceptedAt: timestamp("accepted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("invitations_org_idx").on(table.organizationId),
  index("invitations_token_idx").on(table.token),
]);

export const workspaces = mysqlTable("workspaces", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 255 }).notNull(),
  description: text("description"),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  status: mysqlEnum("status", ["active", "archived", "deleted"]).notNull().default("active"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  uniqueIndex("workspace_org_slug_idx").on(table.organizationId, table.slug),
  index("workspace_org_idx").on(table.organizationId),
]);

// ── 3. ROLES & PERMISSIONS ──────────────────────────────────

export const roles = mysqlTable("roles", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 255 }).notNull().unique(),
  description: text("description"),
  isSystem: boolean("is_system").notNull().default(false),
  organizationId: varchar("organization_id", { length: 36 }), // null = global/system role
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("roles_org_idx").on(table.organizationId),
]);

export const permissions = mysqlTable("permissions", {
  id: varchar("id", { length: 36 }).primaryKey(),
  resource: varchar("resource", { length: 100 }).notNull(),
  action: varchar("action", { length: 100 }).notNull(),
  description: text("description"),
}, (table) => [
  uniqueIndex("perm_resource_action_idx").on(table.resource, table.action),
]);

export const rolePermissions = mysqlTable("role_permissions", {
  roleId: varchar("role_id", { length: 36 }).notNull(),
  permissionId: varchar("permission_id", { length: 36 }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.roleId, table.permissionId] }),
]);

// ── 4. ERP — PRODUCTS & INVENTORY ───────────────────────────

export const productCategories = mysqlTable("product_categories", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  parentId: varchar("parent_id", { length: 36 }),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("cat_org_idx").on(table.organizationId),
]);

export const products = mysqlTable("products", {
  id: varchar("id", { length: 36 }).primaryKey(),
  sku: varchar("sku", { length: 100 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  categoryId: varchar("category_id", { length: 36 }),
  unitOfMeasure: varchar("unit_of_measure", { length: 50 }).notNull().default("piece"),
  unitCost: decimal("unit_cost", { precision: 15, scale: 4 }).notNull().default("0"),
  unitPrice: decimal("unit_price", { precision: 15, scale: 4 }).notNull().default("0"),
  barcode: varchar("barcode", { length: 255 }),
  qrCode: text("qr_code"),
  isActive: boolean("is_active").notNull().default(true),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  uniqueIndex("product_sku_org_idx").on(table.sku, table.organizationId),
  index("product_org_idx").on(table.organizationId),
  index("product_ws_idx").on(table.workspaceId),
  index("product_cat_idx").on(table.categoryId),
]);

export const warehouses = mysqlTable("warehouses", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  code: varchar("code", { length: 50 }).notNull(),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  country: varchar("country", { length: 100 }),
  isActive: boolean("is_active").notNull().default(true),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("warehouse_code_org_idx").on(table.code, table.organizationId),
  index("warehouse_org_idx").on(table.organizationId),
]);

export const inventoryBalances = mysqlTable("inventory_balances", {
  id: varchar("id", { length: 36 }).primaryKey(),
  productId: varchar("product_id", { length: 36 }).notNull(),
  warehouseId: varchar("warehouse_id", { length: 36 }).notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull().default("0"),
  reserved: decimal("reserved", { precision: 15, scale: 4 }).notNull().default("0"),
  damaged: decimal("damaged", { precision: 15, scale: 4 }).notNull().default("0"),
  reorderPoint: decimal("reorder_point", { precision: 15, scale: 4 }).notNull().default("0"),
  reorderQty: decimal("reorder_qty", { precision: 15, scale: 4 }).notNull().default("0"),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  uniqueIndex("inv_prod_wh_idx").on(table.productId, table.warehouseId),
  index("inv_org_idx").on(table.organizationId),
]);

export const stockMovements = mysqlTable("stock_movements", {
  id: varchar("id", { length: 36 }).primaryKey(),
  productId: varchar("product_id", { length: 36 }).notNull(),
  warehouseId: varchar("warehouse_id", { length: 36 }).notNull(),
  type: mysqlEnum("type", ["in", "out", "transfer", "adjustment", "receipt", "return"]).notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull(),
  referenceType: varchar("reference_type", { length: 50 }), // purchase_order, sales_order, adjustment
  referenceId: varchar("reference_id", { length: 36 }),
  notes: text("notes"),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("sm_org_idx").on(table.organizationId),
  index("sm_product_idx").on(table.productId),
  index("sm_created_idx").on(table.createdAt),
]);

// ── 5. ERP — SUPPLIERS & PROCUREMENT ────────────────────────

export const suppliers = mysqlTable("suppliers", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  code: varchar("code", { length: 50 }),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 50 }),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  country: varchar("country", { length: 100 }),
  taxId: varchar("tax_id", { length: 100 }),
  paymentTerms: varchar("payment_terms", { length: 100 }),
  leadTimeDays: int("lead_time_days"),
  rating: decimal("rating", { precision: 3, scale: 2 }),
  isActive: boolean("is_active").notNull().default(true),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("supplier_org_idx").on(table.organizationId),
]);

export const supplierProducts = mysqlTable("supplier_products", {
  id: varchar("id", { length: 36 }).primaryKey(),
  supplierId: varchar("supplier_id", { length: 36 }).notNull(),
  productId: varchar("product_id", { length: 36 }).notNull(),
  supplierSku: varchar("supplier_sku", { length: 100 }),
  supplierPrice: decimal("supplier_price", { precision: 15, scale: 4 }),
  minOrderQty: decimal("min_order_qty", { precision: 15, scale: 4 }).default("1"),
  isPreferred: boolean("is_preferred").notNull().default(false),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
}, (table) => [
  uniqueIndex("sp_supplier_product_idx").on(table.supplierId, table.productId),
]);

export const purchaseRequisitions = mysqlTable("purchase_requisitions", {
  id: varchar("id", { length: 36 }).primaryKey(),
  prNumber: varchar("pr_number", { length: 50 }).notNull(),
  requestedBy: varchar("requested_by", { length: 36 }).notNull(),
  status: mysqlEnum("status", ["draft", "pending", "approved", "rejected", "converted"]).notNull().default("draft"),
  notes: text("notes"),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  uniqueIndex("pr_number_org_idx").on(table.prNumber, table.organizationId),
  index("pr_org_idx").on(table.organizationId),
]);

export const purchaseRequisitionItems = mysqlTable("purchase_requisition_items", {
  id: varchar("id", { length: 36 }).primaryKey(),
  requisitionId: varchar("requisition_id", { length: 36 }).notNull(),
  productId: varchar("product_id", { length: 36 }).notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull(),
  notes: text("notes"),
});

export const purchaseOrders = mysqlTable("purchase_orders", {
  id: varchar("id", { length: 36 }).primaryKey(),
  poNumber: varchar("po_number", { length: 50 }).notNull(),
  supplierId: varchar("supplier_id", { length: 36 }).notNull(),
  requisitionId: varchar("requisition_id", { length: 36 }),
  status: mysqlEnum("status", ["draft", "pending", "approved", "sent", "partial", "received", "cancelled", "rejected"]).notNull().default("draft"),
  subtotal: decimal("subtotal", { precision: 15, scale: 4 }).notNull().default("0"),
  taxAmount: decimal("tax_amount", { precision: 15, scale: 4 }).notNull().default("0"),
  total: decimal("total", { precision: 15, scale: 4 }).notNull().default("0"),
  currency: varchar("currency", { length: 3 }).notNull().default("USD"),
  expectedDelivery: timestamp("expected_delivery"),
  notes: text("notes"),
  approvedBy: varchar("approved_by", { length: 36 }),
  approvedAt: timestamp("approved_at"),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  uniqueIndex("po_number_org_idx").on(table.poNumber, table.organizationId),
  index("po_org_idx").on(table.organizationId),
  index("po_supplier_idx").on(table.supplierId),
  index("po_status_idx").on(table.status),
]);

export const purchaseOrderItems = mysqlTable("purchase_order_items", {
  id: varchar("id", { length: 36 }).primaryKey(),
  purchaseOrderId: varchar("purchase_order_id", { length: 36 }).notNull(),
  productId: varchar("product_id", { length: 36 }).notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull(),
  receivedQty: decimal("received_qty", { precision: 15, scale: 4 }).notNull().default("0"),
  unitPrice: decimal("unit_price", { precision: 15, scale: 4 }).notNull(),
  lineTotal: decimal("line_total", { precision: 15, scale: 4 }).notNull(),
  notes: text("notes"),
});

export const goodsReceipts = mysqlTable("goods_receipts", {
  id: varchar("id", { length: 36 }).primaryKey(),
  grNumber: varchar("gr_number", { length: 50 }).notNull(),
  purchaseOrderId: varchar("purchase_order_id", { length: 36 }).notNull(),
  warehouseId: varchar("warehouse_id", { length: 36 }).notNull(),
  status: mysqlEnum("status", ["pending", "inspected", "accepted", "rejected", "partial"]).notNull().default("pending"),
  notes: text("notes"),
  receivedBy: varchar("received_by", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("gr_number_org_idx").on(table.grNumber, table.organizationId),
]);

// ── 6. ERP — CUSTOMERS & SALES ──────────────────────────────

export const customers = mysqlTable("customers", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 50 }),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  country: varchar("country", { length: 100 }),
  taxId: varchar("tax_id", { length: 100 }),
  creditLimit: decimal("credit_limit", { precision: 15, scale: 4 }).default("0"),
  segment: varchar("segment", { length: 50 }),
  lifetimeValue: decimal("lifetime_value", { precision: 15, scale: 4 }).default("0"),
  isActive: boolean("is_active").notNull().default(true),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("customer_org_idx").on(table.organizationId),
]);

export const salesOrders = mysqlTable("sales_orders", {
  id: varchar("id", { length: 36 }).primaryKey(),
  soNumber: varchar("so_number", { length: 50 }).notNull(),
  customerId: varchar("customer_id", { length: 36 }).notNull(),
  status: mysqlEnum("status", ["draft", "pending", "confirmed", "processing", "shipped", "delivered", "invoiced", "paid", "cancelled", "returned"]).notNull().default("draft"),
  subtotal: decimal("subtotal", { precision: 15, scale: 4 }).notNull().default("0"),
  taxAmount: decimal("tax_amount", { precision: 15, scale: 4 }).notNull().default("0"),
  discountAmount: decimal("discount_amount", { precision: 15, scale: 4 }).notNull().default("0"),
  total: decimal("total", { precision: 15, scale: 4 }).notNull().default("0"),
  currency: varchar("currency", { length: 3 }).notNull().default("USD"),
  shippingAddress: text("shipping_address"),
  notes: text("notes"),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  uniqueIndex("so_number_org_idx").on(table.soNumber, table.organizationId),
  index("so_org_idx").on(table.organizationId),
  index("so_customer_idx").on(table.customerId),
]);

export const salesOrderItems = mysqlTable("sales_order_items", {
  id: varchar("id", { length: 36 }).primaryKey(),
  salesOrderId: varchar("sales_order_id", { length: 36 }).notNull(),
  productId: varchar("product_id", { length: 36 }).notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 4 }).notNull(),
  fulfilledQty: decimal("fulfilled_qty", { precision: 15, scale: 4 }).notNull().default("0"),
  unitPrice: decimal("unit_price", { precision: 15, scale: 4 }).notNull(),
  lineTotal: decimal("line_total", { precision: 15, scale: 4 }).notNull(),
  discount: decimal("discount", { precision: 15, scale: 4 }).default("0"),
});

// ── 7. FINANCE & ACCOUNTING ─────────────────────────────────

export const chartOfAccounts = mysqlTable("chart_of_accounts", {
  id: varchar("id", { length: 36 }).primaryKey(),
  code: varchar("code", { length: 50 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  type: mysqlEnum("type", ["asset", "liability", "equity", "revenue", "expense"]).notNull(),
  subType: varchar("sub_type", { length: 50 }),
  parentId: varchar("parent_id", { length: 36 }),
  isActive: boolean("is_active").notNull().default(true),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("coa_code_org_idx").on(table.code, table.organizationId),
  index("coa_org_idx").on(table.organizationId),
]);

export const journalEntries = mysqlTable("journal_entries", {
  id: varchar("id", { length: 36 }).primaryKey(),
  entryNumber: varchar("entry_number", { length: 50 }).notNull(),
  date: timestamp("date").notNull(),
  description: text("description"),
  referenceType: varchar("reference_type", { length: 50 }),
  referenceId: varchar("reference_id", { length: 36 }),
  totalDebit: decimal("total_debit", { precision: 15, scale: 4 }).notNull().default("0"),
  totalCredit: decimal("total_credit", { precision: 15, scale: 4 }).notNull().default("0"),
  isPosted: boolean("is_posted").notNull().default(false),
  postedAt: timestamp("posted_at"),
  postedBy: varchar("posted_by", { length: 36 }),
  period: varchar("period", { length: 7 }).notNull(), // YYYY-MM
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("je_number_org_idx").on(table.entryNumber, table.organizationId),
  index("je_org_idx").on(table.organizationId),
  index("je_period_idx").on(table.period),
]);

export const journalLines = mysqlTable("journal_lines", {
  id: varchar("id", { length: 36 }).primaryKey(),
  journalEntryId: varchar("journal_entry_id", { length: 36 }).notNull(),
  accountId: varchar("account_id", { length: 36 }).notNull(),
  debit: decimal("debit", { precision: 15, scale: 4 }).notNull().default("0"),
  credit: decimal("credit", { precision: 15, scale: 4 }).notNull().default("0"),
  description: text("description"),
});

// ── 8. DATA INTEGRATION ─────────────────────────────────────

export const dataConnections = mysqlTable("data_connections", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  type: mysqlEnum("type", ["mysql", "postgres", "sqlite", "mssql", "mongodb", "snowflake", "bigquery", "redshift", "s3", "azure_blob", "gcs", "google_sheets", "rest_api", "webhook", "csv", "excel", "json", "xml", "parquet"]).notNull(),
  config: json("config").$type<Record<string, unknown>>().notNull(),
  credentials: text("credentials"), // encrypted
  isActive: boolean("is_active").notNull().default(true),
  lastSyncAt: timestamp("last_sync_at"),
  lastSyncStatus: mysqlEnum("last_sync_status", ["success", "failed", "pending"]),
  lastSyncError: text("last_sync_error"),
  lastSyncRowCount: int("last_sync_row_count"),
  lastSyncDurationMs: int("last_sync_duration_ms"),
  lastValidatedAt: timestamp("last_validated_at"),
  consecutiveFailures: int("consecutive_failures").notNull().default(0),
  refreshSchedule: varchar("refresh_schedule", { length: 100 }),
  refreshEnabled: boolean("refresh_enabled").notNull().default(false),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("dc_org_idx").on(table.organizationId),
  index("dc_ws_idx").on(table.workspaceId),
]);

export const datasets = mysqlTable("datasets", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  sourceType: mysqlEnum("source_type", ["file", "database", "api", "connection"]).notNull(),
  sourceId: varchar("source_id", { length: 36 }),
  fileUrl: text("file_url"),
  fileSize: int("file_size"),
  rowCount: int("row_count"),
  columnCount: int("column_count"),
  schema: json("schema").$type<Record<string, unknown>>(),
  tags: json("tags").$type<string[]>(),
  isPublic: boolean("is_public").notNull().default(false),
  version: int("version").notNull().default(1),
  status: mysqlEnum("status", ["active", "archived", "processing", "error"]).notNull().default("active"),
  currentSnapshotId: varchar("current_snapshot_id", { length: 36 }),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("dataset_org_idx").on(table.organizationId),
  index("dataset_ws_idx").on(table.workspaceId),
]);

export const connectorIngestions = mysqlTable("connector_ingestions", {
  id: varchar("id", { length: 36 }).primaryKey(),
  connectionId: varchar("connection_id", { length: 36 }).notNull(),
  datasetId: varchar("dataset_id", { length: 36 }).notNull(),
  snapshotId: varchar("snapshot_id", { length: 36 }),
  jobId: varchar("job_id", { length: 36 }),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  requestedBy: varchar("requested_by", { length: 36 }),
  trigger: mysqlEnum("trigger", ["manual", "scheduled", "retry"]).notNull().default("manual"),
  mode: mysqlEnum("mode", ["full", "incremental"]).notNull().default("full"),
  status: mysqlEnum("status", ["queued", "running", "succeeded", "failed"]).notNull().default("queued"),
  idempotencyKey: varchar("idempotency_key", { length: 255 }).notNull().unique(),
  rowCount: int("row_count"),
  columnCount: int("column_count"),
  byteCount: int("byte_count"),
  pageCount: int("page_count"),
  durationMs: int("duration_ms"),
  checkpoint: json("checkpoint").$type<Record<string, unknown>>(),
  schema: json("schema").$type<Record<string, unknown>>(),
  schemaDrift: json("schema_drift").$type<Record<string, unknown>>(),
  error: text("error"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("connector_ingestion_connection_idx").on(table.connectionId, table.createdAt),
  index("connector_ingestion_dataset_idx").on(table.datasetId, table.createdAt),
  index("connector_ingestion_org_idx").on(table.organizationId, table.createdAt),
]);

export const datasetSnapshots = mysqlTable("dataset_snapshots", {
  id: varchar("id", { length: 36 }).primaryKey(),
  datasetId: varchar("dataset_id", { length: 36 }).notNull(),
  ingestionId: varchar("ingestion_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  version: int("version").notNull(),
  mode: mysqlEnum("mode", ["full", "incremental"]).notNull(),
  rowCount: int("row_count").notNull(),
  columnCount: int("column_count").notNull(),
  schema: json("schema").$type<Record<string, unknown>>().notNull(),
  checksum: varchar("checksum", { length: 64 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("dataset_snapshot_version_idx").on(table.datasetId, table.version),
  index("dataset_snapshot_org_idx").on(table.organizationId),
]);

export const datasetRows = mysqlTable("dataset_rows", {
  id: varchar("id", { length: 36 }).primaryKey(),
  snapshotId: varchar("snapshot_id", { length: 36 }).notNull(),
  datasetId: varchar("dataset_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  rowIndex: int("row_index").notNull(),
  data: json("data").$type<Record<string, unknown>>().notNull(),
}, (table) => [
  uniqueIndex("dataset_row_position_idx").on(table.snapshotId, table.rowIndex),
  index("dataset_row_dataset_idx").on(table.datasetId, table.snapshotId),
  index("dataset_row_org_idx").on(table.organizationId),
]);

export const transformationPipelines = mysqlTable("transformation_pipelines", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  definition: json("definition").$type<unknown>().notNull(),
  schedule: varchar("schedule", { length: 100 }),
  isActive: boolean("is_active").notNull().default(true),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("transform_pipeline_org_idx").on(table.organizationId),
  index("transform_pipeline_ws_idx").on(table.workspaceId),
]);

export const transformationExecutions = mysqlTable("transformation_executions", {
  id: varchar("id", { length: 36 }).primaryKey(),
  pipelineId: varchar("pipeline_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  status: mysqlEnum("status", ["running", "completed", "failed"]).notNull().default("running"),
  rowCount: int("row_count"),
  durationMs: int("duration_ms"),
  output: json("output").$type<unknown>(),
  error: text("error"),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
}, (table) => [
  index("transform_execution_pipeline_idx").on(table.pipelineId),
  index("transform_execution_org_idx").on(table.organizationId),
]);

// ── 9. ANALYTICS & DASHBOARDS ───────────────────────────────

export const dashboards = mysqlTable("dashboards", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  layout: json("layout").$type<unknown>(),
  isPublic: boolean("is_public").notNull().default(false),
  isTemplate: boolean("is_template").notNull().default(false),
  version: int("version").notNull().default(1),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("dash_org_idx").on(table.organizationId),
  index("dash_ws_idx").on(table.workspaceId),
]);

export const charts = mysqlTable("charts", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  type: varchar("type", { length: 50 }).notNull(), // bar, line, pie, etc.
  config: json("config").$type<unknown>().notNull(),
  datasetId: varchar("dataset_id", { length: 36 }),
  dashboardId: varchar("dashboard_id", { length: 36 }),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("chart_org_idx").on(table.organizationId),
  index("chart_dash_idx").on(table.dashboardId),
]);

export const metrics = mysqlTable("metrics", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  formula: text("formula").notNull(),
  target: decimal("target", { precision: 15, scale: 4 }),
  thresholdWarning: decimal("threshold_warning", { precision: 15, scale: 4 }),
  thresholdCritical: decimal("threshold_critical", { precision: 15, scale: 4 }),
  unit: varchar("unit", { length: 50 }),
  datasetId: varchar("dataset_id", { length: 36 }),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("metric_org_idx").on(table.organizationId),
]);

// ── 10. AI PLATFORM ─────────────────────────────────────────

export const aiConversations = mysqlTable("ai_conversations", {
  id: varchar("id", { length: 36 }).primaryKey(),
  title: varchar("title", { length: 255 }),
  userId: varchar("user_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }),
  context: json("context").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("ai_conv_user_idx").on(table.userId),
  index("ai_conv_org_idx").on(table.organizationId),
]);

export const aiMessages = mysqlTable("ai_messages", {
  id: varchar("id", { length: 36 }).primaryKey(),
  conversationId: varchar("conversation_id", { length: 36 }).notNull(),
  role: mysqlEnum("role", ["user", "assistant", "system"]).notNull(),
  content: text("content").notNull(),
  model: varchar("model", { length: 100 }),
  tokensUsed: int("tokens_used"),
  latencyMs: int("latency_ms"),
  sources: json("sources").$type<unknown>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("ai_msg_conv_idx").on(table.conversationId),
]);

export const unstructuredAnalyses = mysqlTable("unstructured_analyses", {
  id: varchar("id", { length: 36 }).primaryKey(),
  text: text("text").notNull(),
  analysisType: varchar("analysis_type", { length: 32 }).notNull(),
  result: json("result").$type<unknown>().notNull(),
  userId: varchar("user_id", { length: 36 }),
  organizationId: varchar("organization_id", { length: 36 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("ua_org_idx").on(table.organizationId),
  index("ua_user_idx").on(table.userId),
]);

export const aiUsage = mysqlTable("ai_usage", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  model: varchar("model", { length: 100 }).notNull(),
  tokensInput: int("tokens_input").notNull().default(0),
  tokensOutput: int("tokens_output").notNull().default(0),
  costUsd: decimal("cost_usd", { precision: 10, scale: 6 }).notNull().default("0"),
  feature: varchar("feature", { length: 50 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("ai_usage_org_idx").on(table.organizationId),
  index("ai_usage_user_idx").on(table.userId),
  index("ai_usage_created_idx").on(table.createdAt),
]);

// ── 11. WORKFLOWS ───────────────────────────────────────────

export const workflows = mysqlTable("workflows", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  definition: json("definition").$type<unknown>().notNull(),
  trigger: mysqlEnum("trigger", ["manual", "scheduled", "event", "webhook", "threshold"]).notNull(),
  schedule: varchar("schedule", { length: 100 }), // cron expression
  isActive: boolean("is_active").notNull().default(false),
  version: int("version").notNull().default(1),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("wf_org_idx").on(table.organizationId),
  index("wf_ws_idx").on(table.workspaceId),
]);

export const workflowExecutions = mysqlTable("workflow_executions", {
  id: varchar("id", { length: 36 }).primaryKey(),
  workflowId: varchar("workflow_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }),
  status: mysqlEnum("status", ["pending", "running", "completed", "failed", "cancelled"]).notNull().default("pending"),
  mode: mysqlEnum("mode", ["execute", "simulate"]).notNull().default("execute"),
  idempotencyKey: varchar("idempotency_key", { length: 255 }).unique(),
  attempt: int("attempt").notNull().default(0),
  input: json("input").$type<unknown>(),
  output: json("output").$type<unknown>(),
  error: text("error"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  cancelRequestedAt: timestamp("cancel_requested_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("wfe_wf_idx").on(table.workflowId),
  index("wfe_status_idx").on(table.status),
  index("wfe_org_idx").on(table.organizationId),
]);

export const workflowExecutionSteps = mysqlTable("workflow_execution_steps", {
  id: varchar("id", { length: 36 }).primaryKey(),
  executionId: varchar("execution_id", { length: 36 }).notNull(),
  stepKey: varchar("step_key", { length: 100 }).notNull(),
  actionType: varchar("action_type", { length: 100 }).notNull(),
  status: mysqlEnum("status", ["pending", "running", "completed", "failed", "skipped"]).notNull().default("pending"),
  input: json("input").$type<unknown>(),
  output: json("output").$type<unknown>(),
  error: text("error"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("workflow_execution_step_key_idx").on(table.executionId, table.stepKey),
  index("workflow_execution_step_status_idx").on(table.status),
]);

export const backgroundJobs = mysqlTable("background_jobs", {
  id: varchar("id", { length: 36 }).primaryKey(),
  type: varchar("type", { length: 100 }).notNull(),
  payload: json("payload").$type<Record<string, unknown>>().notNull(),
  organizationId: varchar("organization_id", { length: 36 }),
  workspaceId: varchar("workspace_id", { length: 36 }),
  status: mysqlEnum("status", ["queued", "running", "completed", "failed", "dead_letter", "cancelled"]).notNull().default("queued"),
  priority: int("priority").notNull().default(100),
  attempts: int("attempts").notNull().default(0),
  maxAttempts: int("max_attempts").notNull().default(5),
  runAt: timestamp("run_at").notNull().defaultNow(),
  lockedAt: timestamp("locked_at"),
  lockedBy: varchar("locked_by", { length: 100 }),
  completedAt: timestamp("completed_at"),
  lastError: text("last_error"),
  idempotencyKey: varchar("idempotency_key", { length: 255 }).notNull().unique(),
  result: json("result").$type<unknown>(),
  createdBy: varchar("created_by", { length: 36 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("background_job_claim_idx").on(table.status, table.runAt, table.priority),
  index("background_job_org_idx").on(table.organizationId, table.createdAt),
  index("background_job_lock_idx").on(table.lockedAt),
]);

// ── 12. NOTIFICATIONS ───────────────────────────────────────

export const notifications = mysqlTable("notifications", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  type: mysqlEnum("type", ["info", "warning", "error", "success", "approval", "system"]).notNull(),
  category: varchar("category", { length: 50 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  body: text("body"),
  actionUrl: text("action_url"),
  isRead: boolean("is_read").notNull().default(false),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("notif_user_idx").on(table.userId),
  index("notif_org_idx").on(table.organizationId),
  index("notif_read_idx").on(table.isRead),
]);

export const notificationEvents = mysqlTable("notification_events", {
  id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
  notificationId: varchar("notification_id", { length: 36 }).notNull().unique(),
  userId: varchar("user_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  payload: json("payload").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("notification_event_user_idx").on(table.userId, table.id),
  index("notification_event_org_idx").on(table.organizationId, table.id),
  index("notification_event_created_idx").on(table.createdAt),
]);

export const emailDeliveries = mysqlTable("email_deliveries", {
  id: varchar("id", { length: 36 }).primaryKey(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  recipient: varchar("recipient", { length: 255 }).notNull(),
  subject: varchar("subject", { length: 255 }).notNull(),
  category: mysqlEnum("category", ["invitation", "alert", "test", "verification", "recovery"]).notNull(),
  status: mysqlEnum("status", ["queued", "not_configured", "sent", "failed"]).notNull().default("queued"),
  providerMessageId: varchar("provider_message_id", { length: 255 }),
  error: text("error"),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  sentAt: timestamp("sent_at"),
}, (table) => [
  index("email_delivery_org_idx").on(table.organizationId, table.createdAt),
  index("email_delivery_status_idx").on(table.status),
]);

// ── 13. AUDIT & SYSTEM ──────────────────────────────────────

export const auditLogs = mysqlTable("audit_logs", {
  id: varchar("id", { length: 36 }).primaryKey(),
  actorId: varchar("actor_id", { length: 36 }).notNull(),
  actorType: mysqlEnum("actor_type", ["user", "system", "api", "workflow"]).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }),
  action: varchar("action", { length: 100 }).notNull(),
  resourceType: varchar("resource_type", { length: 100 }).notNull(),
  resourceId: varchar("resource_id", { length: 36 }),
  oldValue: json("old_value").$type<unknown>(),
  newValue: json("new_value").$type<unknown>(),
  metadata: json("metadata").$type<Record<string, unknown>>(),
  ipAddress: varchar("ip_address", { length: 45 }),
  userAgent: text("user_agent"),
  requestId: varchar("request_id", { length: 36 }),
  outcome: mysqlEnum("outcome", ["success", "failure", "denied"]).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("audit_org_idx").on(table.organizationId),
  index("audit_actor_idx").on(table.actorId),
  index("audit_action_idx").on(table.action),
  index("audit_created_idx").on(table.createdAt),
]);

export const systemConfig = mysqlTable("system_config", {
  id: varchar("id", { length: 36 }).primaryKey(),
  key: varchar("key", { length: 255 }).notNull().unique(),
  value: text("value"),
  dataType: mysqlEnum("data_type", ["string", "number", "boolean", "json"]).notNull().default("string"),
  description: text("description"),
  isEditable: boolean("is_editable").notNull().default(true),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

export const featureFlags = mysqlTable("feature_flags", {
  id: varchar("id", { length: 36 }).primaryKey(),
  key: varchar("key", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  enabled: boolean("enabled").notNull().default(false),
  rolloutPercentage: int("rollout_percentage").notNull().default(0),
  organizationIds: json("organization_ids").$type<string[]>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

// ── 14. HR & PROJECT MANAGEMENT ─────────────────────────────

export const departments = mysqlTable("departments", {
  id: varchar("id", { length: 36 }).primaryKey(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("department_workspace_name_idx").on(table.workspaceId, table.name),
  index("department_org_idx").on(table.organizationId),
]);

export const employees = mysqlTable("employees", {
  id: varchar("id", { length: 36 }).primaryKey(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  departmentId: varchar("department_id", { length: 36 }),
  userId: varchar("user_id", { length: 36 }),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  jobTitle: varchar("job_title", { length: 160 }).notNull(),
  employmentType: mysqlEnum("employment_type", ["full_time", "part_time", "contractor", "intern"]).notNull().default("full_time"),
  status: mysqlEnum("status", ["active", "on_leave", "terminated"]).notNull().default("active"),
  startDate: varchar("start_date", { length: 10 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  uniqueIndex("employee_workspace_email_idx").on(table.workspaceId, table.email),
  index("employee_org_idx").on(table.organizationId),
  index("employee_department_idx").on(table.departmentId),
]);

export const projects = mysqlTable("projects", {
  id: varchar("id", { length: 36 }).primaryKey(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description"),
  status: mysqlEnum("status", ["planning", "active", "on_hold", "completed"]).notNull().default("planning"),
  startDate: varchar("start_date", { length: 10 }),
  dueDate: varchar("due_date", { length: 10 }),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("project_workspace_idx").on(table.workspaceId),
  index("project_org_idx").on(table.organizationId),
]);

export const projectTasks = mysqlTable("project_tasks", {
  id: varchar("id", { length: 36 }).primaryKey(),
  projectId: varchar("project_id", { length: 36 }).notNull(),
  organizationId: varchar("organization_id", { length: 36 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  title: varchar("title", { length: 240 }).notNull(),
  description: text("description"),
  status: mysqlEnum("status", ["backlog", "todo", "in_progress", "review", "done"]).notNull().default("todo"),
  priority: mysqlEnum("priority", ["low", "medium", "high", "urgent"]).notNull().default("medium"),
  assigneeId: varchar("assignee_id", { length: 36 }),
  dueDate: varchar("due_date", { length: 10 }),
  position: int("position").notNull().default(0),
  createdBy: varchar("created_by", { length: 36 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
}, (table) => [
  index("task_project_status_idx").on(table.projectId, table.status, table.position),
  index("task_assignee_idx").on(table.assigneeId),
  index("task_org_idx").on(table.organizationId),
]);

// ── 15. PILOT REQUESTS (legacy) ─────────────────────────────

export const pilotRequests = mysqlTable("pilot_requests", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  company: varchar("company", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  teamSize: varchar("team_size", { length: 50 }),
  stack: json("stack").$type<string[]>(),
  notes: text("notes"),
  status: mysqlEnum("status", ["new", "contacted", "qualified", "converted", "archived"]).notNull().default("new"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});


// ── LEGACY TABLES (for backward compatibility with existing routes) ──

export const events = mysqlTable("events", {
  pk: int("pk").autoincrement().primaryKey(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  at: varchar("at", { length: 20 }).notNull(),
  text: text("text").notNull(),
  tone: mysqlEnum("tone", ["info", "ok", "warn"]).notNull(),
}, (table) => [
  index("events_ws_idx").on(table.workspaceId),
]);

export const dismissedAlerts = mysqlTable("dismissed_alerts", {
  pk: int("pk").autoincrement().primaryKey(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  sku: varchar("sku", { length: 100 }).notNull(),
}, (table) => [
  uniqueIndex("dismissed_ws_sku_idx").on(table.workspaceId, table.sku),
  index("dismissed_ws_idx").on(table.workspaceId),
]);

// ── PUBLIC LANDING-PAGE DEMO (isolated from tenant ERP data) ──

export const demoWorkspaces = mysqlTable("demo_workspaces", {
  id: varchar("id", { length: 36 }).primaryKey(),
  nextPoNum: int("next_po_num").notNull().default(1020),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const demoSuppliers = mysqlTable("demo_suppliers", {
  pk: int("pk").autoincrement().primaryKey(),
  id: varchar("id", { length: 50 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
}, (table) => [
  uniqueIndex("demo_supplier_ws_id_idx").on(table.workspaceId, table.id),
  index("demo_supplier_ws_idx").on(table.workspaceId),
]);

export const demoProducts = mysqlTable("demo_products", {
  pk: int("pk").autoincrement().primaryKey(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  sku: varchar("sku", { length: 100 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  stock: int("stock").notNull().default(0),
  reorderPoint: int("reorder_point").notNull().default(0),
  unitCost: double("unit_cost").notNull().default(0),
  supplierId: varchar("supplier_id", { length: 50 }).notNull(),
}, (table) => [
  uniqueIndex("demo_product_ws_sku_idx").on(table.workspaceId, table.sku),
  index("demo_product_ws_idx").on(table.workspaceId),
]);

export const demoOrders = mysqlTable("demo_orders", {
  pk: int("pk").autoincrement().primaryKey(),
  id: varchar("id", { length: 50 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 36 }).notNull(),
  supplierId: varchar("supplier_id", { length: 50 }).notNull(),
  productSku: varchar("product_sku", { length: 100 }).notNull(),
  qty: int("qty").notNull(),
  status: mysqlEnum("status", ["pending", "approved", "received", "cancelled"]).notNull().default("pending"),
  source: mysqlEnum("source", ["seed", "manual", "reorder"]).notNull().default("manual"),
  createdAt: varchar("created_at", { length: 20 }).notNull(),
  total: double("total").notNull().default(0),
}, (table) => [
  uniqueIndex("demo_order_ws_id_idx").on(table.workspaceId, table.id),
  index("demo_order_ws_idx").on(table.workspaceId),
]);
