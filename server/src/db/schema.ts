// Drizzle schema for free-sleep.db. Node owns the schema; Python only inserts rows.
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

// ---------------------------------------------------------------------------------------------
// Tables created by the old Prisma migrations. Python writes them. Do not alter them in this
// release (an older release must still open the database after a rollback): column types, nullability and index names match Prisma exactly.

export const sleepRecords = sqliteTable(
  'sleep_records',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    side: text('side').notNull(),
    /** Epoch seconds. */
    enteredBedAt: integer('entered_bed_at').notNull(),
    /** Epoch seconds. */
    leftBedAt: integer('left_bed_at').notNull(),
    sleepPeriodSeconds: integer('sleep_period_seconds').notNull(),
    timesExitedBed: integer('times_exited_bed').notNull(),
    /** JSON written by Python: `[[startEpochSeconds, endEpochSeconds], ...]`. */
    presentIntervals: text('present_intervals').notNull(),
    /** JSON written by Python: `[[startEpochSeconds, endEpochSeconds], ...]`. */
    notPresentIntervals: text('not_present_intervals').notNull(),
  },
  (table) => [
    index('sleep_records_side_entered_bed_at_idx').on(table.side, table.enteredBedAt),
    uniqueIndex('sleep_records_side_entered_bed_at_key').on(table.side, table.enteredBedAt),
  ],
);

export const vitals = sqliteTable(
  'vitals',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    side: text('side').notNull(),
    /** Start of the 5-minute bucket, epoch seconds. */
    timestamp: integer('timestamp').notNull(),
    heartRate: real('heart_rate'),
    hrv: real('hrv'),
    breathingRate: real('breathing_rate'),
  },
  (table) => [
    index('vitals_side_timestamp_idx').on(table.side, table.timestamp),
    uniqueIndex('vitals_side_timestamp_key').on(table.side, table.timestamp),
  ],
);

export const movement = sqliteTable(
  'movement',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Epoch seconds. */
    timestamp: integer('timestamp').notNull(),
    side: text('side').notNull(),
    totalMovement: integer('total_movement').notNull(),
  },
  (table) => [
    index('movement_side_timestamp_idx').on(table.side, table.timestamp),
    uniqueIndex('movement_side_timestamp_key').on(table.side, table.timestamp),
  ],
);

// ---------------------------------------------------------------------------------------------
// Tables added by the rebuild. Booleans are 0/1 integers.

/** Small named values: `legacy_import_at`, `scheduler_cursor`, ... */
export const kvMeta = sqliteTable('kv_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/** One row (id = 1). Per-side settings are in side_settings. */
export const settings = sqliteTable(
  'settings',
  {
    id: integer('id').primaryKey(),
    /** The old settings.id UUID (the Sentry user id); preserved on import. */
    userId: text('user_id').notNull(),
    timeZone: text('time_zone').notNull(),
    temperatureFormat: text('temperature_format', { enum: ['celsius', 'fahrenheit'] }).notNull(),
    rebootDaily: integer('reboot_daily', { mode: 'boolean' }).notNull(),
    /** The side the app opens to. */
    mySide: text('my_side', { enum: ['left', 'right'] })
      .notNull()
      .default('left'),
    /** Skip the daily calibration and keep the current capacitance baselines. */
    holdCapBaseline: integer('hold_cap_baseline', { mode: 'boolean' }).notNull().default(false),
    primeDailyEnabled: integer('prime_daily_enabled', { mode: 'boolean' }).notNull(),
    /** HH:mm. */
    primeDailyTime: text('prime_daily_time').notNull(),
    /** SHA-256 hex of the API token; null means writes need no token (D8). */
    apiTokenHash: text('api_token_hash'),
  },
  (table) => [
    check('settings_single_row', sql`${table.id} = 1`),
    check(
      'settings_temperature_format',
      sql`${table.temperatureFormat} IN ('celsius', 'fahrenheit')`,
    ),
  ],
);

export const sideSettings = sqliteTable(
  'side_settings',
  {
    side: text('side', { enum: ['left', 'right'] }).primaryKey(),
    name: text('name').notNull(),
    awayMode: integer('away_mode', { mode: 'boolean' }).notNull(),
    /** JSON, validated with Zod on read. */
    scheduleOverrides: text('schedule_overrides').notNull(),
    /** JSON, validated with Zod on read. */
    taps: text('taps').notNull(),
  },
  (table) => [check('side_settings_side', sql`${table.side} IN ('left', 'right')`)],
);

export const scheduleDays = sqliteTable(
  'schedule_days',
  {
    side: text('side', { enum: ['left', 'right'] }).notNull(),
    day: text('day', {
      enum: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
    }).notNull(),
    powerEnabled: integer('power_enabled', { mode: 'boolean' }).notNull(),
    /** HH:mm. */
    powerOn: text('power_on').notNull(),
    /** HH:mm. Earlier than power_on means the next day. */
    powerOff: text('power_off').notNull(),
    powerOnTempF: integer('power_on_temp_f').notNull(),
    alarmEnabled: integer('alarm_enabled', { mode: 'boolean' }).notNull(),
    /** HH:mm. */
    alarmTime: text('alarm_time').notNull(),
    alarmTempF: integer('alarm_temp_f').notNull(),
    alarmVibrationIntensity: integer('alarm_vibration_intensity').notNull(),
    alarmVibrationPattern: text('alarm_vibration_pattern', { enum: ['double', 'rise'] }).notNull(),
    alarmDurationMin: integer('alarm_duration_min').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.side, table.day] }),
    check('schedule_days_side', sql`${table.side} IN ('left', 'right')`),
    check(
      'schedule_days_day',
      sql`${table.day} IN ('sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday')`,
    ),
    check('schedule_days_alarm_pattern', sql`${table.alarmVibrationPattern} IN ('double', 'rise')`),
  ],
);

export const scheduleTemperatureSteps = sqliteTable(
  'schedule_temperature_steps',
  {
    side: text('side', { enum: ['left', 'right'] }).notNull(),
    day: text('day', {
      enum: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
    }).notNull(),
    /** HH:mm. Earlier than the day's power_on means the next day. */
    time: text('time').notNull(),
    temperatureF: integer('temperature_f').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.side, table.day, table.time] }),
    foreignKey({
      columns: [table.side, table.day],
      foreignColumns: [scheduleDays.side, scheduleDays.day],
    }).onDelete('cascade'),
  ],
);

export const featureFlags = sqliteTable(
  'feature_flags',
  {
    key: text('key', { enum: ['biometrics', 'sentryLogging'] }).primaryKey(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull(),
  },
  (table) => [check('feature_flags_key', sql`${table.key} IN ('biometrics', 'sentryLogging')`)],
);

export const JOB_RUN_STATUSES = [
  'running',
  'succeeded',
  'skipped',
  'failed',
  'missed',
  'superseded',
] as const;

/** The scheduler's ledger: one row per planned event that was run, skipped or missed. */
export const jobRuns = sqliteTable(
  'job_runs',
  {
    jobKey: text('job_key').notNull(),
    /** Epoch seconds the event was planned for. */
    fireAt: integer('fire_at').notNull(),
    kind: text('kind').notNull(),
    status: text('status', { enum: JOB_RUN_STATUSES }).notNull(),
    startedAt: integer('started_at'),
    finishedAt: integer('finished_at'),
    /** Error message, skip reason, or the event that superseded this one. */
    detail: text('detail'),
  },
  (table) => [
    primaryKey({ columns: [table.jobKey, table.fireAt] }),
    index('job_runs_fire_at_idx').on(table.fireAt),
    check(
      'job_runs_status',
      sql`${table.status} IN ('running', 'succeeded', 'skipped', 'failed', 'missed', 'superseded')`,
    ),
  ],
);

/** Health reported by the Python side and the shell scripts (POST /api/services) and by Python jobs. */
export const serviceHealth = sqliteTable('service_health', {
  /** e.g. stream, installation, analyzeSleepLeft, calibrateRight. */
  name: text('name').primaryKey(),
  status: text('status').notNull(),
  message: text('message').notNull(),
  /** Epoch seconds the status was received. */
  updatedAt: integer('updated_at').notNull(),
});

/** Presence transitions from the streamer; a row only when a side's value changes. */
export const presenceEvents = sqliteTable(
  'presence_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    side: text('side', { enum: ['left', 'right'] }).notNull(),
    /** Epoch seconds. */
    timestamp: integer('timestamp').notNull(),
    present: integer('present', { mode: 'boolean' }).notNull(),
  },
  (table) => [
    index('presence_events_side_timestamp_idx').on(table.side, table.timestamp),
    check('presence_events_side', sql`${table.side} IN ('left', 'right')`),
  ],
);

/** Per side. params: { maxDeltaF, rules, pausedUntil } as JSON, validated on read. */
export const autopilotConfig = sqliteTable(
  'autopilot_config',
  {
    side: text('side', { enum: ['left', 'right'] }).primaryKey(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull(),
    profile: text('profile', { enum: ['conservative', 'standard'] }).notNull(),
    params: text('params').notNull(),
  },
  (table) => [
    check('autopilot_config_side', sql`${table.side} IN ('left', 'right')`),
    check('autopilot_config_profile', sql`${table.profile} IN ('conservative', 'standard')`),
  ],
);

/** One row per Autopilot evaluation, including no-change and suspended ones. */
export const autopilotDecisions = sqliteTable(
  'autopilot_decisions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    side: text('side', { enum: ['left', 'right'] }).notNull(),
    decidedAt: integer('decided_at').notNull(),
    baselineF: integer('baseline_f'),
    deviceTargetF: integer('device_target_f').notNull(),
    /** Logged to measure the bed's thermal lag; not a rule input. */
    deviceCurrentF: integer('device_current_f'),
    phaseOffsetF: integer('phase_offset_f').notNull(),
    reactiveOffsetF: integer('reactive_offset_f').notNull(),
    preWakeOffsetF: integer('pre_wake_offset_f').notNull(),
    offsetF: integer('offset_f').notNull(),
    newTargetF: integer('new_target_f'),
    kind: text('kind', { enum: ['set-target', 'no-change', 'suspended'] }).notNull(),
    reason: text('reason').notNull(),
    applied: integer('applied', { mode: 'boolean' }).notNull(),
    /** A dry run: decided as if active, but nothing was sent to the Pod. */
    dryRun: integer('dry_run', { mode: 'boolean' }).notNull().default(false),
    error: text('error'),
    /** Inputs snapshot for replay and tuning. */
    inputs: text('inputs').notNull(),
    /** Controller state after this decision; the next evaluation starts from it. */
    state: text('state').notNull(),
  },
  (table) => [index('autopilot_decisions_side_decided_at_idx').on(table.side, table.decidedAt)],
);

/**
 * Pod health every 10 minutes, plus one just before each scheduled reboot, to judge whether the
 * daily reboot is needed (owner's decision, 2026-11-05). Counters count since the server started.
 */
export const systemSamples = sqliteTable(
  'system_samples',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Epoch seconds. */
    at: integer('at').notNull(),
    reason: text('reason', { enum: ['interval', 'before-reboot'] }).notNull(),
    /** Changes on every boot, whatever caused it. */
    bootId: text('boot_id').notNull(),
    uptimeSeconds: integer('uptime_seconds').notNull(),
    memAvailableBytes: integer('mem_available_bytes').notNull(),
    serverRssBytes: integer('server_rss_bytes').notNull(),
    load1m: real('load_1m').notNull(),
    diskFreeBytes: integer('disk_free_bytes').notNull(),
    frankenReconnects: integer('franken_reconnects').notNull(),
    statusReadFailures: integer('status_read_failures').notNull(),
    /** Bytes written to the data folder's disk since boot; null when it is not a block device. */
    flashWrittenBytes: integer('flash_written_bytes'),
    /** The eMMC's estimate of its life used: 1 is 0-10%, 10 is 90-100%, 11 past it; null if unknown. */
    flashLifeUsed: integer('flash_life_used'),
    /** The eMMC's spare blocks: 1 normal, 2 warning (80% used), 3 urgent; null if unknown. */
    flashPreEol: integer('flash_pre_eol'),
  },
  (table) => [
    index('system_samples_at_idx').on(table.at),
    index('system_samples_boot_id_idx').on(table.bootId, table.at),
    check('system_samples_reason', sql`${table.reason} IN ('interval', 'before-reboot')`),
  ],
);

/**
 * One row when a health component changes status (and one per component when the server starts).
 * Rebuilds the last 24 hours of the status page; the span between two rows keeps the earlier status.
 */
export const healthChecks = sqliteTable(
  'health_checks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Epoch seconds. */
    at: integer('at').notNull(),
    component: text('component').notNull(),
    status: text('status', { enum: ['ok', 'degraded', 'failed'] }).notNull(),
    message: text('message').notNull(),
  },
  (table) => [
    index('health_checks_component_at_idx').on(table.component, table.at),
    check('health_checks_status', sql`${table.status} IN ('ok', 'degraded', 'failed')`),
  ],
);
