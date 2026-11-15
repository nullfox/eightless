import type { DailySchedule, Schedules, Settings, SideSettings } from '@free-sleep/shared';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { formatClockTime } from '@/lib/time';
import { renderWithApi, type ApiCall, type FakeResponses } from '@/test/renderWithApi';
import '@/test/resizeObserver';
import { useUiStore } from '@/state/uiStore';
import { SchedulePage } from './SchedulePage.tsx';
import { useScheduleDraft } from './scheduleStore.ts';

const sideSettings = (name: string): SideSettings => ({
  name,
  awayMode: false,
  scheduleOverrides: {
    temperatureSchedules: { disabled: false, expiresAt: '' },
    alarm: { disabled: false, timeOverride: '', expiresAt: '' },
  },
  taps: {
    doubleTap: { type: 'temperature', change: 'increment', amount: 1 },
    tripleTap: { type: 'temperature', change: 'decrement', amount: 1 },
    quadTap: {
      type: 'alarm',
      behavior: 'dismiss',
      snoozeDuration: 60,
      inactiveAlarmBehavior: 'none',
    },
  },
});

const settings: Settings = {
  id: 'test',
  timeZone: 'America/Los_Angeles',
  left: sideSettings('Ben'),
  right: sideSettings('Sam'),
  primePodDaily: { enabled: false, time: '14:00' },
  temperatureFormat: 'fahrenheit',
  rebootDaily: false,
  mySide: 'left',
  holdCapBaseline: false,
};

const night = (): DailySchedule => ({
  temperatures: { '23:00': 70, '03:00': 75 },
  alarm: {
    time: '06:30',
    enabled: true,
    vibrationIntensity: 50,
    vibrationPattern: 'rise',
    duration: 30,
    alarmTemperature: 80,
  },
  power: { on: '22:00', off: '07:00', onTemperature: 82, enabled: true },
});

const week = () => ({
  sunday: night(),
  monday: night(),
  tuesday: night(),
  wednesday: night(),
  thursday: night(),
  friday: night(),
  saturday: night(),
});
const schedules = (): Schedules => ({ left: week(), right: week() });

afterEach(() => {
  cleanup();
  useScheduleDraft.getState().discard();
  useUiStore.setState({ side: undefined });
});

function renderSchedule(responses: FakeResponses = {}) {
  return renderWithApi(<SchedulePage />, {
    route: '/schedules',
    responses: {
      'schedules.get': schedules(),
      'settings.get': settings,
      'schedules.save': (input: unknown) => input,
      'schedules.preview': [],
      'alarm.trigger': null,
      ...responses,
    },
  });
}

async function openMonday() {
  fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Monday' }));
  await waitFor(() => {
    expect(screen.getByRole('tab', { name: 'Monday' }).getAttribute('aria-selected')).toBe('true');
  });
}

const saves = (calls: ApiCall[]) =>
  calls.filter((call) => call.path === 'schedules.save').map((call) => call.input);

describe('SchedulePage', () => {
  test('editing a step marks the page dirty and saving sends the whole document', async () => {
    const { calls } = renderSchedule();
    await openMonday();
    expect(screen.queryByText('Unsaved changes')).toBeNull();

    const lower = screen.getByRole('button', {
      name: `Decrease Temperature at ${formatClockTime('23:00')}`,
    });
    fireEvent.click(lower);
    fireEvent.click(lower);
    expect(screen.getByText('Unsaved changes')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const expected = schedules();
    expected.left.monday.temperatures['23:00'] = 68;
    await waitFor(() => {
      expect(saves(calls)).toEqual([expected]);
    });
    await waitFor(() => {
      expect(screen.queryByText('Unsaved changes')).toBeNull();
    });
  });

  test('moving a step changes its time on blur', async () => {
    const { calls } = renderSchedule();
    await openMonday();
    const time = screen.getByLabelText(`Time of the ${formatClockTime('03:00')} step`);
    fireEvent.change(time, { target: { value: '04:15' } });
    fireEvent.blur(time);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(saves(calls)).toHaveLength(1);
    });
    const [saved] = saves(calls);
    expect(saved).toMatchObject({
      left: { monday: { temperatures: { '23:00': 70, '04:15': 75 } } },
    });
  });

  test('equal power on and off times block saving', async () => {
    const { calls } = renderSchedule();
    await openMonday();
    fireEvent.change(screen.getByLabelText('Turns off'), { target: { value: '22:00' } });
    expect(screen.getByText('Power on and off must be different times.')).toBeDefined();
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveProperty('disabled', true);
    fireEvent.click(save);
    expect(saves(calls)).toEqual([]);
  });

  test('discard returns to the saved schedule', async () => {
    renderSchedule();
    await openMonday();
    fireEvent.click(screen.getByRole('switch', { name: 'Power schedule' }));
    expect(screen.getByText('Unsaved changes')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(
      screen.getByRole('switch', { name: 'Power schedule' }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  test('a day can be copied to the weekend nights', async () => {
    const { calls } = renderSchedule();
    await openMonday();
    fireEvent.change(screen.getByLabelText('Turns on'), { target: { value: '21:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fri–Sat nights' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy Monday to 2 days' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(saves(calls)).toHaveLength(1);
    });
    const [saved] = saves(calls);
    const power = { on: '21:30', off: '07:00', onTemperature: 82, enabled: true };
    expect(saved).toMatchObject({
      left: { monday: { power }, friday: { power }, saturday: { power }, tuesday: night() },
    });
  });

  test('test alarm vibrates with the day settings for 10 seconds', async () => {
    const { calls } = renderSchedule();
    await openMonday();
    fireEvent.click(screen.getByRole('button', { name: 'Test alarm' }));
    await waitFor(() => {
      expect(
        calls.filter((call) => call.path === 'alarm.trigger').map((call) => call.input),
      ).toEqual([
        {
          side: 'left',
          vibrationIntensity: 50,
          vibrationPattern: 'rise',
          duration: 10,
          force: true,
        },
      ]);
    });
    expect(await screen.findByText('Alarm running now…')).toBeDefined();
  });

  test('leaving with unsaved changes asks first', async () => {
    const { router } = renderSchedule();
    await openMonday();
    fireEvent.click(screen.getByRole('switch', { name: 'Power schedule' }));

    await act(() => router.navigate('/sleep'));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect(router.state.location.pathname).toBe('/schedules');
    expect(screen.getByText('Unsaved changes')).toBeDefined();

    await act(() => router.navigate('/sleep'));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sleep');
    });
    expect(useScheduleDraft.getState().draft).toBeUndefined();
  });

  test('the night strip draws one block per target, labelled where there is room', async () => {
    renderSchedule();
    await openMonday();
    // 10 PM to 7 AM: 82° for 60 minutes, then 70° and 75° for 240 minutes each.
    const strip = screen.getByRole('img', {
      name: `82°F from ${formatClockTime('22:00')}, 70°F from ${formatClockTime('23:00')}, 75°F from ${formatClockTime('03:00')}, until ${formatClockTime('07:00')}.`,
    });
    const blocks = [...strip.children].filter((block) => block instanceof HTMLElement);
    expect(blocks.map((block) => block.style.flexGrow)).toEqual(['60', '240', '240']);
    // 60 of 540 minutes is too narrow for labels; the others show temperature and time.
    expect(blocks.map((block) => block.textContent)).toEqual([
      '',
      `70°${formatClockTime('23:00')}`,
      `75°${formatClockTime('03:00')}`,
    ]);
  });

  test('day dots are dim on days whose power schedule is off', async () => {
    const stored = schedules();
    stored.left.tuesday.power.enabled = false;
    renderSchedule({ 'schedules.get': stored });
    await openMonday();
    // The dot dims with opacity-20.
    const dot = (name: string) =>
      screen.getByRole('tab', { name }).querySelector('.opacity-20') !== null;
    expect(dot('Monday')).toBe(false);
    expect(dot('Tuesday')).toBe(true);

    fireEvent.click(screen.getByRole('switch', { name: 'Power schedule' }));
    expect(dot('Monday')).toBe(true);
  });
});
