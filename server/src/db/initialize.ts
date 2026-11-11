import path from 'node:path';
import type { Db } from './connection.ts';
import { DEFAULT_FEATURE_FLAGS, defaultSchedules, defaultSettings } from './defaults.ts';
import { hasLegacyFiles, importLegacyJson, LegacyImportError } from './legacy/importLegacyJson.ts';
import { saveFeatureFlags } from './repositories/featureFlags.ts';
import { saveSchedules } from './repositories/schedules.ts';
import { saveSettings } from './repositories/settings.ts';
import { settings } from './schema.ts';

export type DatabaseInitialization =
  | { status: 'existing' }
  | { status: 'imported-legacy' }
  | { status: 'created-defaults' }
  /** Rule 4.4: the web server still starts, but nothing may schedule from this database. */
  | { status: 'legacy-import-failed'; error: LegacyImportError };

/**
 * Makes sure the settings, schedules and feature flags exist: kept if present, else copied from
 * the old LowDB JSON (if any), else the defaults. Runs after migrations.
 */
export function initializeDatabase(options: {
  db: Db;
  dataFolder: string;
  now: Date;
  newUserId: string;
}): DatabaseInitialization {
  const { db } = options;
  if (db.select().from(settings).get()) return { status: 'existing' };

  const lowDbFolder = path.join(options.dataFolder, 'lowdb');
  if (hasLegacyFiles(lowDbFolder)) {
    try {
      importLegacyJson(db, lowDbFolder, options.now, options.newUserId);
    } catch (error) {
      if (error instanceof LegacyImportError) return { status: 'legacy-import-failed', error };
      throw error;
    }
    return { status: 'imported-legacy' };
  }

  db.transaction((tx) => {
    saveSettings(tx, defaultSettings(options.newUserId));
    saveSchedules(tx, defaultSchedules());
    saveFeatureFlags(tx, DEFAULT_FEATURE_FLAGS);
  });
  return { status: 'created-defaults' };
}
