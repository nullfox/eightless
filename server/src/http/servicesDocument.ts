// The old servicesDB.json shape, served by GET /api/services and services.get, built from
// feature_flags and service_health.
import type { Services, StatusInfo } from '@free-sleep/shared';
import type { Db } from '../db/connection.ts';
import { getFeatureFlags } from '../db/repositories/featureFlags.ts';
import { getServiceHealth } from '../db/repositories/serviceHealth.ts';

const JOBS = {
  installation: ['Biometrics installation', 'Whether or not biometrics was installed successfully'],
  stream: ['Biometrics stream', 'Consumes the sensor data as a stream and calculates biometrics'],
  analyzeSleepLeft: ['Analyze sleep - left', 'Analyzes sleep period'],
  analyzeSleepRight: ['Analyze sleep - right', 'Analyzes sleep period'],
  calibrateLeft: ['Calibration job - Left', 'Calculates presence thresholds for cap sensor data'],
  calibrateRight: ['Calibration job - Right', 'Calculates presence thresholds for cap sensor data'],
} as const;

export type JobName = keyof typeof JOBS;
export const JOB_NAMES = Object.keys(JOBS) as readonly string[];

export function servicesDocument(db: Db): Services {
  const flags = getFeatureFlags(db);
  const job = (name: JobName): StatusInfo => {
    const [label, description] = JOBS[name];
    const health = getServiceHealth(db, name);
    return {
      name: label,
      description,
      status: health?.status ?? 'not_started',
      message: health?.message ?? '',
      timestamp: health ? new Date(health.updatedAt * 1000).toISOString() : '',
    };
  };
  return {
    sentryLogging: { enabled: flags.sentryLogging },
    biometrics: {
      enabled: flags.biometrics,
      jobs: {
        installation: job('installation'),
        stream: job('stream'),
        analyzeSleepLeft: job('analyzeSleepLeft'),
        analyzeSleepRight: job('analyzeSleepRight'),
        calibrateLeft: job('calibrateLeft'),
        calibrateRight: job('calibrateRight'),
      },
    },
  };
}

/** How long an installation may stay "started" with no result before the app calls it failed. */
export const INSTALL_STALL_SECONDS = 60 * 60;

/**
 * The install script reports only when it ends. An installation still "started" after an hour
 * never reported (killed, the Pod rebooted, or the server was down when it tried), so the app
 * shows it as failed and offers the install again. Applied when read, not stored: a late report
 * still wins. Internal REST keeps serving the stored status (a frozen contract).
 */
export function withStalledInstallFailed(document: Services, now: number): Services {
  const installation = document.biometrics.jobs.installation;
  if (installation.status !== 'started' || !installation.timestamp) return document;
  const startedAt = Date.parse(installation.timestamp) / 1000;
  if (now - startedAt <= INSTALL_STALL_SECONDS) return document;
  const failed: StatusInfo = {
    ...installation,
    status: 'failed',
    message:
      'No result after an hour: the installation may have stopped. Try again, or run the command below over SSH.',
  };
  return {
    ...document,
    biometrics: {
      ...document.biometrics,
      jobs: { ...document.biometrics.jobs, installation: failed },
    },
  };
}
