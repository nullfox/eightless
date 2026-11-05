import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { renderWithApi } from '@/test/renderWithApi';
import { LogsPage } from './LogsPage.tsx';

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(cleanup);

const responses = {
  'system.logFiles': [
    { name: 'free-sleep.log', modifiedAt: 1_793_800_000 },
    { name: 'older.log', modifiedAt: 1_793_700_000 },
  ],
  'system.logs': (input: unknown) => ({
    text:
      typeof input === 'object' && input !== null && 'name' in input && input.name === 'older.log'
        ? 'old line'
        : 'first line\nlatest line',
    truncated: false,
  }),
};

test('logs list the files and show the tail of the newest, then of the chosen one', async () => {
  const { calls } = renderWithApi(<LogsPage />, { responses, route: '/settings/logs' });

  const tail = await screen.findByLabelText('Contents of free-sleep.log');
  expect(tail.textContent).toBe('first line\nlatest line');

  const picker = screen.getByLabelText('Log file');
  expect(
    within(picker)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['free-sleep.log', 'older.log']);
  fireEvent.change(picker, { target: { value: 'older.log' } });
  expect((await screen.findByLabelText('Contents of older.log')).textContent).toBe('old line');
  expect(
    calls.filter((call) => call.path === 'system.logs').map((call) => call.input),
  ).toContainEqual({ name: 'older.log' });
});

test('links back to Settings', async () => {
  renderWithApi(<LogsPage />, { responses, route: '/settings/logs' });
  const back = await screen.findByRole('link', { name: 'Settings' });
  expect(back.getAttribute('href')).toBe('/settings');
});
