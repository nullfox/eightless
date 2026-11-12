CREATE TABLE `health_checks` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`at` integer NOT NULL,
	`component` text NOT NULL,
	`status` text NOT NULL,
	`message` text NOT NULL,
	CONSTRAINT "health_checks_status" CHECK("status" IN ('ok', 'degraded', 'failed'))
);
--> statement-breakpoint
ALTER TABLE `autopilot_decisions` ADD `dry_run` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `health_checks_component_at_idx` ON `health_checks` (`component`,`at`);