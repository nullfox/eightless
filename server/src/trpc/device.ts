import {
  HubSettingsUpdateSchema,
  RawCommandSchema,
  SideSchema,
  SideUpdateSchema,
  type DeviceStatus,
} from '@free-sleep/shared';
import { z } from 'zod';
import { composeDeviceStatus } from '../device/deviceStatus.ts';
import type { MonitorEvent } from '../driver/monitor.ts';
import type { PodStatus } from '../driver/podDriver.ts';
import type { ApiDeps } from './deps.ts';
import { protectedProcedure, publicProcedure, router } from './trpc.ts';

export function createDeviceRouter(deps: ApiDeps) {
  const compose = (status: PodStatus): DeviceStatus =>
    composeDeviceStatus(status, {
      hubModel: deps.hubModel(),
      serverInfo: deps.serverInfo,
      wifiStrength: deps.wifiStrength(),
      isAlarmVibrating: deps.alarms.isVibrating,
    });

  return router({
    status: publicProcedure.query(async () => compose(await deps.driver.getStatus())),

    /** The latest status now, then every time it changes (one monitor poll per update). */
    onStatus: publicProcedure.subscription(async function* ({ signal }) {
      const pending: PodStatus[] = [];
      let wake: (() => void) | undefined;
      const unsubscribe = deps.monitor.subscribe((event: MonitorEvent) => {
        if (event.kind !== 'status') return;
        pending.push(event.status);
        wake?.();
      });
      const aborted = new Promise<void>((resolve) => {
        signal?.addEventListener('abort', () => {
          resolve();
        });
      });
      try {
        const latest = deps.monitor.latest();
        if (latest) pending.push(latest);
        let last = '';
        while (signal?.aborted !== true) {
          const next = pending.shift();
          if (next === undefined) {
            await Promise.race([new Promise<void>((resolve) => (wake = resolve)), aborted]);
            continue;
          }
          const status = compose(next);
          const serialized = JSON.stringify(status);
          if (serialized === last) continue;
          last = serialized;
          yield status;
        }
      } finally {
        unsubscribe();
      }
    }),

    setSide: protectedProcedure.input(SideUpdateSchema).mutation(async ({ input }) => {
      const { side, ...update } = input;
      await deps.deviceService.updateSide(side, update);
    }),
    prime: protectedProcedure.mutation(() => deps.driver.prime()),
    setHubSettings: protectedProcedure
      .input(HubSettingsUpdateSchema)
      .mutation(({ input }) => deps.driver.setHubSettings(input)),
    clearAlarm: protectedProcedure
      .input(z.strictObject({ side: SideSchema }))
      .mutation(({ input }) => deps.alarms.clear(input.side)),
    rawCommand: protectedProcedure.input(RawCommandSchema).mutation(async ({ input }) => ({
      response: await deps.driver.rawCommand(input.command, input.arg),
    })),
  });
}
