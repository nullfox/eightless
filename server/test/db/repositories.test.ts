import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SchedulesSchema, SettingsSchema } from '@free-sleep/shared';
import { describe, expect, test } from 'vitest';
import { defaultSchedules, defaultSettings } from '../../src/db/defaults.ts';
import {
  getFeatureFlags,
  saveFeatureFlags,
  setFeatureFlag,
} from '../../src/db/repositories/featureFlags.ts';
import { getMeta, setMeta } from '../../src/db/repositories/kvMeta.ts';
import { getSchedules, saveSchedules } from '../../src/db/repositories/schedules.ts';
import { getSettings, saveSettings } from '../../src/db/repositories/settings.ts';
import { scheduleTemperatureSteps, sideSettings } from '../../src/db/schema.ts';
import { openTestDatabase } from '../support/database.ts';

const FIXTURES = path.resolve(import.meta.dirname, '../fixtures/lowdb');
const fixtureSettings = SettingsSchema.parse(
  JSON.parse(readFileSync(path.join(FIXTURES, 'settingsDB.json'), 'utf8')),
);
const fixtureSchedules = SchedulesSchema.parse(
  JSON.parse(readFileSync(path.join(FIXTURES, 'schedulesDB.json'), 'utf8')),
);

describe('settings repository', () => {
  test('round-trips the settings document', () => {
    const { db } = openTestDatabase();
    saveSettings(db, fixtureSettings);
    expect(getSettings(db)).toEqual(fixtureSettings);
  });

  test('saving again replaces the previous values', () => {
    const { db } = openTestDatabase();
    saveSettings(db, defaultSettings('user-1'));
    saveSettings(db, fixtureSettings);
    expect(getSettings(db)).toEqual(fixtureSettings);
  });

  test('throws before initialization', () => {
    const { db } = openTestDatabase();
    expect(() => getSettings(db)).toThrow(/not been initialized/);
  });

  test('a stored JSON column that fails validation throws instead of being repaired', () => {
    const { db } = openTestDatabase();
    saveSettings(db, fixtureSettings);
    db.update(sideSettings).set({ taps: '{"doubleTap":{"type":"temperature"}}' }).run();
    expect(() => getSettings(db)).toThrow();
  });
});

describe('schedules repository', () => {
  test('round-trips the schedules document, including overnight steps', () => {
    const { db } = openTestDatabase();
    saveSchedules(db, fixtureSchedules);
    expect(getSchedules(db)).toEqual(fixtureSchedules);
  });

  test('saving replaces steps instead of merging them', () => {
    const { db } = openTestDatabase();
    saveSchedules(db, fixtureSchedules);
    saveSchedules(db, defaultSchedules());
    expect(getSchedules(db)).toEqual(defaultSchedules());
    expect(db.select().from(scheduleTemperatureSteps).all()).toEqual([]);
  });
});

describe('feature flags repository', () => {
  test('saves, reads and sets one flag', () => {
    const { db } = openTestDatabase();
    saveFeatureFlags(db, { biometrics: true, sentryLogging: false });
    expect(getFeatureFlags(db)).toEqual({ biometrics: true, sentryLogging: false });
    setFeatureFlag(db, 'sentryLogging', true);
    expect(getFeatureFlags(db)).toEqual({ biometrics: true, sentryLogging: true });
  });
});

describe('kv_meta repository', () => {
  test('reads undefined until set, then the latest value', () => {
    const { db } = openTestDatabase();
    expect(getMeta(db, 'legacy_import_at')).toBeUndefined();
    setMeta(db, 'legacy_import_at', 'first');
    setMeta(db, 'legacy_import_at', 'second');
    expect(getMeta(db, 'legacy_import_at')).toBe('second');
  });
});
