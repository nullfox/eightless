import { z } from 'zod';
import { DAYS_OF_WEEK, SIDES, TEMPERATURE_F, TIME_PATTERN } from '../constants.ts';

export const SideSchema = z.enum(SIDES);
export const DayOfWeekSchema = z.enum(DAYS_OF_WEEK);
export const TimeSchema = z.string().regex(TIME_PATTERN, 'Invalid time format, must be HH:mm');
export const TemperatureSchema = z.number().int().min(TEMPERATURE_F.min).max(TEMPERATURE_F.max);

export const AlarmSchema = z.strictObject({
  vibrationIntensity: z.number().int().min(1).max(100),
  vibrationPattern: z.enum(['double', 'rise']),
  /** Seconds (the old executor vibrated for max(10, duration) seconds; the UI offers 10-180). */
  duration: z.number().int().positive().max(180),
});

export const AlarmJobSchema = z.strictObject({
  ...AlarmSchema.shape,
  side: SideSchema,
  force: z.boolean().optional(),
});

export const AlarmScheduleSchema = z.strictObject({
  ...AlarmSchema.shape,
  time: TimeSchema,
  enabled: z.boolean(),
  alarmTemperature: TemperatureSchema,
});

export const DailyScheduleSchema = z.strictObject({
  /** Temperature steps keyed by `HH:mm`. A step earlier than `power.on` belongs to the next day. */
  temperatures: z.record(TimeSchema, TemperatureSchema),
  alarm: AlarmScheduleSchema,
  // Not strict in the old schema: unknown keys are stripped, not rejected.
  power: z.object({
    on: TimeSchema,
    off: TimeSchema,
    onTemperature: TemperatureSchema,
    enabled: z.boolean(),
  }),
});

export const SideScheduleSchema = z.strictObject({
  sunday: DailyScheduleSchema,
  monday: DailyScheduleSchema,
  tuesday: DailyScheduleSchema,
  wednesday: DailyScheduleSchema,
  thursday: DailyScheduleSchema,
  friday: DailyScheduleSchema,
  saturday: DailyScheduleSchema,
});

export const SchedulesSchema = z.strictObject({
  left: SideScheduleSchema,
  right: SideScheduleSchema,
});

export type Side = z.infer<typeof SideSchema>;
export type DayOfWeek = z.infer<typeof DayOfWeekSchema>;
export type Time = z.infer<typeof TimeSchema>;
export type Alarm = z.infer<typeof AlarmSchema>;
export type AlarmJob = z.infer<typeof AlarmJobSchema>;
export type AlarmSchedule = z.infer<typeof AlarmScheduleSchema>;
export type DailySchedule = z.infer<typeof DailyScheduleSchema>;
export type SideSchedule = z.infer<typeof SideScheduleSchema>;
export type Schedules = z.infer<typeof SchedulesSchema>;
