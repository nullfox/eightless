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
