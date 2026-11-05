import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/lib/trpc';

export const DAY_SECONDS = 86_400;

/** The planner's next events (a week ahead), so the page shows what the server will really do. */
export function useUpcomingEvents() {
  const trpc = useTRPC();
  return useQuery({
    ...trpc.schedules.preview.queryOptions({ count: 100 }),
    refetchInterval: 60_000,
  });
}
