// Times are epoch seconds from the API and are shown in the Pod's time zone, not the phone's.

export function formatTime(epochSeconds: number, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(epochSeconds * 1000);
}

export function formatDate(epochSeconds: number, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(epochSeconds * 1000);
}

export function formatDateTime(epochSeconds: number, timeZone: string): string {
  return `${formatDate(epochSeconds, timeZone)}, ${formatTime(epochSeconds, timeZone)}`;
}

/** "7h 30m" */
export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return hours > 0 ? `${String(hours)}h ${String(minutes)}m` : `${String(minutes)}m`;
}

/** The `HH:mm` (24-hour, the API's wall-clock format) of an instant in the Pod's time zone. */
export function clockTimeAt(epochSeconds: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(epochSeconds * 1000);
  const hour = parts.find((part) => part.type === 'hour')?.value;
  const minute = parts.find((part) => part.type === 'minute')?.value;
  if (hour === undefined || minute === undefined) throw new Error('Intl gave no hour or minute');
  return `${hour}:${minute}`;
}

/** A wall-clock `HH:mm` from a schedule in the viewer's style ("10:30 PM"); no zone involved. */
export function formatClockTime(time: string): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return new Intl.DateTimeFormat(undefined, {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
  }).format(Date.UTC(2000, 0, 1, hours, minutes));
}
