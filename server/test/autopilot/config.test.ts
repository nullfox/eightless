import { DEFAULT_SIDE_AUTOPILOT_CONFIG } from '@free-sleep/shared';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { getAutopilotConfig, saveAutopilotConfig } from '../../src/db/repositories/autopilot.ts';
import { autopilotConfig } from '../../src/db/schema.ts';
import { openTestDatabase } from '../support/database.ts';

describe('autopilot config storage', () => {
  test('a dry run is stored as not enabled, so code from before dry run never acts on it', () => {
    const { db, close } = openTestDatabase();
    saveAutopilotConfig(db, 'left', { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'dry-run' });
    expect(
      db.select().from(autopilotConfig).where(eq(autopilotConfig.side, 'left')).get(),
    ).toMatchObject({
      enabled: false,
    });
    expect(getAutopilotConfig(db, 'left').mode).toBe('dry-run');
    saveAutopilotConfig(db, 'left', { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'active' });
    expect(
      db.select().from(autopilotConfig).where(eq(autopilotConfig.side, 'left')).get(),
    ).toMatchObject({
      enabled: true,
    });
    close();
  });

  test('a row saved before modes existed reads as active or off from its enabled column', () => {
    const { db, close } = openTestDatabase();
    const params = JSON.stringify({
      maxDeltaF: 2,
      rules: { phaseCurve: true, elevatedHeartRate: true, preWake: true },
      pausedUntil: 0,
    });
    db.insert(autopilotConfig)
      .values([
        { side: 'left', enabled: true, profile: 'conservative', params },
        { side: 'right', enabled: false, profile: 'conservative', params },
      ])
      .run();
    expect(getAutopilotConfig(db, 'left').mode).toBe('active');
    expect(getAutopilotConfig(db, 'right').mode).toBe('off');
    expect(getAutopilotConfig(db, 'left').manualHold).toBe('until-schedule-change');
    close();
  });

  test('the manual hold is saved and read back', () => {
    const { db, close } = openTestDatabase();
    saveAutopilotConfig(db, 'left', { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, manualHold: '30m' });
    expect(getAutopilotConfig(db, 'left').manualHold).toBe('30m');
    close();
  });
});
