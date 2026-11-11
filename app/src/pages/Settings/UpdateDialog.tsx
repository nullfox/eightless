// Confirms and starts an eightless update, then polls device.status until the new version
// answers (as the old dialog did). The server is down while it updates, so failed polls are
// expected.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useTRPC } from '@/lib/trpc';
import { useDeviceStatusOptions } from '@/lib/deviceStatus';

type UpdatePhase = { kind: 'confirm' } | { kind: 'updating' } | { kind: 'failed'; message: string };
type UpdateView = UpdatePhase | { kind: 'done' };

function describe(view: UpdateView, current: string, latest: string) {
  switch (view.kind) {
    case 'confirm':
      return {
        title: 'Update eightless?',
        description: `Update from ${current} to ${latest}? This takes about 3 minutes and this page is unavailable while it runs.`,
      };
    case 'updating':
      return {
        title: 'Updating eightless…',
        description: `Updating from ${current} to ${latest}. This page is unavailable until the update finishes, usually about 3 minutes. If it takes much longer, run fs-debug on the Pod for details.`,
      };
    case 'done':
      return {
        title: 'Update completed',
        description: `eightless ${latest} is running. Reload the page to use it.`,
      };
    case 'failed':
      return { title: 'Update did not start', description: view.message };
  }
}

export function UpdateDialog({ current, latest }: { current: string; latest: string }) {
  const trpc = useTRPC();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<UpdatePhase>({ kind: 'confirm' });
  const update = useMutation(
    trpc.system.update.mutationOptions({
      onSuccess: () => {
        setPhase({ kind: 'updating' });
      },
      onError: (error) => {
        setPhase({ kind: 'failed', message: error.message });
      },
    }),
  );
  const status = useQuery({
    ...useDeviceStatusOptions(),
    enabled: phase.kind === 'updating',
    refetchInterval: 5_000,
    retry: true,
  });
  const view: UpdateView =
    phase.kind === 'updating' && status.data?.freeSleep.version === latest
      ? { kind: 'done' }
      : phase;
  const { title, description } = describe(view, current, latest);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next && phase.kind === 'failed') setPhase({ kind: 'confirm' });
      }}
    >
      <Button
        size="sm"
        className="text-[13px]"
        onClick={() => {
          setOpen(true);
        }}
      >
        Update
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {view.kind === 'done' ? (
            <Button
              className="min-h-11"
              onClick={() => {
                window.location.reload();
              }}
            >
              Reload
            </Button>
          ) : view.kind === 'confirm' ? (
            <Button
              className="min-h-11"
              disabled={update.isPending}
              onClick={() => {
                update.mutate();
              }}
            >
              Update
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
