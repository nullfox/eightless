import { temperatureColor } from '@/lib/temperature';

/**
 * The full-screen colour behind the Temperature page (the shell has no background of its own):
 * the target's colour with a soft glow near the top while the side heats or cools, near-black
 * otherwise. White text stays above 4.5:1 on it at 80 % opacity or more, even under the glow.
 */
export function Backdrop({ temperatureF }: { temperatureF: number | undefined }) {
  const active = temperatureF !== undefined;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden transition-colors duration-500"
      style={{ backgroundColor: active ? temperatureColor(temperatureF, 0.3, 0.55) : '#151517' }}
    >
      <div
        className="absolute top-[-160px] left-1/2 -ml-[310px] size-[620px] rounded-full blur-[70px] transition-[background-color,opacity] duration-500"
        style={{
          backgroundColor: active ? temperatureColor(temperatureF, 0.62) : '#2a2a2e',
          opacity: active ? 0.55 : 0.18,
        }}
      />
    </div>
  );
}
