import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import {
  healthFixture,
  healthHistoryFixture,
  servicesFixture,
  settingsFixture,
} from '@/test/podFixtures';
import { renderWithApi } from '@/test/renderWithApi';
import { StatusPage } from './StatusPage.tsx';

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(cleanup);

const bootSample = (
  at: number,
  uptimeSeconds: number,
  serverRssBytes: number,
  flashWrittenBytes: number,
) => ({
  at,
  reason: 'interval',
  bootId: 'boot-b',
  uptimeSeconds,
  memAvailableBytes: 210_000_000,
  serverRssBytes,
  load1m: 0.3,
  diskFreeBytes: 3_200_000_000,
  frankenReconnects: 2,
  statusReadFailures: 5,
  flashWrittenBytes,
  flashLifeUsed: 2,
  flashPreEol: 1,
});

const responses = {
  'system.health': healthFixture,
  'system.healthHistory': healthHistoryFixture,
  'system.currentBoot': {
    first: bootSample(1_793_700_000, 60, 80_000_000, 100_000_000),
    latest: bootSample(1_793_980_000, 280_060, 95_000_000, 2_900_000_000),
  },
  'services.get': servicesFixture,
  'settings.get': settingsFixture,
  'jobs.run': { started: true },
};

test('renders each health component and the overall status', async () => {
  renderWithApi(<StatusPage />, { responses });

  const list = await screen.findByRole('list', { name: 'Health components' });
  const rows = within(list).getAllByRole('listitem');
  expect(rows).toHaveLength(3);
  expect(within(rows[2] ?? list).getByText('wifi')).toBeDefined();
  expect(within(rows[2] ?? list).getByText('Degraded')).toBeDefined();
  expect(within(list).getByText('no active Wi-Fi network reported')).toBeDefined();
  expect(within(list).getAllByText(/^Since /)).toHaveLength(1);

  const overall = screen.getByText('Overall');
  expect(within(overall).getByText('Degraded')).toBeDefined();
});

test('lists biometrics jobs and runs one on demand', async () => {
  const { calls } = renderWithApi(<StatusPage />, { responses });

  const jobs = await screen.findByRole('list', { name: 'Biometrics jobs' });
  expect(within(jobs).getAllByRole('listitem')).toHaveLength(6);
  expect(screen.getByText('Error: no data')).toBeDefined();

  fireEvent.click(screen.getByRole('button', { name: 'Run Calibration job - Right' }));
  await waitFor(() => {
    expect(calls.find((call) => call.path === 'jobs.run')?.input).toEqual({
      job: 'calibrate',
      side: 'right',
    });
  });
});

test('shows how the Pod has held up since boot', async () => {
  renderWithApi(<StatusPage />, { responses });

  const section = (await screen.findByRole('heading', { name: 'Since boot' })).parentElement;
  if (!section) throw new Error('since boot section missing');
  await within(section).findByText('3d 5h');
  expect(within(section).getByText('95 MB')).toBeDefined();
  expect(within(section).getByText('(after boot 80 MB)')).toBeDefined();
  expect(within(section).getByText('2')).toBeDefined();
  expect(within(section).getByText('5')).toBeDefined();
  expect(within(section).getByText('3.2 GB')).toBeDefined();
  // 2,800 MB written in the 280,000 s between the boot's first and latest samples.
  expect(within(section).getByText('864 MB a day')).toBeDefined();
  expect(within(section).getByText('(2,900 MB since boot)')).toBeDefined();
  expect(within(section).getByText('10-20% used')).toBeDefined();
});

test('waits for an hour of samples before giving a flash write rate', async () => {
  const boot = responses['system.currentBoot'];
  const latest = { ...boot.latest, at: boot.first.at + 59 * 60 };
  renderWithApi(<StatusPage />, {
    responses: { ...responses, 'system.currentBoot': { first: boot.first, latest } },
  });
  expect(await screen.findByText('measuring')).toBeDefined();
});

test('says so before the first sample', async () => {
  renderWithApi(<StatusPage />, { responses: { ...responses, 'system.currentBoot': null } });
  expect(await screen.findByText('No samples yet.')).toBeDefined();
});

test('shows the last 24 hours per component and the incidents in them', async () => {
  renderWithApi(<StatusPage />, { responses });

  const strips = await screen.findByRole('list', { name: 'Component history' });
  expect(within(strips).getAllByRole('listitem')).toHaveLength(1);
  expect(within(strips).getByRole('img', { name: /^wifi: degraded for/ })).toBeDefined();
  expect(screen.getByText('1 other component running all day')).toBeDefined();

  const incidents = screen.getByRole('list', { name: 'Incidents' });
  expect(within(incidents).getByText(/still going on/)).toBeDefined();
});

test('says how long ago a component last produced output', async () => {
  renderWithApi(<StatusPage />, { responses });
  await screen.findByRole('list', { name: 'Health components' });
  await waitFor(() => {
    expect(screen.getAllByText(/^Last output /)).toHaveLength(1);
  });
});
