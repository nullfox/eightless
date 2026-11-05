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
import { Card } from '@/components/ui/card';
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
import { fromWallClockInput, nightDate, toWallClockInput } from './podClock.ts';

/** The design's square icon buttons on the night card. */
const ICON_BUTTON = 'rounded-xl bg-white/10';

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
          variant="secondary"
          size="icon"
          className={ICON_BUTTON}
          aria-label="Delete sleep record"
          disabled={remove.isPending}
        >
          <Trash2 aria-hidden />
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

/** The selected night: its date and length, edit and delete, and the in-bed tiles. */
export function SleepRecordCard({ record, timeZone }: { record: SleepRecord; timeZone: string }) {
  const [editing, setEditing] = useState(false);
  const tiles = [
    { label: 'In bed', value: formatTime(record.enteredBedAt, timeZone) },
    { label: 'Out of bed', value: formatTime(record.leftBedAt, timeZone) },
    {
      label: 'Got up',
      value: `${String(record.timesExitedBed)} ${record.timesExitedBed === 1 ? 'time' : 'times'}`,
    },
  ];

  return (
    <Card className="gap-3.5 p-4.5">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-muted-foreground text-[13px]">
            {nightDate(record.enteredBedAt, timeZone)}
          </h2>
          <p className="text-[40px] leading-tight font-semibold tracking-[-0.04em] tabular-nums">
            {formatDuration(record.leftBedAt - record.enteredBedAt)}
          </p>
        </div>
        <Button
          variant="secondary"
          size="icon"
          className={ICON_BUTTON}
          aria-label="Edit sleep record"
          onClick={() => {
            setEditing(true);
          }}
        >
          <Pencil aria-hidden />
        </Button>
        <DeleteRecordButton record={record} />
      </div>
      <dl className="grid grid-cols-3 gap-2">
        {tiles.map(({ label, value }) => (
          <div key={label} className="flex flex-col gap-0.5 rounded-[14px] bg-black/20 p-3">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="text-base font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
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
