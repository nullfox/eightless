import type { Side } from '@free-sleep/shared';
import { AlarmClock } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useClearAlarm } from './useDeviceStatus.ts';

/** Full attention while the side's alarm vibrates; closing the dialog stops it. */
export function AlarmDismissal({ side, vibrating }: { side: Side; vibrating: boolean }) {
  const clearAlarm = useClearAlarm();
  return (
    <AlertDialog
      open={vibrating}
      onOpenChange={(open) => {
        if (!open) clearAlarm.mutate({ side });
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader className="items-center text-center">
          <AlarmClock aria-hidden className="size-10 motion-safe:animate-pulse" />
          <AlertDialogTitle>Alarm</AlertDialogTitle>
          <AlertDialogDescription>Your alarm is vibrating.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogAction className="min-h-12 w-full text-base">Dismiss alarm</AlertDialogAction>
      </AlertDialogContent>
    </AlertDialog>
  );
}
