import { TRPCError } from '@trpc/server';
import { describe, expect, test } from 'vitest';
import { getSettings } from '../../src/db/repositories/settings.ts';
import { getApiTokenHash } from '../../src/db/repositories/settings.ts';
import { setServiceHealth } from '../../src/db/repositories/serviceHealth.ts';
import { addSystemSample } from '../../src/db/repositories/systemSamples.ts';
import { sleepRecords } from '../../src/db/schema.ts';
import { FrankenConnectionError } from '../../src/driver/franken/connection.ts';
import { DriverInputError } from '../../src/driver/podDriver.ts';
import { hashToken } from '../../src/http/auth.ts';
import { overrideExpiry } from '../../src/trpc/alarm.ts';
import { localSeconds, scheduleWeek } from '../support/scheduleFixtures.ts';
import { createTestApi } from '../support/api.ts';

const sample = (at: number, bootId: string, uptimeSeconds: number) => ({
  at,
  reason: 'interval' as const,
  bootId,
  uptimeSeconds,
  memAvailableBytes: 200_000_000,
  serverRssBytes: 90_000_000,
  load1m: 0.5,
  diskFreeBytes: 3_000_000_000,
  frankenReconnects: 0,
  statusReadFailures: 0,
  flashWrittenBytes: null,
  flashLifeUsed: null,
  flashPreEol: null,
});

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return 'resolved';
  } catch (error) {
    return error instanceof TRPCError ? error.code : String(error);
  }
};

describe('device', () => {
  test('status is the old DeviceStatus shape with server context', async () => {
    const api = createTestApi();
    expect(await api.caller().device.status()).toMatchObject({
      hubVersion: 'Pod 4',
      coverVersion: 'Pod 4',
      wifiStrength: 64,
      freeSleep: { version: '3.0.3' },
    });
  });

  test('setSide goes through the device service', async () => {
    const api = createTestApi();
    await api.caller().device.setSide({ side: 'left', isOn: true, targetTemperatureF: 75 });
    expect(api.driver.calls).toEqual([
      { method: 'setPower', side: 'left', on: true },
      { method: 'setTargetTemperature', side: 'left', temperatureF: 75 },
    ]);
  });

  test.each([111, 54, 72.5])(
    'target %s °F is rejected before the driver',
    async (targetTemperatureF) => {
      const api = createTestApi();
      expect(await codeOf(api.caller().device.setSide({ side: 'left', targetTemperatureF }))).toBe(
        'BAD_REQUEST',
      );
      expect(api.driver.calls).toEqual([]);
    },
  );

  test('driver errors map: input -> BAD_REQUEST, connection -> SERVICE_UNAVAILABLE', async () => {
    const api = createTestApi();
    api.driver.failNext(new DriverInputError('bad'));
    expect(await codeOf(api.caller().device.prime())).toBe('BAD_REQUEST');
    api.driver.failNext(new FrankenConnectionError('Franken did not connect after 10 attempts'));
    expect(await codeOf(api.caller().device.status())).toBe('SERVICE_UNAVAILABLE');
    api.driver.failNext(new Error('boom'));
    expect(await codeOf(api.caller().device.status())).toBe('INTERNAL_SERVER_ERROR');
  });

  test('mutations and rawCommand need authorization; status does not', async () => {
    const api = createTestApi();
    expect(await codeOf(api.caller(false).device.setSide({ side: 'left', isOn: true }))).toBe(
      'UNAUTHORIZED',
    );
    expect(
      await codeOf(api.caller(false).device.rawCommand({ command: 'HELLO', arg: 'empty' })),
    ).toBe('UNAUTHORIZED');
    expect(await codeOf(api.caller(false).device.status())).toBe('resolved');
  });

  test('rawCommand only accepts commands from the table', async () => {
    const api = createTestApi();
    expect(await api.caller().device.rawCommand({ command: 'HELLO', arg: 'empty' })).toEqual({
      response: '',
    });
    // @ts-expect-error not a command
    expect(await codeOf(api.caller().device.rawCommand({ command: 'FORMAT', arg: '' }))).toBe(
      'BAD_REQUEST',
    );
  });

  test('onStatus yields the latest status, then changes only, and unsubscribes on abort', async () => {
    const api = createTestApi();
    let listeners = 0;
    const subscribe = api.monitor.subscribe.bind(api.monitor);
    api.deps.monitor = {
      latest: () => api.monitor.latest(),
      subscribe: (listener) => {
        listeners++;
        const unsubscribe = subscribe(listener);
        return () => {
          listeners--;
          unsubscribe();
        };
      },
    };
    const { createAppRouter } = await import('../../src/trpc/appRouter.ts');
    await api.monitor.pollOnce();
    const abort = new AbortController();
    const iterable = await createAppRouter(api.deps)
      .createCaller({ authorized: true }, { signal: abort.signal })
      .device.onStatus();
    const iterator = iterable[Symbol.asyncIterator]();
    const first = await iterator.next();
    expect(first.done).toBe(false);
    expect(listeners).toBe(1);
    await api.monitor.pollOnce(); // unchanged: not yielded
    await api.driver.setPower('right', true);
    await api.monitor.pollOnce();
    const second = await iterator.next();
    expect(second.value?.right.isOn).toBe(true);
    abort.abort();
    await iterator.return?.();
    expect(listeners).toBe(0);
  });
});

describe('settings', () => {
  test('update merges a partial document, keeps id, and marks the scheduler edited', async () => {
    const api = createTestApi();
    const updated = await api
      .caller()
      .settings.update({ left: { name: 'Ben', scheduleOverrides: { alarm: { disabled: true } } } });
    expect(updated.left.name).toBe('Ben');
    expect(updated.left.scheduleOverrides.alarm).toEqual({
      disabled: true,
      timeOverride: '',
      expiresAt: '',
    });
    expect(updated.right.name).toBe('Right');
    expect(updated.id).toBe('user-1');
    expect(getSettings(api.db)).toEqual(updated);
    expect(api.recorded.edits).toBe(1);
  });

  test('a tap is replaced whole, not merged across union variants', async () => {
    const api = createTestApi();
    const updated = await api.caller().settings.update({
      left: { taps: { quadTap: { type: 'temperature', change: 'increment', amount: 2 } } },
    });
    expect(updated.left.taps.quadTap).toEqual({
      type: 'temperature',
      change: 'increment',
      amount: 2,
    });
  });

  test('unknown keys and an invalid time zone are rejected', async () => {
    const api = createTestApi();
    // @ts-expect-error unknown key
    expect(await codeOf(api.caller().settings.update({ id: 'other' }))).toBe('BAD_REQUEST');
    // @ts-expect-error not a supported zone
    expect(await codeOf(api.caller().settings.update({ timeZone: 'Mars/Base' }))).toBe(
      'BAD_REQUEST',
    );
  });

  test('my side of the bed starts left, saves, and survives a re-read', async () => {
    const api = createTestApi();
    expect((await api.caller().settings.get()).mySide).toBe('left');
    await api.caller().settings.update({ mySide: 'right' });
    expect(getSettings(api.db).mySide).toBe('right');
    // @ts-expect-error not a side
    expect(await codeOf(api.caller().settings.update({ mySide: 'middle' }))).toBe('BAD_REQUEST');
  });

  test('holding the cap baseline starts off, saves, and survives a re-read', async () => {
    const api = createTestApi();
    expect((await api.caller().settings.get()).holdCapBaseline).toBe(false);
    await api.caller().settings.update({ holdCapBaseline: true });
    expect(getSettings(api.db).holdCapBaseline).toBe(true);
  });
});

describe('schedules', () => {
  test('save replaces the document and marks the scheduler edited; preview lists upcoming events', async () => {
    const api = createTestApi({ now: localSeconds('2026-11-04T12:00') });
    await api.caller().schedules.save(scheduleWeek());
    expect(api.recorded.edits).toBe(1);
    const preview = await api.caller().schedules.preview({ count: 3 });
    expect(preview.map((event) => event.kind)).toEqual([
      'power-on',
      'set-temperature',
      'set-temperature',
    ]);
  });

  test('equal power on and off times are rejected', async () => {
    const api = createTestApi();
    const schedules = scheduleWeek();
    schedules.left.monday.power.off = schedules.left.monday.power.on;
    expect(await codeOf(api.caller().schedules.save(schedules))).toBe('BAD_REQUEST');
  });
});

describe('alarm', () => {
  test('override expiry follows the old UI: tomorrow after local noon, plus 2 minutes', () => {
    const zone = 'America/Los_Angeles';
    expect(overrideExpiry(localSeconds('2026-11-04T21:00'), zone, '06:15')).toBe(
      '2026-11-05T06:17:00-08:00',
    );
    expect(overrideExpiry(localSeconds('2026-11-05T01:00'), zone, '06:15')).toBe(
      '2026-11-05T06:17:00-08:00',
    );
  });

  test('move, skip and clear write the alarm override', async () => {
    const api = createTestApi({ now: localSeconds('2026-11-04T21:00', 'UTC') });
    const moved = await api
      .caller()
      .alarm.setOverride({ side: 'left', mode: 'move', time: '06:15' });
    expect(moved.left.scheduleOverrides.alarm).toEqual({
      disabled: false,
      timeOverride: '06:15',
      expiresAt: '2026-11-05T06:17:00Z',
    });
    const skipped = await api
      .caller()
      .alarm.setOverride({ side: 'left', mode: 'skip', time: '07:00' });
    expect(skipped.left.scheduleOverrides.alarm).toEqual({
      disabled: true,
      timeOverride: '',
      expiresAt: '2026-11-05T07:02:00Z',
    });
    const cleared = await api.caller().alarm.clearOverride({ side: 'left' });
    expect(cleared.left.scheduleOverrides.alarm).toEqual({
      disabled: false,
      timeOverride: '',
      expiresAt: '',
    });
  });

  test('trigger with force alarms a side that is off', async () => {
    const api = createTestApi();
    expect(
      await api.caller().alarm.trigger({
        side: 'left',
        vibrationIntensity: 50,
        vibrationPattern: 'rise',
        duration: 20,
      }),
    ).toEqual({ kind: 'skipped', reason: 'side-off' });
    expect(
      (
        await api.caller().alarm.trigger({
          side: 'left',
          vibrationIntensity: 50,
          vibrationPattern: 'rise',
          duration: 20,
          force: true,
        })
      ).kind,
    ).toBe('started');
  });
});

describe('metrics', () => {
  test('sleep window update recomputes the period and exits; missing id is NOT_FOUND', async () => {
    const api = createTestApi();
    api.db
      .insert(sleepRecords)
      .values({
        side: 'left',
        enteredBedAt: 1000,
        leftBedAt: 9000,
        sleepPeriodSeconds: 8000,
        timesExitedBed: 2,
        presentIntervals: '[]',
        notPresentIntervals: '[[2000, 2100], [8500, 8600]]',
      })
      .run();
    const updated = await api
      .caller()
      .metrics.sleep.updateWindow({ id: 1, enteredBedAt: 1500, leftBedAt: 8000 });
    expect(updated).toMatchObject({
      status: 'valid',
      record: { sleepPeriodSeconds: 6500, timesExitedBed: 1 },
    });
    expect(
      await codeOf(
        api.caller().metrics.sleep.updateWindow({ id: 99, enteredBedAt: 1, leftBedAt: 2 }),
      ),
    ).toBe('NOT_FOUND');
    expect(
      await codeOf(
        api.caller().metrics.sleep.updateWindow({ id: 1, enteredBedAt: 5, leftBedAt: 2 }),
      ),
    ).toBe('BAD_REQUEST');
  });

  test('presence reads the tracker', async () => {
    const api = createTestApi();
    api.deps.presence.update('right', true);
    expect((await api.caller().metrics.presence.get()).right.present).toBe(true);
  });
});

describe('jobs, services, system', () => {
  test('jobs.run starts Python with the old windows and returns at once', async () => {
    const api = createTestApi({ now: 1_800_000_000 });
    expect(await api.caller().jobs.run({ job: 'calibrate', side: 'right' })).toEqual({
      started: true,
    });
    expect(api.recorded.python).toEqual([
      {
        job: 'calibrate',
        side: 'right',
        start: '2027-01-15T06:00:00.000Z',
        end: '2027-01-15T09:00:00.000Z',
      },
    ]);
  });

  test('services.update sets flags and starts or stops Sentry; enableBiometrics runs the installer', async () => {
    const api = createTestApi();
    const document = await api
      .caller()
      .services.update({ biometrics: { enabled: true }, sentryLogging: { enabled: true } });
    expect([document.biometrics.enabled, document.sentryLogging.enabled]).toEqual([true, true]);
    await api.caller().services.update({ sentryLogging: { enabled: false } });
    expect(api.recorded.sentry).toEqual(['start', 'stop']);
    const installing = await api.caller().services.enableBiometrics();
    expect(installing.biometrics.jobs.installation.status).toBe('started');
    expect(api.recorded.commands).toEqual(['enable-biometrics']);
  });

  test('an installation with no result after an hour shows as failed to the app; a late report wins', async () => {
    const api = createTestApi();
    await api.caller().services.enableBiometrics();
    api.clock.now += 60 * 60;
    expect((await api.caller().services.get()).biometrics.jobs.installation.status).toBe('started');
    api.clock.now += 1;
    const stalled = (await api.caller().services.get()).biometrics.jobs.installation;
    expect(stalled.status).toBe('failed');
    expect(stalled.message).toMatch(/No result after an hour/);
    // Internal REST keeps the stored status (frozen contract for Python and the scripts).
    const rest: unknown = await (await api.http('127.0.0.1').request('/api/services')).json();
    expect(rest).toMatchObject({ biometrics: { jobs: { installation: { status: 'started' } } } });
    // The script reports success late: that wins.
    setServiceHealth(api.db, {
      name: 'installation',
      status: 'healthy',
      message: '',
      updatedAt: api.clock.now,
    });
    expect((await api.caller().services.get()).biometrics.jobs.installation.status).toBe('healthy');
  });

  test('system: reboot, update and the API token', async () => {
    const api = createTestApi();
    await api.caller().system.reboot();
    await api.caller().system.update();
    expect(api.recorded.commands).toEqual(['reboot', 'update']);
    await api.caller().system.setApiToken({ token: 'correct horse battery staple' });
    expect(getApiTokenHash(api.db)).toBe(hashToken('correct horse battery staple'));
    await api.caller().system.setApiToken({ token: null });
    expect(getApiTokenHash(api.db)).toBeNull();
    expect(await codeOf(api.caller(false).system.logFiles())).toBe('UNAUTHORIZED');
    expect(await codeOf(api.caller().system.logs({ name: 'missing.log' }))).toBe('NOT_FOUND');
  });

  test('system: the current boot and the sample history', async () => {
    const api = createTestApi();
    expect(await api.caller(false).system.currentBoot()).toBeNull();
    addSystemSample(api.db, sample(1_000, 'boot-a', 900));
    addSystemSample(api.db, sample(2_000, 'boot-b', 60));
    addSystemSample(api.db, sample(2_600, 'boot-b', 660));
    const boot = await api.caller(false).system.currentBoot();
    expect([boot?.first.at, boot?.latest.at]).toEqual([2_000, 2_600]);
    const history = await api.caller().system.samples({ from: 1_500, to: 3_000 });
    expect(history.map((row) => row.at)).toEqual([2_000, 2_600]);
    expect(await codeOf(api.caller(false).system.samples({ from: 0, to: 1 }))).toBe('UNAUTHORIZED');
    expect(await codeOf(api.caller().system.samples({ from: 2, to: 1 }))).toBe('BAD_REQUEST');
  });
});
