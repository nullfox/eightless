import type { Side } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useTRPC } from '@/lib/trpc';

/**
 * Last night in a few plain sentences (P8-11). On the Control page it appears only in the
 * morning (within 6 hours of leaving bed); `always` shows it regardless (Data page).
 */
export function MorningBrief({ side, always = false }: { side: Side; always?: boolean }) {
  const trpc = useTRPC();
  const brief = useQuery(trpc.autopilot.morningBrief.queryOptions({ side }));
  if (!brief.data) return null;
  const leftBedAt = brief.data.summary.sleep?.leftBedAt;
  const isMorning = leftBedAt !== undefined && brief.data.now - leftBedAt < 6 * 3600;
  if (!always && !isMorning) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Last night</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-1 text-sm">
        {brief.data.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </CardContent>
    </Card>
  );
}
