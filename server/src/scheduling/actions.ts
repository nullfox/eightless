// What each planned event does. The runner decides whether and when; this only carries it out.
import type { AlarmExecutor } from '../device/alarm.ts';
import type { DeviceService } from '../device/deviceService.ts';
import type { PodDriver } from '../driver/podDriver.ts';
import type { PythonJobs } from '../python/pythonJobs.ts';
import type { PlannedEvent } from './events.ts';

export type EventOutcome = { status: 'succeeded' } | { status: 'skipped'; detail: string };

export type EventActions = { run: (event: PlannedEvent, now: number) => Promise<EventOutcome> };

const HOUR = 3600;
const at = (seconds: number) => new Date(seconds * 1000);

export function createEventActions(deps: {
  deviceService: DeviceService;
  alarms: AlarmExecutor;
  driver: PodDriver;
  reboot: () => Promise<void>;
  python: PythonJobs;
}): EventActions {
  const fromPython = (outcome: Awaited<ReturnType<PythonJobs['analyzeSleep']>>): EventOutcome =>
    outcome.kind === 'succeeded'
      ? { status: 'succeeded' }
      : { status: 'skipped', detail: outcome.reason };

  return {
    run: async (event, now) => {
      switch (event.kind) {
        case 'power-on':
          await deps.deviceService.updateSide(event.side, {
            isOn: true,
            targetTemperatureF: event.temperatureF,
          });
          return { status: 'succeeded' };
        case 'power-off':
          await deps.deviceService.updateSide(event.side, { isOn: false });
          return { status: 'succeeded' };
        case 'set-temperature':
          await deps.deviceService.updateSide(event.side, {
            targetTemperatureF: event.temperatureF,
          });
          return { status: 'succeeded' };
        case 'alarm': {
          const outcome = await deps.alarms.trigger({
            side: event.side,
            vibrationIntensity: event.vibrationIntensity,
            vibrationPattern: event.vibrationPattern,
            durationSeconds: event.durationSeconds,
            force: false,
          });
          return outcome.kind === 'started'
            ? { status: 'succeeded' }
            : { status: 'skipped', detail: outcome.reason };
        }
        case 'prime':
          await deps.driver.prime();
          return { status: 'succeeded' };
        case 'reboot':
          await deps.reboot();
          return { status: 'succeeded' };
        // The old server's windows: analysis over the last 12 h plus 1 h, calibration over 6 h.
        case 'analyze-sleep':
          return fromPython(
            await deps.python.analyzeSleep(event.side, at(now - 12 * HOUR), at(now + HOUR)),
          );
        case 'calibrate':
          return fromPython(await deps.python.calibrate(event.side, at(now - 6 * HOUR), at(now)));
      }
    },
  };
}
