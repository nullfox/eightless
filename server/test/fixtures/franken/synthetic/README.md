# Synthetic Franken responses

**Not captured from hardware.** Reconstructed from the old server's parser
(upstream `e517213`, `server/src/8sleep/loadDeviceStatus.ts`): its Zod schema gives the field names and value
formats; quoting of `sensorLabel` and `settings` is a guess (the old code strips quotes from
`settings`). `settings` is the legacy `cbor` encoding of `{ v: 1, gl: 400, gr: 400, lb: 50 }`.

Replace with real captures from P0-5 (`../<hub-model>/`, recorded with FRANKEN_RECORD_FILE). Until
then no hardware model has real fixtures.
