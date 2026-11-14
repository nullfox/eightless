import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { overlayFixture } from '@/test/podFixtures';
import { renderWithApi } from '@/test/renderWithApi';
import { ScheduleOverlay } from './ScheduleOverlay.tsx';

afterEach(cleanup);

const render = () =>
  renderWithApi(<ScheduleOverlay timeZone="America/New_York" temperatureFormat="fahrenheit" />, {
    responses: { 'schedules.overlay': overlayFixture },
  });

test('shows last night and tonight, the schedule against who was in bed', async () => {
  render();
  const lastNight = await screen.findByRole('region', { name: 'Last night' });
  expect(
    within(lastNight).getByRole('img', { name: 'Scheduled on 10:00 PM to 7:00 AM' }),
  ).toBeDefined();
  expect(within(lastNight).getByRole('img', { name: 'In bed 11:30 PM to 7:00 AM' })).toBeDefined();
  const tonight = screen.getByRole('region', { name: 'Tonight' });
  expect(within(tonight).queryByRole('list')).toBeNull();
});

test('says where the night differed from the schedule, and for how long', async () => {
  render();
  const list = await screen.findByRole('list', {
    name: 'Last night: differences from the schedule',
  });
  expect(within(list).getByText(/^Bed on, nobody in it · 1h 30m/)).toBeDefined();
});

test('a night with no scheduled time says so', async () => {
  renderWithApi(<ScheduleOverlay timeZone="America/New_York" temperatureFormat="fahrenheit" />, {
    responses: {
      'schedules.overlay': overlayFixture.map((night) => ({
        ...night,
        scheduledOn: [],
        steps: [],
        inBed: [],
        flags: [],
      })),
    },
  });
  const lastNight = await screen.findByRole('region', { name: 'Last night' });
  expect(within(lastNight).getByRole('img', { name: 'Not scheduled on' })).toBeDefined();
  expect(within(lastNight).getByRole('img', { name: 'Nobody in bed' })).toBeDefined();
});
