import type { SleepRecord } from '@free-sleep/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { useTRPC } from '@/lib/trpc';
import { formatDuration, formatTime } from '@/lib/time';
import { fromWallClockInput, nightWeekday, toWallClockInput } from './podClock.ts';

/** Every cached sleep list, whatever its range, is stale after an edit or delete. */
function useInvalidateSleepLists() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: trpc.metrics.sleep.list.pathKey() });
}

/** The two times as Pod-local text, mounted fresh each time the dialog opens. */
function EditWindowForm({
  record,
  timeZone,
  onDone,
}: {
  record: SleepRecord;
  timeZone: string;
  onDone: () => void;
}) {
  const trpc = useTRPC();
  const invalidate = useInvalidateSleepLists();
  const enteredId = useId();
  const leftId = useId();
  const [enteredText, setEnteredText] = useState(() =>
    toWallClockInput(record.enteredBedAt, timeZone),
  );
  const [leftText, setLeftText] = useState(() => toWallClockInput(record.leftBedAt, timeZone));
  const save = useMutation(
    trpc.metrics.sleep.updateWindow.mutationOptions({
      onSuccess: async () => {
        await invalidate();
        onDone();
      },
      onError: (error) => {
        toast.error(`Sleep record not saved: ${error.message}`);
      },
    }),
  );

  const enteredBedAt = fromWallClockInput(enteredText, timeZone);
  const leftBedAt = fromWallClockInput(leftText, timeZone);
  const problem =
    enteredBedAt === undefined || leftBedAt === undefined
      ? 'Enter both times (a time skipped by a clock change does not exist).'
      : leftBedAt <= enteredBedAt
        ? 'The time you left bed must be after the time you got in.'
        : undefined;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (enteredBedAt !== undefined && leftBedAt !== undefined && problem === undefined) {
          save.mutate({ id: record.id, enteredBedAt, leftBedAt });
        }
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={enteredId}>Entered bed at</Label>
        <Input
          id={enteredId}
          type="datetime-local"
          className="min-h-11"
          value={enteredText}
          onChange={(event) => {
            setEnteredText(event.target.value);
          }}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={leftId}>Left bed at</Label>
        <Input
          id={leftId}
          type="datetime-local"
          className="min-h-11"
          value={leftText}
          onChange={(event) => {
            setLeftText(event.target.value);
          }}
        />
      </div>
      {problem && (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" className="min-h-11" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          className="min-h-11"
          disabled={problem !== undefined || save.isPending}
        >
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteRecordButton({ record }: { record: SleepRecord }) {
  const trpc = useTRPC();
  const invalidate = useInvalidateSleepLists();
  const remove = useMutation(
    trpc.metrics.sleep.delete.mutationOptions({
      onSuccess: invalidate,
      onError: (error) => {
        toast.error(`Sleep record not deleted: ${error.message}`);
      },
    }),
  );
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label="Delete sleep record"
          disabled={remove.isPending}
        >
          <Trash2 aria-hidden className="text-destructive" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this sleep record?</AlertDialogTitle>
          <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="min-h-11"
            onClick={() => {
              remove.mutate({ id: record.id });
            }}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function SleepRecordCard({ record, timeZone }: { record: SleepRecord; timeZone: string }) {
  const [editing, setEditing] = useState(false);
  const rows = [
    {
      label: 'Night',
      value: `${nightWeekday(record.enteredBedAt, timeZone, 'long')} – ${nightWeekday(record.leftBedAt, timeZone, 'long')}`,
    },
    { label: 'Bedtime', value: formatTime(record.enteredBedAt, timeZone) },
    { label: 'Wake time', value: formatTime(record.leftBedAt, timeZone) },
    { label: 'Duration', value: formatDuration(record.leftBedAt - record.enteredBedAt) },
    {
      label: 'Times exited bed',
      value: `${String(record.timesExitedBed)} ${record.timesExitedBed === 1 ? 'time' : 'times'}`,
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base font-semibold">Sleep summary</h2>
        </CardTitle>
        <CardAction className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label="Edit sleep record"
            onClick={() => {
              setEditing(true);
            }}
          >
            <Pencil aria-hidden />
          </Button>
          <DeleteRecordButton record={record} />
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col gap-2">
          {rows.map(({ label, value }) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="font-medium">{label}</dt>
              <dd className="text-right tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit sleep record</DialogTitle>
            <DialogDescription>
              Times are in the Pod&apos;s time zone ({timeZone}).
            </DialogDescription>
          </DialogHeader>
          <EditWindowForm
            record={record}
            timeZone={timeZone}
            onDone={() => {
              setEditing(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </Card>
  );
}
