import { cn } from '@/lib/utils';

/** The design's status colours: healthy green, in progress blue, failed red, else neutral. */
const TONES = {
  healthy: 'bg-[rgb(126_226_168/0.14)] text-[#8fe6b4]',
  active: 'bg-[rgb(156_194_255/0.16)] text-[#a9c9ff]',
  failed: 'bg-[rgb(255_140_140/0.16)] text-[#ffa3a3]',
  neutral: 'bg-white/10 text-white/80',
} as const;

export type StatusTone = keyof typeof TONES;

/** A status pill. Always a word, never colour alone. */
export function StatusChip({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6.5 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold whitespace-nowrap',
        TONES[tone],
      )}
    >
      {label}
    </span>
  );
}
