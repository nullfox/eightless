import type { Side } from '@free-sleep/shared';
import { PlaneTakeoff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useUpdateSettings } from '@/pages/Settings/useSettings';

/** Replaces the temperature controls while the side is away, with a way to come back. */
export function AwayCard({ side }: { side: Side }) {
  const update = useUpdateSettings();
  return (
    <section className="mt-18 flex flex-col gap-3.5 rounded-[24px] bg-white/7 p-6">
      <PlaneTakeoff aria-hidden className="size-7" />
      <h2 className="text-[22px] font-semibold tracking-[-0.02em]">Away mode is on</h2>
      <p className="text-[15px] leading-normal text-pretty text-white/72">
        Schedules and temperature control are paused for this side. It mirrors any changes made on
        the other side.
      </p>
      <Button
        className="min-h-12 self-start"
        disabled={update.isPending}
        onClick={() => {
          update.mutate(
            side === 'left' ? { left: { awayMode: false } } : { right: { awayMode: false } },
          );
        }}
      >
        Turn off away mode
      </Button>
    </section>
  );
}
