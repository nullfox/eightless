// What the planner (schedules.preview, sorted by time) will do to one side tonight.
import type { Side } from '@free-sleep/shared';
import type { AppRouter } from '@free-sleep/server/trpc';
import type { inferRouterOutputs } from '@trpc/server';
import { DAY_SECONDS } from './useUpcomingEvents.ts';

export type UpcomingEvent = inferRouterOutputs<AppRouter>['schedules']['preview'][number];
type PowerOnEvent = Extract<UpcomingEvent, { kind: 'power-on' }>;
type PowerOffEvent = Extract<UpcomingEvent, { kind: 'power-off' }>;
type TemperatureEvent = Extract<UpcomingEvent, { kind: 'set-temperature' }>;

const isPowerOn = (event: UpcomingEvent, side: Side): event is PowerOnEvent =>
  event.kind === 'power-on' && event.side === side;
const isPowerOff = (event: UpcomingEvent, side: Side): event is PowerOffEvent =>
  event.kind === 'power-off' && event.side === side;
const isChange = (event: UpcomingEvent, side: Side): event is TemperatureEvent =>
  event.kind === 'set-temperature' && event.side === side;

/**
 * The side's next power event (off while it is on, on while it is off) and, while it is on, the
 * first temperature change before that.
 */
export function nextPowerEvent(
  events: readonly UpcomingEvent[],
  side: Side,
  isOn: boolean,
): { power: PowerOnEvent | PowerOffEvent | undefined; change: TemperatureEvent | undefined } {
  if (!isOn) return { power: events.find((event) => isPowerOn(event, side)), change: undefined };
  const power = events.find((event) => isPowerOff(event, side));
  const change = events.find(
    (event): event is TemperatureEvent =>
      isChange(event, side) && (power === undefined || event.at < power.at),
  );
  return { power, change };
}

export type Segment = { from: number; to: number; temperatureF: number };

/**
 * Tonight as temperature segments: from now (while the side is on) or its next power-on within a
 * day, to the power-off after it. Undefined when nothing is planned.
 */
export function tonightPlan(
  events: readonly UpcomingEvent[],
  side: Side,
  now: number,
  current: { isOn: boolean; targetTemperatureF: number },
): { start: number; end: number; segments: Segment[] } | undefined {
  const powerOn = current.isOn
    ? { at: now, temperatureF: current.targetTemperatureF }
    : events.find(
        (event): event is PowerOnEvent => isPowerOn(event, side) && event.at - now < DAY_SECONDS,
      );
  if (powerOn === undefined) return undefined;
  const powerOff = events.find((event) => isPowerOff(event, side) && event.at > powerOn.at);
  if (powerOff === undefined) return undefined;

  const steps = [
    { at: powerOn.at, temperatureF: powerOn.temperatureF },
    ...events.filter(
      (event): event is TemperatureEvent =>
        isChange(event, side) && event.at > powerOn.at && event.at < powerOff.at,
    ),
  ];
  return {
    start: powerOn.at,
    end: powerOff.at,
    segments: steps.map((step, index) => ({
      from: step.at,
      to: steps[index + 1]?.at ?? powerOff.at,
      temperatureF: step.temperatureF,
    })),
  };
}
