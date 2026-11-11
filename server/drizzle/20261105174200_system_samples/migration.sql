CREATE TABLE `system_samples` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`reason` text NOT NULL,
	`boot_id` text NOT NULL,
	`uptime_seconds` integer NOT NULL,
	`mem_available_bytes` integer NOT NULL,
	`server_rss_bytes` integer NOT NULL,
	`load_1m` real NOT NULL,
	`disk_free_bytes` integer NOT NULL,
	`franken_reconnects` integer NOT NULL,
	`status_read_failures` integer NOT NULL,
	CONSTRAINT "system_samples_reason" CHECK("system_samples"."reason" IN ('interval', 'before-reboot'))
);
--> statement-breakpoint
CREATE INDEX `system_samples_at_idx` ON `system_samples` (`at`);--> statement-breakpoint
CREATE INDEX `system_samples_boot_id_idx` ON `system_samples` (`boot_id`,`at`);