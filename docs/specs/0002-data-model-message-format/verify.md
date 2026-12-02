# Verify: Data model & message format · spec 0002 · updated 2026-12-02

_Steps derived from spec 0002 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._
_The database steps need `apps/server/.env` with the Neon dev branch URLs (`DATABASE_URL`, `DATABASE_URL_DIRECT`)._

## Commands

- [ ] `corepack pnpm check` → lint, format and typecheck pass in all three workspaces → AC-8
- [ ] `corepack pnpm --filter @solar/shared test` → all suites pass (faults, readings, serial, api) → AC-1, AC-2, AC-3, AC-4, AC-7, AC-8
- [ ] `corepack pnpm --filter @solar/server test` with `.env` present → `schema.db.test.ts` runs (not skipped) and passes → AC-5, AC-6, AC-9
- [ ] `corepack pnpm --filter @solar/server db:migrate` run again → "migrations applied successfully", nothing new applied (one row in `drizzle.__drizzle_migrations`) → AC-5
- [ ] Start the server without `DATABASE_URL` (`node apps/server/dist/index.js` after `build`) → exits 1 with one JSON log line naming `DATABASE_URL` → env fails fast (root rules)

## Contract checks (read the code or the test output)

- [ ] Each golden line in `packages/shared/src/serial/fixtures.ts` parses, passes `ReadingPostSchema`, and equals its expected JSON exactly (the overheat line's age becomes 1890 with a 50 ms hold) → AC-1
- [ ] Change one character of a golden line → `bad_checksum`; a `\r\n` ending and an empty `ages` field with mask 0 both parse; type `X`, version 2, 15 or 17 fields, a word in a number field, a 161+ character line → each a typed error, nothing thrown → AC-2
- [ ] Body with mask 1 and two ages, mask 16, `v: 2`, `tempC: 126`, a raw count of 1024 → each rejected by `ReadingPostSchema` → AC-3 (the 422 answer itself is built with the route in feature 6)
- [ ] `C,1,ot=60.0,pc=1.00,lo=2.50,sh=30,dk=10*4C` → `{ ot: 60, pc: 1, lo: 2.5, sh: 30, dk: 10 }`; an unknown key is dropped; `ot=hot` is rejected → AC-4
- [ ] Remove a `case` from `faultSpec` in `faults.ts` → typecheck fails (the `never` check); restore it → AC-7
- [ ] `firmware/uno/include/protocol.h` bits, flags and limit keys match `faults.ts` (`protocol-header.test.ts` passes); CI `pio run` builds both boards with the headers included → AC-1

## Database (Neon dev branch, via Neon console SQL editor or the Neon MCP)

- [ ] Five tables exist: `readings` (17 columns), `faults` (12), `push_subscriptions` (7), `board_state` (5), `settings` (3); enums `fault_type` and `locale` exist → AC-5
- [ ] `select * from settings` → one row, `offline_after_s = 30`, `retention_days = 30`; `select * from board_state` → one row, `id = 1`, `limits` null → AC-5
- [ ] `insert into settings (id) values (2)` → refused (check `settings_single_row`) → AC-5
- [ ] Insert the same `(session_id, seq)` twice → second refused (`23505`); with `on conflict do nothing` → no row back → AC-6
- [ ] Two open `overheat` faults (`cleared_at` null) → second refused (`23505`, index `faults_one_open_per_type`); a second one after the first is cleared → allowed → AC-6
- [ ] Delete a reading a fault links to → refused (`23001`, restrict) → AC-6
- [ ] Prune with a reading 31 days old and no link, and one 31 days old linked from a fault → the first is deleted, the second kept → AC-9

## Value sourcing (one step per row; rows owned by later routes are noted)

- [ ] `received_at`, `opened_at`, `cleared_at`, `last_seen_at` from one Node `Date`: columns have no DB default (only `push_subscriptions` times default to `now()`) → check `\d readings` / `\d faults`. The single clock per request is verified in feature 6.
- [ ] `dark`, `demo` from `flags`: `decodeFlags(1)` → dark only, `decodeFlags(2)` → demo only, `decodeFlags(3)` → both.
- [ ] Active fault types from `faultMask`: `decodeFaultMask(9)` → `['overheat', 'shading']`, lowest bit first.
- [ ] Duplicate or not: `on conflict (session_id, seq) do nothing` returns no row for a duplicate (DB test above). The `duplicate: true` answer is feature 6.
- [ ] `board_state.limits` kept when `limits` is omitted: `ReadingPostSchema` accepts a body without `limits` and leaves it `undefined` (never `{}`). The "don't overwrite" write is feature 6.
- [ ] `trigger_value` / `worst_value` from the fault's metric: `metricValue('low_output', { voltageV: 12, currentA: 0.5, ... })` → 6 (V × A); `worstOf('shading', 24, 10)` → 10, `worstOf('overheat', 64.2, 62)` → 64.2.
- [ ] `limit_value` from `board_state.limits[key]`: `faultSpec(type).limit` gives `ot`, `lo`, `pc`, `sh`, and `offline_after_s` for offline. Reading it at opening is feature 6.
- [ ] `detected_at` = `received_at − age`, age by position among set bits: `activeFaults({ faultMask: 9, faultAgesMs: [5200, 900] })` pairs overheat with 5200 and shading with 900; `detectedAt(10:00:05.000Z, 1890)` → `10:00:03.110Z`.
- [ ] Fault `demo` from the opening reading's flag; offline from `board_state.last_demo` (column exists, default false). Feature 6 / 9.
- [ ] Offline `trigger_value` = whole seconds since `last_seen_at`: feature 9 (offline timer).
- [ ] `push_sent_at` set by the first accepted push: column nullable, no default. Feature 6.
- [ ] Push click URL `/faults/<id>`: `API_ROUTES.fault(7)` → `/api/faults/7` (API); the app route is feature 6.
- [ ] `wattageW` rounded to 2 decimals: `roundTo(wattage(12.38, 0.815), 2)` → 10.09. The DTO mapping is feature 7.
- [ ] `online` = reading seen and no open `offline`: `isOnline(null, [])` → false; `isOnline(t, ['overheat'])` → true; `isOnline(t, ['offline'])` → false.
- [ ] Cause text through `formatValue`: `formatValue(64.25, '°C', 'ar')` → `64.3 °C` (Western digits, same in both languages); `formatValue(-0.01, '°C', 'en')` → `0.0 °C`. Locale strings land in features 6 and 14.
- [ ] `severity` fixed map: `severityOf` gives critical for overheat, panel_cut, offline; warning for low_output, shading.
- [ ] `offline_after_s` from `settings`: seeded 30, check 10 to 600. Read at boot in feature 9.
- [ ] `retention_days` from `settings` at each prune run: set it to 1 on the dev branch, run the prune against a 2 day old unlinked reading → deleted; set it back to 30.
- [ ] Evaluation timings (`opened_at − detected_at`, `push_sent_at − opened_at`): all three columns exist as `timestamptz`. Feature 15 computes them.

## Acceptance-criteria coverage

- AC-1 … golden lines test, protocol header test, CI `pio run`
- AC-2 … serial rejection tests
- AC-3 … `ReadingPostSchema` rejection tests (422 route in feature 6)
- AC-4 … config line tests
- AC-5 … live schema check, seed rows, `schema.db.test.ts`
- AC-6 … `schema.db.test.ts` (duplicate seq, second open fault, restrict delete)
- AC-7 … fault and reading helper tests, the `never` compile check
- AC-8 … app schemas tests, all three workspaces typecheck against them
- AC-9 … `prune.test.ts` (SQL shape) and `schema.db.test.ts` (live prune)
