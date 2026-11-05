import type { Side } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, AlarmClockOff } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { clockTimeAt, formatTime } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { DAY_SECONDS, useUpcomingEvents } from './useUpcomingEvents.ts';

type OpenDialog = 'none' | 'move' | 'skip' | 'restore';

/**
 * Tonight's alarm for the side (the planner's next alarm within a day, so overrides are already
 * applied), with "move tonight's alarm", "skip tonight" and "undo skip".
 */
export function AlarmNotice({ side }: { side: Side }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const settings = useQuery(trpc.settings.get.queryOptions());
  const upcoming = useUpcomingEvents();
  const [dialog, setDialog] = useState<OpenDialog>('none');
  const [moveTo, setMoveTo] = useState('');

  const onSuccess = async () => {
    setDialog('none');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.settings.get.queryKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.schedules.preview.queryKey() }),
    ]);
  };
  const onError = (error: { message: string }) => {
    toast.error(`The alarm was not changed: ${error.message}`);
  };
  const setOverride = useMutation(trpc.alarm.setOverride.mutationOptions({ onSuccess, onError }));
  const clearOverride = useMutation(
    trpc.alarm.clearOverride.mutationOptions({ onSuccess, onError }),
  );

  if (!settings.data || !upcoming.data) return null;
  const { timeZone } = settings.data;
  const now = upcoming.dataUpdatedAt / 1000;
  const override = settings.data[side].scheduleOverrides.alarm;
  const skipped =
    override.disabled && override.expiresAt !== '' && Date.parse(override.expiresAt) / 1000 > now;
  const alarms = upcoming.data.filter(
    (event) => event.kind === 'alarm' && event.side === side && event.at <= now + DAY_SECONDS,
  );
  const first = alarms.at(0);
  const last = alarms.at(-1);
  if (!skipped && (first === undefined || last === undefined)) return null;

  const busy = setOverride.isPending || clearOverride.isPending;
  const firstTime = first ? clockTimeAt(first.at, timeZone) : '';

  return (
    <Alert>
      {skipped ? <AlarmClockOff aria-hidden /> : <AlarmClock aria-hidden />}
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
        {skipped || first === undefined || last === undefined ? (
          <>
            <span className="text-foreground">Tonight&apos;s alarm is off</span>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setDialog('restore');
              }}
            >
              Turn back on
            </Button>
          </>
        ) : (
          <>
            <span className="text-foreground flex items-center gap-2">
              Alarm at
              <Button
                variant="outline"
                className="min-h-11"
                aria-label={`Alarm at ${formatTime(first.at, timeZone)}, change tonight's time`}
                onClick={() => {
                  setMoveTo(firstTime);
                  setDialog('move');
                }}
              >
                {formatTime(first.at, timeZone)}
              </Button>
            </span>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setDialog('skip');
              }}
            >
              Skip tonight
            </Button>
          </>
        )}
      </AlertDescription>

      <Dialog
        open={dialog === 'move'}
        onOpenChange={(open) => {
          if (!open) setDialog('none');
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change tonight&apos;s alarm</DialogTitle>
            <DialogDescription>Only tonight; the schedule stays as it is.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="alarm-move-time">Alarm time</Label>
            <Input
              id="alarm-move-time"
              type="time"
              className="min-h-11"
              value={moveTo}
              onChange={(event) => {
                setMoveTo(event.target.value);
              }}
            />
          </div>
          <DialogFooter>
            <Button
              className="min-h-11"
              disabled={busy || moveTo === '' || moveTo === firstTime}
              onClick={() => {
                setOverride.mutate({ side, mode: 'move', time: moveTo });
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={dialog === 'skip' || dialog === 'restore'}
        onOpenChange={(open) => {
          if (!open) setDialog('none');
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {dialog === 'restore' ? 'Turn tonight’s alarm back on?' : 'Skip tonight’s alarm?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {dialog === 'restore'
                ? 'The scheduled alarm will ring as usual.'
                : 'Only tonight; the alarm rings again tomorrow.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={busy}
              onClick={(event) => {
                // Stay open until the server answers; onSuccess closes it.
                event.preventDefault();
                if (dialog === 'restore') clearOverride.mutate({ side });
                else if (last)
                  setOverride.mutate({ side, mode: 'skip', time: clockTimeAt(last.at, timeZone) });
              }}
            >
              {dialog === 'restore' ? 'Turn on' : 'Skip'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Alert>
  );
}
