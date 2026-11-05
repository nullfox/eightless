/**
 * The Pod boots with its clock at 2010 until NTP sets it. The old server waited for a year of
 * 2025 or later before scheduling anything; the runner checks this every tick.
 */
export function isSystemDateValid(nowSeconds: number): boolean {
  return new Date(nowSeconds * 1000).getUTCFullYear() >= 2025;
}
