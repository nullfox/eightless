import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// A fresh database per run, so one run's settings (or API token) cannot leak into the next.
const dataFolder = mkdtempSync(path.join(tmpdir(), 'eightless-e2e-'));

// Runs the real app against the local server (`npm run dev`, FakeDriver), as a phone would see it.
export default defineConfig({
  testDir: '.',
  forbidOnly: Boolean(process.env.CI),
  // One server and one fake Pod are shared, so tests run one at a time.
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:5173', trace: 'retain-on-failure' },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command: 'npm run dev',
    cwd: '..',
    url: 'http://localhost:5173',
    reuseExistingServer: false,
    env: { DATA_FOLDER: dataFolder },
  },
});
