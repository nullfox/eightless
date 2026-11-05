# App

React 19, Tailwind 4, shadcn/ui (components copied into `src/components/ui`), TanStack Query over tRPC
(`src/lib/trpc.ts`), react-router. Built by Vite into `../server/public` (committed).

```sh
npm run dev               # from the repo root: server with a fake Pod + this app
VITE_POD_IP=<pod-ip> npm run dev -w @free-sleep/app   # this app against a real Pod
npm test -w @free-sleep/app
npx shadcn@latest add <component>   # in app/; then pin the versions it adds
```

Design rules: dark first (no bright flashes), touch targets at least 44 px, safe-area insets, nothing
hover-only. Times are shown in the Pod's time zone (`src/lib/time.ts`); temperatures arrive as integer °F
(`src/lib/temperature.ts`). Page tests use `src/test/renderWithApi.tsx`, a fake tRPC server.
