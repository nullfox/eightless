# Server API

The web app talks to the server over **tRPC** at `/trpc`. Inputs and outputs are Zod schemas in
`shared/src/schemas/`, so the app's types come from the server directly; there is no separate REST
reference. Routers, one file each in `server/src/trpc/`:

| Router | Procedures |
|---|---|
| `device` | `status`, `onStatus` (SSE), `setSide`, `prime`, `setHubSettings`, `clearAlarm`, `rawCommand` |
| `settings` | `get`, `update` |
| `schedules` | `get`, `save`, `preview` |
| `alarm` | `trigger`, `setOverride`, `clearOverride` |
| `metrics` | `sleep.list`, `sleep.updateWindow`, `sleep.delete`, `vitals.list`, `vitals.summary`, `movement.list`, `presence.get` |
| `jobs` | `run` |
| `services` | `get`, `update`, `enableBiometrics` |
| `system` | `version`, `health`, `currentBoot` (first and latest system sample since boot), `samples` (`{ from, to }`), `logFiles`, `logs`, `reboot`, `update`, `setApiToken` |
| `autopilot` | `getConfig`, `setConfig`, `pauseTonight`, `resume`, `tonight`, `decisions`, `nightSummary`, `morningBrief` |

Every mutation, `device.rawCommand` and the logs need the API token when one is set (requests from the
Pod itself are always allowed). Timestamps are epoch seconds, except the settings document's override
`expiresAt` (ISO-8601, as before).

The Python biometrics code and the shell scripts use the frozen **Internal REST v1** under `/api`,
documented in [INTERNAL_API.md](INTERNAL_API.md).
