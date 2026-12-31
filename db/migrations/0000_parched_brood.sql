CREATE TABLE `ai_conversations` (
	`id` varchar(36) NOT NULL,
	`title` varchar(255),
	`user_id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36),
	`context` json,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ai_conversations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ai_messages` (
	`id` varchar(36) NOT NULL,
	`conversation_id` varchar(36) NOT NULL,
	`role` enum('user','assistant','system') NOT NULL,
	`content` text NOT NULL,
	`model` varchar(100),
	`tokens_used` int,
	`latency_ms` int,
	`sources` json,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ai_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ai_usage` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`model` varchar(100) NOT NULL,
	`tokens_input` int NOT NULL DEFAULT 0,
	`tokens_output` int NOT NULL DEFAULT 0,
	`cost_usd` decimal(10,6) NOT NULL DEFAULT '0',
	`feature` varchar(50) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ai_usage_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` varchar(36) NOT NULL,
	`actor_id` varchar(36) NOT NULL,
	`actor_type` enum('user','system','api','workflow') NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36),
	`action` varchar(100) NOT NULL,
	`resource_type` varchar(100) NOT NULL,
	`resource_id` varchar(36),
	`old_value` json,
	`new_value` json,
	`metadata` json,
	`ip_address` varchar(45),
	`user_agent` text,
	`request_id` varchar(36),
	`outcome` enum('success','failure','denied') NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `chart_of_accounts` (
	`id` varchar(36) NOT NULL,
	`code` varchar(50) NOT NULL,
	`name` varchar(255) NOT NULL,
	`type` enum('asset','liability','equity','revenue','expense') NOT NULL,
	`sub_type` varchar(50),
	`parent_id` varchar(36),
	`is_active` boolean NOT NULL DEFAULT true,
	`organization_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chart_of_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `coa_code_org_idx` UNIQUE(`code`,`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `charts` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`type` varchar(50) NOT NULL,
	`config` json NOT NULL,
	`dataset_id` varchar(36),
	`dashboard_id` varchar(36),
	`organization_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `charts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `customers` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`email` varchar(255),
	`phone` varchar(50),
	`address` text,
	`city` varchar(100),
	`country` varchar(100),
	`tax_id` varchar(100),
	`credit_limit` decimal(15,4) DEFAULT '0',
	`segment` varchar(50),
	`lifetime_value` decimal(15,4) DEFAULT '0',
	`is_active` boolean NOT NULL DEFAULT true,
	`organization_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `customers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `dashboards` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`layout` json,
	`is_public` boolean NOT NULL DEFAULT false,
	`is_template` boolean NOT NULL DEFAULT false,
	`version` int NOT NULL DEFAULT 1,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `dashboards_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `data_connections` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`type` enum('mysql','postgres','sqlite','mssql','mongodb','snowflake','bigquery','redshift','s3','azure_blob','gcs','google_sheets','rest_api','webhook','csv','excel','json','xml','parquet') NOT NULL,
	`config` json NOT NULL,
	`credentials` text,
	`is_active` boolean NOT NULL DEFAULT true,
	`last_sync_at` timestamp,
	`last_sync_status` enum('success','failed','pending'),
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `data_connections_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `datasets` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`source_type` enum('file','database','api','connection') NOT NULL,
	`source_id` varchar(36),
	`file_url` text,
	`file_size` int,
	`row_count` int,
	`column_count` int,
	`schema` json,
	`tags` json,
	`is_public` boolean NOT NULL DEFAULT false,
	`version` int NOT NULL DEFAULT 1,
	`status` enum('active','archived','processing','error') NOT NULL DEFAULT 'active',
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `datasets_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `demo_orders` (
	`pk` int AUTO_INCREMENT NOT NULL,
	`id` varchar(50) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`supplier_id` varchar(50) NOT NULL,
	`product_sku` varchar(100) NOT NULL,
	`qty` int NOT NULL,
	`status` enum('pending','approved','received','cancelled') NOT NULL DEFAULT 'pending',
	`source` enum('seed','manual','reorder') NOT NULL DEFAULT 'manual',
	`created_at` varchar(20) NOT NULL,
	`total` double NOT NULL DEFAULT 0,
	CONSTRAINT `demo_orders_pk` PRIMARY KEY(`pk`),
	CONSTRAINT `demo_order_ws_id_idx` UNIQUE(`workspace_id`,`id`)
);
--> statement-breakpoint
CREATE TABLE `demo_products` (
	`pk` int AUTO_INCREMENT NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`sku` varchar(100) NOT NULL,
	`name` varchar(255) NOT NULL,
	`stock` int NOT NULL DEFAULT 0,
	`reorder_point` int NOT NULL DEFAULT 0,
	`unit_cost` double NOT NULL DEFAULT 0,
	`supplier_id` varchar(50) NOT NULL,
	CONSTRAINT `demo_products_pk` PRIMARY KEY(`pk`),
	CONSTRAINT `demo_product_ws_sku_idx` UNIQUE(`workspace_id`,`sku`)
);
--> statement-breakpoint
CREATE TABLE `demo_suppliers` (
	`pk` int AUTO_INCREMENT NOT NULL,
	`id` varchar(50) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	CONSTRAINT `demo_suppliers_pk` PRIMARY KEY(`pk`),
	CONSTRAINT `demo_supplier_ws_id_idx` UNIQUE(`workspace_id`,`id`)
);
--> statement-breakpoint
CREATE TABLE `demo_workspaces` (
	`id` varchar(36) NOT NULL,
	`next_po_num` int NOT NULL DEFAULT 1020,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `demo_workspaces_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `departments` (
	`id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`name` varchar(160) NOT NULL,
	`description` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `departments_id` PRIMARY KEY(`id`),
	CONSTRAINT `department_workspace_name_idx` UNIQUE(`workspace_id`,`name`)
);
--> statement-breakpoint
CREATE TABLE `dismissed_alerts` (
	`pk` int AUTO_INCREMENT NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`sku` varchar(100) NOT NULL,
	CONSTRAINT `dismissed_alerts_pk` PRIMARY KEY(`pk`),
	CONSTRAINT `dismissed_ws_sku_idx` UNIQUE(`workspace_id`,`sku`)
);
--> statement-breakpoint
CREATE TABLE `email_deliveries` (
	`id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`recipient` varchar(255) NOT NULL,
	`subject` varchar(255) NOT NULL,
	`category` enum('invitation','alert','test') NOT NULL,
	`status` enum('queued','not_configured','sent','failed') NOT NULL DEFAULT 'queued',
	`provider_message_id` varchar(255),
	`error` text,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`sent_at` timestamp,
	CONSTRAINT `email_deliveries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `email_verifications` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`token` varchar(255) NOT NULL,
	`expires_at` timestamp NOT NULL,
	`used_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `email_verifications_id` PRIMARY KEY(`id`),
	CONSTRAINT `email_verifications_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `employees` (
	`id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`department_id` varchar(36),
	`user_id` varchar(36),
	`name` varchar(255) NOT NULL,
	`email` varchar(255) NOT NULL,
	`job_title` varchar(160) NOT NULL,
	`employment_type` enum('full_time','part_time','contractor','intern') NOT NULL DEFAULT 'full_time',
	`status` enum('active','on_leave','terminated') NOT NULL DEFAULT 'active',
	`start_date` varchar(10),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employees_id` PRIMARY KEY(`id`),
	CONSTRAINT `employee_workspace_email_idx` UNIQUE(`workspace_id`,`email`)
);
--> statement-breakpoint
CREATE TABLE `events` (
	`pk` int AUTO_INCREMENT NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`at` varchar(20) NOT NULL,
	`text` text NOT NULL,
	`tone` enum('info','ok','warn') NOT NULL,
	CONSTRAINT `events_pk` PRIMARY KEY(`pk`)
);
--> statement-breakpoint
CREATE TABLE `feature_flags` (
	`id` varchar(36) NOT NULL,
	`key` varchar(255) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`enabled` boolean NOT NULL DEFAULT false,
	`rollout_percentage` int NOT NULL DEFAULT 0,
	`organization_ids` json,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `feature_flags_id` PRIMARY KEY(`id`),
	CONSTRAINT `feature_flags_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `goods_receipts` (
	`id` varchar(36) NOT NULL,
	`gr_number` varchar(50) NOT NULL,
	`purchase_order_id` varchar(36) NOT NULL,
	`warehouse_id` varchar(36) NOT NULL,
	`status` enum('pending','inspected','accepted','rejected','partial') NOT NULL DEFAULT 'pending',
	`notes` text,
	`received_by` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `goods_receipts_id` PRIMARY KEY(`id`),
	CONSTRAINT `gr_number_org_idx` UNIQUE(`gr_number`,`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `inventory_balances` (
	`id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`warehouse_id` varchar(36) NOT NULL,
	`quantity` decimal(15,4) NOT NULL DEFAULT '0',
	`reserved` decimal(15,4) NOT NULL DEFAULT '0',
	`damaged` decimal(15,4) NOT NULL DEFAULT '0',
	`reorder_point` decimal(15,4) NOT NULL DEFAULT '0',
	`reorder_qty` decimal(15,4) NOT NULL DEFAULT '0',
	`organization_id` varchar(36) NOT NULL,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `inventory_balances_id` PRIMARY KEY(`id`),
	CONSTRAINT `inv_prod_wh_idx` UNIQUE(`product_id`,`warehouse_id`)
);
--> statement-breakpoint
CREATE TABLE `invitations` (
	`id` varchar(36) NOT NULL,
	`email` varchar(255) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`role_id` varchar(36) NOT NULL,
	`invited_by` varchar(36) NOT NULL,
	`token` varchar(255) NOT NULL,
	`expires_at` timestamp NOT NULL,
	`accepted_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `invitations_id` PRIMARY KEY(`id`),
	CONSTRAINT `invitations_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `journal_entries` (
	`id` varchar(36) NOT NULL,
	`entry_number` varchar(50) NOT NULL,
	`date` timestamp NOT NULL,
	`description` text,
	`reference_type` varchar(50),
	`reference_id` varchar(36),
	`total_debit` decimal(15,4) NOT NULL DEFAULT '0',
	`total_credit` decimal(15,4) NOT NULL DEFAULT '0',
	`is_posted` boolean NOT NULL DEFAULT false,
	`posted_at` timestamp,
	`posted_by` varchar(36),
	`period` varchar(7) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `journal_entries_id` PRIMARY KEY(`id`),
	CONSTRAINT `je_number_org_idx` UNIQUE(`entry_number`,`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `journal_lines` (
	`id` varchar(36) NOT NULL,
	`journal_entry_id` varchar(36) NOT NULL,
	`account_id` varchar(36) NOT NULL,
	`debit` decimal(15,4) NOT NULL DEFAULT '0',
	`credit` decimal(15,4) NOT NULL DEFAULT '0',
	`description` text,
	CONSTRAINT `journal_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `login_history` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`ip_address` varchar(45),
	`device_info` text,
	`success` boolean NOT NULL,
	`failure_reason` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `login_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `memberships` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`role_id` varchar(36) NOT NULL,
	`invited_by` varchar(36),
	`accepted_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `memberships_id` PRIMARY KEY(`id`),
	CONSTRAINT `membership_user_org_idx` UNIQUE(`user_id`,`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `metrics` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`formula` text NOT NULL,
	`target` decimal(15,4),
	`threshold_warning` decimal(15,4),
	`threshold_critical` decimal(15,4),
	`unit` varchar(50),
	`dataset_id` varchar(36),
	`organization_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `metrics_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`type` enum('info','warning','error','success','approval','system') NOT NULL,
	`category` varchar(50) NOT NULL,
	`title` varchar(255) NOT NULL,
	`body` text,
	`action_url` text,
	`is_read` boolean NOT NULL DEFAULT false,
	`read_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`slug` varchar(255) NOT NULL,
	`description` text,
	`logo_url` text,
	`primary_color` varchar(7),
	`website` varchar(255),
	`timezone` varchar(50) NOT NULL DEFAULT 'UTC',
	`currency` varchar(3) NOT NULL DEFAULT 'USD',
	`status` enum('active','suspended','deleted') NOT NULL DEFAULT 'active',
	`plan` enum('free','starter','professional','enterprise') NOT NULL DEFAULT 'free',
	`max_workspaces` int NOT NULL DEFAULT 3,
	`max_users` int NOT NULL DEFAULT 10,
	`max_storage_mb` int NOT NULL DEFAULT 1024,
	`owner_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `organizations_id` PRIMARY KEY(`id`),
	CONSTRAINT `organizations_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `password_resets` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`token` varchar(255) NOT NULL,
	`expires_at` timestamp NOT NULL,
	`used_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `password_resets_id` PRIMARY KEY(`id`),
	CONSTRAINT `password_resets_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `permissions` (
	`id` varchar(36) NOT NULL,
	`resource` varchar(100) NOT NULL,
	`action` varchar(100) NOT NULL,
	`description` text,
	CONSTRAINT `permissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `perm_resource_action_idx` UNIQUE(`resource`,`action`)
);
--> statement-breakpoint
CREATE TABLE `pilot_requests` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`company` varchar(255) NOT NULL,
	`email` varchar(255) NOT NULL,
	`team_size` varchar(50),
	`stack` json,
	`notes` text,
	`status` enum('new','contacted','qualified','converted','archived') NOT NULL DEFAULT 'new',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `pilot_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `product_categories` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`parent_id` varchar(36),
	`organization_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `product_categories_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` varchar(36) NOT NULL,
	`sku` varchar(100) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`category_id` varchar(36),
	`unit_of_measure` varchar(50) NOT NULL DEFAULT 'piece',
	`unit_cost` decimal(15,4) NOT NULL DEFAULT '0',
	`unit_price` decimal(15,4) NOT NULL DEFAULT '0',
	`barcode` varchar(255),
	`qr_code` text,
	`is_active` boolean NOT NULL DEFAULT true,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `product_sku_org_idx` UNIQUE(`sku`,`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `project_tasks` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`title` varchar(240) NOT NULL,
	`description` text,
	`status` enum('backlog','todo','in_progress','review','done') NOT NULL DEFAULT 'todo',
	`priority` enum('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
	`assignee_id` varchar(36),
	`due_date` varchar(10),
	`position` int NOT NULL DEFAULT 0,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `project_tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`name` varchar(200) NOT NULL,
	`description` text,
	`status` enum('planning','active','on_hold','completed') NOT NULL DEFAULT 'planning',
	`start_date` varchar(10),
	`due_date` varchar(10),
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `projects_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `purchase_order_items` (
	`id` varchar(36) NOT NULL,
	`purchase_order_id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`quantity` decimal(15,4) NOT NULL,
	`received_qty` decimal(15,4) NOT NULL DEFAULT '0',
	`unit_price` decimal(15,4) NOT NULL,
	`line_total` decimal(15,4) NOT NULL,
	`notes` text,
	CONSTRAINT `purchase_order_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `purchase_orders` (
	`id` varchar(36) NOT NULL,
	`po_number` varchar(50) NOT NULL,
	`supplier_id` varchar(36) NOT NULL,
	`requisition_id` varchar(36),
	`status` enum('draft','pending','approved','sent','partial','received','cancelled','rejected') NOT NULL DEFAULT 'draft',
	`subtotal` decimal(15,4) NOT NULL DEFAULT '0',
	`tax_amount` decimal(15,4) NOT NULL DEFAULT '0',
	`total` decimal(15,4) NOT NULL DEFAULT '0',
	`currency` varchar(3) NOT NULL DEFAULT 'USD',
	`expected_delivery` timestamp,
	`notes` text,
	`approved_by` varchar(36),
	`approved_at` timestamp,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `purchase_orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `po_number_org_idx` UNIQUE(`po_number`,`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `purchase_requisition_items` (
	`id` varchar(36) NOT NULL,
	`requisition_id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`quantity` decimal(15,4) NOT NULL,
	`notes` text,
	CONSTRAINT `purchase_requisition_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `purchase_requisitions` (
	`id` varchar(36) NOT NULL,
	`pr_number` varchar(50) NOT NULL,
	`requested_by` varchar(36) NOT NULL,
	`status` enum('draft','pending','approved','rejected','converted') NOT NULL DEFAULT 'draft',
	`notes` text,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `purchase_requisitions_id` PRIMARY KEY(`id`),
	CONSTRAINT `pr_number_org_idx` UNIQUE(`pr_number`,`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `role_permissions` (
	`role_id` varchar(36) NOT NULL,
	`permission_id` varchar(36) NOT NULL,
	CONSTRAINT `role_permissions_role_id_permission_id_pk` PRIMARY KEY(`role_id`,`permission_id`)
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`slug` varchar(255) NOT NULL,
	`description` text,
	`is_system` boolean NOT NULL DEFAULT false,
	`organization_id` varchar(36),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `roles_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `sales_order_items` (
	`id` varchar(36) NOT NULL,
	`sales_order_id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`quantity` decimal(15,4) NOT NULL,
	`fulfilled_qty` decimal(15,4) NOT NULL DEFAULT '0',
	`unit_price` decimal(15,4) NOT NULL,
	`line_total` decimal(15,4) NOT NULL,
	`discount` decimal(15,4) DEFAULT '0',
	CONSTRAINT `sales_order_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sales_orders` (
	`id` varchar(36) NOT NULL,
	`so_number` varchar(50) NOT NULL,
	`customer_id` varchar(36) NOT NULL,
	`status` enum('draft','pending','confirmed','processing','shipped','delivered','invoiced','paid','cancelled','returned') NOT NULL DEFAULT 'draft',
	`subtotal` decimal(15,4) NOT NULL DEFAULT '0',
	`tax_amount` decimal(15,4) NOT NULL DEFAULT '0',
	`discount_amount` decimal(15,4) NOT NULL DEFAULT '0',
	`total` decimal(15,4) NOT NULL DEFAULT '0',
	`currency` varchar(3) NOT NULL DEFAULT 'USD',
	`shipping_address` text,
	`notes` text,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `sales_orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `so_number_org_idx` UNIQUE(`so_number`,`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`token` varchar(512) NOT NULL,
	`refresh_token` varchar(512) NOT NULL,
	`device_info` text,
	`ip_address` varchar(45),
	`expires_at` timestamp NOT NULL,
	`revoked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `sessions_token_unique` UNIQUE(`token`),
	CONSTRAINT `sessions_refresh_token_unique` UNIQUE(`refresh_token`)
);
--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`warehouse_id` varchar(36) NOT NULL,
	`type` enum('in','out','transfer','adjustment','receipt','return') NOT NULL,
	`quantity` decimal(15,4) NOT NULL,
	`reference_type` varchar(50),
	`reference_id` varchar(36),
	`notes` text,
	`created_by` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `stock_movements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `supplier_products` (
	`id` varchar(36) NOT NULL,
	`supplier_id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`supplier_sku` varchar(100),
	`supplier_price` decimal(15,4),
	`min_order_qty` decimal(15,4) DEFAULT '1',
	`is_preferred` boolean NOT NULL DEFAULT false,
	`organization_id` varchar(36) NOT NULL,
	CONSTRAINT `supplier_products_id` PRIMARY KEY(`id`),
	CONSTRAINT `sp_supplier_product_idx` UNIQUE(`supplier_id`,`product_id`)
);
--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`code` varchar(50),
	`email` varchar(255),
	`phone` varchar(50),
	`address` text,
	`city` varchar(100),
	`country` varchar(100),
	`tax_id` varchar(100),
	`payment_terms` varchar(100),
	`lead_time_days` int,
	`rating` decimal(3,2),
	`is_active` boolean NOT NULL DEFAULT true,
	`organization_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `suppliers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `system_config` (
	`id` varchar(36) NOT NULL,
	`key` varchar(255) NOT NULL,
	`value` text,
	`data_type` enum('string','number','boolean','json') NOT NULL DEFAULT 'string',
	`description` text,
	`is_editable` boolean NOT NULL DEFAULT true,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `system_config_id` PRIMARY KEY(`id`),
	CONSTRAINT `system_config_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `transformation_executions` (
	`id` varchar(36) NOT NULL,
	`pipeline_id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`status` enum('running','completed','failed') NOT NULL DEFAULT 'running',
	`row_count` int,
	`duration_ms` int,
	`output` json,
	`error` text,
	`started_at` timestamp NOT NULL DEFAULT (now()),
	`completed_at` timestamp,
	CONSTRAINT `transformation_executions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `transformation_pipelines` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`definition` json NOT NULL,
	`schedule` varchar(100),
	`is_active` boolean NOT NULL DEFAULT true,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `transformation_pipelines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `unstructured_analyses` (
	`id` varchar(36) NOT NULL,
	`text` text NOT NULL,
	`analysis_type` varchar(32) NOT NULL,
	`result` json NOT NULL,
	`user_id` varchar(36),
	`organization_id` varchar(36),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `unstructured_analyses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` varchar(36) NOT NULL,
	`email` varchar(255) NOT NULL,
	`password_hash` varchar(255),
	`name` varchar(255),
	`avatar_url` text,
	`email_verified` boolean NOT NULL DEFAULT false,
	`mfa_enabled` boolean NOT NULL DEFAULT false,
	`mfa_secret` varchar(255),
	`status` enum('active','suspended','deleted') NOT NULL DEFAULT 'active',
	`last_login_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `warehouses` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`code` varchar(50) NOT NULL,
	`address` text,
	`city` varchar(100),
	`country` varchar(100),
	`is_active` boolean NOT NULL DEFAULT true,
	`organization_id` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `warehouses_id` PRIMARY KEY(`id`),
	CONSTRAINT `warehouse_code_org_idx` UNIQUE(`code`,`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `workflow_executions` (
	`id` varchar(36) NOT NULL,
	`workflow_id` varchar(36) NOT NULL,
	`status` enum('pending','running','completed','failed','cancelled') NOT NULL DEFAULT 'pending',
	`input` json,
	`output` json,
	`error` text,
	`started_at` timestamp,
	`completed_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `workflow_executions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workflows` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`definition` json NOT NULL,
	`trigger` enum('manual','scheduled','event','webhook','threshold') NOT NULL,
	`schedule` varchar(100),
	`is_active` boolean NOT NULL DEFAULT false,
	`version` int NOT NULL DEFAULT 1,
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `workflows_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`slug` varchar(255) NOT NULL,
	`description` text,
	`organization_id` varchar(36) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`status` enum('active','archived','deleted') NOT NULL DEFAULT 'active',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `workspaces_id` PRIMARY KEY(`id`),
	CONSTRAINT `workspace_org_slug_idx` UNIQUE(`organization_id`,`slug`)
);
--> statement-breakpoint
CREATE INDEX `ai_conv_user_idx` ON `ai_conversations` (`user_id`);--> statement-breakpoint
CREATE INDEX `ai_conv_org_idx` ON `ai_conversations` (`organization_id`);--> statement-breakpoint
CREATE INDEX `ai_msg_conv_idx` ON `ai_messages` (`conversation_id`);--> statement-breakpoint
CREATE INDEX `ai_usage_org_idx` ON `ai_usage` (`organization_id`);--> statement-breakpoint
CREATE INDEX `ai_usage_user_idx` ON `ai_usage` (`user_id`);--> statement-breakpoint
CREATE INDEX `ai_usage_created_idx` ON `ai_usage` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_org_idx` ON `audit_logs` (`organization_id`);--> statement-breakpoint
CREATE INDEX `audit_actor_idx` ON `audit_logs` (`actor_id`);--> statement-breakpoint
CREATE INDEX `audit_action_idx` ON `audit_logs` (`action`);--> statement-breakpoint
CREATE INDEX `audit_created_idx` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `coa_org_idx` ON `chart_of_accounts` (`organization_id`);--> statement-breakpoint
CREATE INDEX `chart_org_idx` ON `charts` (`organization_id`);--> statement-breakpoint
CREATE INDEX `chart_dash_idx` ON `charts` (`dashboard_id`);--> statement-breakpoint
CREATE INDEX `customer_org_idx` ON `customers` (`organization_id`);--> statement-breakpoint
CREATE INDEX `dash_org_idx` ON `dashboards` (`organization_id`);--> statement-breakpoint
CREATE INDEX `dash_ws_idx` ON `dashboards` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `dc_org_idx` ON `data_connections` (`organization_id`);--> statement-breakpoint
CREATE INDEX `dc_ws_idx` ON `data_connections` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `dataset_org_idx` ON `datasets` (`organization_id`);--> statement-breakpoint
CREATE INDEX `dataset_ws_idx` ON `datasets` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `demo_order_ws_idx` ON `demo_orders` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `demo_product_ws_idx` ON `demo_products` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `demo_supplier_ws_idx` ON `demo_suppliers` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `department_org_idx` ON `departments` (`organization_id`);--> statement-breakpoint
CREATE INDEX `dismissed_ws_idx` ON `dismissed_alerts` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `email_delivery_org_idx` ON `email_deliveries` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `email_delivery_status_idx` ON `email_deliveries` (`status`);--> statement-breakpoint
CREATE INDEX `employee_org_idx` ON `employees` (`organization_id`);--> statement-breakpoint
CREATE INDEX `employee_department_idx` ON `employees` (`department_id`);--> statement-breakpoint
CREATE INDEX `events_ws_idx` ON `events` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `inv_org_idx` ON `inventory_balances` (`organization_id`);--> statement-breakpoint
CREATE INDEX `invitations_org_idx` ON `invitations` (`organization_id`);--> statement-breakpoint
CREATE INDEX `invitations_token_idx` ON `invitations` (`token`);--> statement-breakpoint
CREATE INDEX `je_org_idx` ON `journal_entries` (`organization_id`);--> statement-breakpoint
CREATE INDEX `je_period_idx` ON `journal_entries` (`period`);--> statement-breakpoint
CREATE INDEX `login_history_user_idx` ON `login_history` (`user_id`);--> statement-breakpoint
CREATE INDEX `login_history_created_idx` ON `login_history` (`created_at`);--> statement-breakpoint
CREATE INDEX `membership_org_idx` ON `memberships` (`organization_id`);--> statement-breakpoint
CREATE INDEX `membership_user_idx` ON `memberships` (`user_id`);--> statement-breakpoint
CREATE INDEX `metric_org_idx` ON `metrics` (`organization_id`);--> statement-breakpoint
CREATE INDEX `notif_user_idx` ON `notifications` (`user_id`);--> statement-breakpoint
CREATE INDEX `notif_org_idx` ON `notifications` (`organization_id`);--> statement-breakpoint
CREATE INDEX `notif_read_idx` ON `notifications` (`is_read`);--> statement-breakpoint
CREATE INDEX `orgs_slug_idx` ON `organizations` (`slug`);--> statement-breakpoint
CREATE INDEX `orgs_owner_idx` ON `organizations` (`owner_id`);--> statement-breakpoint
CREATE INDEX `orgs_status_idx` ON `organizations` (`status`);--> statement-breakpoint
CREATE INDEX `cat_org_idx` ON `product_categories` (`organization_id`);--> statement-breakpoint
CREATE INDEX `product_org_idx` ON `products` (`organization_id`);--> statement-breakpoint
CREATE INDEX `product_ws_idx` ON `products` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `product_cat_idx` ON `products` (`category_id`);--> statement-breakpoint
CREATE INDEX `task_project_status_idx` ON `project_tasks` (`project_id`,`status`,`position`);--> statement-breakpoint
CREATE INDEX `task_assignee_idx` ON `project_tasks` (`assignee_id`);--> statement-breakpoint
CREATE INDEX `task_org_idx` ON `project_tasks` (`organization_id`);--> statement-breakpoint
CREATE INDEX `project_workspace_idx` ON `projects` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `project_org_idx` ON `projects` (`organization_id`);--> statement-breakpoint
CREATE INDEX `po_org_idx` ON `purchase_orders` (`organization_id`);--> statement-breakpoint
CREATE INDEX `po_supplier_idx` ON `purchase_orders` (`supplier_id`);--> statement-breakpoint
CREATE INDEX `po_status_idx` ON `purchase_orders` (`status`);--> statement-breakpoint
CREATE INDEX `pr_org_idx` ON `purchase_requisitions` (`organization_id`);--> statement-breakpoint
CREATE INDEX `roles_org_idx` ON `roles` (`organization_id`);--> statement-breakpoint
CREATE INDEX `so_org_idx` ON `sales_orders` (`organization_id`);--> statement-breakpoint
CREATE INDEX `so_customer_idx` ON `sales_orders` (`customer_id`);--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_token_idx` ON `sessions` (`token`);--> statement-breakpoint
CREATE INDEX `sessions_expires_idx` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `sm_org_idx` ON `stock_movements` (`organization_id`);--> statement-breakpoint
CREATE INDEX `sm_product_idx` ON `stock_movements` (`product_id`);--> statement-breakpoint
CREATE INDEX `sm_created_idx` ON `stock_movements` (`created_at`);--> statement-breakpoint
CREATE INDEX `supplier_org_idx` ON `suppliers` (`organization_id`);--> statement-breakpoint
CREATE INDEX `transform_execution_pipeline_idx` ON `transformation_executions` (`pipeline_id`);--> statement-breakpoint
CREATE INDEX `transform_execution_org_idx` ON `transformation_executions` (`organization_id`);--> statement-breakpoint
CREATE INDEX `transform_pipeline_org_idx` ON `transformation_pipelines` (`organization_id`);--> statement-breakpoint
CREATE INDEX `transform_pipeline_ws_idx` ON `transformation_pipelines` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `ua_org_idx` ON `unstructured_analyses` (`organization_id`);--> statement-breakpoint
CREATE INDEX `ua_user_idx` ON `unstructured_analyses` (`user_id`);--> statement-breakpoint
CREATE INDEX `users_email_idx` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `users_status_idx` ON `users` (`status`);--> statement-breakpoint
CREATE INDEX `warehouse_org_idx` ON `warehouses` (`organization_id`);--> statement-breakpoint
CREATE INDEX `wfe_wf_idx` ON `workflow_executions` (`workflow_id`);--> statement-breakpoint
CREATE INDEX `wfe_status_idx` ON `workflow_executions` (`status`);--> statement-breakpoint
CREATE INDEX `wf_org_idx` ON `workflows` (`organization_id`);--> statement-breakpoint
CREATE INDEX `wf_ws_idx` ON `workflows` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `workspace_org_idx` ON `workspaces` (`organization_id`);