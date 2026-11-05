import { z } from 'zod';
import serverInfo from '../serverInfo.json' with { type: 'json' };

const ServerInfoSchema = z.object({ version: z.string(), branch: z.string() });

export type ServerInfo = z.infer<typeof ServerInfoSchema>;

/** The running release, from `server/src/serverInfo.json` (also read by Python and the update scripts). */
export function loadServerInfo(): ServerInfo {
  return ServerInfoSchema.parse(serverInfo);
}

/** Compares x.y.z versions; anything else is not comparable. */
export function isNewerVersion(candidate: string, current: string): boolean | undefined {
  const parse = (value: string) =>
    /^\d+\.\d+\.\d+$/.test(value) ? value.split('.').map(Number) : undefined;
  const next = parse(candidate);
  const now = parse(current);
  if (!next || !now) return undefined;
  for (let index = 0; index < 3; index++) {
    const difference = (next[index] ?? 0) - (now[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

export type UpdateCheck =
  | { latest: ServerInfo; updateAvailable: boolean | undefined }
  | { latest: undefined; reason: string };

/** Fetches the fork's serverInfo.json. Offline or failing is an answer, not an error. */
export async function checkForUpdate(options: {
  url: string;
  current: ServerInfo;
  fetch: typeof globalThis.fetch;
  timeoutMs: number;
}): Promise<UpdateCheck> {
  try {
    const response = await options.fetch(options.url, {
      signal: AbortSignal.timeout(options.timeoutMs),
    });
    if (!response.ok) return { latest: undefined, reason: `HTTP ${String(response.status)}` };
    const parsed = ServerInfoSchema.safeParse(await response.json());
    if (!parsed.success) return { latest: undefined, reason: 'unexpected serverInfo.json' };
    return {
      latest: parsed.data,
      updateAvailable: isNewerVersion(parsed.data.version, options.current.version),
    };
  } catch (error) {
    return { latest: undefined, reason: error instanceof Error ? error.message : String(error) };
  }
}
