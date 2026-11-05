// Process entry point: wiring only.
import path from 'node:path';
import { serve } from '@hono/node-server';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/connection.ts';
import { createHttpApp } from './http/app.ts';
import { createAppRouter } from './trpc/appRouter.ts';
import { loadServerInfo } from './system/version.ts';

// The bundle runs from server/dist/, the sources from server/src/; both sit one level below server/.
const serverDir = path.resolve(import.meta.dirname, '..');
const config = loadConfig(process.env, serverDir);
const database = openDatabase({
  file: config.databaseFile,
  migrationsFolder: config.migrationsFolder,
});
const appRouter = createAppRouter({ serverInfo: loadServerInfo() });
const app = createHttpApp({ appRouter, publicDir: config.publicDir });

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`eightless server listening on port ${String(info.port)} (${config.env})`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down`);
  server.close((error) => {
    if (error) throw error;
    database.close();
    process.exit(0);
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
