import { DEFAULT_SIDE_AUTOPILOT_CONFIG } from '@free-sleep/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { renderWithApi } from '@/test/renderWithApi';
import { AutopilotBadge } from './AutopilotBadge.tsx';
import { AutopilotSettings } from './AutopilotSettings.tsx';
import { MorningBrief } from './MorningBrief.tsx';
import { formatTemperatureDelta } from './format.ts';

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
  error: null,
};

describe('Autopilot UI', () => {
  test('format: deltas in both units', () => {
    expect(formatTemperatureDelta(-2, 'fahrenheit')).toBe('−2°F');
    expect(formatTemperatureDelta(2, 'celsius')).toBe('+1°C');
  });

  test('the badge says what Autopilot is doing, and Pause tonight pauses', async () => {
    const enabled = { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, enabled: true };
    const { calls } = renderWithApi(<AutopilotBadge side="left" temperatureFormat="fahrenheit" />, {
      responses: {
        'autopilot.tonight': {
          now: 1_800_000_100,
          config: enabled,
          baselineF: 78,
          decisions: [decision],
        },
        'autopilot.pauseTonight': { ...enabled, pausedUntil: 1_900_000_000 },
      },
    });
    expect(await screen.findByText('−2°F, restless')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Pause tonight' }));
    await waitFor(() => {
      expect(calls.some((call) => call.path === 'autopilot.pauseTonight')).toBe(true);
    });
    expect(calls.find((call) => call.path === 'autopilot.pauseTonight')?.input).toEqual({
      side: 'left',
    });
  });

  test('the badge is hidden while Autopilot is off', async () => {
    const { container, calls } = renderWithApi(
      <AutopilotBadge side="left" temperatureFormat="fahrenheit" />,
      {
        responses: {
          'autopilot.tonight': {
            config: DEFAULT_SIDE_AUTOPILOT_CONFIG,
            baselineF: 78,
            decisions: [],
          },
        },
      },
    );
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(container.textContent).toBe('');
  });

  test('settings: off by default; turning a side on saves the whole config', async () => {
    const { calls } = renderWithApi(<AutopilotSettings />, {
      responses: {
        'autopilot.getConfig': {
          left: DEFAULT_SIDE_AUTOPILOT_CONFIG,
          right: DEFAULT_SIDE_AUTOPILOT_CONFIG,
        },
        'autopilot.setConfig': { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, enabled: true },
      },
    });
    const leftSwitch = await screen.findByRole('switch', { name: 'Left side' });
    expect(leftSwitch.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(leftSwitch);
    await waitFor(() => {
      expect(calls.find((call) => call.path === 'autopilot.setConfig')?.input).toEqual({
        side: 'left',
        config: { ...DEFAULT_SIDE_AUTOPILOT_CONFIG, enabled: true },
      });
    });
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
});
