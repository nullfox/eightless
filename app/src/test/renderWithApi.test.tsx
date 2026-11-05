import { useMutation, useQuery } from '@tanstack/react-query';
import { fireEvent, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { useTRPC } from '@/lib/trpc';
import { renderWithApi } from './renderWithApi.tsx';

function Probe() {
  const trpc = useTRPC();
  const version = useQuery(trpc.system.version.queryOptions());
  const reboot = useMutation(trpc.system.reboot.mutationOptions());
  return (
    <div>
      <p>{version.data?.current.version ?? 'loading'}</p>
      <button
        type="button"
        onClick={() => {
          reboot.mutate();
        }}
      >
        reboot
      </button>
    </div>
  );
}

test('answers queries from the fakes and records mutations', async () => {
  const { calls } = renderWithApi(<Probe />, {
    responses: {
      'system.version': {
        current: { version: '3.0.3', branch: 'main' },
        update: { reason: 'offline' },
      },
      'system.reboot': null,
    },
  });
  expect(await screen.findByText('3.0.3')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'reboot' }));
  await screen.findByText('3.0.3');
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(calls.map((call) => call.path)).toEqual(['system.version', 'system.reboot']);
});
