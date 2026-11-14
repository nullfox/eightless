// What decide() would have done on stored nights. Run against a COPY of a Pod's database
// (opening it applies migrations):
//   node server/src/autopilot/replay.ts <copy-of-free-sleep.db> <from YYYY-MM-DD> <to YYYY-MM-DD> [left|right] [conservative|standard]
// Nothing imports this file: the server bundle must not contain a command line (see backtest.ts).
import path from 'node:path';
import { DateTime } from 'luxon';
import { getSettings } from '../db/repositories/settings.ts';
import { replayNights } from './backtest.ts';

if (import.meta.main) {
  const [file, from, to, side = 'left', profile = 'conservative'] = process.argv.slice(2);
  if (
    !file ||
    !from ||
    !to ||
    (side !== 'left' && side !== 'right') ||
    (profile !== 'conservative' && profile !== 'standard')
  ) {
    console.error(
      'usage: node server/src/autopilot/replay.ts <copy-of-free-sleep.db> <from YYYY-MM-DD> <to YYYY-MM-DD> [left|right] [conservative|standard]',
    );
    process.exit(2);
  }
  const { openDatabase } = await import('../db/connection.ts');
  const connection = openDatabase({
    file,
    migrationsFolder: path.resolve(import.meta.dirname, '../../drizzle'),
  });
  const zone = getSettings(connection.db).timeZone;
  for (const night of replayNights(connection.db, { side, from, to, profile })) {
    const changes = night.changes.map(
      (change) =>
        `${DateTime.fromSeconds(change.at, { zone }).toFormat('HH:mm')} ${String(change.targetF)}°F ${change.reason}`,
    );
    console.log(
      `${night.night}: ${String(night.evaluations)} evaluations, ${String(night.changes.length)} changes, offset ${String(night.minOffsetF)}..${String(night.maxOffsetF)} °F${changes.length > 0 ? `\n  ${changes.join('\n  ')}` : ''}`,
    );
  }
  connection.close();
}
