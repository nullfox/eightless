import { TEMPERATURE_F, type TemperatureFormat } from '@free-sleep/shared';

/** Display only: the API always speaks integer °F. */
export function formatTemperature(temperatureF: number, format: TemperatureFormat): string {
  if (format === 'fahrenheit') return `${String(temperatureF)}°F`;
  return `${String(Math.round(((temperatureF - 32) * 5) / 9))}°C`;
}

/** Where neutral sits in the 55-110 °F range (about 80 °F): grey there, colour grows away from it. */
const NEUTRAL_FRACTION = 0.45;

/**
 * The redesign's temperature colour (OKLCH): blue (hue 245) below neutral, warm (hue 32) above,
 * more saturated the further from neutral. `lightness` 0-1; `chromaScale` tones it down (the
 * page background uses about 0.3 lightness and 0.55 chroma; marks and text use the defaults).
 */
export function temperatureColor(temperatureF: number, lightness = 0.72, chromaScale = 1): string {
  const fraction = (temperatureF - TEMPERATURE_F.min) / (TEMPERATURE_F.max - TEMPERATURE_F.min);
  const distance =
    fraction < NEUTRAL_FRACTION
      ? (NEUTRAL_FRACTION - fraction) / NEUTRAL_FRACTION
      : (fraction - NEUTRAL_FRACTION) / (1 - NEUTRAL_FRACTION);
  const chroma = (0.15 * distance + 0.015) * chromaScale;
  const hue = fraction < NEUTRAL_FRACTION ? 245 : 32;
  return `oklch(${String(lightness)} ${chroma.toFixed(3)} ${String(hue)})`;
}
