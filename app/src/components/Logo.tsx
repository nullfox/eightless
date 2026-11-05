import { cn } from '@/lib/utils';

/**
 * The eightless mark: an "8" of two rings, cool blue on top and warm below with a gap cut out
 * (eight, less). From the redesign. Decorative; the wordmark or an aria-label names it.
 */
export function LogoMark({
  className,
  strokeWidth = 4,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg viewBox="0 0 32 40" aria-hidden className={cn('block shrink-0', className)}>
      <circle
        cx="16"
        cy="11"
        r="7.5"
        fill="none"
        stroke="oklch(0.74 0.13 245)"
        strokeWidth={strokeWidth}
      />
      <circle
        cx="16"
        cy="28"
        r="8.5"
        fill="none"
        stroke="oklch(0.74 0.13 32)"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray="40 13.4"
        transform="rotate(-50 16 28)"
      />
    </svg>
  );
}

/** Mark plus the lowercase name. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark className="h-8 w-6.5" />
      <span className="text-[19px] font-semibold tracking-[-0.035em]">eightless</span>
    </span>
  );
}
