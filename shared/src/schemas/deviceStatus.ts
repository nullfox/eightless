import { z } from 'zod';
import { TEMPERATURE_F } from '../constants.ts';

export const SideStatusSchema = z.strictObject({
  currentTemperatureLevel: z.number(),
  currentTemperatureF: z.number(),
  targetTemperatureF: z
    .number()
    .min(TEMPERATURE_F.min, {
      error: `Temperature must be at least ${String(TEMPERATURE_F.min)}°F`,
    })
    .max(TEMPERATURE_F.max, { error: `Temperature cannot exceed ${String(TEMPERATURE_F.max)}°F` }),
  secondsRemaining: z.number(),
  isOn: z.boolean(),
  isAlarmVibrating: z.boolean(),
  taps: z
    .object({
      doubleTap: z.number(),
      tripleTap: z.number(),
      quadTap: z.number(),
    })
    .optional(),
});

export const DeviceStatusSchema = z.strictObject({
  left: SideStatusSchema,
  right: SideStatusSchema,
  waterLevel: z.string(),
  isPriming: z.boolean(),
  settings: z.object({
    v: z.number(),
    gainLeft: z.number(),
    gainRight: z.number(),
    ledBrightness: z.number(),
  }),
  coverVersion: z.string(),
  hubVersion: z.string(),
  freeSleep: z.object({
    version: z.string(),
    branch: z.string(),
  }),
  wifiStrength: z.number(),
});

export type SideStatus = z.infer<typeof SideStatusSchema>;
export type DeviceStatus = z.infer<typeof DeviceStatusSchema>;
