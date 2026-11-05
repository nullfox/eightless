import type { TemperatureFormat } from '@free-sleep/shared';

/** Display only: the API always speaks integer °F. */
export function formatTemperature(temperatureF: number, format: TemperatureFormat): string {
  if (format === 'fahrenheit') return `${String(temperatureF)}°F`;
  return `${String(Math.round(((temperatureF - 32) * 5) / 9))}°C`;
}
