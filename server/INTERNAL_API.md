# Internal REST v1

A small, frozen HTTP surface for the Python biometrics code and the shell scripts on the Pod.
The web app uses tRPC (`/trpc`), not these routes. Changing any row below
requires changing its caller in the same PR and its contract test in
`server/test/api/internalRest.test.ts`.

Base URL on the Pod: `http://127.0.0.1:3000`. "Loopback only" routes answer 403 to anyone else.

| Method and path | Caller | Request | Response |
|---|---|---|---|
| `GET /api/deviceStatus` | `get_logger.py` (old), `scripts/debug.sh` | none | The old device status JSON (`left`, `right`, `waterLevel`, `isPriming`, `settings`, `coverVersion`, `hubVersion`, `freeSleep`, `wifiStrength`). 503 if Franken is not connected. |
| `GET /api/services` | `get_logger.py` (old) | none | `{ biometrics: { enabled, jobs: { installation, stream, analyzeSleepLeft, analyzeSleepRight, calibrateLeft, calibrateRight } }, sentryLogging: { enabled } }`; each job is `{ name, description, status, message, timestamp }`. |
| `POST /api/services` (loopback only) | `service_health.py`, `scripts/enable_biometrics.sh` | A partial of the GET shape, e.g. `{"biometrics":{"jobs":{"stream":{"status":"started","message":"","timestamp":"..."}}}}`. Unknown top-level keys are rejected; job `status` must be one of `failed, healthy, not_started, restarting, retrying, started`. | 200 with the updated GET document. |
| `GET /api/metrics/presence` | none today | none | `{ left: { present, lastUpdatedAt }, right: {...} }`, `lastUpdatedAt` ISO-8601 in the Pod's time zone. |
| `POST /api/metrics/presence` | `stream/biometric_processor.py` | `{"left":{"present":true}}` and/or `right` | 200 with the GET document; 400 if neither side is given. A presence_events row is written only when a side changes. |
| `GET /api/serverStatus` | `scripts/debug.sh` | none | The old server status keys (`express`, `database`, `franken`, `frankenMonitor`, `jobs`, `systemDate`, `powerSchedule`, `temperatureSchedule`, `alarmSchedule`, `primeSchedule`, `rebootSchedule`, `logger`), each `{ name, status, description, message }`, filled from health. |
| `GET /api/health` | `scripts/install.sh` | none | `{ status: ok \| degraded \| failed, components: [{ name, status, message, since }] }`. **200 for ok or degraded, 503 for failed.** |
| `GET /api/internal/context` (loopback only) | `get_logger.py`, `service_health.py` | none | `{ userId, version, branch, hubVersion, coverVersion, timeZone, biometricsEnabled, sentryEnabled }`. |
| `GET /api/internal/samples?from=<epoch s>&to=<epoch s>` (loopback only) | people over SSH (`curl`) | none | The system samples in [from, to], oldest first: `[{ at, reason, bootId, uptimeSeconds, memAvailableBytes, serverRssBytes, load1m, diskFreeBytes, frankenReconnects, statusReadFailures, flashWrittenBytes, flashLifeUsed, flashPreEol }]`. 400 if `from` or `to` is missing or `from` is after `to`. |
| `POST /api/internal/token` (loopback only) | `scripts/fs_token.sh` | `{"token":"<16-256 chars>"}` to set, `{"token":null}` to clear | 204. |

Anything else under `/api` is a JSON 404: `{"error":{"message":"Not Found"}}`. Errors are
`{"error":{"message": ...}}` with no stack; validation errors are 400 with
`{"error":"Invalid request data","details":[...]}`.
