import type { Side, SideUpdate } from '@free-sleep/shared';
import type { AppRouter } from '@free-sleep/server/trpc';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { inferRouterOutputs } from '@trpc/server';
import { useSubscription } from '@trpc/tanstack-react-query';
import { toast } from 'sonner';
import { useTRPC, useTRPCClient } from '@/lib/trpc';

const POLL_MS = 5_000;

/** How long a change the Pod accepted keeps showing while the Pod has not reported it yet. */
export const CONFIRM_TIMEOUT_MS = 10_000;

type Status = inferRouterOutputs<AppRouter>['device']['status'];
type SidePatch = Partial<Status[Side]>;

/** A change sent to the Pod; `expiresAt` is set once the Pod accepted it. */
type PendingChange = { side: Side; patch: SidePatch; expiresAt: number | undefined };

/**
 * The status shown is the latest one from the server with the changes it has not reported yet
 * on top. The Pod reports a change a moment after accepting it, so a status read in between
 * still has the old values; without this the screen would snap back, then forward again.
 */
type Overlay = { server: Status | undefined; pending: PendingChange[] };

// One per query client (each test has its own).
const overlays = new WeakMap<QueryClient, Overlay>();

function overlayFor(queryClient: QueryClient): Overlay {
  const existing = overlays.get(queryClient);
  if (existing) return existing;
  const created: Overlay = { server: undefined, pending: [] };
  overlays.set(queryClient, created);
  return created;
}

function withSide(status: Status, side: Side, patch: SidePatch): Status {
  return side === 'left'
    ? { ...status, left: { ...status.left, ...patch } }
    : { ...status, right: { ...status.right, ...patch } };
}

/** True when the status already has every value the change sets. */
function reports(status: Status, change: PendingChange): boolean {
  const patched = withSide(status, change.side, change.patch)[change.side];
  return JSON.stringify(patched) === JSON.stringify(status[change.side]);
}

/**
 * Records a status from the server, drops the changes it reports or that expired, and returns
 * what to show.
 */
function receive(overlay: Overlay, status: Status): Status {
  const now = Date.now();
  overlay.server = status;
  overlay.pending = overlay.pending.filter(
    (change) =>
      !reports(status, change) && (change.expiresAt === undefined || change.expiresAt > now),
  );
  return overlay.pending.reduce(
    (shown, change) => withSide(shown, change.side, change.patch),
    status,
  );
}

/**
 * Options for every query of device.status. They share one cache entry, and React Query fetches
 * with the options of whichever reader starts a fetch, so every reader must go through receive().
 */
export function useDeviceStatusOptions() {
  const trpc = useTRPC();
  const client = useTRPCClient();
  const overlay = overlayFor(useQueryClient());
  return {
    ...trpc.device.status.queryOptions(),
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      receive(overlay, await client.device.status.query(undefined, { signal })),
  };
}

/**
 * Device status, kept fresh by the live stream (device.onStatus) and by polling device.status
 * whenever the stream is not delivering. Used once, by the Control page; elsewhere read the
 * status with useQuery(useDeviceStatusOptions()).
 */
export function useDeviceStatus() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const overlay = overlayFor(queryClient);
  const options = useDeviceStatusOptions();
  const live = useSubscription(
    trpc.device.onStatus.subscriptionOptions(undefined, {
      onData: (status) => {
        queryClient.setQueryData(options.queryKey, receive(overlay, status));
      },
    }),
  );
  return useQuery({
    ...options,
    refetchInterval: live.status === 'pending' ? false : POLL_MS,
  });
}

/** Shows `patch` on one side at once and keeps it until the Pod reports it (see Overlay). */
function useOptimisticStatus<Input extends { side: Side }>(patchFor: (input: Input) => SidePatch) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const overlay = overlayFor(queryClient);
  const queryKey = trpc.device.status.queryKey();
  const show = () => {
    if (overlay.server) queryClient.setQueryData(queryKey, receive(overlay, overlay.server));
  };
  return {
    onMutate: async (input: Input) => {
      await queryClient.cancelQueries({ queryKey });
      const change: PendingChange = {
        side: input.side,
        patch: patchFor(input),
        expiresAt: undefined,
      };
      overlay.pending.push(change);
      show();
      return { change };
    },
    onSuccess: (_data: unknown, _input: Input, context: { change: PendingChange } | undefined) => {
      if (!context) return;
      context.change.expiresAt = Date.now() + CONFIRM_TIMEOUT_MS;
      // A change the Pod never reports gives way to what the Pod says.
      setTimeout(show, CONFIRM_TIMEOUT_MS);
    },
    onError: (
      error: { message: string },
      _input: Input,
      context: { change: PendingChange } | undefined,
    ) => {
      overlay.pending = overlay.pending.filter((change) => change !== context?.change);
      show();
      toast.error(`The Pod did not take the change: ${error.message}`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  };
}

/** Power and target temperature for one side (both are reversible, so optimistic). */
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
