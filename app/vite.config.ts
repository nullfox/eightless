import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// `VITE_POD_IP=<ip> npm run dev -w @free-sleep/app` runs the UI against a real Pod; otherwise
// it proxies to the local server from `npm run dev`.
const podIp = process.env.VITE_POD_IP;
const apiTarget = podIp ? `http://${podIp}:3000` : 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: { '/trpc': apiTarget, '/api': apiTarget },
  },
  // server/public still holds the legacy UI; P7-1 switches this to ../server/public.
  build: { outDir: 'dist', sourcemap: true },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
});
