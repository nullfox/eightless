// Short words and numbers the Temperature page shows.
import type { SideStatus, TemperatureFormat } from '@free-sleep/shared';
import { formatTemperature } from '@/lib/temperature';

/** "66°" or "19°": the page's large and compact labels drop the unit letter, as the design does. */
export function formatDegrees(temperatureF: number, format: TemperatureFormat): string {
  return formatTemperature(temperatureF, format).replace(/[CF]$/, '');
}

/** Where the bed is heading: below the bed's temperature it cools, above it warms. */
export function heading(targetF: number, currentF: number): 'cooling' | 'warming' | 'holding' {
  if (targetF < currentF) return 'cooling';
  if (targetF > currentF) return 'warming';
  return 'holding';
}

const CAPITALISED = { cooling: 'Cooling', warming: 'Warming', holding: 'Holding' } as const;

/**
 * A side's state: `label` for the header ("66° cooling", "Off" or "Away"), `state` as one word
 * for the side cards ("Cooling", "Off", "Away"), and whether it is heating or cooling at all.
 */
export function sideState(
  status: SideStatus,
  away: boolean,
  format: TemperatureFormat,
): { label: string; state: string; active: boolean } {
  if (away) return { label: 'Away', state: 'Away', active: false };
  if (!status.isOn) return { label: 'Off', state: 'Off', active: false };
  const direction = heading(status.targetTemperatureF, status.currentTemperatureF);
  return {
    label: `${formatDegrees(status.targetTemperatureF, format)} ${direction}`,
    state: CAPITALISED[direction],
    active: true,
  };
}
