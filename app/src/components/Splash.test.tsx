import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { deviceStatusFixture } from '@/test/podFixtures';
import { renderWithApi } from '@/test/renderWithApi';
import { SPLASH_SEEN_KEY, Splash } from './Splash.tsx';

const responses = { 'device.status': deviceStatusFixture };

beforeEach(() => {
  sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

test('connects, then fades away; not shown again in the same session', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const first = renderWithApi(<Splash />, { responses });
  expect(screen.getByRole('status').textContent).toBe('Connecting to Pod');
  await act(() => vi.advanceTimersByTimeAsync(1300));
  expect(screen.getByRole('status').textContent).toBe('Connected');
  await act(() => vi.advanceTimersByTimeAsync(700));
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(screen.queryByTestId('splash')).toBeNull();
  expect(sessionStorage.getItem(SPLASH_SEEN_KEY)).toBe('1');
  first.unmount();

  renderWithApi(<Splash />, { responses });
  expect(screen.queryByTestId('splash')).toBeNull();
});

test('a tap skips it', () => {
  renderWithApi(<Splash />, { responses });
  fireEvent.click(screen.getByRole('button', { name: 'Skip intro' }));
  expect(screen.queryByTestId('splash')).toBeNull();
});

test('gives up waiting for the Pod after 4 s', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderWithApi(<Splash />, { responses: {} });
  await act(() => vi.advanceTimersByTimeAsync(4000));
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(screen.queryByTestId('splash')).toBeNull();
});
