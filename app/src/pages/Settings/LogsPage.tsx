// The server log viewer. The server returns a bounded tail of one file; it is polled while this
// page is open (the old page streamed it over SSE).
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from '@/components/ui/focus';
import { SELECT_CLASS, SettingRow } from './SettingsLayout.tsx';
import { SubpageHeader } from './SubpageHeader.tsx';

const POLL_MS = 3_000;
/** Within this many pixels of the end counts as "at the bottom", so new lines keep scrolling. */
const BOTTOM_SLACK_PX = 50;

function LogTail({ name }: { name: string }) {
  const trpc = useTRPC();
  const tail = useQuery({
    ...trpc.system.logs.queryOptions({ name }),
    refetchInterval: POLL_MS,
  });
  const scroller = useRef<HTMLPreElement>(null);
  const atBottom = useRef(true);
  const text = tail.data?.text;

  // Follow new lines only while the reader is already at the end (a DOM side effect).
  useEffect(() => {
    const element = scroller.current;
    if (element && atBottom.current) element.scrollTop = element.scrollHeight;
  }, [text]);

  if (tail.isPending) return <Skeleton className="h-96 rounded-[22px]" />;
  if (tail.isError) {
    return (
      <p role="alert" className="text-destructive text-sm">
        Could not read {name}: {tail.error.message}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {tail.data.truncated && (
        <p className="text-muted-foreground text-xs">Showing the end of the file.</p>
      )}
      {/* A scrolling region must take focus so keyboards can scroll it (WCAG 2.1.1, axe). */}
      <pre
        ref={scroller}
        // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
        tabIndex={0}
        aria-label={`Contents of ${name}`}
        onScroll={(event) => {
          const element = event.currentTarget;
          atBottom.current =
            element.scrollHeight - element.scrollTop <= element.clientHeight + BOTTOM_SLACK_PX;
        }}
        className={cn(
          'bg-card h-[60dvh] overflow-y-auto rounded-[22px] p-4.5 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap',
          FOCUS_RING,
        )}
      >
        {tail.data.text}
      </pre>
    </div>
  );
}

export function LogsPage() {
  const trpc = useTRPC();
  const selectId = useId();
  const files = useQuery(trpc.system.logFiles.queryOptions());
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  // Newest first from the server; default to it, as the old page did.
  const selected = chosen ?? files.data?.[0]?.name;

  return (
    <div className="flex flex-col gap-4.5">
      <SubpageHeader title="Logs" />
      {files.isPending && <Skeleton className="h-14 rounded-[22px]" />}
      {files.isError && (
        <p role="alert" className="text-destructive text-sm">
          Could not list log files: {files.error.message}
        </p>
      )}
      {files.data?.length === 0 && <p className="text-sm">There are no log files.</p>}
      {files.data && files.data.length > 0 && (
        <div className="bg-card rounded-[22px] px-4.5">
          <SettingRow label="Log file" labelFor={selectId}>
            <select
              id={selectId}
              value={selected}
              onChange={(event) => {
                setChosen(event.target.value);
              }}
              className={cn(SELECT_CLASS, 'max-w-[65%]')}
            >
              {files.data.map((file) => (
                <option key={file.name} value={file.name}>
                  {file.name}
                </option>
              ))}
            </select>
          </SettingRow>
        </div>
      )}
      {selected !== undefined && <LogTail key={selected} name={selected} />}
    </div>
  );
}
