// Port of the old MovementChart bucketing. It groups raw movement into three *movement levels*
// with the old thresholds (200 and 900). It is not sleep-stage detection, and must not be
// labelled as such.
import type { MovementRecord } from '@free-sleep/shared';

export const MOVEMENT_LEVELS = [
  { level: 1, label: 'Low', range: 'under 200' },
  { level: 2, label: 'Medium', range: '200 to 899' },
  { level: 3, label: 'High', range: '900 or more' },
] as const;

export type MovementLevel = (typeof MOVEMENT_LEVELS)[number]['level'];
export type MovementPoint = { time: number; level: MovementLevel };

const BUCKET_SECONDS = 60;
/** Medium and High stretch to at least 10 minutes so short bursts stay visible. */
const MIN_ACTIVE_SECONDS = 10 * 60;

function levelOf(movement: number): MovementLevel {
  if (movement >= 900) return 3;
  if (movement >= 200) return 2;
  return 1;
}

/**
 * One point per minute from the first record to the last: the minute's highest movement as a
 * level (an empty minute is Low), then every Medium or High minute widened to its neighbours
 * within 5 minutes either side.
 */
export function movementLevels(records: readonly MovementRecord[]): MovementPoint[] {
  if (records.length === 0) return [];
  const sorted = [...records].sort((first, second) => first.timestamp - second.timestamp);
  const firstBucket = Math.floor((sorted[0]?.timestamp ?? 0) / BUCKET_SECONDS);
  const lastBucket = Math.floor((sorted.at(-1)?.timestamp ?? 0) / BUCKET_SECONDS);

  const peaks = new Array<number>(lastBucket - firstBucket + 1).fill(0);
  for (const record of sorted) {
    const index = Math.floor(record.timestamp / BUCKET_SECONDS) - firstBucket;
    peaks[index] = Math.max(peaks[index] ?? 0, record.totalMovement);
  }
  const levels = peaks.map(levelOf);

  const radius = Math.ceil(MIN_ACTIVE_SECONDS / BUCKET_SECONDS / 2);
  const widened = levels.map((_, index) => {
    const window = levels.slice(Math.max(0, index - radius), index + radius + 1);
    return window.reduce<MovementLevel>(
      (highest, level) => (level >= 2 && level > highest ? level : highest),
      levels[index] ?? 1,
    );
  });

  return widened.map((level, index) => ({
    time: (firstBucket + index) * BUCKET_SECONDS,
    level,
  }));
}
