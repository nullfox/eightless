import type { Health } from '@free-sleep/shared';
import type { Db } from '../db/connection.ts';
import type { AlarmExecutor } from '../device/alarm.ts';
import type { DeviceService } from '../device/deviceService.ts';
import type { PodModel } from '../driver/adapters/podModel.ts';
import type { DriverMonitor } from '../driver/monitor.ts';
import type { PodDriver } from '../driver/podDriver.ts';
import type { PresenceTracker } from '../metrics/presence.ts';
import type { PythonJobs } from '../python/pythonJobs.ts';
import type { SchedulerRunner } from '../scheduling/runner.ts';
import type { ServerInfo, UpdateCheck } from '../system/version.ts';

/** Everything the routers and Internal REST use. main.ts builds it; tests pass fakes. */
export type ApiDeps = {
  db: Db;
  driver: PodDriver;
  monitor: Pick<DriverMonitor, 'subscribe' | 'latest'>;
  deviceService: DeviceService;
  alarms: AlarmExecutor;
  /** Undefined when not running (it does not after a failed import). */
  scheduler: Pick<SchedulerRunner, 'markEdited'> | undefined;
  presence: PresenceTracker;
  python: PythonJobs;
  commands: {
    reboot: () => Promise<void>;
    update: () => Promise<void>;
    startBiometricsInstall: () => void;
  };
  sentry: { start: () => void; stop: () => Promise<void> };
  now: () => number;
  serverInfo: ServerInfo;
  hubModel: () => PodModel;
  wifiStrength: () => number;
  health: () => Health;
  logFolders: readonly string[];
  checkForUpdate: () => Promise<UpdateCheck>;
};
