-- A database as Drizzle 0.45 left it after migrations 0000-0006 (its __drizzle_migrations has no
-- name column). Made with the 0.45 migrator, dumped with sqlite3 .dump.
PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
				id SERIAL PRIMARY KEY,
				hash text NOT NULL,
				created_at numeric
			);
INSERT INTO __drizzle_migrations VALUES(NULL,'506e946648d5db552ad2bafd3f3c7a66390c2ccd98da8b5ffb800d2f406d0be0',1793856441172);
INSERT INTO __drizzle_migrations VALUES(NULL,'05fdcf5ec5a935bdf9e7eb20d369056a2a909887bb4616108cc0fa98bb0e5bb7',1793856486452);
INSERT INTO __drizzle_migrations VALUES(NULL,'5aaa52ebf5d7eb3563dad5d770eecf91eaf360f9e7624c53cd81f8b0a3256d2c',1793858747787);
INSERT INTO __drizzle_migrations VALUES(NULL,'6cd7df90c0dbd5f854854881712f19ff20c5ffe450bc19219855cf880507a2a9',1793860171278);
INSERT INTO __drizzle_migrations VALUES(NULL,'99e0bf32fad43cd2b4cf0b765f00446163146005632ef0dbddde29d74059c01e',1793891737143);
INSERT INTO __drizzle_migrations VALUES(NULL,'b1ba89197259fb2b3900ac702fe5905510837e9d3c7c14c328cb663098c31a0c',1793900520493);
INSERT INTO __drizzle_migrations VALUES(NULL,'7ddc8374f93ec74b5b729eb32b4420a53370df4b209a23b0ab72eeb2cfdce6ad',1793903420169);
CREATE TABLE IF NOT EXISTS "sleep_records" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "side" TEXT NOT NULL,
    "entered_bed_at" INTEGER NOT NULL,
    "left_bed_at" INTEGER NOT NULL,
    "sleep_period_seconds" INTEGER NOT NULL,
    "times_exited_bed" INTEGER NOT NULL,
    "present_intervals" TEXT NOT NULL,
    "not_present_intervals" TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS "vitals" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "side" TEXT NOT NULL,
    "timestamp" INTEGER NOT NULL,
    "heart_rate" REAL,
    "hrv" REAL,
    "breathing_rate" REAL
);
CREATE TABLE IF NOT EXISTS "movement" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "timestamp" INTEGER NOT NULL,
    "side" TEXT NOT NULL,
    "total_movement" INTEGER NOT NULL
);
CREATE TABLE `feature_flags` (
	`key` text PRIMARY KEY NOT NULL,
	`enabled` integer NOT NULL,
	CONSTRAINT "feature_flags_key" CHECK("feature_flags"."key" IN ('biometrics', 'sentryLogging'))
);
CREATE TABLE `kv_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
CREATE TABLE `schedule_days` (
	`side` text NOT NULL,
	`day` text NOT NULL,
	`power_enabled` integer NOT NULL,
	`power_on` text NOT NULL,
	`power_off` text NOT NULL,
	`power_on_temp_f` integer NOT NULL,
	`alarm_enabled` integer NOT NULL,
	`alarm_time` text NOT NULL,
	`alarm_temp_f` integer NOT NULL,
	`alarm_vibration_intensity` integer NOT NULL,
	`alarm_vibration_pattern` text NOT NULL,
	`alarm_duration_min` integer NOT NULL,
	PRIMARY KEY(`side`, `day`),
	CONSTRAINT "schedule_days_side" CHECK("schedule_days"."side" IN ('left', 'right')),
	CONSTRAINT "schedule_days_day" CHECK("schedule_days"."day" IN ('sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday')),
	CONSTRAINT "schedule_days_alarm_pattern" CHECK("schedule_days"."alarm_vibration_pattern" IN ('double', 'rise'))
);
CREATE TABLE `schedule_temperature_steps` (
	`side` text NOT NULL,
	`day` text NOT NULL,
	`time` text NOT NULL,
	`temperature_f` integer NOT NULL,
	PRIMARY KEY(`side`, `day`, `time`),
	FOREIGN KEY (`side`,`day`) REFERENCES `schedule_days`(`side`,`day`) ON UPDATE no action ON DELETE cascade
);
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`time_zone` text NOT NULL,
	`temperature_format` text NOT NULL,
	`reboot_daily` integer NOT NULL,
	`prime_daily_enabled` integer NOT NULL,
	`prime_daily_time` text NOT NULL, `api_token_hash` text, `my_side` text DEFAULT 'left' NOT NULL,
	CONSTRAINT "settings_single_row" CHECK("settings"."id" = 1),
	CONSTRAINT "settings_temperature_format" CHECK("settings"."temperature_format" IN ('celsius', 'fahrenheit'))
);
CREATE TABLE `side_settings` (
	`side` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`away_mode` integer NOT NULL,
	`schedule_overrides` text NOT NULL,
	`taps` text NOT NULL,
	CONSTRAINT "side_settings_side" CHECK("side_settings"."side" IN ('left', 'right'))
);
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
CREATE TABLE `presence_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`side` text NOT NULL,
	`timestamp` integer NOT NULL,
	`present` integer NOT NULL,
	CONSTRAINT "presence_events_side" CHECK("presence_events"."side" IN ('left', 'right'))
);
CREATE TABLE `service_health` (
	`name` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`message` text NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE TABLE `autopilot_config` (
	`side` text PRIMARY KEY NOT NULL,
	`enabled` integer NOT NULL,
	`profile` text NOT NULL,
	`params` text NOT NULL,
	CONSTRAINT "autopilot_config_side" CHECK("autopilot_config"."side" IN ('left', 'right')),
	CONSTRAINT "autopilot_config_profile" CHECK("autopilot_config"."profile" IN ('conservative', 'standard'))
);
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
CREATE INDEX "sleep_records_side_entered_bed_at_idx" ON "sleep_records"("side", "entered_bed_at");
CREATE UNIQUE INDEX "sleep_records_side_entered_bed_at_key" ON "sleep_records"("side", "entered_bed_at");
CREATE INDEX "vitals_side_timestamp_idx" ON "vitals"("side", "timestamp");
CREATE UNIQUE INDEX "vitals_side_timestamp_key" ON "vitals"("side", "timestamp");
CREATE INDEX "movement_side_timestamp_idx" ON "movement"("side", "timestamp");
CREATE UNIQUE INDEX "movement_side_timestamp_key" ON "movement"("side", "timestamp");
CREATE INDEX `job_runs_fire_at_idx` ON `job_runs` (`fire_at`);
CREATE INDEX `presence_events_side_timestamp_idx` ON `presence_events` (`side`,`timestamp`);
CREATE INDEX `autopilot_decisions_side_decided_at_idx` ON `autopilot_decisions` (`side`,`decided_at`);
CREATE INDEX `system_samples_at_idx` ON `system_samples` (`at`);
CREATE INDEX `system_samples_boot_id_idx` ON `system_samples` (`boot_id`,`at`);
COMMIT;
