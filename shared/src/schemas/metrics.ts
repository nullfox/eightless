import { z } from 'zod';
import { SideSchema } from './schedules.ts';

// Ported unchanged from the old server. `z.iso.datetime()` rejects UTC offsets, but the old
// loader formats these fields with an offset; P2-7 owns the metrics row shapes.
const IntervalSchema = z.tuple([z.iso.datetime(), z.iso.datetime()]);

export const SleepRecordSchema = z.object({
  id: z.number().int(),
  side: z.string(),
  entered_bed_at: z.iso.datetime(),
  left_bed_at: z.iso.datetime(),
  sleep_period_seconds: z.number().int(),
  times_exited_bed: z.number().int(),
  present_intervals: z.array(IntervalSchema),
  not_present_intervals: z.array(IntervalSchema),
});

export const VitalsRecordSchema = z.object({
  side: SideSchema,
  /** Epoch seconds. */
  timestamp: z.number().int(),
  heart_rate: z.number().int().min(30).max(90),
  hrv: z.number().int().min(0).max(200),
  breathing_rate: z.number().int().min(5).max(30),
});

export const MovementRecordSchema = z.object({
  id: z.number(),
  side: SideSchema,
  /** Epoch seconds. */
  timestamp: z.number().int(),
  total_movement: z.number().int(),
});

export type SleepRecord = z.infer<typeof SleepRecordSchema>;
export type VitalsRecord = z.infer<typeof VitalsRecordSchema>;
export type MovementRecord = z.infer<typeof MovementRecordSchema>;

export type VitalsSummary = {
  avgHeartRate: number;
  minHeartRate: number;
  maxHeartRate: number;
  avgHRV: number;
  avgBreathingRate: number;
};
