import { z } from 'zod';
import { TIME_ZONES } from '../timeZones.ts';
import { SideSchema, TimeSchema } from './schedules.ts';

export const TEMPERATURE_FORMATS = ['celsius', 'fahrenheit'] as const;
export const TemperatureFormatSchema = z.enum(TEMPERATURE_FORMATS);

const TemperatureTapSchema = z.object({
  type: z.literal('temperature'),
  change: z.enum(['increment', 'decrement']),
  amount: z.number().min(0).max(10),
});

const AlarmTapSchema = z.object({
  type: z.literal('alarm'),
  behavior: z.enum(['snooze', 'dismiss']),
  /** Seconds. */
  snoozeDuration: z.number().min(60).max(600),
  inactiveAlarmBehavior: z.enum(['power', 'none']),
});

export const TapSchema = z.discriminatedUnion('type', [TemperatureTapSchema, AlarmTapSchema]);
export const GestureSchema = z.enum(['doubleTap', 'tripleTap', 'quadTap']);

export const SideSettingsSchema = z.strictObject({
  name: z.string().min(1).max(20),
  awayMode: z.boolean(),
  scheduleOverrides: z.object({
    temperatureSchedules: z.object({
      disabled: z.boolean(),
      /** ISO-8601 instant, or `''` when no override is set. */
      expiresAt: z.string(),
    }),
    alarm: z.object({
      disabled: z.boolean(),
      timeOverride: z.string(),
      /** ISO-8601 instant, or `''` when no override is set. */
      expiresAt: z.string(),
    }),
  }),
  taps: z.object({
    doubleTap: TapSchema,
    tripleTap: TapSchema,
    quadTap: TapSchema,
  }),
});

export const SettingsSchema = z.strictObject({
  /** UUID, used as the Sentry user id. */
  id: z.string(),
  timeZone: z.enum(TIME_ZONES),
  left: SideSettingsSchema,
  right: SideSettingsSchema,
  primePodDaily: z.object({
    enabled: z.boolean(),
    time: TimeSchema,
  }),
  temperatureFormat: TemperatureFormatSchema,
  rebootDaily: z.boolean(),
  /** The side the app opens to. New in eightless; defaults so old settings documents still parse. */
  mySide: SideSchema.default('left'),
  /** Skip the daily calibration and keep the current capacitance baselines. New in eightless. */
  holdCapBaseline: z.boolean().default(false),
});

export type TemperatureFormat = z.infer<typeof TemperatureFormatSchema>;
export type Tap = z.infer<typeof TapSchema>;
export type Gesture = z.infer<typeof GestureSchema>;
export type SideSettings = z.infer<typeof SideSettingsSchema>;
export type Settings = z.infer<typeof SettingsSchema>;
