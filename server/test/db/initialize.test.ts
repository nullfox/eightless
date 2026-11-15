// Defaults for a new install, and the one-time import of the old LowDB JSON files.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { initializeDatabase } from '../../src/db/initialize.ts';
import { getFeatureFlags } from '../../src/db/repositories/featureFlags.ts';
import { getMeta } from '../../src/db/repositories/kvMeta.ts';
import { getSchedules } from '../../src/db/repositories/schedules.ts';
import type { Db } from '../../src/db/connection.ts';
import { getSettings } from '../../src/db/repositories/settings.ts';
import { scheduleDays, settings } from '../../src/db/schema.ts';
import { openTestDatabase } from '../support/database.ts';

const FIXTURES = path.resolve(import.meta.dirname, '../fixtures/lowdb');
const NOW = new Date('2026-11-04T12:00:00.000Z');

/** A data folder holding copies of the given legacy fixture files under lowdb/. */
function dataFolderWith(files: readonly string[]): string {
  const dataFolder = mkdtempSync(path.join(tmpdir(), 'eightless-data-'));
  mkdirSync(path.join(dataFolder, 'lowdb'));
  for (const file of files) cpSync(path.join(FIXTURES, file), path.join(dataFolder, 'lowdb', file));
  return dataFolder;
}

function snapshotFiles(dataFolder: string): Record<string, string> {
  const lowdb = path.join(dataFolder, 'lowdb');
  return Object.fromEntries(
    readdirSync(lowdb).map((file) => [file, readFileSync(path.join(lowdb, file), 'utf8')]),
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Sets doc.a.b.c = value; throws if the path does not exist. */
function setField(doc: unknown, fieldPath: readonly string[], value: unknown): void {
  const [key, ...rest] = fieldPath;
  if (key === undefined || !isRecord(doc) || !(key in doc))
    throw new Error(`No field ${fieldPath.join('.')}`);
  if (rest.length === 0) doc[key] = value;
  else setField(doc[key], rest, value);
}

const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(FIXTURES, file), 'utf8'));
const ALL_FILES = ['settingsDB.json', 'schedulesDB.json', 'servicesDB.json'];

/** The old settings file is imported field for field; mySide and holdCapBaseline (new in eightless) get their defaults. */
function expectImportedSettings(db: Db) {
  const { mySide, holdCapBaseline, ...oldFields } = getSettings(db);
  expect(oldFields).toEqual(readJson('settingsDB.json'));
  expect(mySide).toBe('left');
  expect(holdCapBaseline).toBe(false);
}

describe('a fresh install with no legacy files', () => {
  test('gets the default settings row, 14 schedule rows and both flags off', () => {
    const { db } = openTestDatabase();
    const result = initializeDatabase({
      db,
      dataFolder: dataFolderWith([]),
      now: NOW,
      newUserId: 'new-user',
    });
    expect(result).toEqual({ status: 'created-defaults' });
    expect(getSettings(db).id).toBe('new-user');
    expect(db.select().from(scheduleDays).all()).toHaveLength(14);
    expect(getFeatureFlags(db)).toEqual({ biometrics: false, sentryLogging: false });
    expect(getMeta(db, 'legacy_import_at')).toBeUndefined();
  });

  test('keeps existing data on the next start', () => {
    const { db } = openTestDatabase();
    const dataFolder = dataFolderWith([]);
    initializeDatabase({ db, dataFolder, now: NOW, newUserId: 'first' });
    expect(initializeDatabase({ db, dataFolder, now: NOW, newUserId: 'second' })).toEqual({
      status: 'existing',
    });
    expect(getSettings(db).id).toBe('first');
  });
});

describe('legacy JSON import', () => {
  test('copies every field the old schema defines, and the two feature flags', () => {
    const { db } = openTestDatabase();
    const dataFolder = dataFolderWith(ALL_FILES);
    expect(initializeDatabase({ db, dataFolder, now: NOW, newUserId: 'unused' })).toEqual({
      status: 'imported-legacy',
    });
    expectImportedSettings(db);
    expect(getSchedules(db)).toEqual(readJson('schedulesDB.json'));
    expect(getFeatureFlags(db)).toEqual({ biometrics: true, sentryLogging: false });
    expect(getMeta(db, 'legacy_import_at')).toBe(NOW.toISOString());
  });

  test('copies, never moves or changes, the JSON files', () => {
    const { db } = openTestDatabase();
    const dataFolder = dataFolderWith(ALL_FILES);
    const before = snapshotFiles(dataFolder);
    initializeDatabase({ db, dataFolder, now: NOW, newUserId: 'unused' });
    expect(snapshotFiles(dataFolder)).toEqual(before);
  });

  test('does not import again once the database has data', () => {
    const { db } = openTestDatabase();
    const dataFolder = dataFolderWith(ALL_FILES);
    initializeDatabase({ db, dataFolder, now: NOW, newUserId: 'unused' });
    expect(initializeDatabase({ db, dataFolder, now: NOW, newUserId: 'unused' })).toEqual({
      status: 'existing',
    });
  });

  test('a missing file gets defaults for its part only', () => {
    const { db } = openTestDatabase();
    initializeDatabase({
      db,
      dataFolder: dataFolderWith(['settingsDB.json']),
      now: NOW,
      newUserId: 'unused',
    });
    expectImportedSettings(db);
    expect(getSchedules(db).left.sunday.power.enabled).toBe(false);
    expect(getFeatureFlags(db)).toEqual({ biometrics: false, sentryLogging: false });
  });

  test.each([
    { file: 'schedulesDB.json', fieldPath: 'left.monday.power.onTemperature', value: 140 },
    { file: 'settingsDB.json', fieldPath: 'timeZone', value: 'Mars/Olympus_Mons' },
  ])(
    'a bad field in $file fails loudly, writes nothing and leaves the files alone',
    ({ file, fieldPath, value }) => {
      const { db } = openTestDatabase();
      const dataFolder = dataFolderWith(ALL_FILES);
      const filePath = path.join(dataFolder, 'lowdb', file);
      const doc: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
      setField(doc, fieldPath.split('.'), value);
      writeFileSync(filePath, JSON.stringify(doc, null, 2));
      const before = snapshotFiles(dataFolder);

      const result = initializeDatabase({ db, dataFolder, now: NOW, newUserId: 'unused' });

      expect(result.status).toBe('legacy-import-failed');
      if (result.status !== 'legacy-import-failed') return;
      expect(result.error.file).toBe(file);
      expect(result.error.fieldPath).toBe(fieldPath);
      expect(result.error.message).toContain(`${file}: ${fieldPath}:`);
      expect(db.select().from(settings).all()).toEqual([]);
      expect(db.select().from(scheduleDays).all()).toEqual([]);
      expect(getMeta(db, 'legacy_import_at')).toBeUndefined();
      expect(snapshotFiles(dataFolder)).toEqual(before);
    },
  );

  test('a file that is not JSON fails loudly', () => {
    const { db } = openTestDatabase();
    const dataFolder = dataFolderWith(ALL_FILES);
    writeFileSync(path.join(dataFolder, 'lowdb', 'settingsDB.json'), '{"id": "trunc');
    const result = initializeDatabase({ db, dataFolder, now: NOW, newUserId: 'unused' });
    expect(result.status).toBe('legacy-import-failed');
    expect(db.select().from(settings).all()).toEqual([]);
  });
});
