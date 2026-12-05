// Pure: which scheduled events fall in a time window, given settings and schedules. No I/O and no
// clock; the runner decides what to do with them.
import {
  DAYS_OF_WEEK,
  type DailySchedule,
  type Schedules,
  type Settings,
  type Side,
} from '@free-sleep/shared';
import { DateTime } from 'luxon';
import type { PlannedEvent } from './events.ts';
import {
  addDays,
  formatLocalDate,
  localDateOf,
  localInstant,
  weekdayIndex,
  type LocalDate,
} from './localTime.ts';

export type PlanInput = {
  settings: Settings;
  schedules: Schedules;
  biometricsEnabled: boolean;
  /** Epoch seconds; events with from < at <= to are returned. */
  from: number;
  to: number;
};

const SIDES: readonly Side[] = ['left', 'right'];

/** An ISO instant from settings, or undefined for ''. Anything else throws. */
function parseExpiry(value: string): number | undefined {
  if (value === '') return undefined;
  const parsed = DateTime.fromISO(value, { setZone: true });
  if (!parsed.isValid) throw new Error(`Invalid override expiresAt ${JSON.stringify(value)}`);
  return parsed.toSeconds();
}

/** Every event in (from, to], sorted by time then key. */
export function planEvents(input: PlanInput): PlannedEvent[] {
  const { settings, schedules } = input;
  const zone = settings.timeZone;
  const events: PlannedEvent[] = [];
  const add = (event: PlannedEvent) => {
    if (event.at > input.from && event.at <= input.to) events.push(event);
  };
  const at = (date: LocalDate, time: string) => localInstant(date, time, zone);
  const key = (
    kind: string,
    side: Side | 'both',
    date: LocalDate,
    time: string,
    anchor?: LocalDate,
  ) =>
    `${kind}:${side}:${formatLocalDate(date)}T${time}${anchor ? `@${formatLocalDate(anchor)}` : ''}`;

  // A day's schedule reaches into the next day, so start two days early and end one day late.
  const lastDate = addDays(localDateOf(input.to, zone), 1);
  for (
    let date = addDays(localDateOf(input.from, zone), -2);
    formatLocalDate(date) <= formatLocalDate(lastDate);
    date = addDays(date, 1)
  ) {
    for (const side of SIDES) {
      if (!settings[side].awayMode) planSideDay(side, date, scheduleOn(side, date));
    }
    planDaily(date);
  }
  for (const side of SIDES) planAlarmOverride(side);

  // Times before the day's power-on belong to the next calendar day (scheduleTiming.ts rule).
  function dateFor(anchor: LocalDate, time: string, powerOn: string) {
    return time < powerOn ? addDays(anchor, 1) : anchor;
  }

  function planSideDay(side: Side, anchor: LocalDate, day: DailySchedule) {
    const { power, alarm } = day;
    if (power.enabled) {
      add({
        key: key('power-on', side, anchor, power.on, anchor),
        at: at(anchor, power.on),
        kind: 'power-on',
        side,
        temperatureF: power.onTemperature,
      });
      const offDate = dateFor(anchor, power.off, power.on);
      const offAt = at(offDate, power.off);
      add({
        key: key('power-off', side, offDate, power.off, anchor),
        at: offAt,
        kind: 'power-off',
        side,
      });
    }

    // Sleep analysis runs at the night's power-off time even with the power schedule off: a side
    // that is never scheduled still has someone sleeping on it.
    if (input.biometricsEnabled) {
      const offDate = dateFor(anchor, power.off, power.on);
      add({
        key: key('analyze-sleep', side, offDate, power.off, anchor),
        at: at(offDate, power.off),
        kind: 'analyze-sleep',
        side,
      });
    }

    // Steps run whether or not the power schedule is enabled, as before.
    const temperatureOverride = settings[side].scheduleOverrides.temperatureSchedules;
    const temperaturesPausedUntil = temperatureOverride.disabled
      ? (parseExpiry(temperatureOverride.expiresAt) ?? Infinity)
      : undefined;
    for (const [time, temperatureF] of Object.entries(day.temperatures)) {
      const stepDate = dateFor(anchor, time, power.on);
      const stepAt = at(stepDate, time);
      if (temperaturesPausedUntil !== undefined && stepAt < temperaturesPausedUntil) continue;
      add({
        key: key('set-temperature', side, stepDate, time, anchor),
        at: stepAt,
        kind: 'set-temperature',
        side,
        temperatureF,
      });
    }

    if (power.enabled && alarm.enabled) {
      const alarmDate = dateFor(anchor, alarm.time, power.on);
      const alarmAt = at(alarmDate, alarm.time);
      // While an alarm override (new time, or skip tonight) has not expired, the scheduled alarm is
      // skipped. A moved alarm also replaces that morning's scheduled one when it is earlier.
      const overrideExpiry = parseExpiry(settings[side].scheduleOverrides.alarm.expiresAt);
      if (overrideExpiry !== undefined && alarmAt < overrideExpiry) return;
      const movedDate = movedAlarmDate(side);
      if (movedDate && formatLocalDate(movedDate) === formatLocalDate(alarmDate)) return;
      add({
        key: key('alarm', side, alarmDate, alarm.time, anchor),
        at: alarmAt,
        kind: 'alarm',
        side,
        vibrationIntensity: alarm.vibrationIntensity,
        vibrationPattern: alarm.vibrationPattern,
        durationSeconds: alarm.duration,
        alarmTemperatureF: alarm.alarmTemperature,
      });
    }
  }

  function planDaily(date: LocalDate) {
    const prime = settings.primePodDaily;
    const [hourText = '', minuteText = ''] = prime.time.split(':');
    // Calibration runs at the priming hour whether or not priming is on (left at :00, right at :30),
    // so it reads the empty-bed hours before it. Holding the baseline keeps the last calibration;
    // run it by hand from the Status page.
    if (input.biometricsEnabled && !settings.holdCapBaseline) {
      for (const [side, minute] of [
        ['left', '00'],
        ['right', '30'],
      ] as const) {
        const time = `${hourText}:${minute}`;
        add({
          key: key('calibrate', side, date, time),
          at: at(date, time),
          kind: 'calibrate',
          side,
        });
      }
    }
    // The reboot was only ever scheduled alongside daily priming.
    if (!prime.enabled) return;
    add({ key: key('prime', 'both', date, prime.time), at: at(date, prime.time), kind: 'prime' });
    const hour = Number(hourText);
    // One hour before priming. With priming in the 00:xx hour the old scheduler got hour -1 and
    // never rebooted; that is kept (no reboot) rather than rebooting at 23:xx the night before.
    if (settings.rebootDaily && hour >= 1) {
      const rebootTime = `${String(hour - 1).padStart(2, '0')}:${minuteText}`;
      add({
        key: key('reboot', 'both', date, rebootTime),
        at: at(date, rebootTime),
        kind: 'reboot',
      });
    }
  }

  // The date of a moved alarm: the last occurrence of timeOverride before expiresAt (the server
  // sets expiresAt to that time plus 2 minutes). Undefined when there is no moved alarm.
  function movedAlarmDate(side: Side): LocalDate | undefined {
    const override = settings[side].scheduleOverrides.alarm;
    if (override.disabled || override.timeOverride === '') return undefined;
    const expiry = parseExpiry(override.expiresAt);
    if (expiry === undefined) return undefined;
    const date = localDateOf(expiry, zone);
    return at(date, override.timeOverride) > expiry ? addDays(date, -1) : date;
  }

  function scheduleOn(side: Side, date: LocalDate): DailySchedule {
    const weekday = DAYS_OF_WEEK[weekdayIndex(date)];
    if (weekday === undefined) throw new Error('weekday out of range');
    return schedules[side][weekday];
  }

  // The night a moved alarm at `time` on `date` ends. By dateFor's rule, a time before the previous
  // night's power-on is that night's morning (upstream free-sleep #76); otherwise it is the day's own.
  function alarmNightDate(side: Side, date: LocalDate, time: string): LocalDate {
    const previousDate = addDays(date, -1);
    return time < scheduleOn(side, previousDate).power.on ? previousDate : date;
  }

  // The alarm settings a moved alarm uses: those of the night it ends. When that night's alarm is
  // off, its fields are leftovers (10 s for a night never set up), so take the next night in the
  // week whose alarm is on, and the leftovers only when no night's is.
  function movedAlarmSettings(side: Side, date: LocalDate, time: string): DailySchedule['alarm'] {
    const nightDate = alarmNightDate(side, date, time);
    for (let offset = 0; offset < DAYS_OF_WEEK.length; offset++) {
      const { alarm } = scheduleOn(side, addDays(nightDate, offset));
      if (alarm.enabled) return alarm;
    }
    return scheduleOn(side, nightDate).alarm;
  }

  // A one-off alarm at the moved time.
  function planAlarmOverride(side: Side) {
    const override = settings[side].scheduleOverrides.alarm;
    const date = movedAlarmDate(side);
    if (settings[side].awayMode || date === undefined) return;
    const alarm = movedAlarmSettings(side, date, override.timeOverride);
    add({
      key: key('alarm-override', side, date, override.timeOverride),
      at: at(date, override.timeOverride),
      kind: 'alarm',
      side,
      vibrationIntensity: alarm.vibrationIntensity,
      vibrationPattern: alarm.vibrationPattern,
      durationSeconds: alarm.duration,
      alarmTemperatureF: alarm.alarmTemperature,
    });
  }

  return events.sort(
    (first, second) => first.at - second.at || first.key.localeCompare(second.key),
  );
}
