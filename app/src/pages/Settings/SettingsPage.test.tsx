import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { readApiToken, writeApiToken } from '@/lib/apiToken';
import type { ApiCall } from '@/test/renderWithApi';
import { renderWithApi } from '@/test/renderWithApi';
import { useUiStore } from '@/state/uiStore';
import {
  deviceStatusFixture,
  healthFixture,
  servicesFixture,
  settingsFixture,
} from '@/test/podFixtures';
import { SettingsPage } from './SettingsPage.tsx';

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(() => {
  cleanup();
  writeApiToken(undefined);
  useUiStore.setState({ side: undefined });
});

// jsdom has no ResizeObserver; the LED brightness slider measures its thumb with one.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

const responses = {
  'settings.get': settingsFixture,
  'settings.update': settingsFixture,
  'device.status': deviceStatusFixture,
  'services.get': servicesFixture,
  'system.version': {
    current: { version: '3.0.3', branch: 'main' },
    update: { latest: { version: '3.1.0', branch: 'main' }, updateAvailable: true },
  },
  'system.setApiToken': null,
  'system.health': healthFixture,
};

/** One side's rows on the page. */
const sideGroup = async (name: 'Left side' | 'Right side') => screen.findByRole('group', { name });

const inputsOf = (calls: ApiCall[], path: string) =>
  calls.filter((call) => call.path === path).map((call) => call.input);

test('away mode, temperature format and time zone each send a partial settings.update', async () => {
  const { calls } = renderWithApi(<SettingsPage />, { responses });
  const leftSide = await sideGroup('Left side');

  fireEvent.click(within(leftSide).getByRole('switch', { name: 'Away mode' }));
  await waitFor(() => {
    expect(inputsOf(calls, 'settings.update')).toEqual([{ left: { awayMode: true } }]);
  });

  fireEvent.click(await screen.findByRole('radio', { name: '°C' }));
  await waitFor(() => {
    expect(inputsOf(calls, 'settings.update')).toContainEqual({ temperatureFormat: 'celsius' });
  });

  const timeZone = await screen.findByLabelText('Time zone');
  await waitFor(() => {
    expect(timeZone).toHaveProperty('disabled', false);
  });
  fireEvent.change(timeZone, { target: { value: 'Europe/London' } });
  await waitFor(() => {
    expect(inputsOf(calls, 'settings.update')).toContainEqual({ timeZone: 'Europe/London' });
  });
});

test('a tap change sends the whole tap for that gesture', async () => {
  const { calls } = renderWithApi(<SettingsPage />, { responses });
  const rightSide = await sideGroup('Right side');

  fireEvent.click(within(rightSide).getByRole('button', { name: 'Tap gestures' }));
  const doubleTap = within(rightSide).getByRole('group', { name: 'Double tap' });
  fireEvent.change(within(doubleTap).getByLabelText('Amount'), { target: { value: '3' } });
  await waitFor(() => {
    expect(inputsOf(calls, 'settings.update')).toEqual([
      { right: { taps: { doubleTap: { type: 'temperature', change: 'decrement', amount: 3 } } } },
    ]);
  });
});

test('a stored alarm tap shows as doing nothing and offers no alarm options', async () => {
  const { calls } = renderWithApi(<SettingsPage />, { responses });
  const rightSide = await sideGroup('Right side');

  fireEvent.click(within(rightSide).getByRole('button', { name: 'Tap gestures' }));
  const quadTap = within(rightSide).getByRole('group', { name: 'Quadruple tap' });
  expect(within(quadTap).getByText('Does nothing.')).toBeDefined();
  expect(within(rightSide).queryByLabelText('While ringing')).toBeNull();
  expect(within(rightSide).queryByLabelText('Action')).toBeNull();
  fireEvent.click(within(quadTap).getByRole('button', { name: 'Use to change temperature' }));
  await waitFor(() => {
    expect(inputsOf(calls, 'settings.update')).toEqual([
      { right: { taps: { quadTap: { type: 'temperature', change: 'increment', amount: 1 } } } },
    ]);
  });
});

test('setting the API token calls system.setApiToken and keeps the token in this browser', async () => {
  const { calls } = renderWithApi(<SettingsPage />, { responses });
  const token = 'correct-horse-battery-staple';

  const setButton = await screen.findByRole('button', { name: 'Set token' });
  fireEvent.change(screen.getByLabelText('New token'), { target: { value: 'too-short' } });
  expect(setButton).toHaveProperty('disabled', true);

  fireEvent.change(screen.getByLabelText('New token'), { target: { value: token } });
  fireEvent.click(setButton);
  await waitFor(() => {
    expect(inputsOf(calls, 'system.setApiToken')).toEqual([{ token }]);
  });
  await waitFor(() => {
    expect(readApiToken()).toBe(token);
  });
  expect(screen.getByText('This browser has an API token saved.')).toBeDefined();
});

test('asks for a time zone while the Pod is still on UTC, and offers the update', async () => {
  renderWithApi(<SettingsPage />, {
    responses: { ...responses, 'settings.get': { ...settingsFixture, timeZone: 'UTC' } },
  });
  expect(await screen.findByText("Check the Pod's time zone")).toBeDefined();
  expect(await screen.findByText('Latest version: 3.1.0')).toBeDefined();
  expect(screen.getByRole('button', { name: 'Update' })).toBeDefined();
});

test('choosing my side of the bed saves it on the Pod and switches this browser to it', async () => {
  const { calls } = renderWithApi(<SettingsPage />, { responses });
  const mySide = await screen.findByRole('radiogroup', { name: 'My side of the bed' });
  expect(within(mySide).getByRole('radio', { name: 'Left' }).getAttribute('aria-checked')).toBe(
    'true',
  );

  fireEvent.click(within(mySide).getByRole('radio', { name: 'Right' }));
  await waitFor(() => {
    expect(inputsOf(calls, 'settings.update')).toEqual([{ mySide: 'right' }]);
  });
  expect(useUiStore.getState().side).toBe('right');
});

const statusDot = async () => {
  const link = await screen.findByRole('link', { name: /System status/ });
  expect(link.getAttribute('href')).toBe('/settings/status');
  return {
    link,
    dot: await within(link).findByText(
      (_, element) => element?.getAttribute('data-slot') === 'status-dot',
    ),
  };
};

test('the System status row is blue with a count when something is not healthy', async () => {
  renderWithApi(<SettingsPage />, { responses });
  const { link, dot } = await statusDot();
  expect(within(link).getByText('2 of 3 healthy')).toBeDefined();
  expect(dot.className).toContain('bg-[#a9c9ff]');
  expect(dot.className).not.toContain('bg-success');
});

test('the System status row is green when every component is healthy', async () => {
  const allOk = {
    status: 'ok',
    components: healthFixture.components.map((component) => ({ ...component, status: 'ok' })),
  };
  renderWithApi(<SettingsPage />, { responses: { ...responses, 'system.health': allOk } });
  const { link, dot } = await statusDot();
  expect(within(link).getByText('All healthy')).toBeDefined();
  expect(dot.className).toContain('bg-success');
});

test('Logs is a row linking to its page', async () => {
  renderWithApi(<SettingsPage />, { responses });
  const logs = await screen.findByRole('link', { name: 'Logs' });
  expect(logs.getAttribute('href')).toBe('/settings/logs');
});

test('with priming off, the daily time can still be changed, since calibration runs at it', async () => {
  const { calls } = renderWithApi(<SettingsPage />, { responses });
  const time = await screen.findByLabelText('Daily time');
  expect(time).toHaveProperty('disabled', false);
  fireEvent.change(time, { target: { value: '15:30' } });
  fireEvent.blur(time);
  await waitFor(() => {
    expect(inputsOf(calls, 'settings.update')).toEqual([{ primePodDaily: { time: '15:30' } }]);
  });
});
