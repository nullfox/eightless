import type { DeviceStatus, Settings, SideSettings, SideStatus } from '@free-sleep/shared';
import { focusManager } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { clockTimeAt, formatTime } from '@/lib/time';
import { useUiStore } from '@/state/uiStore';
import { AppShell } from '@/components/AppShell';
import { healthFixture } from '@/test/podFixtures';
import { renderWithApi, type ApiCall, type FakeResponses } from '@/test/renderWithApi';
import '@/test/resizeObserver';
import { ControlPage } from './ControlPage.tsx';
import { TAP_BATCH_MS } from './TemperatureControl.tsx';
import { CONFIRM_TIMEOUT_MS } from '@/lib/deviceStatus';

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
  holdCapBaseline: false,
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

function renderControl(responses: FakeResponses = {}, ui: ReactNode = <ControlPage />) {
  return renderWithApi(ui, {
    responses: {
      'device.status': status(),
      'settings.get': settings(),
      'schedules.preview': [],
      'services.get': { biometrics: { enabled: false }, sentryLogging: { enabled: false } },
      'device.setSide': null,
      'device.clearAlarm': null,
      'alarm.setOverride': settings(),
      'settings.update': settings(),
      'system.health': healthFixture,
      ...responses,
    },
  });
}

afterEach(() => {
  cleanup();
  useUiStore.setState({ side: undefined });
});

// jsdom has no pointer capture; the ruler only needs the calls to exist.
Element.prototype.setPointerCapture = () => undefined;
Element.prototype.releasePointerCapture = () => undefined;

const bedSides = () => screen.getByRole('group', { name: 'Bed side' });

const mutations = (calls: ApiCall[], path: string) =>
  calls.filter((call) => call.path === path).map((call) => call.input);

describe('ControlPage', () => {
  test('shows target, bed temperature and both sides', async () => {
    renderControl();
    const slider = await screen.findByRole('slider', { name: 'Target temperature' });
    expect(slider.getAttribute('aria-valuenow')).toBe('80');
    expect(slider.getAttribute('aria-valuetext')).toBe('80°F');
    expect(screen.getByText('Warming to')).toBeDefined();
    expect(screen.getByText('Bed is 72°')).toBeDefined();
    const ben = within(bedSides()).getByRole('button', { name: /Ben/ });
    expect(ben.getAttribute('aria-pressed')).toBe('true');
    expect(within(ben).getByText('80° warming')).toBeDefined();
    expect(within(ben).getByText('(my side)')).toBeDefined();
    const sam = within(bedSides()).getByRole('button', { name: /Sam/ });
    expect(within(sam).getByText('Off')).toBeDefined();
  });

  test('tapping the other side selects it', async () => {
    renderControl();
    await screen.findByRole('slider', { name: 'Target temperature' });
    fireEvent.click(within(bedSides()).getByRole('button', { name: /Sam/ }));
    const slider = await screen.findByRole('slider', { name: 'Target temperature' });
    await waitFor(() => {
      expect(slider.getAttribute('aria-valuenow')).toBe('75');
    });
    expect(slider.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Standby')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeDefined();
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

  test('PageUp and PageDown move by 5', async () => {
    const { calls } = renderControl();
    const slider = await screen.findByRole('slider', { name: 'Target temperature' });
    fireEvent.keyDown(slider, { key: 'PageUp' });
    fireEvent.keyDown(slider, { key: 'PageUp' });
    fireEvent.keyDown(slider, { key: 'PageDown' });
    expect(slider.getAttribute('aria-valuenow')).toBe('85');
    fireEvent.keyUp(slider, { key: 'PageDown' });
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([
        { side: 'left', targetTemperatureF: 85 },
      ]);
    });
  });

  test('dragging the ruler previews each degree and sends one change on release', async () => {
    const { calls } = renderControl();
    const ruler = await screen.findByRole('slider', { name: 'Target temperature' });
    fireEvent.pointerDown(ruler, { pointerId: 1, clientX: 200 });
    // The scale follows the finger: moving it left brings warmer degrees to the centre.
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 176 });
    expect(ruler.getAttribute('aria-valuenow')).toBe('82');
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 140 });
    expect(ruler.getAttribute('aria-valuenow')).toBe('85');
    expect(mutations(calls, 'device.setSide')).toEqual([]);
    fireEvent.pointerUp(ruler, { pointerId: 1, clientX: 140 });
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([
        { side: 'left', targetTemperatureF: 85 },
      ]);
    });
  });

  test('dragging the ruler replaces taps that are still waiting', async () => {
    const { calls } = renderControl();
    const ruler = await screen.findByRole('slider', { name: 'Target temperature' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Increase temperature' }));
      fireEvent.pointerDown(ruler, { pointerId: 1, clientX: 200 });
      fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 236 });
      fireEvent.pointerUp(ruler, { pointerId: 1, clientX: 236 });
      act(() => {
        vi.advanceTimersByTime(TAP_BATCH_MS);
      });
      await waitFor(() => {
        expect(mutations(calls, 'device.setSide')).toEqual([
          { side: 'left', targetTemperatureF: 78 },
        ]);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test('the ruler does nothing while the side is off', async () => {
    const { calls } = renderControl({
      'device.status': status({ left: sideStatus({ isOn: false }) }),
    });
    const ruler = await screen.findByRole('slider', { name: 'Target temperature' });
    expect(ruler.getAttribute('aria-disabled')).toBe('true');
    fireEvent.keyDown(ruler, { key: 'ArrowUp' });
    fireEvent.keyUp(ruler, { key: 'ArrowUp' });
    fireEvent.pointerDown(ruler, { pointerId: 1, clientX: 200 });
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 100 });
    fireEvent.pointerUp(ruler, { pointerId: 1, clientX: 100 });
    expect(ruler.getAttribute('aria-valuenow')).toBe('80');
    expect(screen.getByText('Off', { selector: 'p' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Increase temperature' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(mutations(calls, 'device.setSide')).toEqual([]);
  });

  test('a preset sets the target, and the matching preset is selected', async () => {
    const { calls } = renderControl();
    await screen.findByRole('slider', { name: 'Target temperature' });
    expect(screen.getByRole('button', { name: /Neutral/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: /Cool/ }));
    expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('62');
    expect(screen.getByRole('button', { name: /Cool/ }).getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([
        { side: 'left', targetTemperatureF: 62 },
      ]);
    });
  });

  test('a preset turns an off side on in the same change', async () => {
    const { calls } = renderControl({
      'device.status': status({ left: sideStatus({ isOn: false }) }),
      'settings.get': settings({ temperatureFormat: 'celsius' }),
    });
    // 95 °F shown in °C.
    fireEvent.click(await screen.findByRole('button', { name: /^35°\s*Warm$/ }));
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([
        { side: 'left', isOn: true, targetTemperatureF: 95 },
      ]);
    });
  });

  test("tonight's strip shows the next power change and opens the schedule", async () => {
    const now = Math.floor(Date.now() / 1000);
    const offAt = now + 6 * 3600;
    const changeAt = now + 2 * 3600;
    const { router } = renderControl({
      'schedules.preview': [
        { key: 'temp:left', at: changeAt, kind: 'set-temperature', side: 'left', temperatureF: 62 },
        { key: 'off:right', at: now + 3600, kind: 'power-off', side: 'right' },
        { key: 'off:left', at: offAt, kind: 'power-off', side: 'left' },
      ],
    });
    const strip = await screen.findByRole('link', {
      name: `Off at ${formatTime(offAt, TIME_ZONE)} · 62° at ${formatTime(changeAt, TIME_ZONE)}`,
    });
    fireEvent.click(strip);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/schedules');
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

  test('a change keeps showing until the Pod reports it, not snapping back to the old target', async () => {
    // The real Pod reports a new target a moment after it accepts it, so the status read right
    // after a change can still carry the old target.
    let podTargetF = 80;
    const { calls, queryClient } = renderControl({
      'device.status': () => status({ left: sideStatus({ targetTemperatureF: podTargetF }) }),
    });
    const slider = await screen.findByRole('slider', { name: 'Target temperature' });
    fireEvent.keyDown(slider, { key: 'ArrowUp' });
    fireEvent.keyUp(slider, { key: 'ArrowUp' });
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([
        { side: 'left', targetTemperatureF: 81 },
      ]);
    });
    // The change finished and the status was read again, still with the old target.
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0);
      expect(calls.filter((call) => call.path === 'device.status').length).toBeGreaterThan(1);
    });
    expect(slider.getAttribute('aria-valuenow')).toBe('81');

    podTargetF = 81;
    await act(() => queryClient.invalidateQueries());
    expect(slider.getAttribute('aria-valuenow')).toBe('81');

    // Once the Pod has reported it, the Pod's target shows again (a schedule changing it, say).
    podTargetF = 70;
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => {
      expect(slider.getAttribute('aria-valuenow')).toBe('70');
    });
  });

  test("a change the Pod never reports gives way to the Pod's target", async () => {
    const { calls, queryClient } = renderControl();
    const slider = await screen.findByRole('slider', { name: 'Target temperature' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.keyDown(slider, { key: 'ArrowUp' });
      fireEvent.keyUp(slider, { key: 'ArrowUp' });
      await waitFor(() => {
        expect(mutations(calls, 'device.setSide')).toEqual([
          { side: 'left', targetTemperatureF: 81 },
        ]);
        expect(queryClient.isMutating()).toBe(0);
      });
      expect(slider.getAttribute('aria-valuenow')).toBe('81');
      act(() => {
        vi.advanceTimersByTime(CONFIRM_TIMEOUT_MS);
      });
      expect(slider.getAttribute('aria-valuenow')).toBe('80');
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

  test('a side turned off stays off on screen until the Pod reports it, not snapping back', async () => {
    // As with a new target, the status read right after the change can still say "on".
    let podIsOn = true;
    const { calls, queryClient } = renderControl({
      'device.status': () => status({ left: sideStatus({ isOn: podIsOn }) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([{ side: 'left', isOn: false }]);
      expect(queryClient.isMutating()).toBe(0);
      expect(calls.filter((call) => call.path === 'device.status').length).toBeGreaterThan(1);
    });
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeDefined();

    podIsOn = false;
    await act(() => queryClient.invalidateQueries());
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeDefined();

    // Once the Pod has reported it, the Pod's state shows again (a schedule turning it on, say).
    podIsOn = true;
    await act(() => queryClient.invalidateQueries());
    expect(await screen.findByRole('button', { name: 'Turn off' })).toBeDefined();
  });

  test('with other parts of the app also reading the status, a change still does not snap back', async () => {
    // The app shell reads the same status; its refetches must not bypass the pending change.
    // The Pod keeps reporting the side on.
    const { calls, queryClient } = renderControl(
      {},
      <>
        <AppShell />
        <ControlPage />
      </>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    await waitFor(() => {
      expect(mutations(calls, 'device.setSide')).toEqual([{ side: 'left', isOn: false }]);
      expect(queryClient.isMutating()).toBe(0);
    });
    // Coming back to the app refetches through every reader.
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => {
      expect(calls.filter((call) => call.path === 'device.status').length).toBeGreaterThan(2);
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeDefined();
    focusManager.setFocused(undefined);
  });

  test('away mode replaces the controls with a card that turns it off', async () => {
    const { calls } = renderControl({
      'settings.get': settings({ left: sideSettings('Ben', true) }),
    });
    expect(await screen.findByRole('heading', { name: 'Away mode is on' })).toBeDefined();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByRole('button', { name: /Turn (on|off)$/ })).toBeNull();
    expect(within(bedSides()).getByText('Away')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Turn off away mode' }));
    await waitFor(() => {
      expect(mutations(calls, 'settings.update')).toEqual([{ left: { awayMode: false } }]);
    });
  });

  test('the other side being away is noted', async () => {
    renderControl({ 'settings.get': settings({ right: sideSettings('Sam', true) }) });
    expect(
      await screen.findByText(
        'The other side is in away mode, temperature settings will apply to both sides.',
      ),
    ).toBeDefined();
  });

  test('turning off offers a sleep analysis when biometrics are on', async () => {
    const { calls } = renderControl({
      'services.get': { biometrics: { enabled: true }, sentryLogging: { enabled: false } },
      'jobs.run': null,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Analyze sleep' }));
    expect(
      await screen.findByText('Analyzing sleep, results will appear in the Sleep tab.'),
    ).toBeDefined();
    await waitFor(() => {
      expect(mutations(calls, 'jobs.run')).toEqual([{ job: 'analyzeSleep', side: 'left' }]);
    });
  });

  test('an unreachable Pod offers to reconnect', async () => {
    let reachable = false;
    const { calls } = renderControl({
      'device.status': () => {
        if (!reachable) throw new Error('offline');
        return status();
      },
    });
    expect(
      await screen.findByText('Unable to reach your Pod. Try connecting again.'),
    ).toBeDefined();
    reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    expect(await screen.findByRole('slider', { name: 'Target temperature' })).toBeDefined();
    expect(calls.filter((call) => call.path === 'device.status').length).toBeGreaterThan(1);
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
