// P2-3: our connection and a second writer configured like biometrics/db.py share one file
// without SQLITE_BUSY.
import { Worker } from 'node:worker_threads';
import { sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { movement } from '../../src/db/schema.ts';
import { openTestDatabase, tempDbFile } from '../support/database.ts';

const ROWS = 2000;

// Stands in for the Python streamer: its own connection, Python's PRAGMAs, autocommit inserts.
const PYTHON_LIKE_WRITER = `
const { workerData, parentPort } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(workerData.file);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA busy_timeout = 5000');
db.exec('PRAGMA synchronous = NORMAL');
db.exec('PRAGMA foreign_keys = ON');
const insert = db.prepare(
  'INSERT INTO vitals (side, timestamp, heart_rate, hrv, breathing_rate) VALUES (?, ?, ?, ?, ?) ON CONFLICT(side, timestamp) DO NOTHING',
);
parentPort.postMessage('ready');
for (let index = 0; index < workerData.rows; index++) insert.run('left', index, 60, 40, 14);
db.close();
parentPort.postMessage('done');
`;

test('sets the same PRAGMAs as the Python writer', () => {
  const connection = openTestDatabase(tempDbFile());
  const pragma = (name: string) => connection.db.get(sql.raw(`PRAGMA ${name}`));
  expect(pragma('journal_mode')).toEqual({ journal_mode: 'wal' });
  expect(pragma('busy_timeout')).toEqual({ timeout: 5000 });
  expect(pragma('synchronous')).toEqual({ synchronous: 1 });
  expect(pragma('foreign_keys')).toEqual({ foreign_keys: 1 });
  connection.close();
});

test('writes concurrently with a Python-configured writer without SQLITE_BUSY', async () => {
  const file = tempDbFile();
  const connection = openTestDatabase(file);
  const worker = new Worker(PYTHON_LIKE_WRITER, { eval: true, workerData: { file, rows: ROWS } });
  const finished = new Promise<void>((resolve, reject) => {
    worker.on('message', (message) => {
      if (message === 'done') resolve();
    });
    worker.on('error', reject);
  });
  await new Promise<void>((resolve) => {
    worker.once('message', () => {
      resolve();
    });
  });

  for (let index = 0; index < ROWS; index++) {
    await connection.db
      .insert(movement)
      .values({ side: 'right', timestamp: index, totalMovement: index });
  }
  await finished;

  const count = (table: string) =>
    connection.db.get<{ rows: number }>(sql.raw(`SELECT count(*) AS rows FROM ${table}`));
  expect(count('vitals')).toEqual({ rows: ROWS });
  expect(count('movement')).toEqual({ rows: ROWS });
  connection.close();
});
