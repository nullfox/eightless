import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// The store reads the saved side once, when the module loads.
async function freshStore() {
  vi.resetModules();
  const { useUiStore } = await import('./uiStore.ts');
  return useUiStore;
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
});

test('the selected side is saved and comes back after a reload', async () => {
  (await freshStore()).getState().setSide('right');
  expect(localStorage.getItem('side')).toBe('right');
  expect((await freshStore()).getState().side).toBe('right');
});

test('a side saved by the old app carries over', async () => {
  localStorage.setItem('side', 'right');
  expect((await freshStore()).getState().side).toBe('right');
});

test('a missing or unknown saved side falls back to left', async () => {
  expect((await freshStore()).getState().side).toBe('left');
  localStorage.setItem('side', 'middle');
  expect((await freshStore()).getState().side).toBe('left');
});
