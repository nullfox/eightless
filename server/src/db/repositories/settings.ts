import { SettingsSchema, type Settings, type Side } from '@free-sleep/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../connection.ts';
import { settings, sideSettings } from '../schema.ts';

/** Reads the settings document. Stored JSON columns are validated, so a bad row throws. */
export function getSettings(db: Db): Settings {
  const row = db.select().from(settings).get();
  if (!row) throw new Error('No settings row: the database has not been initialized');
  const sides = db.select().from(sideSettings).all();

  const side = (name: Side) => {
    const sideRow = sides.find((candidate) => candidate.side === name);
    if (!sideRow) throw new Error(`No side_settings row for ${name}`);
    const scheduleOverrides: unknown = JSON.parse(sideRow.scheduleOverrides);
    const taps: unknown = JSON.parse(sideRow.taps);
    return { name: sideRow.name, awayMode: sideRow.awayMode, scheduleOverrides, taps };
  };

  return SettingsSchema.parse({
    id: row.userId,
    timeZone: row.timeZone,
    temperatureFormat: row.temperatureFormat,
    rebootDaily: row.rebootDaily,
    mySide: row.mySide,
    holdCapBaseline: row.holdCapBaseline,
    left: side('left'),
    right: side('right'),
    primePodDaily: { enabled: row.primeDailyEnabled, time: row.primeDailyTime },
  });
}

/** Replaces the settings document. Callers pass a validated `Settings`. */
export function saveSettings(db: Db, value: Settings): void {
  const row = {
    id: 1,
    userId: value.id,
    timeZone: value.timeZone,
    temperatureFormat: value.temperatureFormat,
    rebootDaily: value.rebootDaily,
    mySide: value.mySide,
    holdCapBaseline: value.holdCapBaseline,
    primeDailyEnabled: value.primePodDaily.enabled,
    primeDailyTime: value.primePodDaily.time,
  };
  db.transaction((tx) => {
    tx.insert(settings).values(row).onConflictDoUpdate({ target: settings.id, set: row }).run();
    for (const side of ['left', 'right'] as const) {
      const sideRow = {
        side,
        name: value[side].name,
        awayMode: value[side].awayMode,
        scheduleOverrides: JSON.stringify(value[side].scheduleOverrides),
        taps: JSON.stringify(value[side].taps),
      };
      tx.insert(sideSettings)
        .values(sideRow)
        .onConflictDoUpdate({ target: sideSettings.side, set: sideRow })
        .run();
    }
  });
}

/** The stored token hash (D8), or null when writes need no token. Not part of the settings document. */
export function getApiTokenHash(db: Db): string | null {
  // No settings row (a failed legacy import) means no token was ever set.
  return (
    db.select({ apiTokenHash: settings.apiTokenHash }).from(settings).get()?.apiTokenHash ?? null
  );
}

export function setApiTokenHash(db: Db, hash: string | null): void {
  db.update(settings).set({ apiTokenHash: hash }).where(eq(settings.id, 1)).run();
}
