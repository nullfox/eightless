CREATE TABLE `autopilot_config` (
	`side` text PRIMARY KEY NOT NULL,
	`enabled` integer NOT NULL,
	`profile` text NOT NULL,
	`params` text NOT NULL,
	CONSTRAINT "autopilot_config_side" CHECK("autopilot_config"."side" IN ('left', 'right')),
	CONSTRAINT "autopilot_config_profile" CHECK("autopilot_config"."profile" IN ('conservative', 'standard'))
);
--> statement-breakpoint
CREATE TABLE `autopilot_decisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`side` text NOT NULL,
	`decided_at` integer NOT NULL,
	`baseline_f` integer,
	`device_target_f` integer NOT NULL,
	`device_current_f` integer,
	`phase_offset_f` integer NOT NULL,
	`reactive_offset_f` integer NOT NULL,
	`pre_wake_offset_f` integer NOT NULL,
	`offset_f` integer NOT NULL,
	`new_target_f` integer,
	`kind` text NOT NULL,
	`reason` text NOT NULL,
	`applied` integer NOT NULL,
	`error` text,
	`inputs` text NOT NULL,
	`state` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `autopilot_decisions_side_decided_at_idx` ON `autopilot_decisions` (`side`,`decided_at`);