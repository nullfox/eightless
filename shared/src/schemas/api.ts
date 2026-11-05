// Inputs and outputs of the tRPC API that are not stored documents.
import { z } from 'zod';
import { FRANKEN_COMMAND_NAMES } from '../constants.ts';
import { ServiceStatusSchema } from './services.ts';
import { AlarmJobSchema, SideSchema, TemperatureSchema, TimeSchema } from './schedules.ts';
import {
  GestureSchema,
  SideSettingsSchema,
  TapSchema,
  TemperatureFormatSchema,
} from './settings.ts';
import { TIME_ZONES } from '../timeZones.ts';

export const SideUpdateSchema = z.strictObject({
  side: SideSchema,
  isOn: z.boolean().optional(),
  targetTemperatureF: TemperatureSchema.optional(),
  secondsRemaining: z.number().int().positive().optional(),
});

export const HubSettingsUpdateSchema = z.strictObject({
  ledBrightness: z.number().int().min(0).max(100).optional(),
  gainLeft: z.number().int().min(0).optional(),
  gainRight: z.number().int().min(0).optional(),
});

export const RawCommandSchema = z.strictObject({
  command: z.enum(FRANKEN_COMMAND_NAMES),
  arg: z.string().max(4096),
});

const SideSettingsUpdateSchema = z.strictObject({
  name: SideSettingsSchema.shape.name.optional(),
  awayMode: z.boolean().optional(),
  scheduleOverrides: z
    .strictObject({
      temperatureSchedules: SideSettingsSchema.shape.scheduleOverrides.shape.temperatureSchedules
        .partial()
        .optional(),
      alarm: SideSettingsSchema.shape.scheduleOverrides.shape.alarm.partial().optional(),
    })
    .optional(),
  taps: z
    .strictObject(
      Object.fromEntries(GestureSchema.options.map((gesture) => [gesture, TapSchema.optional()])),
    )
    .optional(),
});

/** A partial settings document; nested objects merge, taps and leaves replace. `id` cannot change. */
export const SettingsUpdateSchema = z.strictObject({
  timeZone: z.enum(TIME_ZONES).optional(),
  temperatureFormat: TemperatureFormatSchema.optional(),
  rebootDaily: z.boolean().optional(),
  mySide: SideSchema.optional(),
  primePodDaily: z
    .strictObject({ enabled: z.boolean().optional(), time: TimeSchema.optional() })
    .optional(),
  left: SideSettingsUpdateSchema.optional(),
  right: SideSettingsUpdateSchema.optional(),
});

export const AlarmTriggerSchema = AlarmJobSchema;

/** Move tonight's alarm to `time`, or skip tonight's alarm scheduled at `time`. */
export const AlarmOverrideSchema = z.strictObject({
  side: SideSchema,
  mode: z.enum(['move', 'skip']),
  time: TimeSchema,
});

export const SleepWindowUpdateSchema = z
  .strictObject({
    id: z.number().int(),
    enteredBedAt: z.number().int(),
    leftBedAt: z.number().int(),
  })
  .refine((value) => value.leftBedAt > value.enteredBedAt, {
    error: 'leftBedAt must be after enteredBedAt',
  });

export const JobRequestSchema = z.strictObject({
  job: z.enum(['analyzeSleep', 'calibrate']),
  side: SideSchema,
});

export const ServicesUpdateSchema = z.strictObject({
  biometrics: z.strictObject({ enabled: z.boolean() }).optional(),
  sentryLogging: z.strictObject({ enabled: z.boolean() }).optional(),
});

export const ApiTokenUpdateSchema = z.strictObject({
  token: z.string().min(16).max(256).nullable(),
});

export const PresenceSideSchema = z.object({
  present: z.boolean(),
  lastUpdatedAt: z.number().int(),
});
export const PresenceSchema = z.object({ left: PresenceSideSchema, right: PresenceSideSchema });

export const HealthStatusSchema = z.enum(['ok', 'degraded', 'failed']);
export const HealthComponentSchema = z.object({
  name: z.string(),
  status: HealthStatusSchema,
  message: z.string(),
  /** Epoch seconds the component entered this status, when known. */
  since: z.number().int().nullable(),
});
export const HealthSchema = z.object({
  status: HealthStatusSchema,
  components: z.array(HealthComponentSchema),
});

/** One row of system_samples (see server/src/system/samples.ts). */
export const SystemSampleSchema = z.object({
  at: z.number().int(),
  reason: z.enum(['interval', 'before-reboot']),
  bootId: z.string(),
  uptimeSeconds: z.number().int(),
  memAvailableBytes: z.number().int(),
  serverRssBytes: z.number().int(),
  load1m: z.number(),
  diskFreeBytes: z.number().int(),
  frankenReconnects: z.number().int(),
  statusReadFailures: z.number().int(),
});
/** Epoch seconds, from <= to. */
export const SampleRangeSchema = z
  .strictObject({ from: z.number().int(), to: z.number().int() })
  .refine((range) => range.from <= range.to, 'from must not be after to');

export const JobHealthSchema = z.object({ status: ServiceStatusSchema, message: z.string() });

export type SideUpdate = z.infer<typeof SideUpdateSchema>;
export type SettingsUpdate = z.infer<typeof SettingsUpdateSchema>;
export type AlarmOverride = z.infer<typeof AlarmOverrideSchema>;
export type Presence = z.infer<typeof PresenceSchema>;
export type HealthStatus = z.infer<typeof HealthStatusSchema>;
export type HealthComponent = z.infer<typeof HealthComponentSchema>;
export type Health = z.infer<typeof HealthSchema>;
export type SystemSample = z.infer<typeof SystemSampleSchema>;
