import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { readApiToken, writeApiToken } from '@/lib/apiToken';
import type { ApiCall } from '@/test/renderWithApi';
import { renderWithApi } from '@/test/renderWithApi';
import { deviceStatusFixture, servicesFixture, settingsFixture } from '@/test/podFixtures';
import { SettingsPage } from './SettingsPage.tsx';

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(() => {
  cleanup();
  writeApiToken(undefined);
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
};

const inputsOf = (calls: ApiCall[], path: string) =>
  calls.filter((call) => call.path === path).map((call) => call.input);

test('away mode, temperature format and time zone each send a partial settings.update', async () => {
  const { calls } = renderWithApi(<SettingsPage />, { responses });
  const leftSide = (await screen.findByRole('heading', { name: 'Left side' })).parentElement;
  if (!leftSide) throw new Error('left side card missing');

  fireEvent.click(within(leftSide).getByRole('switch', { name: 'Away mode' }));
  await waitFor(() => {
    expect(inputsOf(calls, 'settings.update')).toEqual([{ left: { awayMode: true } }]);
  });

  fireEvent.click(await screen.findByRole('radio', { name: 'Celsius' }));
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
  const rightSide = (await screen.findByRole('heading', { name: 'Right side' })).parentElement;
  if (!rightSide) throw new Error('right side card missing');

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
  const rightSide = (await screen.findByRole('heading', { name: 'Right side' })).parentElement;
  if (!rightSide) throw new Error('right side card missing');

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
  expect(screen.getByRole('button', { name: 'Update Free Sleep' })).toBeDefined();
});
