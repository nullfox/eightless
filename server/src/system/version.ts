import { z } from 'zod';
import serverInfo from '../serverInfo.json' with { type: 'json' };

const ServerInfoSchema = z.object({ version: z.string(), branch: z.string() });

export type ServerInfo = z.infer<typeof ServerInfoSchema>;

/** The running release, from `server/src/serverInfo.json` (also read by Python and the update scripts). */
export function loadServerInfo(): ServerInfo {
  return ServerInfoSchema.parse(serverInfo);
}
