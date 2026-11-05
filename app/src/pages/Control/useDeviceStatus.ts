import type { Side, SideUpdate } from '@free-sleep/shared';
import type { AppRouter } from '@free-sleep/server/trpc';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { inferRouterOutputs } from '@trpc/server';
import { useSubscription } from '@trpc/tanstack-react-query';
import { toast } from 'sonner';
import { useTRPC } from '@/lib/trpc';

const POLL_MS = 5_000;

type Status = inferRouterOutputs<AppRouter>['device']['status'];
type SidePatch = Partial<Status[Side]>;

/**
 * Device status, kept fresh by the live stream (device.onStatus) and by polling device.status
 * whenever the stream is not delivering (P5-4).
 */
export function useDeviceStatus() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const live = useSubscription(
    trpc.device.onStatus.subscriptionOptions(undefined, {
      onData: (status) => {
        // A push read before a pending change would undo its optimistic value; the change refetches.
        if (queryClient.isMutating() > 0) return;
        queryClient.setQueryData(trpc.device.status.queryKey(), status);
      },
    }),
  );
  return useQuery({
    ...trpc.device.status.queryOptions(),
    refetchInterval: live.status === 'pending' ? false : POLL_MS,
  });
}

function withSide(status: Status, side: Side, patch: SidePatch): Status {
  return side === 'left'
    ? { ...status, left: { ...status.left, ...patch } }
    : { ...status, right: { ...status.right, ...patch } };
}

/** Optimistically applies `patch` to one side of the cached status until the server answers. */
function useOptimisticStatus<Input extends { side: Side }>(patchFor: (input: Input) => SidePatch) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const queryKey = trpc.device.status.queryKey();
  return {
    onMutate: async (input: Input) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      if (previous)
        queryClient.setQueryData(queryKey, withSide(previous, input.side, patchFor(input)));
      return { previous };
    },
    onError: (
      error: { message: string },
      _input: Input,
      context: { previous: Status | undefined } | undefined,
    ) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      toast.error(`The Pod did not take the change: ${error.message}`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  };
}

/** Power and target temperature for one side (both are reversible, so optimistic, P7-4). */
export function useSetSide() {
  const trpc = useTRPC();
  const optimistic = useOptimisticStatus((input: SideUpdate) => ({
    ...(input.isOn === undefined ? {} : { isOn: input.isOn }),
    ...(input.targetTemperatureF === undefined
      ? {}
      : { targetTemperatureF: input.targetTemperatureF }),
  }));
  return useMutation(trpc.device.setSide.mutationOptions(optimistic));
}

/** Stops a vibrating alarm; the dismissal dialog closes at once. */
export function useClearAlarm() {
  const trpc = useTRPC();
  const optimistic = useOptimisticStatus(() => ({ isAlarmVibrating: false }));
  return useMutation(trpc.device.clearAlarm.mutationOptions(optimistic));
}
