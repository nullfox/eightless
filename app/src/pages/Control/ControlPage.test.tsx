import type { DeviceStatus, Settings, SideSettings, SideStatus } from '@free-sleep/shared';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { clockTimeAt, formatTime } from '@/lib/time';
import { renderWithApi, type ApiCall, type FakeResponses } from '@/test/renderWithApi';
import '@/test/resizeObserver';
import { ControlPage } from './ControlPage.tsx';
import { TAP_BATCH_MS } from './TemperatureControl.tsx';

const TIME_ZONE = 'America/Los_Angeles';

const sideSettings = (name: string, awayMode = false): SideSettings => ({
  name,
  awayMode,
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

const settings = (overrides: Partial<Settings> = {}): Settings => ({
  id: 'test',
  timeZone: TIME_ZONE,
  left: sideSettings('Ben'),
  right: sideSettings('Sam'),
  primePodDaily: { enabled: false, time: '14:00' },
  temperatureFormat: 'fahrenheit',
  rebootDaily: false,
  mySide: 'left',
  ...overrides,
});

const sideStatus = (overrides: Partial<SideStatus> = {}): SideStatus => ({
  currentTemperatureLevel: 0,
  currentTemperatureF: 72,
  targetTemperatureF: 80,
  secondsRemaining: 3600,
  isOn: true,
  isAlarmVibrating: false,
  ...overrides,
});

const status = (overrides: Partial<DeviceStatus> = {}): DeviceStatus => ({
  left: sideStatus(),
  right: sideStatus({ isOn: false, targetTemperatureF: 75 }),
  waterLevel: 'true',
  isPriming: false,
  settings: { v: 1, gainLeft: 400, gainRight: 400, ledBrightness: 0 },
  coverVersion: 'Pod 4',
  hubVersion: 'Pod 4',
  freeSleep: { version: '3.0.0', branch: 'main' },
  wifiStrength: 50,
  ...overrides,
});

function renderControl(responses: FakeResponses = {}) {
  return renderWithApi(<ControlPage />, {
    responses: {
      'device.status': status(),
      'settings.get': settings(),
      'schedules.preview': [],
      'services.get': { biometrics: { enabled: false }, sentryLogging: { enabled: false } },
      'device.setSide': null,
      'device.clearAlarm': null,
      'alarm.setOverride': settings(),
      ...responses,
    },
  });
}

afterEach(cleanup);

const mutations = (calls: ApiCall[], path: string) =>
  calls.filter((call) => call.path === path).map((call) => call.input);

describe('ControlPage', () => {
  test('shows target, current temperature and the other side', async () => {
    renderControl();
    const slider = await screen.findByRole('slider', { name: 'Target temperature' });
    expect(slider.getAttribute('aria-valuenow')).toBe('80');
    expect(slider.getAttribute('aria-valuetext')).toBe('80°F');
    expect(screen.getByText('Warming to')).toBeDefined();
    expect(screen.getByText('Currently 72°F')).toBeDefined();
    expect(screen.getByText('Active')).toBeDefined();
    const sam = screen.getByRole('radio', { name: /Sam/ });
    expect(within(sam).getByText('Off')).toBeDefined();
  });

  test('keyboard changes preview on the slider and send one update on release', async () => {
    const { calls } = renderControl();
    const slider = await screen.findByRole('slider', { name: 'Target temperature' });
    fireEvent.keyDown(slider, { key: 'ArrowUp' });
    fireEvent.keyDown(slider, { key: 'ArrowUp' });
    expect(slider.getAttribute('aria-valuenow')).toBe('82');
    expect(mutations(calls, 'device.setSide')).toEqual([]);
    fireEvent.keyUp(slider, { key: 'ArrowUp' });
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([
        { side: 'left', targetTemperatureF: 82 },
      ]);
    });
  });

  test('Home and End jump to the limits', async () => {
    const { calls } = renderControl();
    const slider = await screen.findByRole('slider', { name: 'Target temperature' });
    fireEvent.keyDown(slider, { key: 'End' });
    fireEvent.keyUp(slider, { key: 'End' });
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([
        { side: 'left', targetTemperatureF: 110 },
      ]);
    });
  });

  test('the + and - buttons show each tap at once and send one change 2 s after the last', async () => {
    const { calls } = renderControl();
    const increase = await screen.findByRole('button', { name: 'Increase temperature' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(increase);
      fireEvent.click(increase);
      fireEvent.click(screen.getByRole('button', { name: 'Decrease temperature' }));
      fireEvent.click(increase);
      expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('82');
      act(() => {
        vi.advanceTimersByTime(TAP_BATCH_MS - 1);
      });
      expect(mutations(calls, 'device.setSide')).toEqual([]);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      await waitFor(() => {
        expect(mutations(calls, 'device.setSide')).toEqual([
          { side: 'left', targetTemperatureF: 82 },
        ]);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test('the power button turns the side off at once and tells the Pod', async () => {
    const { calls } = renderControl();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    expect(await screen.findByRole('button', { name: 'Turn on' })).toBeDefined();
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([{ side: 'left', isOn: false }]);
    });
  });

  test('away mode disables the dial and hides the power button', async () => {
    renderControl({ 'settings.get': settings({ left: sideSettings('Ben', true) }) });
    expect(
      await screen.findByText('This side is in away mode, temperature control is unavailable.'),
    ).toBeDefined();
    expect(screen.getByRole('slider').getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByRole('button', { name: /Turn (on|off)/ })).toBeNull();
  });

  test('low water and priming are shown', async () => {
    renderControl({ 'device.status': status({ waterLevel: 'false', isPriming: true }) });
    expect(
      await screen.findByText('The water tank is low or empty. Refill the water tank.'),
    ).toBeDefined();
    expect(screen.getByText('The Pod is priming.')).toBeDefined();
  });

  test("tonight's alarm can be skipped", async () => {
    const alarmAt = Math.floor(Date.now() / 1000) + 8 * 3600;
    const { calls } = renderControl({
      'schedules.preview': [
        {
          key: 'alarm:left',
          at: alarmAt,
          kind: 'alarm',
          side: 'left',
          vibrationIntensity: 50,
          vibrationPattern: 'rise',
          durationSeconds: 30,
        },
      ],
    });
    expect(
      await screen.findByRole('button', {
        name: `Alarm at ${formatTime(alarmAt, TIME_ZONE)}, change tonight's time`,
      }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Skip tonight' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    await waitFor(() => {
      expect(mutations(calls, 'alarm.setOverride')).toEqual([
        { side: 'left', mode: 'skip', time: clockTimeAt(alarmAt, TIME_ZONE) },
      ]);
    });
  });

  test('a vibrating alarm can be dismissed', async () => {
    let vibrating = true;
    const { calls } = renderControl({
      'device.status': () => status({ left: sideStatus({ isAlarmVibrating: vibrating }) }),
      'device.clearAlarm': () => {
        vibrating = false;
        return null;
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss alarm' }));
    await waitFor(() => {
      expect(mutations(calls, 'device.clearAlarm')).toEqual([{ side: 'left' }]);
    });
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
  });
});
