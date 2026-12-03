// One health picture for system.health, GET /api/health (install.sh) and the old
// GET /api/serverStatus shape (debug.sh). Pure: every input is state another module owns.
import type { Health, HealthComponent, HealthStatus, StatusInfo } from '@free-sleep/shared';
import type { DatabaseInitialization } from '../db/initialize.ts';
import type { ServiceHealthEntry } from '../db/repositories/serviceHealth.ts';
import type { MonitorState } from '../driver/monitor.ts';
import type { ConnectionState } from '../driver/podDriver.ts';
import type { AutopilotHealth } from '../autopilot/runner.ts';
import type { SchedulerHealth } from '../scheduling/runner.ts';

/** A status poll older than this means the monitor is stuck even though it has not failed. */
export const STALE_STATUS_READ_SECONDS = 60;
/** Someone in bed with no heart-rate reading this long means the biometrics chain has stalled. */
export const STALE_VITALS_SECONDS = 20 * 60;
/**
 * Below this share of the data partition free, disk is degraded. The raw file pruner keeps 20% free,
 * so this means something else is filling it. Never failed: /api/health answering 503 would make
 * install.sh roll back an update, which frees nothing.
 */
export const LOW_DISK_FRACTION = 0.1;

export type HealthInputs = {
  /** Epoch seconds, to judge how old each component's last output is. */
  now: number;
  database: DatabaseInitialization;
  driver: ConnectionState;
  monitor: MonitorState;
  /** Undefined when the scheduler is not running (it does not after a failed import). */
  scheduler: SchedulerHealth | undefined;
  biometricsEnabled: boolean;
  pythonVenvPresent: boolean;
  /** The streamer's own report (service_health 'stream'). */
  streamer: ServiceHealthEntry | undefined;
  /** The newest vitals row of either side (null: none yet) and whether someone is in bed. */
  vitals: { latestAt: number | null; someoneInBed: boolean };
  wifiStrength: number;
  /** The data folder's partition. */
  disk: { freeBytes: number; totalBytes: number };
  /** Undefined when Autopilot is not running (it does not after a failed import). */
  autopilot: AutopilotHealth | undefined;
};

const component = (
  name: string,
  status: HealthStatus,
  message: string,
  since: number | null = null,
  lastOutputAt: number | null = null,
): HealthComponent => ({
  name,
  status,
  message,
  since,
  lastOutputAt,
});

export function buildHealth(inputs: HealthInputs): Health {
  const components: HealthComponent[] = [component('http', 'ok', 'responding')];

  const { database } = inputs;
  if (database.status === 'legacy-import-failed') {
    const message = `Legacy settings import failed, nothing was imported: ${database.error.message}`;
    components.push(
      component('database', 'failed', message),
      component('legacyImport', 'failed', message),
    );
  } else {
    components.push(component('database', 'ok', 'migrated and initialized'));
    const imported = {
      existing: 'already initialized',
      'imported-legacy': 'imported from LowDB JSON',
      'created-defaults': 'fresh install, defaults',
    };
    components.push(component('legacyImport', 'ok', imported[database.status]));
  }

  const { driver } = inputs;
  if (driver.kind === 'connected')
    components.push(component('driver', 'ok', 'connected to Franken', driver.since));
  else if (driver.kind === 'connecting')
    components.push(
      component('driver', 'degraded', 'waiting for Franken to connect', driver.since),
    );
  else components.push(component('driver', 'failed', driver.reason, driver.since));

  const { monitor } = inputs;
  if (monitor.kind === 'healthy') {
    const silentFor = inputs.now - monitor.lastPollAt;
    components.push(
      silentFor > STALE_STATUS_READ_SECONDS
        ? component(
            'driverMonitor',
            'degraded',
            `no status read for ${String(silentFor)} s`,
            monitor.since,
            monitor.lastPollAt,
          )
        : component('driverMonitor', 'ok', 'polling', monitor.since, monitor.lastPollAt),
    );
  } else if (monitor.kind === 'starting')
    components.push(component('driverMonitor', 'degraded', 'no status read yet'));
  else components.push(component('driverMonitor', 'failed', monitor.reason, monitor.since));

  const { scheduler } = inputs;
  if (!scheduler) {
    components.push(
      component('scheduler', 'failed', 'not running: the database was not initialized'),
    );
  } else {
    if (scheduler.clock === 'valid') components.push(component('clock', 'ok', 'system clock set'));
    else
      components.push(
        component('clock', 'degraded', 'waiting for the system clock (year before 2025)'),
      );
    components.push(
      scheduler.tickError === undefined
        ? component('scheduler', 'ok', 'running')
        : component('scheduler', 'failed', `last tick failed: ${scheduler.tickError}`),
    );
    for (const [kind, latest] of Object.entries(scheduler.kinds)) {
      const bad = latest.status === 'failed' || latest.status === 'missed';
      components.push(
        component(
          `scheduler.${kind}`,
          bad ? 'degraded' : 'ok',
          `${latest.status}${latest.detail ? `: ${latest.detail}` : ''}`,
          latest.at,
        ),
      );
    }
  }

  if (!inputs.biometricsEnabled) {
    components.push(
      component('pythonVenv', 'ok', 'biometrics off'),
      component('streamer', 'ok', 'biometrics off'),
      component('vitals', 'ok', 'biometrics off'),
    );
  } else {
    components.push(
      inputs.pythonVenvPresent
        ? component('pythonVenv', 'ok', 'present')
        : component('pythonVenv', 'failed', 'biometrics on but the Python venv is missing'),
    );
    const streamer = inputs.streamer;
    const streamerStatus: HealthStatus =
      streamer === undefined ||
      streamer.status === 'not_started' ||
      streamer.status === 'retrying' ||
      streamer.status === 'restarting'
        ? 'degraded'
        : streamer.status === 'failed'
          ? 'failed'
          : 'ok';
    components.push(
      component(
        'streamer',
        streamerStatus,
        streamer
          ? `${streamer.status}${streamer.message ? `: ${streamer.message}` : ''}`
          : 'no report yet',
        streamer?.updatedAt ?? null,
        streamer?.updatedAt ?? null,
      ),
    );
    const { latestAt, someoneInBed } = inputs.vitals;
    const readingAge = latestAt === null ? undefined : inputs.now - latestAt;
    components.push(
      someoneInBed && (readingAge === undefined || readingAge > STALE_VITALS_SECONDS)
        ? component(
            'vitals',
            'degraded',
            readingAge === undefined
              ? 'someone is in bed but there are no readings yet'
              : `someone is in bed but the last reading was ${String(Math.floor(readingAge / 60))} min ago`,
            null,
            latestAt,
          )
        : component(
            'vitals',
            'ok',
            someoneInBed ? 'reading' : 'idle (nobody in bed)',
            null,
            latestAt,
          ),
    );
  }

  components.push(
    inputs.wifiStrength > 0
      ? component('wifi', 'ok', `signal ${String(inputs.wifiStrength)}%`)
      : component('wifi', 'degraded', 'no active Wi-Fi network reported'),
  );

  const { freeBytes, totalBytes } = inputs.disk;
  const freeMessage = `${String(Math.round(freeBytes / 1_000_000))} MB free (${String(Math.round((freeBytes / totalBytes) * 100))}%)`;
  components.push(
    freeBytes / totalBytes < LOW_DISK_FRACTION
      ? component('disk', 'degraded', freeMessage)
      : component('disk', 'ok', freeMessage),
  );

  if (inputs.autopilot) {
    const latestEvaluation = Math.max(0, ...Object.values(inputs.autopilot).map((side) => side.at));
    const failing = Object.entries(inputs.autopilot).filter(([, side]) => side.error !== undefined);
    components.push(
      failing.length === 0
        ? component(
            'autopilot',
            'ok',
            'running (each side follows its own setting)',
            null,
            latestEvaluation > 0 ? latestEvaluation : null,
          )
        : component(
            'autopilot',
            'degraded',
            failing.map(([side, entry]) => `${side}: ${entry.error ?? ''}`).join('; '),
            null,
            latestEvaluation,
          ),
    );
  }

  const status: HealthStatus = components.some((entry) => entry.status === 'failed')
    ? 'failed'
    : components.some((entry) => entry.status === 'degraded')
      ? 'degraded'
      : 'ok';
  return { status, components };
}

const LEGACY_STATUS: Record<HealthStatus, StatusInfo['status']> = {
  ok: 'healthy',
  degraded: 'retrying',
  failed: 'failed',
};

/** The old /api/serverStatus keys, filled from health, for scripts/debug.sh. */
export function toLegacyServerStatus(health: Health): Record<string, StatusInfo> {
  const find = (name: string) => health.components.find((entry) => entry.name === name);
  const entry = (label: string, source: HealthComponent | undefined): StatusInfo =>
    source
      ? {
          name: label,
          status: LEGACY_STATUS[source.status],
          description: '',
          message: source.message,
        }
      : { name: label, status: 'not_started', description: '', message: '' };
  return {
    express: entry('HTTP server', find('http')),
    database: entry('Database', find('database')),
    franken: entry('Franken sock', find('driver')),
    frankenMonitor: entry('Franken monitor', find('driverMonitor')),
    jobs: entry('Job scheduler', find('scheduler')),
    systemDate: entry('System date', find('clock')),
    powerSchedule: entry(
      'Power schedule',
      find('scheduler.power-on') ?? find('scheduler.power-off'),
    ),
    temperatureSchedule: entry('Temperature schedule', find('scheduler.set-temperature')),
    alarmSchedule: entry('Alarm schedule', find('scheduler.alarm')),
    primeSchedule: entry('Prime schedule', find('scheduler.prime')),
    rebootSchedule: entry('Reboot schedule', find('scheduler.reboot')),
    logger: { name: 'Logger', status: 'healthy', description: '', message: 'stdout (journald)' },
  };
}
