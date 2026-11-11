CREATE TABLE `feature_flags` (
	`key` text PRIMARY KEY NOT NULL,
	`enabled` integer NOT NULL,
	CONSTRAINT "feature_flags_key" CHECK("feature_flags"."key" IN ('biometrics', 'sentryLogging'))
);
--> statement-breakpoint
CREATE TABLE `kv_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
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
--> statement-breakpoint
CREATE TABLE `schedule_temperature_steps` (
	`side` text NOT NULL,
	`day` text NOT NULL,
	`time` text NOT NULL,
	`temperature_f` integer NOT NULL,
	PRIMARY KEY(`side`, `day`, `time`),
	FOREIGN KEY (`side`,`day`) REFERENCES `schedule_days`(`side`,`day`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`time_zone` text NOT NULL,
	`temperature_format` text NOT NULL,
	`reboot_daily` integer NOT NULL,
	`prime_daily_enabled` integer NOT NULL,
	`prime_daily_time` text NOT NULL,
	CONSTRAINT "settings_single_row" CHECK("settings"."id" = 1),
	CONSTRAINT "settings_temperature_format" CHECK("settings"."temperature_format" IN ('celsius', 'fahrenheit'))
);
--> statement-breakpoint
CREATE TABLE `side_settings` (
	`side` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`away_mode` integer NOT NULL,
	`schedule_overrides` text NOT NULL,
	`taps` text NOT NULL,
	CONSTRAINT "side_settings_side" CHECK("side_settings"."side" IN ('left', 'right'))
);
