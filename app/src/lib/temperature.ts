import type { TemperatureFormat } from '@free-sleep/shared';

/** Display only: the API always speaks integer °F. */
export function formatTemperature(temperatureF: number, format: TemperatureFormat): string {
  if (format === 'fahrenheit') return `${String(temperatureF)}°F`;
  return `${String(Math.round(((temperatureF - 32) * 5) / 9))}°C`;
}

/** Arc and chart colour for a target: blues for cooling, reds for warming (82 °F is neutral). */
export function temperatureColor(temperatureF: number): string {
  if (temperatureF <= 70) return '#2196f3';
  if (temperatureF <= 82) return '#5393ff';
  if (temperatureF <= 95) return '#db5858';
  return '#d32f2f';
}
