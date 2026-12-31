CREATE TABLE `background_jobs` (
	`id` varchar(36) NOT NULL,
	`type` varchar(100) NOT NULL,
	`payload` json NOT NULL,
	`organization_id` varchar(36),
	`workspace_id` varchar(36),
	`status` enum('queued','running','completed','failed','dead_letter','cancelled') NOT NULL DEFAULT 'queued',
	`priority` int NOT NULL DEFAULT 100,
	`attempts` int NOT NULL DEFAULT 0,
	`max_attempts` int NOT NULL DEFAULT 5,
	`run_at` timestamp NOT NULL DEFAULT (now()),
	`locked_at` timestamp,
	`locked_by` varchar(100),
	`completed_at` timestamp,
	`last_error` text,
	`idempotency_key` varchar(255) NOT NULL,
	`result` json,
	`created_by` varchar(36),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `background_jobs_id` PRIMARY KEY(`id`),
	CONSTRAINT `background_jobs_idempotency_key_unique` UNIQUE(`idempotency_key`)
);
--> statement-breakpoint
CREATE TABLE `workflow_execution_steps` (
	`id` varchar(36) NOT NULL,
	`execution_id` varchar(36) NOT NULL,
	`step_key` varchar(100) NOT NULL,
	`action_type` varchar(100) NOT NULL,
	`status` enum('pending','running','completed','failed','skipped') NOT NULL DEFAULT 'pending',
	`input` json,
	`output` json,
	`error` text,
	`started_at` timestamp,
	`completed_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `workflow_execution_steps_id` PRIMARY KEY(`id`),
	CONSTRAINT `workflow_execution_step_key_idx` UNIQUE(`execution_id`,`step_key`)
);
--> statement-breakpoint
ALTER TABLE `workflow_executions` ADD `organization_id` varchar(36);--> statement-breakpoint
ALTER TABLE `workflow_executions` ADD `mode` enum('execute','simulate') DEFAULT 'execute' NOT NULL;--> statement-breakpoint
ALTER TABLE `workflow_executions` ADD `idempotency_key` varchar(255);--> statement-breakpoint
ALTER TABLE `workflow_executions` ADD `attempt` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `workflow_executions` ADD `cancel_requested_at` timestamp;--> statement-breakpoint
ALTER TABLE `workflow_executions` ADD CONSTRAINT `workflow_executions_idempotency_key_unique` UNIQUE(`idempotency_key`);--> statement-breakpoint
CREATE INDEX `background_job_claim_idx` ON `background_jobs` (`status`,`run_at`,`priority`);--> statement-breakpoint
CREATE INDEX `background_job_org_idx` ON `background_jobs` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `background_job_lock_idx` ON `background_jobs` (`locked_at`);--> statement-breakpoint
CREATE INDEX `workflow_execution_step_status_idx` ON `workflow_execution_steps` (`status`);--> statement-breakpoint
CREATE INDEX `wfe_org_idx` ON `workflow_executions` (`organization_id`);