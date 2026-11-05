CREATE TABLE `presence_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`side` text NOT NULL,
	`timestamp` integer NOT NULL,
	`present` integer NOT NULL,
	CONSTRAINT "presence_events_side" CHECK("presence_events"."side" IN ('left', 'right'))
);
--> statement-breakpoint
CREATE INDEX `presence_events_side_timestamp_idx` ON `presence_events` (`side`,`timestamp`);--> statement-breakpoint
CREATE TABLE `service_health` (
	`name` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`message` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `settings` ADD `api_token_hash` text;