// One-time copy of the old LowDB JSON files into SQLite. A failed import is reported, never replaced by defaults.
// The files are read, never moved or changed, so a rollback to the old server still finds them.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { SchedulesSchema, ServicesSchema, SettingsSchema } from '@free-sleep/shared';
import type { z } from 'zod';
import type { Db } from '../connection.ts';
import { defaultSchedules, defaultSettings, DEFAULT_FEATURE_FLAGS } from '../defaults.ts';
import { saveFeatureFlags } from '../repositories/featureFlags.ts';
import { setMeta } from '../repositories/kvMeta.ts';
import { saveSchedules } from '../repositories/schedules.ts';
import { saveSettings } from '../repositories/settings.ts';

// The shared schemas are the old wire shapes (proven equal to the legacy ones in
// shared/test/legacyEquivalence.test.ts). If they ever change, give this file its own copies.
export const LEGACY_FILES = {
  settings: 'settingsDB.json',
  schedules: 'schedulesDB.json',
  services: 'servicesDB.json',
} as const;

/** A legacy file that exists but cannot be imported. Names the file and the failing field. */
export class LegacyImportError extends Error {
  readonly file: string;
  readonly fieldPath: string;

  constructor(file: string, fieldPath: string, detail: string) {
    super(`${file}: ${fieldPath || '(root)'}: ${detail}`);
    this.name = 'LegacyImportError';
    this.file = file;
    this.fieldPath = fieldPath;
  }
}

export function hasLegacyFiles(lowDbFolder: string): boolean {
  return (
    existsSync(path.join(lowDbFolder, LEGACY_FILES.settings)) ||
    existsSync(path.join(lowDbFolder, LEGACY_FILES.schedules))
  );
}

/** Reads and validates one file; undefined when it does not exist. */
function readLegacyFile<T>(lowDbFolder: string, file: string, schema: z.ZodType<T>): T | undefined {
  const filePath = path.join(lowDbFolder, file);
  if (!existsSync(filePath)) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new LegacyImportError(
      file,
      '',
      `not valid JSON (${error instanceof Error ? error.message : String(error)})`,
    );
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new LegacyImportError(
      file,
      issue?.path.map(String).join('.') ?? '',
      issue?.message ?? 'invalid',
    );
  }
  return result.data;
}

/**
 * Copies settings, schedules and the two feature flags into an empty database in one
 * transaction, then records `legacy_import_at`. A missing file gets defaults; a present file that
 * fails validation throws LegacyImportError before anything is written. servicesDB.json job
 * statuses are runtime health and are not imported.
 */
export function importLegacyJson(db: Db, lowDbFolder: string, now: Date, newUserId: string): void {
  const settings = readLegacyFile(lowDbFolder, LEGACY_FILES.settings, SettingsSchema);
  const schedules = readLegacyFile(lowDbFolder, LEGACY_FILES.schedules, SchedulesSchema);
  const services = readLegacyFile(lowDbFolder, LEGACY_FILES.services, ServicesSchema);

  db.transaction((tx) => {
    saveSettings(tx, settings ?? defaultSettings(newUserId));
    saveSchedules(tx, schedules ?? defaultSchedules());
    saveFeatureFlags(
      tx,
      services
        ? { biometrics: services.biometrics.enabled, sentryLogging: services.sentryLogging.enabled }
        : DEFAULT_FEATURE_FLAGS,
    );
    setMeta(tx, 'legacy_import_at', now.toISOString());
  });
}
