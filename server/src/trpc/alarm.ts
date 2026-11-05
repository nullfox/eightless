import { AlarmOverrideSchema, AlarmTriggerSchema, SideSchema } from '@free-sleep/shared';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { getSettings } from '../db/repositories/settings.ts';
import { addDays, localDateOf, localInstant } from '../scheduling/localTime.ts';
import type { ApiDeps } from './deps.ts';
import { updateSettings } from './settings.ts';
import { protectedProcedure, router } from './trpc.ts';

/**
 * The override's expiry as the old UI computed it: the given time on tonight's morning (tomorrow
 * after local noon, else today) plus 2 minutes, as an ISO instant in the Pod's zone.
 */
export function overrideExpiry(now: number, zone: string, time: string): string {
  const noon = localInstant(localDateOf(now, zone), '12:00', zone);
  const date = now >= noon ? addDays(localDateOf(now, zone), 1) : localDateOf(now, zone);
  const expiry = DateTime.fromSeconds(localInstant(date, time, zone) + 120, { zone });
  return expiry.toISO({ suppressMilliseconds: true }) ?? expiry.toUTC().toString();
}

export function createAlarmRouter(deps: ApiDeps) {
  return router({
    trigger: protectedProcedure.input(AlarmTriggerSchema).mutation(({ input }) =>
      deps.alarms.trigger({
        side: input.side,
        vibrationIntensity: input.vibrationIntensity,
        vibrationPattern: input.vibrationPattern,
        durationSeconds: input.duration,
        force: input.force ?? false,
      }),
    ),

    setOverride: protectedProcedure.input(AlarmOverrideSchema).mutation(({ input }) => {
      const expiresAt = overrideExpiry(deps.now(), getSettings(deps.db).timeZone, input.time);
      const alarm =
        input.mode === 'move'
          ? { disabled: false, timeOverride: input.time, expiresAt }
          : { disabled: true, timeOverride: '', expiresAt };
      return updateSettings(deps, { [input.side]: { scheduleOverrides: { alarm } } });
    }),

    clearOverride: protectedProcedure
      .input(z.strictObject({ side: SideSchema }))
      .mutation(({ input }) =>
        updateSettings(deps, {
          [input.side]: {
            scheduleOverrides: { alarm: { disabled: false, timeOverride: '', expiresAt: '' } },
          },
        }),
      ),
  });
}
