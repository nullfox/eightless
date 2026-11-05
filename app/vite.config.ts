import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// `VITE_POD_IP=<ip> npm run dev -w @free-sleep/app` runs the UI against a real Pod; otherwise
// it proxies to the local server from `npm run dev`.
const podIp = process.env.VITE_POD_IP;
const apiTarget = podIp ? `http://${podIp}:3000` : 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { tsconfigPaths: true },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: { '/trpc': apiTarget, '/api': apiTarget },
  },
  // The server serves the built SPA from server/public (committed, D6).
  build: { outDir: '../server/public', emptyOutDir: true, sourcemap: true },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
});
