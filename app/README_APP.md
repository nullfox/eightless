# App

React 19, Tailwind 4, our own components in `src/components/ui` (Radix primitives only for dialog, alert dialog,
select, tabs, switch, slider, toggle group and accordion; plain elements for the rest), TanStack Query over tRPC
(`src/lib/trpc.ts`), react-router. Built by Vite into `../server/public` (committed).

```sh
npm run dev               # from the repo root: server with a fake Pod + this app
VITE_POD_IP=<pod-ip> npm run dev -w @free-sleep/app   # this app against a real Pod
npm test -w @free-sleep/app
```

No shadcn/ui: it was tried and removed at the owner's request. Theme tokens live in `src/index.css` (dark is
the default theme); `src/components/ui/focus.ts` holds the one focus style.

Design rules: dark first (no bright flashes), touch targets at least 44 px, safe-area insets, nothing
hover-only. Times are shown in the Pod's time zone (`src/lib/time.ts`); temperatures arrive as integer °F
(`src/lib/temperature.ts`). Page tests use `src/test/renderWithApi.tsx`, a fake tRPC server.
