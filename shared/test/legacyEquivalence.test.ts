// P1-4 acceptance: the shared Zod 4 schemas accept and reject exactly what the old Zod 3 schemas
// did. Each fixture is checked as-is and after mutating every field it contains.
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  DeviceStatusSchema,
  MovementRecordSchema,
  SchedulesSchema,
  ServicesSchema,
  SettingsSchema,
  SleepRecordSchema,
  VitalsRecordSchema,
} from '../src/index.ts';
import * as fixtures from './legacyFixtures.ts';

type SafeParser = {
  safeParse: (
    input: unknown,
  ) =>
    | { success: true; data: unknown }
    | { success: false; error: { issues: readonly { path: readonly PropertyKey[] }[] } };
};

function isSafeParser(value: unknown): value is SafeParser {
  return (
    typeof value === 'object' &&
    value !== null &&
    'safeParse' in value &&
    typeof value.safeParse === 'function'
  );
}

const LEGACY_SERVER_SRC = path.resolve(import.meta.dirname, '../../server/legacy/src');

// Legacy schemas are loaded at runtime so their Zod 3 sources are not typechecked against Zod 4.
async function legacySchema(file: string, exportName: string): Promise<SafeParser> {
  const module: unknown = await import(path.join(LEGACY_SERVER_SRC, file));
  const schema = isRecord(module) ? module[exportName] : undefined;
  if (!isSafeParser(schema)) throw new Error(`${file} has no schema export ${exportName}`);
  // Zod 4 schemas carry `_zod`; without it the comparison would be Zod 4 against Zod 4.
  if ('_zod' in schema) throw new Error(`${file} loaded on Zod 4, expected Zod 3 (zod/v3)`);
  return schema;
}

type Variant = { label: string; input: unknown };

const REPLACEMENTS: readonly unknown[] = [
  null,
  'text',
  '',
  -1,
  0,
  54,
  111,
  2.5,
  1000,
  true,
  [],
  {},
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Every value reachable from `root`: replaced by each of REPLACEMENTS, deleted, and (for objects)
// given an unknown extra key. Arrays get an extra element and lose one.
function* mutations(root: unknown, path: readonly (string | number)[] = []): Generator<Variant> {
  const at = path.join('.') || '(root)';
  for (const replacement of REPLACEMENTS) {
    yield { label: `${at} = ${JSON.stringify(replacement)}`, input: replacement };
  }
  if (isRecord(root)) {
    yield { label: `${at} + extra key`, input: { ...root, unexpected: 1 } };
    for (const [key, child] of Object.entries(root)) {
      const withoutKey = Object.fromEntries(
        Object.entries(root).filter(([other]) => other !== key),
      );
      yield { label: `${at} - ${key}`, input: withoutKey };
      for (const variant of mutations(child, [...path, key])) {
        yield { label: variant.label, input: { ...root, [key]: variant.input } };
      }
    }
  } else if (Array.isArray(root)) {
    const items: readonly unknown[] = root;
    yield { label: `${at} + element`, input: [...items, items[0]] };
    yield { label: `${at} - element`, input: items.slice(1) };
    for (const [index, child] of items.entries()) {
      for (const variant of mutations(child, [...path, index])) {
        yield {
          label: variant.label,
          input: items.map((item, other) => (other === index ? variant.input : item)),
        };
      }
    }
  }
}

type Outcome = { success: true; data: unknown } | { success: false; paths: string[] };

function describeMismatch(mismatch: { label: string; legacy: Outcome; shared: Outcome }): string {
  const show = (result: Outcome) => (result.success ? 'ok' : JSON.stringify(result.paths));
  return `${mismatch.label}: legacy ${show(mismatch.legacy)}, shared ${show(mismatch.shared)}`;
}

function outcome(schema: SafeParser, input: unknown): Outcome {
  const result = schema.safeParse(input);
  if (result.success) return { success: true, data: result.data };
  const paths = result.error.issues.map((issue) => issue.path.map(String).join('.'));
  return { success: false, paths: [...new Set(paths)].sort() };
}

const pairs: { name: string; legacy: SafeParser; shared: SafeParser; fixture: unknown }[] = [
  {
    name: 'settings',
    legacy: await legacySchema('db/settingsSchema.ts', 'SettingsSchema'),
    shared: SettingsSchema,
    fixture: fixtures.settings,
  },
  {
    name: 'schedules',
    legacy: await legacySchema('db/schedulesSchema.ts', 'SchedulesSchema'),
    shared: SchedulesSchema,
    fixture: fixtures.schedules,
  },
  {
    name: 'services',
    legacy: await legacySchema('db/servicesSchema.ts', 'ServicesSchema'),
    shared: ServicesSchema,
    fixture: fixtures.services,
  },
  {
    name: 'device status',
    legacy: await legacySchema('routes/deviceStatus/deviceStatusSchema.ts', 'DeviceStatusSchema'),
    shared: DeviceStatusSchema,
    fixture: fixtures.deviceStatus,
  },
  {
    name: 'sleep record',
    legacy: await legacySchema('db/sleepRecordsSchema.ts', 'sleepRecordSchema'),
    shared: SleepRecordSchema,
    fixture: fixtures.sleepRecord,
  },
  {
    name: 'vitals record',
    legacy: await legacySchema('db/vitalsRecordSchema.ts', 'vitalsRecordSchema'),
    shared: VitalsRecordSchema,
    fixture: fixtures.vitalsRecord,
  },
  {
    name: 'movement record',
    legacy: await legacySchema('db/movementRecordSchema.ts', 'movementRecordSchema'),
    shared: MovementRecordSchema,
    fixture: fixtures.movementRecord,
  },
];

describe.each(pairs)('$name schema matches the legacy schema', ({ legacy, shared, fixture }) => {
  test('the fixture itself parses identically', () => {
    const result = outcome(shared, fixture);
    expect(result.success).toBe(true);
    expect(result).toEqual(outcome(legacy, fixture));
  });

  test('every mutation of the fixture parses identically', () => {
    const variants = [...mutations(fixture)];
    const mismatches = variants
      .map(({ label, input }) => ({
        label,
        legacy: outcome(legacy, input),
        shared: outcome(shared, input),
      }))
      .filter(
        (comparison) => JSON.stringify(comparison.legacy) !== JSON.stringify(comparison.shared),
      );
    expect(mismatches.map(describeMismatch)).toEqual([]);
    expect(variants.length).toBeGreaterThan(50);
  });
});

test('extra datetime shapes parse identically', async () => {
  const legacy = await legacySchema('db/sleepRecordsSchema.ts', 'sleepRecordSchema');
  // Offsets are what the old loader produced; both versions reject them (P2-7 owns the fix).
  for (const value of [
    '2026-11-02T06:10:00Z',
    '2026-11-02T06:10:00.123Z',
    '2026-11-01T22:10:00-08:00',
    '2026-11-02',
  ]) {
    const input = { ...fixtures.sleepRecord, entered_bed_at: value };
    expect(outcome(SleepRecordSchema, input), value).toEqual(outcome(legacy, input));
  }
});
