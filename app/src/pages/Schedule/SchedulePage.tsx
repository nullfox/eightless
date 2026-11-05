import { DAYS_OF_WEEK, SchedulesSchema, type DayOfWeek, type Side } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { SideSwitch } from '@/components/SideSwitch';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSelectedSide } from '@/state/useSelectedSide';
import { AlarmSection } from './AlarmSection.tsx';
import { ApplyToDays } from './ApplyToDays.tsx';
import type { EditDay } from './dayEdit.ts';
import { DAYS_FROM_MONDAY, dayName, shortDayName } from './dayNames.ts';
import { PowerSection } from './PowerSection.tsx';
import { useScheduleDraft } from './scheduleStore.ts';
import { sameContent, scheduleIssues, tonightDay } from './scheduleRules.ts';
import { TemperatureSteps } from './TemperatureSteps.tsx';
import { UnsavedChangesGuard } from './UnsavedChangesGuard.tsx';

const isDay = (value: string): value is DayOfWeek => DAYS_OF_WEEK.some((day) => day === value);
const sideLabel = (side: Side) => (side === 'left' ? 'Left' : 'Right');

export function SchedulePage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const saved = useQuery(trpc.schedules.get.queryOptions());
  const settings = useQuery(trpc.settings.get.queryOptions());
  const { side, setSide } = useSelectedSide();
  const { draft, editDay, copyDay, discard } = useScheduleDraft();
  const [openedAt] = useState(() => Date.now());
  const [pickedDay, setPickedDay] = useState<DayOfWeek>();

  const save = useMutation(
    trpc.schedules.save.mutationOptions({
      onSuccess: async (stored) => {
        queryClient.setQueryData(trpc.schedules.get.queryKey(), stored);
        discard();
        toast.success('Schedule saved');
        await queryClient.invalidateQueries({ queryKey: trpc.schedules.preview.queryKey() });
      },
      onError: (error) => {
        toast.error(`The schedule was not saved: ${error.message}`);
      },
    }),
  );

  if (saved.isError || settings.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>The schedule could not be loaded. Try again shortly.</AlertDescription>
      </Alert>
    );
  }
  if (!saved.data || !settings.data) return <Skeleton className="h-96 w-full" />;

  const savedDocument = saved.data;
  const schedules = draft ?? savedDocument;
  const dirty = draft !== undefined && !sameContent(draft, savedDocument);
  const issues = scheduleIssues(schedules, savedDocument);
  const day = pickedDay ?? tonightDay(openedAt, settings.data.timeZone);
  const schedule = schedules[side][day];
  const format = settings.data.temperatureFormat;
  const here = issues.filter((issue) => issue.side === side && issue.day === day);
  const elsewhere = issues.filter((issue) => issue.side !== side || issue.day !== day);
  const edit: EditDay = (change) => {
    editDay(savedDocument, side, day, change);
  };

  const onSave = () => {
    const parsed = SchedulesSchema.safeParse(schedules);
    if (parsed.success) save.mutate(parsed.data);
    else toast.error(`The schedule is not valid: ${parsed.error.issues[0]?.message ?? ''}`);
  };

  return (
    <div className="flex flex-col gap-4.5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="shrink-0 text-[30px] font-semibold tracking-[-0.03em]">Schedule</h1>
        <SideSwitch />
      </div>
      <fieldset disabled={save.isPending} className="contents">
        <Tabs
          value={day}
          onValueChange={(value) => {
            if (isDay(value)) setPickedDay(value);
          }}
          className="gap-4.5"
        >
          <TabsList
            aria-label="Day of the week"
            className="grid grid-cols-7 gap-1 rounded-none bg-transparent p-0"
          >
            {DAYS_FROM_MONDAY.map((option) => (
              <TabsTrigger
                key={option}
                value={option}
                className="h-14.5 flex-col gap-1 rounded-[18px] bg-white/8 px-0 text-[13px]"
              >
                {/* Short on screen, the full name for screen readers (not aria-label: the visible
                    text must be part of the name). */}
                <span aria-hidden>{shortDayName(option)}</span>
                <span className="sr-only">{dayName(option)}</span>
                {/* Bright when this day's power schedule is on. */}
                <span
                  aria-hidden
                  className={cn(
                    'size-1.25 rounded-full bg-current',
                    !schedules[side][option].power.enabled && 'opacity-20',
                  )}
                />
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent
            value={day}
            className="grid items-start gap-3.5 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] min-[900px]:gap-4.5"
          >
            <div className="flex min-w-0 flex-col gap-3.5">
              <PowerSection
                day={day}
                schedule={schedule}
                edit={edit}
                format={format}
                issue={here.find((issue) => issue.field === 'power')?.message}
              />
              <TemperatureSteps schedule={schedule} edit={edit} format={format} />
            </div>
            <div className="flex min-w-0 flex-col gap-3.5">
              <AlarmSection
                side={side}
                schedule={schedule}
                edit={edit}
                issue={here.find((issue) => issue.field === 'alarm')?.message}
              />
              <ApplyToDays
                day={day}
                onApply={(days) => {
                  copyDay(savedDocument, side, day, days);
                }}
              />
            </div>
          </TabsContent>
        </Tabs>
      </fieldset>

      <UnsavedChangesGuard dirty={dirty} onDiscard={discard} />
      {dirty && (
        // Phones: edge to edge, sitting on the tab bar (main's pb-28 leaves 3rem above the 4rem
        // bar, so -mb-12 closes the gap). From 900 px: a floating card at the column's bottom.
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-5 -mb-12 flex flex-col gap-2 border-t border-white/10 bg-[#141416]/96 px-4.5 py-3 backdrop-blur min-[900px]:bottom-6 min-[900px]:mx-0 min-[900px]:mb-0 min-[900px]:rounded-[22px] min-[900px]:border">
          {elsewhere.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {elsewhere.map((issue) => (
                <li key={`${issue.side}-${issue.day}-${issue.field}`}>
                  <Button
                    variant="link"
                    className="text-destructive h-auto p-0 text-left whitespace-normal"
                    onClick={() => {
                      setSide(issue.side);
                      setPickedDay(issue.day);
                    }}
                  >
                    {sideLabel(issue.side)}, {dayName(issue.day)}: {issue.message}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-2.5">
            <span className="flex-1 text-sm font-medium">Unsaved changes</span>
            <Button variant="secondary" disabled={save.isPending} onClick={discard}>
              Discard
            </Button>
            <Button disabled={save.isPending || issues.length > 0} onClick={onSave}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
