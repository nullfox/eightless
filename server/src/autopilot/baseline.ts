// What the schedule alone says (P8-3) and when the night ends, from the planner.
import type { Schedules, Settings, Side } from '@free-sleep/shared';
import type { PlannedEvent } from '../scheduling/events.ts';
import { planEvents } from '../scheduling/planner.ts';

const HOUR = 3600;

type ScheduleContext = { settings: Settings; schedules: Schedules };

const sideEvents = (
  context: ScheduleContext,
  side: Side,
  from: number,
  to: number,
): PlannedEvent[] =>
  planEvents({ ...context, biometricsEnabled: false, from, to }).filter(
    (event) => 'side' in event && event.side === side,
  );

/**
 * The target the schedule alone would have set at `at`: the latest power-on temperature or step
 * since the last power-off. Undefined outside a scheduled on-window with no step.
 */
export function scheduledTargetAt(
  context: ScheduleContext,
  side: Side,
  at: number,
): number | undefined {
  let target: number | undefined;
  for (const event of sideEvents(context, side, at - 36 * HOUR, at)) {
    if (event.kind === 'power-on' || event.kind === 'set-temperature') target = event.temperatureF;
    else if (event.kind === 'power-off') target = undefined;
  }
  return target;
}

export type NightEnd = {
  /** Next enabled alarm, else the next power-off. */
  plannedWake: number | undefined;
  alarm: { at: number; temperatureF: number } | undefined;
  /** The next schedule event of any kind for this side (manual-override suspension ends no earlier). */
  nextEventAt: number | undefined;
};

export function nightEnd(context: ScheduleContext, side: Side, now: number): NightEnd {
  const upcoming = sideEvents(context, side, now, now + 16 * HOUR);
  const alarmEvent = upcoming.find((event) => event.kind === 'alarm');
  const powerOff = upcoming.find((event) => event.kind === 'power-off');
  const nextState = upcoming.find(
    (event) =>
      event.kind === 'power-on' || event.kind === 'power-off' || event.kind === 'set-temperature',
  );
  return {
    plannedWake: alarmEvent?.at ?? powerOff?.at,
    alarm:
      alarmEvent?.kind === 'alarm'
        ? { at: alarmEvent.at, temperatureF: alarmEvent.alarmTemperatureF }
        : undefined,
    nextEventAt: nextState?.at,
  };
}
