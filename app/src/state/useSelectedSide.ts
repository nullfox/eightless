import type { Side } from '@free-sleep/shared';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/lib/trpc';
import { useUiStore } from './uiStore.ts';

/** The side the app shows: the one picked this session, else the Pod's "my side", else left. */
export function useSelectedSide(): { side: Side; setSide: (side: Side) => void } {
  const picked = useUiStore((state) => state.side);
  const setSide = useUiStore((state) => state.setSide);
  const trpc = useTRPC();
  const settings = useQuery(trpc.settings.get.queryOptions());
  return { side: picked ?? settings.data?.mySide ?? 'left', setSide };
}
