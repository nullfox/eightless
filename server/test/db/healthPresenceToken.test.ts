import { describe, expect, test } from 'vitest';
import { defaultSettings } from '../../src/db/defaults.ts';
import {
  addPresenceEvent,
  latestPresenceEvent,
  prunePresenceEvents,
} from '../../src/db/repositories/presenceEvents.ts';
import { getServiceHealth, setServiceHealth } from '../../src/db/repositories/serviceHealth.ts';
import {
  getApiTokenHash,
  getSettings,
  saveSettings,
  setApiTokenHash,
} from '../../src/db/repositories/settings.ts';
import { serviceHealth } from '../../src/db/schema.ts';
import { openTestDatabase } from '../support/database.ts';

describe('service_health', () => {
  test('keeps the latest status per name', () => {
    const { db } = openTestDatabase();
    setServiceHealth(db, { name: 'stream', status: 'started', message: '', updatedAt: 1 });
    setServiceHealth(db, {
      name: 'stream',
      status: 'failed',
      message: 'piezo read error',
      updatedAt: 2,
    });
    expect(getServiceHealth(db, 'stream')).toEqual({
      name: 'stream',
      status: 'failed',
      message: 'piezo read error',
      updatedAt: 2,
    });
    expect(getServiceHealth(db, 'installation')).toBeUndefined();
  });

  test('an unknown stored status throws rather than reading as healthy', () => {
    const { db } = openTestDatabase();
    db.insert(serviceHealth)
      .values({ name: 'stream', status: 'fine', message: '', updatedAt: 1 })
      .run();
    expect(() => getServiceHealth(db, 'stream')).toThrow();
  });
});

describe('presence_events', () => {
  test('latest event per side, and pruning by age', () => {
    const { db } = openTestDatabase();
    addPresenceEvent(db, { side: 'left', timestamp: 100, present: true });
    addPresenceEvent(db, { side: 'left', timestamp: 200, present: false });
    addPresenceEvent(db, { side: 'right', timestamp: 150, present: true });
    expect(latestPresenceEvent(db, 'left')).toEqual({
      side: 'left',
      timestamp: 200,
      present: false,
    });
    prunePresenceEvents(db, 160);
    expect(latestPresenceEvent(db, 'right')).toBeUndefined();
    expect(latestPresenceEvent(db, 'left')?.timestamp).toBe(200);
  });
});

describe('api token hash', () => {
  test('is stored beside, not inside, the settings document', () => {
    const { db } = openTestDatabase();
    saveSettings(db, defaultSettings('user'));
    expect(getApiTokenHash(db)).toBeNull();
    setApiTokenHash(db, 'abc');
    expect(getApiTokenHash(db)).toBe('abc');
    saveSettings(db, defaultSettings('user'));
    expect(getApiTokenHash(db)).toBe('abc');
    expect(getSettings(db)).toEqual(defaultSettings('user'));
    setApiTokenHash(db, null);
    expect(getApiTokenHash(db)).toBeNull();
  });
});
