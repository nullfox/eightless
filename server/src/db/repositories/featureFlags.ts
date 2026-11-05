import type { Db } from '../connection.ts';
import { featureFlags } from '../schema.ts';

export type FeatureFlag = 'biometrics' | 'sentryLogging';
export type FeatureFlags = Record<FeatureFlag, boolean>;

export function getFeatureFlags(db: Db): FeatureFlags {
  const rows = db.select().from(featureFlags).all();
  const flag = (key: FeatureFlag) => {
    const row = rows.find((candidate) => candidate.key === key);
    if (!row) throw new Error(`No feature_flags row for ${key}`);
    return row.enabled;
  };
  return { biometrics: flag('biometrics'), sentryLogging: flag('sentryLogging') };
}

export function setFeatureFlag(db: Db, key: FeatureFlag, enabled: boolean): void {
  db.insert(featureFlags)
    .values({ key, enabled })
    .onConflictDoUpdate({ target: featureFlags.key, set: { enabled } })
    .run();
}

export function saveFeatureFlags(db: Db, flags: FeatureFlags): void {
  db.transaction((tx) => {
    for (const key of ['biometrics', 'sentryLogging'] as const) {
      const enabled = flags[key];
      tx.insert(featureFlags)
        .values({ key, enabled })
        .onConflictDoUpdate({ target: featureFlags.key, set: { enabled } })
        .run();
    }
  });
}
