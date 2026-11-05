import type {
  MovementRecord,
  SleepRecordResult,
  VitalsRecord,
  VitalsSummary,
} from '@free-sleep/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { settingsFixture } from '@/test/podFixtures';
import type { ApiCall } from '@/test/renderWithApi';
import { renderWithApi } from '@/test/renderWithApi';
import { DataPage } from './DataPage.tsx';

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(cleanup);

// jsdom has no ResizeObserver; the charts' responsive containers use one.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

// 10:30 PM to 6:45 AM in New York (settingsFixture.timeZone).
const ENTERED = Date.parse('2026-11-04T03:30:00Z') / 1000;
const LEFT = Date.parse('2026-11-04T11:45:00Z') / 1000;

const sleepList: SleepRecordResult[] = [
  { status: 'invalid', id: 7, reason: 'present_intervals: Invalid input' },
  {
    status: 'valid',
    record: {
      id: 12,
      side: 'left',
      enteredBedAt: ENTERED,
      leftBedAt: LEFT,
      sleepPeriodSeconds: LEFT - ENTERED,
      timesExitedBed: 1,
      presentIntervals: [[ENTERED, LEFT]],
      notPresentIntervals: [],
    },
  },
];
const vitals: VitalsRecord[] = [
  { id: 1, side: 'left', timestamp: ENTERED, heartRate: 60, hrv: 0, breathingRate: 14 },
  { id: 2, side: 'left', timestamp: ENTERED + 300, heartRate: 58, hrv: 45, breathingRate: 0 },
];
const summary: VitalsSummary = {
  avgHeartRate: 59,
  minHeartRate: 58,
  maxHeartRate: 60,
  avgHRV: null,
  avgBreathingRate: 14,
};
const movement: MovementRecord[] = [
  { id: 1, side: 'left', timestamp: ENTERED, totalMovement: 100 },
  { id: 2, side: 'left', timestamp: ENTERED + 600, totalMovement: 950 },
];

const responses = {
  'settings.get': settingsFixture,
  'metrics.sleep.list': sleepList,
  'metrics.sleep.updateWindow': sleepList[1],
  'metrics.sleep.delete': null,
  'metrics.vitals.list': vitals,
  'metrics.vitals.summary': summary,
  'metrics.movement.list': movement,
  'system.logFiles': [
    { name: 'free-sleep.log', modifiedAt: LEFT },
    { name: 'older.log', modifiedAt: ENTERED },
  ],
  'system.logs': (input: unknown) => ({
    text:
      typeof input === 'object' && input !== null && 'name' in input && input.name === 'older.log'
        ? 'old line'
        : 'first line\nlatest line',
    truncated: false,
  }),
};

const renderData = (route: string) =>
  renderWithApi(
    <Routes>
      <Route path="data/*" element={<DataPage />} />
    </Routes>,
    { responses, route },
  );

const inputsOf = (calls: ApiCall[], path: string) =>
  calls.filter((call) => call.path === path).map((call) => call.input);

test('shows a valid sleep record with its vitals and an invalid one with its id and reason', async () => {
  const { calls } = renderData('/data/sleep');

  const unreadable = await screen.findByRole('list', { name: 'Unreadable sleep records' });
  expect(within(unreadable).getByText('Record 7: present_intervals: Invalid input')).toBeDefined();

  expect(await screen.findByText('Sleep summary')).toBeDefined();
  expect(screen.getByText('10:30 PM')).toBeDefined();
  expect(screen.getByText('6:45 AM')).toBeDefined();
  expect(screen.getByText('8h 15m')).toBeDefined();
  expect(screen.getByText('1 time')).toBeDefined();
  expect(
    screen.getByRole('button', { name: 'Tuesday night, 10:30 PM to 6:45 AM', pressed: true }),
  ).toBeDefined();

  // Summary values that are null show a dash, not 0.
  expect(await screen.findByText('No data')).toBeDefined();
  expect(screen.getByText('Heart rate data has been validated', { exact: false })).toBeDefined();
  expect(screen.getByText('HRV accuracy has not been verified.')).toBeDefined();

  expect(inputsOf(calls, 'metrics.vitals.list')).toEqual([
    { side: 'left', from: ENTERED, to: LEFT },
  ]);
});

test('the movement chart is labelled as movement level with the 200 and 900 thresholds', async () => {
  renderData('/data/sleep');
  expect(await screen.findByRole('heading', { name: 'Movement level' })).toBeDefined();
  const levels = screen.getByRole('list', { name: 'Movement levels' });
  expect(
    within(levels)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['Low under 200', 'Medium 200 to 899', 'High 900 or more']);
  expect(screen.getByText(/not a sleep stage/)).toBeDefined();
  expect(screen.queryByText(/REM/)).toBeNull();
});

test('editing the in-bed window sends epoch seconds from Pod-local times', async () => {
  const { calls } = renderData('/data/sleep');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit sleep record' }));

  const entered = screen.getByLabelText('Entered bed at');
  expect(entered).toHaveProperty('value', '2026-11-03T22:30');
  fireEvent.change(entered, { target: { value: '2026-11-03T23:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(inputsOf(calls, 'metrics.sleep.updateWindow')).toEqual([
      { id: 12, enteredBedAt: ENTERED + 1800, leftBedAt: LEFT },
    ]);
  });
});

test('deleting a record asks first', async () => {
  const { calls } = renderData('/data/sleep');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete sleep record' }));
  expect(inputsOf(calls, 'metrics.sleep.delete')).toEqual([]);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => {
    expect(inputsOf(calls, 'metrics.sleep.delete')).toEqual([{ id: 12 }]);
  });
});

test('logs list the files and show the tail of the newest, then of the chosen one', async () => {
  const { calls } = renderData('/data/logs');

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
  expect(inputsOf(calls, 'system.logs')).toContainEqual({ name: 'older.log' });
});
