import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Route, RouterProvider, createBrowserRouter, createRoutesFromElements } from 'react-router';
import { AppShell } from '@/components/AppShell';
import { Toaster } from '@/components/ui/sonner';
import { TRPCProvider, createTrpcClient } from '@/lib/trpc';
import { ControlPage } from '@/pages/Control/ControlPage';
import { DataPage } from '@/pages/Data/DataPage';
import { SchedulePage } from '@/pages/Schedule/SchedulePage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';
import { StatusPage } from '@/pages/Status/StatusPage';
import { useUiStore } from '@/state/uiStore';
import './index.css';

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
      <Route path="data/*" element={<DataPage />} />
      <Route path="settings" element={<SettingsPage />} />
      <Route path="status" element={<StatusPage />} />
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
