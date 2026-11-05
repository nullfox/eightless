import {
  DAYS_OF_WEEK,
  SchedulesSchema,
  type DailySchedule,
  type Schedules,
} from '@free-sleep/shared';
import type { Db } from '../connection.ts';
import { scheduleDays, scheduleTemperatureSteps } from '../schema.ts';

/** Reads the whole schedules document (both sides, seven days each) and validates it. */
export function getSchedules(db: Db): Schedules {
  const days = db.select().from(scheduleDays).all();
  const steps = db.select().from(scheduleTemperatureSteps).all();

  const daily = (side: 'left' | 'right', day: (typeof DAYS_OF_WEEK)[number]) => {
    const row = days.find((candidate) => candidate.side === side && candidate.day === day);
    if (!row) throw new Error(`No schedule_days row for ${side} ${day}`);
    const temperatures = Object.fromEntries(
      steps
        .filter((step) => step.side === side && step.day === day)
        .map((step) => [step.time, step.temperatureF]),
    );
    return {
      temperatures,
      power: {
        on: row.powerOn,
        off: row.powerOff,
        onTemperature: row.powerOnTempF,
        enabled: row.powerEnabled,
      },
      alarm: {
        time: row.alarmTime,
        enabled: row.alarmEnabled,
        alarmTemperature: row.alarmTempF,
        vibrationIntensity: row.alarmVibrationIntensity,
        vibrationPattern: row.alarmVibrationPattern,
        duration: row.alarmDurationMin,
      },
    };
  };

  const sideSchedule = (side: 'left' | 'right') =>
    Object.fromEntries(DAYS_OF_WEEK.map((day) => [day, daily(side, day)]));

  return SchedulesSchema.parse({ left: sideSchedule('left'), right: sideSchedule('right') });
}

/** Replaces every schedule row in one transaction. Callers pass a validated `Schedules`. */
export function saveSchedules(db: Db, value: Schedules): void {
  db.transaction((tx) => {
    // Steps go with their day (ON DELETE CASCADE).
    tx.delete(scheduleDays).run();
    for (const side of ['left', 'right'] as const) {
      for (const day of DAYS_OF_WEEK) {
        const schedule: DailySchedule = value[side][day];
        tx.insert(scheduleDays)
          .values({
            side,
            day,
            powerEnabled: schedule.power.enabled,
            powerOn: schedule.power.on,
            powerOff: schedule.power.off,
            powerOnTempF: schedule.power.onTemperature,
            alarmEnabled: schedule.alarm.enabled,
            alarmTime: schedule.alarm.time,
            alarmTempF: schedule.alarm.alarmTemperature,
            alarmVibrationIntensity: schedule.alarm.vibrationIntensity,
            alarmVibrationPattern: schedule.alarm.vibrationPattern,
            alarmDurationMin: schedule.alarm.duration,
          })
          .run();
        for (const [time, temperatureF] of Object.entries(schedule.temperatures)) {
          tx.insert(scheduleTemperatureSteps).values({ side, day, time, temperatureF }).run();
        }
      }
    }
  });
}
