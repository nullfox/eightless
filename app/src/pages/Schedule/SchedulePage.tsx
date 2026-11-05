import { DAYS_OF_WEEK, SchedulesSchema, type DayOfWeek, type Side } from '@free-sleep/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { SideSwitch } from '@/components/SideSwitch';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTRPC } from '@/lib/trpc';
import { useUiStore } from '@/state/uiStore';
import { AlarmSection } from './AlarmSection.tsx';
import { ApplyToDays } from './ApplyToDays.tsx';
import type { EditDay } from './dayEdit.ts';
import { dayName, shortDayName } from './dayNames.ts';
import { PowerSection } from './PowerSection.tsx';
import { ScheduleChart } from './ScheduleChart.tsx';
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
  const { side, setSide } = useUiStore();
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
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Schedule</h1>
        {dirty && <Badge variant="secondary">Unsaved changes</Badge>}
      </div>
      <SideSwitch />
      <fieldset disabled={save.isPending} className="contents">
        <Tabs
          value={day}
          onValueChange={(value) => {
            if (isDay(value)) setPickedDay(value);
          }}
        >
          <TabsList aria-label="Day of the week" className="w-full group-data-horizontal/tabs:h-11">
            {DAYS_OF_WEEK.map((option) => (
              <TabsTrigger key={option} value={option} aria-label={dayName(option)}>
                {shortDayName(option)}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={day} className="flex flex-col gap-4">
            {schedule.power.enabled ? (
              <Card>
                <CardContent>
                  <ErrorBoundary label="The schedule chart">
                    <ScheduleChart schedule={schedule} format={format} />
                  </ErrorBoundary>
                </CardContent>
              </Card>
            ) : (
              <p className="text-muted-foreground">The power schedule is off for {dayName(day)}.</p>
            )}
            <PowerSection
              schedule={schedule}
              edit={edit}
              format={format}
              issue={here.find((issue) => issue.field === 'power')?.message}
            />
            <Card className="py-0">
              <CardContent>
                <Accordion type="single" collapsible>
                  <AccordionItem value="steps">
                    <AccordionTrigger className="min-h-11 text-base">
                      Temperature changes
                    </AccordionTrigger>
                    <AccordionContent>
                      <TemperatureSteps schedule={schedule} edit={edit} format={format} />
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="alarm">
                    <AccordionTrigger className="min-h-11 text-base">Alarm</AccordionTrigger>
                    <AccordionContent>
                      <AlarmSection
                        side={side}
                        schedule={schedule}
                        edit={edit}
                        issue={here.find((issue) => issue.field === 'alarm')?.message}
                      />
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="copy">
                    <AccordionTrigger className="min-h-11 text-base">
                      Copy to other days
                    </AccordionTrigger>
                    <AccordionContent>
                      <ApplyToDays
                        day={day}
                        onApply={(days) => {
                          copyDay(savedDocument, side, day, days);
                        }}
                      />
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </fieldset>

      {dirty && (
        <div className="bg-background/95 sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] flex flex-col gap-2 rounded-xl border p-3 backdrop-blur">
          {elsewhere.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {elsewhere.map((issue) => (
                <li key={`${issue.side}-${issue.day}-${issue.field}`}>
                  <Button
                    variant="link"
                    className="text-destructive h-auto min-h-11 p-0 whitespace-normal"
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
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              className="min-h-11"
              disabled={save.isPending}
              onClick={discard}
            >
              Discard
            </Button>
            <Button
              className="min-h-11"
              disabled={save.isPending || issues.length > 0}
              onClick={onSave}
            >
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </div>
      )}
      <UnsavedChangesGuard dirty={dirty} onDiscard={discard} />
    </div>
  );
}
