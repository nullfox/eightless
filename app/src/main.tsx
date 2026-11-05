import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Navigate,
  Route,
  RouterProvider,
  createBrowserRouter,
  createRoutesFromElements,
} from 'react-router';
import { AppShell } from '@/components/AppShell';
import { Toaster } from '@/components/ui/sonner';
import { TRPCProvider, createTrpcClient } from '@/lib/trpc';
import { ControlPage } from '@/pages/Control/ControlPage';
import { SchedulePage } from '@/pages/Schedule/SchedulePage';
import { LogsPage } from '@/pages/Settings/LogsPage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';
import { StatusPage } from '@/pages/Settings/status/StatusPage';
import { SleepTab } from '@/pages/Sleep/SleepTab';
import { useUiStore } from '@/state/uiStore';
// The redesign's fonts, bundled (the Pod has no internet); latin only to keep the app small.
import '@fontsource/archivo/latin-400.css';
import '@fontsource/archivo/latin-500.css';
import '@fontsource/archivo/latin-600.css';
import '@fontsource/archivo/latin-700.css';
import '@fontsource/geist-mono/latin-400.css';
import '@fontsource/geist-mono/latin-500.css';
import './index.css';

// iOS Safari pinch-zooms through its own gesture events whatever touch-action says; cancel them.
for (const gesture of ['gesturestart', 'gesturechange']) {
  document.addEventListener(gesture, (event) => {
    event.preventDefault();
  });
}

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

// Any call the Pod rejects for lack of the API token opens the token prompt.
const promptForTokenOn = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  const data: unknown = error.data;
  if (typeof data === 'object' && data !== null && 'code' in data && data.code === 'UNAUTHORIZED') {
    useUiStore.getState().setTokenRequired(true);
  }
};
const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: promptForTokenOn }),
  mutationCache: new MutationCache({ onError: promptForTokenOn }),
});
const trpcClient = createTrpcClient({ url: '/trpc' });
// A data router, so pages can block navigation (the Schedule page's unsaved-changes guard).
const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<AppShell />}>
      <Route index element={<ControlPage />} />
      <Route path="schedules" element={<SchedulePage />} />
      <Route path="sleep" element={<SleepTab />} />
      <Route path="settings" element={<SettingsPage />} />
      <Route path="settings/status" element={<StatusPage />} />
      <Route path="settings/logs" element={<LogsPage />} />
      {/* Paths from before the redesign, so old bookmarks still land somewhere. */}
      <Route path="data" element={<Navigate to="/sleep" replace />} />
      <Route path="data/sleep" element={<Navigate to="/sleep" replace />} />
      <Route path="data/logs" element={<Navigate to="/settings/logs" replace />} />
      <Route path="status" element={<Navigate to="/settings/status" replace />} />
    </Route>,
  ),
);

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <RouterProvider router={router} />
        <Toaster />
      </TRPCProvider>
    </QueryClientProvider>
  </StrictMode>,
);
