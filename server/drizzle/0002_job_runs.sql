CREATE TABLE `job_runs` (
	`job_key` text NOT NULL,
	`fire_at` integer NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	`detail` text,
	PRIMARY KEY(`job_key`, `fire_at`),
	CONSTRAINT "job_runs_status" CHECK("job_runs"."status" IN ('running', 'succeeded', 'skipped', 'failed', 'missed', 'superseded'))
);
--> statement-breakpoint
CREATE INDEX `job_runs_fire_at_idx` ON `job_runs` (`fire_at`);