import { DEFAULT_SIDE_AUTOPILOT_CONFIG } from '@free-sleep/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import '@/test/resizeObserver';
import { settingsFixture } from '@/test/podFixtures';
import { renderWithApi } from '@/test/renderWithApi';
import { AutopilotBadge } from './AutopilotBadge.tsx';
import { AutopilotSettings } from './AutopilotSettings.tsx';
import { MorningBrief } from './MorningBrief.tsx';
import { formatTemperatureDelta } from './format.ts';

// jsdom lacks what Radix's Select calls when it opens.
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);
Element.prototype.releasePointerCapture = vi.fn();

const decision = {
  id: 1,
  side: 'left',
  decidedAt: 1_800_000_000,
  baselineF: 78,
  deviceTargetF: 77,
  deviceCurrentF: 79,
  phaseOffsetF: -1,
  reactiveOffsetF: -1,
  preWakeOffsetF: 0,
  offsetF: -2,
  newTargetF: 76,
  kind: 'set-target',
  reason: 'elevated-heart-rate',
  applied: true,
  dryRun: false,
  error: null,
};

describe('Autopilot UI', () => {
  test('format: deltas in both units', () => {
    expect(formatTemperatureDelta(-2, 'fahrenheit')).toBe('−2°F');
    expect(formatTemperatureDelta(2, 'celsius')).toBe('+1°C');
  });

  test('the badge says what Autopilot is doing, and Pause tonight pauses', async () => {
    const enabled = { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'active' };
    const { calls } = renderWithApi(<AutopilotBadge side="left" temperatureFormat="fahrenheit" />, {
      responses: {
        'autopilot.tonight': {
          now: 1_800_000_100,
          config: enabled,
          controller: { kind: 'autopilot', phaseF: -1, reactiveF: -1, preWakeF: 0, offsetF: -2 },
          baselineF: 78,
          decisions: [decision],
        },
        'settings.get': settingsFixture,
        'autopilot.pauseTonight': { ...enabled, pausedUntil: 1_900_000_000 },
      },
    });
    expect(await screen.findByText('Autopilot −2°F: night curve, restless')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Pause tonight' }));
    await waitFor(() => {
      expect(calls.some((call) => call.path === 'autopilot.pauseTonight')).toBe(true);
    });
    expect(calls.find((call) => call.path === 'autopilot.pauseTonight')?.input).toEqual({
      side: 'left',
    });
  });

  test('a manual change is shown as yours, with when Autopilot comes back', async () => {
    const enabled = { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'active' };
    renderWithApi(<AutopilotBadge side="left" temperatureFormat="fahrenheit" />, {
      responses: {
        'autopilot.tonight': {
          now: 1_800_000_100,
          config: enabled,
          controller: { kind: 'you', reason: 'manual-change', until: 1_800_003_700 },
          baselineF: 78,
          decisions: [],
        },
        'settings.get': settingsFixture,
      },
    });
    expect(await screen.findByText(/^You're in control until /)).toBeDefined();
  });

  test('the badge is hidden while Autopilot is off', async () => {
    const { container, calls } = renderWithApi(
      <AutopilotBadge side="left" temperatureFormat="fahrenheit" />,
      {
        responses: {
          'autopilot.tonight': {
            config: DEFAULT_SIDE_AUTOPILOT_CONFIG,
            controller: { kind: 'schedule', reason: 'watching' },
            baselineF: 78,
            decisions: [],
          },
          'settings.get': settingsFixture,
        },
      },
    );
    await waitFor(() => {
      expect(calls.length).toBeGreaterThan(0);
    });
    expect(container.textContent).toBe('');
  });

  test('settings: off by default; choosing dry run saves the whole config', async () => {
    const { calls } = renderWithApi(<AutopilotSettings />, {
      responses: {
        'autopilot.getConfig': {
          left: DEFAULT_SIDE_AUTOPILOT_CONFIG,
          right: DEFAULT_SIDE_AUTOPILOT_CONFIG,
        },
        'autopilot.setConfig': { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'dry-run' },
      },
    });
    const leftModes = await screen.findByRole('radiogroup', { name: 'Left side' });
    expect(within(leftModes).getByRole('radio', { name: 'Off' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(within(leftModes).getByRole('radio', { name: 'Dry run' }));
    await waitFor(() => {
      expect(calls.find((call) => call.path === 'autopilot.setConfig')?.input).toEqual({
        side: 'left',
        config: { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'dry-run' },
      });
    });
  });

  test('backtest replays the last nights and says when nobody was in bed', async () => {
    const dryRun = { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'dry-run' };
    const { calls } = renderWithApi(<AutopilotSettings />, {
      responses: {
        'autopilot.getConfig': { left: dryRun, right: DEFAULT_SIDE_AUTOPILOT_CONFIG },
        'settings.get': settingsFixture,
        'autopilot.backtest': [
          {
            night: '2026-11-01',
            inBed: false,
            evaluations: 288,
            changes: [],
            minOffsetF: 0,
            maxOffsetF: 0,
          },
          {
            night: '2026-11-02',
            inBed: true,
            evaluations: 288,
            changes: [{ at: 1_800_000_000, targetF: 77, reason: 'phase-curve' }],
            minOffsetF: -1,
            maxOffsetF: 0,
          },
        ],
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Backtest' }));
    const list = await screen.findByRole('list', { name: 'left side backtest' });
    expect(within(list).getByText('Nobody in bed on this side.')).toBeDefined();
    expect(within(list).getByText(/to 77°F \(night curve\)/)).toBeDefined();
    expect(calls.find((call) => call.path === 'autopilot.backtest')?.input).toEqual({
      side: 'left',
      nights: 5,
    });
  });

  test('in a dry run the badge says what it would do and that nothing was sent', async () => {
    renderWithApi(<AutopilotBadge side="left" temperatureFormat="fahrenheit" />, {
      responses: {
        'autopilot.tonight': {
          now: 1_800_000_100,
          config: { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'dry-run' },
          controller: { kind: 'schedule', reason: 'watching' },
          baselineF: 78,
          decisions: [{ ...decision, dryRun: true, applied: false }],
        },
        'settings.get': settingsFixture,
      },
    });
    expect(
      await screen.findByText('Dry run: would be −2°F (night curve, restless), not sent'),
    ).toBeDefined();
  });

  test('the brief shows its sentences', async () => {
    renderWithApi(<MorningBrief side="left" always />, {
      responses: {
        'autopilot.morningBrief': {
          summary: { sleep: undefined },
          lines: ['No sleep record for last night.', 'Autopilot was off.'],
        },
      },
    });
    expect(await screen.findByText('Autopilot was off.')).toBeDefined();
  });

  test('the wait after a manual change is a setting, saved with the whole config', async () => {
    const dryRun = { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, mode: 'dry-run' };
    const { calls } = renderWithApi(<AutopilotSettings />, {
      responses: {
        'autopilot.getConfig': { left: dryRun, right: DEFAULT_SIDE_AUTOPILOT_CONFIG },
        'autopilot.setConfig': { ...dryRun, manualHold: '30m' },
      },
    });
    fireEvent.click(
      await screen.findByRole('combobox', {
        name: 'After you change the temperature, Autopilot waits',
      }),
    );
    fireEvent.click(await screen.findByRole('option', { name: '30 minutes' }));
    await waitFor(() => {
      expect(calls.find((call) => call.path === 'autopilot.setConfig')?.input).toEqual({
        side: 'left',
        config: { ...dryRun, manualHold: '30m' },
      });
    });
  });
});
