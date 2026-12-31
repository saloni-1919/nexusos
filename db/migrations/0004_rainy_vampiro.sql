CREATE TABLE `notification_events` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`notification_id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`organization_id` varchar(36) NOT NULL,
	`payload` json NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notification_events_id` PRIMARY KEY(`id`),
	CONSTRAINT `notification_events_notification_id_unique` UNIQUE(`notification_id`)
);
--> statement-breakpoint
CREATE INDEX `notification_event_user_idx` ON `notification_events` (`user_id`,`id`);--> statement-breakpoint
CREATE INDEX `notification_event_org_idx` ON `notification_events` (`organization_id`,`id`);--> statement-breakpoint
CREATE INDEX `notification_event_created_idx` ON `notification_events` (`created_at`);