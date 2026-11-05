import { SettingsSchema, SettingsUpdateSchema, type Settings } from '@free-sleep/shared';
import { getSettings, saveSettings } from '../db/repositories/settings.ts';
import type { ApiDeps } from './deps.ts';
import { protectedProcedure, publicProcedure, router } from './trpc.ts';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Objects merge key by key; anything else in `patch` replaces. Taps replace whole (they are unions). */
function mergeDeep(base: unknown, patch: unknown, path: readonly string[] = []): unknown {
  if (!isPlainObject(base) || !isPlainObject(patch) || path.at(-2) === 'taps') return patch;
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) merged[key] = mergeDeep(base[key], value, [...path, key]);
  }
  return merged;
}

/** Applies a partial update to the stored settings document, validates and saves it. */
export function updateSettings(deps: ApiDeps, update: unknown): Settings {
  const merged = SettingsSchema.parse(mergeDeep(getSettings(deps.db), update));
  saveSettings(deps.db, merged);
  deps.scheduler?.markEdited();
  return merged;
}

export function createSettingsRouter(deps: ApiDeps) {
  return router({
    get: publicProcedure.query(() => getSettings(deps.db)),
    update: protectedProcedure
      .input(SettingsUpdateSchema)
      .mutation(({ input }) => updateSettings(deps, input)),
  });
}
