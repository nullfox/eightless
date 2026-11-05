// Metrics rows as stored in free-sleep.db (written by Python). All timestamps are epoch seconds;
// the app formats them in the Pod's time zone.
import { z } from 'zod';
import { SideSchema } from './schedules.ts';

const EpochSecondsSchema = z.number().int();

/** The JSON Python writes into sleep_records.present_intervals / not_present_intervals. */
export const IntervalsSchema = z.array(z.tuple([EpochSecondsSchema, EpochSecondsSchema]));

export const SleepRecordSchema = z.object({
  id: z.number().int(),
  side: SideSchema,
  enteredBedAt: EpochSecondsSchema,
  leftBedAt: EpochSecondsSchema,
  sleepPeriodSeconds: z.number().int(),
  timesExitedBed: z.number().int(),
  presentIntervals: IntervalsSchema,
  notPresentIntervals: IntervalsSchema,
});

/** A stored row is reported, not dropped and not repaired, when it fails validation. */
export const SleepRecordResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('valid'), record: SleepRecordSchema }),
  z.object({ status: z.literal('invalid'), id: z.number().int(), reason: z.string() }),
]);

export const VitalsRecordSchema = z.object({
  id: z.number().int(),
  side: SideSchema,
  /** Start of the 5-minute bucket. */
  timestamp: EpochSecondsSchema,
  /** Python writes 0 for HRV and breathing rate it could not compute. */
  heartRate: z.number().nullable(),
  hrv: z.number().nullable(),
  breathingRate: z.number().nullable(),
});

/** Each value is null when no sample in the range qualifies. */
export const VitalsSummarySchema = z.object({
  avgHeartRate: z.number().int().nullable(),
  minHeartRate: z.number().int().nullable(),
  maxHeartRate: z.number().int().nullable(),
  avgHRV: z.number().int().nullable(),
  avgBreathingRate: z.number().int().nullable(),
});

export const MovementRecordSchema = z.object({
  id: z.number().int(),
  side: SideSchema,
  timestamp: EpochSecondsSchema,
  totalMovement: z.number().int(),
});

/** Filter for every metrics query; `from`/`to` are epoch seconds, inclusive. */
export const MetricsRangeSchema = z.object({
  side: SideSchema.optional(),
  from: EpochSecondsSchema.optional(),
  to: EpochSecondsSchema.optional(),
});

export type SleepRecord = z.infer<typeof SleepRecordSchema>;
export type SleepRecordResult = z.infer<typeof SleepRecordResultSchema>;
export type VitalsRecord = z.infer<typeof VitalsRecordSchema>;
export type VitalsSummary = z.infer<typeof VitalsSummarySchema>;
export type MovementRecord = z.infer<typeof MovementRecordSchema>;
export type MetricsRange = z.infer<typeof MetricsRangeSchema>;
