CREATE TABLE `connector_ingestions` (
	`id` varchar(36) NOT NULL,
	`connection_id` varchar(36) NOT NULL,
	`dataset_id` varchar(36) NOT NULL,
	`snapshot_id` varchar(36),
	`job_id` varchar(36),
	`organization_id` varchar(36) NOT NULL,
	`workspace_id` varchar(36) NOT NULL,
	`requested_by` varchar(36),
	`trigger` enum('manual','scheduled','retry') NOT NULL DEFAULT 'manual',
	`mode` enum('full','incremental') NOT NULL DEFAULT 'full',
	`status` enum('queued','running','succeeded','failed') NOT NULL DEFAULT 'queued',
	`idempotency_key` varchar(255) NOT NULL,
	`row_count` int,
	`column_count` int,
	`byte_count` int,
	`page_count` int,
	`duration_ms` int,
	`checkpoint` json,
	`schema` json,
	`schema_drift` json,
	`error` text,
	`started_at` timestamp,
	`completed_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `connector_ingestions_id` PRIMARY KEY(`id`),
	CONSTRAINT `connector_ingestions_idempotency_key_unique` UNIQUE(`idempotency_key`)
);
--> statement-breakpoint
CREATE TABLE `dataset_rows` (
	`id` varchar(36) NOT NULL,
	`snapshot_id` varchar(36) NOT NULL,
	`dataset_id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`row_index` int NOT NULL,
	`data` json NOT NULL,
	CONSTRAINT `dataset_rows_id` PRIMARY KEY(`id`),
	CONSTRAINT `dataset_row_position_idx` UNIQUE(`snapshot_id`,`row_index`)
);
--> statement-breakpoint
CREATE TABLE `dataset_snapshots` (
	`id` varchar(36) NOT NULL,
	`dataset_id` varchar(36) NOT NULL,
	`ingestion_id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`version` int NOT NULL,
	`mode` enum('full','incremental') NOT NULL,
	`row_count` int NOT NULL,
	`column_count` int NOT NULL,
	`schema` json NOT NULL,
	`checksum` varchar(64) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `dataset_snapshots_id` PRIMARY KEY(`id`),
	CONSTRAINT `dataset_snapshot_version_idx` UNIQUE(`dataset_id`,`version`)
);
--> statement-breakpoint
ALTER TABLE `data_connections` ADD `last_sync_error` text;--> statement-breakpoint
ALTER TABLE `data_connections` ADD `last_sync_row_count` int;--> statement-breakpoint
ALTER TABLE `data_connections` ADD `last_sync_duration_ms` int;--> statement-breakpoint
ALTER TABLE `data_connections` ADD `last_validated_at` timestamp;--> statement-breakpoint
ALTER TABLE `data_connections` ADD `consecutive_failures` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `data_connections` ADD `refresh_schedule` varchar(100);--> statement-breakpoint
ALTER TABLE `data_connections` ADD `refresh_enabled` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `datasets` ADD `current_snapshot_id` varchar(36);--> statement-breakpoint
CREATE INDEX `connector_ingestion_connection_idx` ON `connector_ingestions` (`connection_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `connector_ingestion_dataset_idx` ON `connector_ingestions` (`dataset_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `connector_ingestion_org_idx` ON `connector_ingestions` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `dataset_row_dataset_idx` ON `dataset_rows` (`dataset_id`,`snapshot_id`);--> statement-breakpoint
CREATE INDEX `dataset_row_org_idx` ON `dataset_rows` (`organization_id`);--> statement-breakpoint
CREATE INDEX `dataset_snapshot_org_idx` ON `dataset_snapshots` (`organization_id`);