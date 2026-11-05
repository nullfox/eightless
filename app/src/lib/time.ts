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
