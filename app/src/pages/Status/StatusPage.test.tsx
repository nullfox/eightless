import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { healthFixture, servicesFixture, settingsFixture } from '@/test/podFixtures';
import { renderWithApi } from '@/test/renderWithApi';
import { StatusPage } from './StatusPage.tsx';

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(cleanup);

const responses = {
  'system.health': healthFixture,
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
  expect(screen.getByText('no active Wi-Fi network reported')).toBeDefined();
  expect(screen.getAllByText(/^Since /)).toHaveLength(1);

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
