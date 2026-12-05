# 0014. Adjustable limits

**Date**: 2026-12-05
**Status**: In Progress

## Summary

You can change four fault limits from the app: overheat temperature, low output watts, shading light level, and the offline time. The Uno still decides every board fault itself, so the LED, LCD and buzzer stay instant and keep working without WiFi. New board limits travel down the path the readings come up: the server returns them in its answer to the ESP32's next post, and the ESP32 passes them to the Uno over one new wire (ESP32 pin 17 to Uno pin 9). The Uno saves them in its EEPROM (memory that survives a power cut) and confirms them on its usual config line. Until that confirmation arrives, the app shows "Waiting for the board". Changing a limit needs an admin key, typed once on your phone.

## Requirements

**User stories**:
- As the panel owner, I want to change the fault limits from my phone, so that I don't have to reflash the Uno to tune them.
- As the person defending the project, I want to lower the overheat limit live and watch the board, the LCD and the phone agree on the fault, so that the committee sees the limits are real and shared.
- As the panel owner, I want to see whether the board has really taken a new limit, so that I never trust a value the board isn't using.
- As anyone with the link, I can see the current limits but can't change them without the admin key.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):

- **AC-1**: Data. One migration adds four nullable columns to `settings`: `overheat_c real`, `low_output_w real`, `shading_pct real`, `updated_at timestamptz`. Checks: `overheat_c between 30 and 80`, `low_output_w between 0.5 and 20`, `shading_pct between 15 and 54`, and `num_nonnulls(overheat_c, low_output_w, shading_pct) in (0, 3)` (the three are null together or set together). The seeded row keeps all four null. `offline_after_s` and its existing check (10 to 600) are unchanged.
- **AC-2**: Shared contract. `packages/shared/src/limits/limits.ts` exports: `BOARD_LIMIT_KEYS = ['ot', 'lo', 'sh']`; `LIMIT_RANGES` (`ot` 30 to 80 step 0.5, `lo` 0.5 to 20 step 0.05, `sh` 15 to 54 step 1, `offlineAfterS` 10 to 600 step 1); `LIMIT_DECIMALS` (`ot` 1, `lo` 2, `sh` 0); `BOARD_DEFAULT_LIMITS = { ot: 50, lo: 2.5, sh: 30 }`; `OFFLINE_AFTER_S_DEFAULT = 30`; the clear point helpers (`ot − 4`, `lo × 1.2`, `sh + 5`); `LimitsPutSchema`; `LimitsViewSchema`; and the pure functions `sameBoardLimit`, `limitsToSend` and `limitStatus` (see *Feature design*). A Vitest test reads `firmware/uno/include/limits.h` as text and fails when `LIMITS`' `overheatC`, `lowOutputW` or `shadingPct` differ from `BOARD_DEFAULT_LIMITS`, when the Uno's range constants (AC-7) differ from `LIMIT_RANGES`, or when `OVERHEAT_CLEAR_GAP_C`, `LOW_OUTPUT_CLEAR_FACTOR` or `SHADING_CLEAR_GAP_PCT` differ from the shared clear point constants.
- **AC-3**: Read route. `GET /api/limits` is public and returns `LimitsView` `{ set: { ot, lo, sh } | null, offlineAfterS, updatedAt }` (`updatedAt` an ISO string or null), served from memory without touching the database. Each value is rounded to its `LIMIT_DECIMALS` (Postgres `real` is a 4 byte float, so 2.55 reads back as 2.5499999).
- **AC-4**: Save route. `PUT /api/limits` takes JSON `{ ot, lo, sh, offlineAfterS }` with header `X-Admin-Key`. A missing or wrong key returns 401 `{ ok: false, error: 'unauthorized' }` before the body is read (SHA-256 of both sides compared with `timingSafeEqual`, as `device-key.ts` does). A value outside its range or off its step (`Math.abs(v / step − Math.round(v / step)) < 1e-6`) returns 422 `{ ok: false, error: 'invalid_body', issues }`, each issue's path naming the field. The route runs in the same order as the readings route: `bodyLimit` (1 KB), then the admin key check, then validation. On success one `update settings` writes all four values, each rounded to its `LIMIT_DECIMALS` (offline is a whole number), plus `updated_at = now()`. Only after the update succeeds are the in memory settings replaced; a failed update (Neon asleep past its timeout, any error) goes to the central `onError` as a 5xx and leaves memory unchanged. Then an SSE `limits` event carrying the new `LimitsView` goes to every client, one `limits` log line records the four values (never the key), and the response is 200 with the new `LimitsView`. Two saves at once: the last write wins. The CORS preflight for `PUT` with `X-Admin-Key` from `APP_ORIGIN` succeeds (Hono's `cors` defaults allow it; an integration test proves it).
- **AC-5**: Downlink in the post response. `ReadingPostResponseSchema` gains an optional `limits: { ot, lo, sh }`. `POST /api/readings` includes it exactly when, at the moment it answers, the in memory `settings` has limits set and `limitsToSend(set, result.board.limits)` is not null (`result.board` is the `BoardStatus` the store's ingest returns after this post; `memory-store.ts` returns the same shape): at least one of the three keys is missing from the board's report or differs from the set value after both are rounded to `LIMIT_DECIMALS`. Duplicate posts (`duplicate: true`) follow the same rule. 401 and 422 answers are unchanged. Because the ESP32 posts every 5 s (`POST_INTERVAL_MS`) and keeps posting its last `C` line until a newer one arrives, the same limits come back on every post until the Uno's confirming `C` line has been posted; that repeat is expected, and AC-7 and AC-8 ignore an unchanged line. A save that lands while a post is in flight may miss that answer; the next post carries it. The ESP32 v1 firmware already ignores unknown response fields.
- **AC-6**: ESP32 forwards. Today `send()` in `firmware/esp32/src/poster.cpp` calls `http.end()` right after `POST` and drops the body. It changes to read the body before `http.end()`, only for a 2xx status, capped at 256 bytes (a longer body is ignored), and parse it with ArduinoJson using a filter that keeps only `limits`; the parsed limits leave `send()` through an out parameter. The poster writes the `L` line only when the outcome is `Outcome::Accepted`. When `limits` holds all three numbers, it builds `L,1,ot=<1 dp>,lo=<2 dp>,sh=<0 dp>*<XX>` (the same XOR checksum as the `R` and `C` lines, two uppercase hex digits) and writes it with `\n` on UART2 TX (`PIN_LINK_TX`, GPIO 17, already set up by `Serial2.begin` in `reader.cpp`; the reader task keeps owning receive) at 9600 baud. The "TX stays unconnected" comment in `config.h` is updated. A body without `limits`, or one that fails to parse, sends nothing. The post loop never waits on this write (the line is under 40 bytes and fits the UART buffer). `GOLDEN_LIMITS_LINE` in `packages/shared/src/serial/fixtures.ts` (with `buildLimitsLine`, the TypeScript reference) is the exact text both the ESP32 builder test and the Uno parser test check against.
- **AC-7**: Uno receives and applies. The Uno listens on a receive only `SoftwareSerial` on pin 9 (`PIN_LINK_RX_DOWN`, set to `INPUT_PULLUP` so an unplugged wire reads idle, not noise) at 9600 baud, reading the available bytes in each `loop()` pass, without waiting, into a 48 byte line buffer (an overlong line is dropped up to its `\n`). A line is accepted only when its type is `L`, its version is `PROTOCOL_VERSION`, the checksum matches, and `ot`, `lo` and `sh` are all present and inside the Uno's range constants in `limits.h` (`OVERHEAT_MIN_C`, `OVERHEAT_MAX_C`, `LOW_OUTPUT_MIN_W`, `LOW_OUTPUT_MAX_W`, `SHADING_MIN_PCT`, `SHADING_MAX_PCT`), with `darkPct + DARK_CLEAR_GAP_PCT ≤ sh` and `sh + SHADING_CLEAR_GAP_PCT < BRIGHT_PCT`. Anything else is ignored and nothing changes. An accepted line that differs from the active limits replaces `overheatC`, `lowOutputW` and `shadingPct` in the active limits; `panelCutV` and `darkPct` stay from `limits.h`. Open faults keep their state and timers, and the next readings are judged against the new limit and its derived clear point (3 readings to open, 10 s minimum open, as today). An accepted line equal to the active limits changes nothing (no EEPROM write, no extra `C` line). A `C` line with the new values is sent on the next free line slot (within about 1 s), and the config schedule continues as before. `buildConfigLine` takes the active limits instead of the `LIMITS` constant (a signature change, with its native test updated), so `pc` and `dk` still come from `limits.h` and the three adjustable keys report what the Uno really uses.
- **AC-8**: Uno remembers. Applying new limits writes `{ magic 0x4C, layout 1, overheatC, lowOutputW, shadingPct, checksum }` to EEPROM address 0 with `EEPROM.put`, only when the values differ from what `EEPROM.get` reads back (exact float compare; `put` also skips equal bytes). At boot the Uno loads that record when the magic, layout and checksum match and every value passes the AC-7 checks; otherwise it uses `limits.h`. The LED, LCD and buzzer use the loaded limits from the first reading, with no WiFi.
- **AC-9**: Offline time is live. A save changes the offline window the offline timer uses at once (the next 5 s tick), with no restart: `OfflineTimerDeps.offlineAfterS` becomes `() => number`, read from `settings-state.ts` on every tick and passed to `store.tickOffline` as today (the tests that build these deps with a number are updated). Boot still reads `settings.offline_after_s` to fill `settings-state.ts`. `board.online` needs no change (it means "seen and no open offline fault", not a time rule). Evaluation sessions keep reading `offline_after_s` from the database when a session starts, which now sees the saved value. A change never closes an open `offline` fault (only a reading does). Lowering the time below how long the board has been silent opens `offline` on the next tick, as the normal rule says.
- **AC-10**: Limits screen. A gear button (lucide `Settings`, `aria-label` "Fault limits", 44 px target) sits in the Live header and opens `/limits`. The route sits inside `LiveLayout` (so the live stream and `board.limits` stay current) with no tab bar and a back button that calls `navigate(-1)`. The screen lists four fields in this order: overheat (°C), low output (W), shading (%), offline time (s). Each field has a `<label>`, a number input (`inputMode="decimal"`, `sh` and offline `inputMode="numeric"`), and − and + buttons (44 px) that step by the range step and stop at the range ends. Under each field: the range ("30 to 80 °C"), and for the three board limits the clear point ("Clears below 46 °C", "Clears above 3.00 W", "Clears above 35 %"). The form starts from `set` when it is not null, else from `board.limits` for each board key (else `BOARD_DEFAULT_LIMITS`), and offline from `offlineAfterS`. Save is enabled only when the form differs from those starting values and every field is valid; an invalid field shows its error under it. "Use board defaults" fills the form with `BOARD_DEFAULT_LIMITS` and `OFFLINE_AFTER_S_DEFAULT`; Save then sends them like any other values.
- **AC-11**: Applied or waiting. For each board limit, `limitStatus` gives a badge beside the field. **Applied** when `set` is null or the board's reported value matches (the note "Using the board's own limits" shows once above the fields when `set` is null). **Waiting for the board** when it differs and the board is online. **Will apply when the board reconnects** when it differs and the board is offline. **Not taken yet** when it differs, the board is online, and more than 2 minutes have passed since the later of `updatedAt` and the moment the app last saw `board.online` turn true (kept in the app's memory; a fresh page load counts as that moment), so a board that just reconnected gets its full 2 minutes, with the hint "The board hasn't taken this yet. Check the ESP32 to Uno wire (pin 9)." When `board.limits` is null (the board hasn't reported since the server started), or the key is missing from it, the value counts as differing, so the badge reads **Waiting for the board** (or the offline or not taken yet badge, by the same rules). The offline time has no badge (the server applies it). Badges update live from the `board` and `limits` SSE events, with `useNow` ticking every 15 s for the 2 minute rule.
- **AC-12**: Admin key. With no key stored, pressing Save first shows an inline key field (`type="password"`, `autocomplete="off"`) and a Continue button; the key is then kept in `localStorage` (`solar.admin.key`) and the save goes on. With a key stored, Save sends at once and a "Forget key" link clears it. A 401 clears the stored key, shows "Wrong admin key" and the key field again, and keeps your edits. Reading the screen never needs the key. `localStorage` reads and writes sit in `try`/`catch`; when storage throws, the key lives for the visit only.
- **AC-13**: Save results and other phones. The screen loads with the `['limits']` query (`GET /api/limits`); the stream snapshot doesn't carry the limits you set. While it loads, the fields show `Skeleton`s; if it fails after the retries (`shouldRetry`), an error message and a Retry button replace the form. A 200 shows a toast "Limits saved", writes the response into the `['limits']` query cache, and resets the form's starting values. A 422 shows each issue under its field. A network failure or 5xx shows "Couldn't save. Try again." and keeps your edits. An SSE `limits` event writes into `['limits']`; the form takes the new values only when you have no unsaved edits, else your edits stay. A stream reconnect refetches `['limits']`.
- **AC-14**: Config. `ADMIN_KEY` joins the server env schema (`z.string().min(32)`), and boot fails fast with a clear message when it is missing or short. `render.yaml` declares it with `generateValue: true`, and `.env.example` lists it. You read the generated key once from the Render dashboard and type it on your phone.
- **AC-15**: Language, accessibility, showcase. Every new string exists in `packages/shared/locales/en.json` and `ar.json` (the parity test passes). The layout uses logical utilities and mirrors in Arabic. Each number with its unit sits in one `<bdi dir="ltr">`, and the − and + buttons keep their meaning in RTL (− lowers the value). Badges are text, not only colour. Toasts and badge changes reach screen readers through the existing live region. The source scan test passes. `/ui` shows a limit field in every state (applied, waiting, offline, not taken yet, invalid) in English LTR and Arabic RTL.
- **AC-16**: End to end on the real board. On the deployed app with the board online: setting overheat to 35 °C shows **Applied** within 15 s (up to 5 s to the next post, about 1 s for the Uno to confirm, up to 5 s to the post that carries the confirmation); warming the sensor past 35 °C opens overheat on the Uno (LED, LCD, buzzer) and the phone gets the push with "limit 35 °C"; cooling below 31 °C clears it. Power cycling the Uno with the ESP32 unplugged keeps 35 °C (the LCD faults at 35, not 50). "Use board defaults" and Save brings back 50 °C, 2.50 W, 30 % and 30 s, and each board limit shows **Applied**. Setting the offline time to 15 s and unplugging the ESP32 opens `offline` about 15 s after the last reading.

## Decision

**Chosen option**: Option 1: The board keeps deciding; the server returns the limits you set in the post response while they differ, the ESP32 forwards them on a new `L` line over a second wire, and the Uno saves them in EEPROM.

`settings` stores the limits you set; `board_state.limits` (the Uno's `C` line) stays the proof of what the board really uses; the app compares the two.

**Implementation skills**: `hono` (`honojs/skills`, `.claude/skills/hono/`) · `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-query/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.claude/skills/vercel-react-best-practices/`) · `tailwind-4-docs` (`lombiq/tailwind-agent-skills`, `.claude/skills/tailwind-4-docs/`) · `i18next-localization` (`i18next/i18next-cli`, `.claude/skills/i18next-localization/`) · `render-deploy` (`render-oss/skills`, `.claude/skills/render-deploy/`) · `build-platformio` (`leokemp223/embed-ai-tool`, `.claude/skills/build-platformio/`) · `esp32-firmware-engineer` (`adamlipecz/esp32-firmware-engineer-skill`, `.claude/skills/esp32-firmware-engineer/`)

### Calls made while writing (pick, why, runner up)

- **Reset is a normal save.** "Use board defaults" fills the form with `BOARD_DEFAULT_LIMITS` and Save sends them down the usual path. No reset route and no `L` reset line. Runner up: a `POST /api/limits/reset` route that the app calls directly.
- **`L` line keeps `PROTOCOL_VERSION` 1.** The uplink lines, the fault bits and the limit keys don't change, and a new line type in the other direction breaks nothing that exists. Runner up: bump to 2 on both boards.
- **Uno confirms at once.** After applying, the Uno sends a `C` line on the next free slot, so **Applied** shows in seconds and not up to 60 s later. Runner up: wait for the normal config schedule.
- **The server keeps the settings in memory.** One edge module (`apps/server/src/limits/settings-state.ts`) holds the three board limits, `offlineAfterS` and `updatedAt`, loaded at boot and replaced after each successful save. `retention_days` isn't held there: the prune and the evaluation keep reading `settings` from the database. Every reading needs the set limits, and reading them from Neon once a second wastes queries. This matches the single instance rule in root `AGENTS.md`. Runner up: a database read per post.
- **Compare after rounding.** `sameBoardLimit` rounds both sides to `LIMIT_DECIMALS`, since the `C` line prints those decimals and `real` columns drift in the last bit. Runner up: an epsilon compare.
- **The EEPROM write blocks once.** About 15 bytes at about 3.3 ms each is roughly 50 ms, only when the limits change. That's accepted as a known exception to the no blocking loop rule. Runner up: write one byte per loop pass with `eeprom_is_ready()`.
- **A demo cycle doesn't block a change.** The Uno applies an `L` line during a demo cycle too. The new limits judge the real readings that follow; demo steps don't use limits.
- **The `/limits` route lives inside `LiveLayout`.** It needs `board.online` and `board.limits` live. The layout renders only an `Outlet`, so there is no tab bar to hide.

## Feature design

**Data model sketch**:

| Table | Column | Type | Null | Rule |
|---|---|---|---|---|
| `settings` (one row, `id = 1`) | `offline_after_s` | integer | no | existing, check 10 to 600, now changed by `PUT /api/limits` |
| | `retention_days` | integer | no | existing, unchanged |
| | `overheat_c` | real | yes | new, check 30 to 80 |
| | `low_output_w` | real | yes | new, check 0.5 to 20 |
| | `shading_pct` | real | yes | new, check 15 to 54 |
| | `updated_at` | timestamptz | yes | new, set on every save |
| | (check `settings_board_limits_together`) | | | `num_nonnulls(overheat_c, low_output_w, shading_pct) in (0, 3)` |
| `board_state` (one row) | `limits` jsonb | | | unchanged: the Uno's last `C` line, the proof of what the board uses |

No new tables, no foreign keys. All null means no limits have been set from the app yet, so the Uno's own limits (EEPROM or `limits.h`) are the truth and nothing is sent down.

Uno EEPROM record (address 0, `firmware/uno/src/limit_store.cpp`): `uint8_t magic = 0x4C`, `uint8_t layout = 1`, `float overheatC`, `float lowOutputW`, `float shadingPct`, `uint8_t checksum` (XOR of the 14 bytes before it). 15 bytes.

**State transitions** (one board limit, as the app shows it):

```
set null                       → Applied (board's own limits)
Save with a new value          → Waiting for the board (online) | Will apply when the board reconnects (offline)
C line reports the same value  → Applied
online, differs, 2 min since updatedAt → Not taken yet (the server keeps sending meanwhile)
board goes offline / online    → moves between Waiting and Will apply when the board reconnects
```

Server side, sending is stateless: every post compares the set limits with `board_state.limits` again (`limitsToSend`). A lost `L` line or a Uno reflash heals on the next post.

**Serial `L` line** (ESP32 → Uno, new):

```
L,1,ot=45.0,lo=2.50,sh=30*XX\n
```

`XX` is the XOR of every character before `*`, as two uppercase hex digits (the same rule as `R` and `C`). Keys are in a fixed order, and decimals are 1, 2 and 0. `GOLDEN_LIMITS_LINE` pins the exact text.

**Wiring**: ESP32 GPIO 17 (`PIN_LINK_TX`, UART2 TX, unused until now) → Uno D9. Ground is already shared. The ESP32's 3.3 V high is above the Uno's 3.0 V input threshold, so no divider is needed. USB upload on Uno pin 0 is untouched. Add the wire to the hardware guide (`docs/hardware/README.md`) and `firmware/AGENTS.md`.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/limits` | GET | none | `LimitsView` `{ set: { ot, lo, sh } \| null, offlineAfterS, updatedAt }` | public | none expected (served from memory) |
| `/api/limits` | PUT | body `{ ot: number, lo: number, sh: number, offlineAfterS: int }` (all required), header `X-Admin-Key` | 200 `LimitsView` | admin key | 401 `unauthorized`, 422 `invalid_body` with field issues |
| `/api/readings` | POST (changed) | unchanged | `{ ok, duplicate, limits?: { ot, lo, sh } }` | device key | unchanged |
| `/api/stream` | GET (changed) | unchanged | new event `limits` with `LimitsView` | public | unchanged |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| `GET /api/limits` | `set.ot`, `set.lo`, `set.sh` | `settings.overheat_c`, `low_output_w`, `shading_pct`, from the in memory copy loaded at boot and replaced on save, rounded to `LIMIT_DECIMALS` |
| `GET /api/limits` | `offlineAfterS` | `settings.offline_after_s` (same in memory copy) |
| `GET /api/limits` | `updatedAt` | `settings.updated_at` |
| `PUT /api/limits` | who may save | `X-Admin-Key` header against env `ADMIN_KEY` |
| `PUT /api/limits` | `updated_at` | the database's `now()` in the `update` |
| `POST /api/readings` | `limits` in the response | `limitsToSend(settings in memory, board_state.limits returned by this post's transaction)` |
| `POST /api/readings` | the board's reported limits it compares with | `result.board.limits` from the store's ingest result |
| ESP32 | `L` line text and checksum | the response body's `limits`, read in `send()` before `http.end()`, decimals from the fixed key order (1, 2, 0) |
| Uno | active `overheatC`, `lowOutputW`, `shadingPct` | accepted `L` line, else the EEPROM record at boot, else `limits.h` `LIMITS` |
| Uno | `panelCutV`, `darkPct`, `BRIGHT_PCT`, clear gaps | `limits.h` constants (not adjustable) |
| Uno | range checks | `limits.h` range constants, kept equal to `LIMIT_RANGES` by the drift test |
| Offline timer | window in seconds | the in memory `offlineAfterS`, read through a getter on every tick |
| App form | starting values | `LimitsView.set`, else `board.limits[key]` from the live snapshot, else `BOARD_DEFAULT_LIMITS`; offline from `LimitsView.offlineAfterS` |
| App form | range text and step | `LIMIT_RANGES` |
| App form | clear point text | `ot − OVERHEAT_CLEAR_GAP` (4), `lo × LOW_OUTPUT_CLEAR_FACTOR` (1.2), `sh + SHADING_CLEAR_GAP` (5), new shared constants mirroring `limits.h` (also covered by the drift test) |
| App badge | Applied, waiting, offline, not taken yet | `limitStatus(set[key], board.limits?.[key], board.online, max(updatedAt, onlineSince), now)`; `board` from the live snapshot and `board` events, `onlineSince` the app's own record of when it last saw `board.online` turn true (page load counts), `now` from `useNow(15 s)` |
| App save | admin key | `localStorage['solar.admin.key']`, else the inline key field |
| Push and history text | "limit 35 °C" on a fault | unchanged: `faults.limit_value` from `board_state.limits` at open (spec 0002), which now follows the board's confirmed limits |

**Key invariants**:
- The Uno is the only judge of board faults. The server never opens or clears a board fault from `settings`.
- `board_state.limits` is only ever written from the Uno's `C` line, never from a save. "Applied" always means the board reported it.
- The three board columns in `settings` are null together or set together (database check).
- The server sends limits only while they differ. Once the board confirms, the post response has no `limits` field.
- Server ranges (`LIMIT_RANGES`, the database checks) and Uno ranges (`limits.h`) are equal; the drift test fails CI when they part.
- `dk + 5 ≤ sh` and `sh + 5 < BRIGHT_PCT` hold for every value either side accepts (the `sh` range 15 to 54 guarantees it with `dk` 10 and `BRIGHT_PCT` 60). The current `static_assert`s on `LIMITS` stay for the defaults.

**Security model**: Reading the limits stays public, like the rest of the app's data (spec 0001). Only a request carrying the right `X-Admin-Key` can change them. The key is a 32+ character random value in env `ADMIN_KEY`, compared in constant time, never logged, never in the bundle. On the phone it sits in `localStorage`: anyone holding your unlocked phone can change limits, which is accepted for a one person demo. The board's `L` line has no key: anyone who can reach the board's serial wire already has physical access. No new personal data. `PUT` has no rate limit: a 32 character random key can't be guessed by trying (the existing follow up on rate limiting public routes covers the rest).

**Configuration required**:
- `ADMIN_KEY`: the secret that allows `PUT /api/limits`. Required, at least 32 characters. Render generates it (`generateValue: true`); locally, put any 32+ character value in `apps/server/.env`.

**Critical test scenarios**:
- Happy path: PUT `{ ot: 35, lo: 2.5, sh: 30, offlineAfterS: 30 }` with the key → 200; the next `POST /api/readings`, whose config still says `ot=50.0`, answers with `limits: { ot: 35, lo: 2.5, sh: 30 }`; a post whose config says `ot=35.0` answers without `limits`. Verifies **AC-4**, **AC-5**.
- Rounding: `set.lo` 2.55 (stored as `real`) against a reported `lo` of 2.55 → no `limits` in the response. Verifies **AC-5**, **AC-3**.
- Failure case: a bad checksum, a missing key, `sh=56`, or `ot=95` on the `L` line → the Uno's active limits and EEPROM are unchanged (native test of the parser). Verifies **AC-7**.
- Failure case: an EEPROM record with a bad checksum or `ot` of 200 → boot uses `limits.h` (native test). Verifies **AC-8**.
- Auth/permission: PUT with no key or a wrong key → 401 `unauthorized` and `settings` unchanged; GET with no key → 200. Verifies **AC-4**, **AC-3**.
- Validation: PUT `lo: 2.53` (off step) or `offlineAfterS: 5` → 422 with the issue on that field. Verifies **AC-4**.
- Drift: change `LIMITS.overheatC` in a copy of `limits.h` text → the drift test fails. Verifies **AC-2**.
- Offline live: with the timer's fake clock, a save from 30 to 15 s opens `offline` on the first tick past 15 s of silence. Verifies **AC-9**.
- Status: `limitStatus` gives each of the four badges at the edges (exactly 2 min, offline, `board.limits` null, `set` null). Verifies **AC-11**.

## Build plan

Tracer Bullet: the first slice runs one thin thread from a save on the server to the Uno's LCD, through every layer; later slices thicken each part. The single migration lands in the first slice, since the thread needs it.

**Slice 1: the thread (overheat from a save to the LCD)**
1. Shared: `limits/limits.ts` (ranges, decimals, defaults, clear points, `LimitsPutSchema`, `LimitsViewSchema`, `sameBoardLimit`, `limitsToSend`), `ReadingPostResponseSchema.limits`, `buildLimitsLine` plus `GOLDEN_LIMITS_LINE`, and unit tests. Satisfies **AC-2**, **AC-5**, **AC-6**.
2. Server: migration for the four columns and the checks (apply to the Neon dev branch); `ADMIN_KEY` in the env schema, `.env.example` and `render.yaml`; `limits/settings-state.ts` loaded at boot; `GET` and `PUT /api/limits` with the admin key middleware; `limits` in the readings response; integration tests through `app.request`. Satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-14**.
3. ESP32: `send()` reads the 2xx body before `http.end()` (256 byte cap) and parses `limits` with an ArduinoJson filter; on `Outcome::Accepted` the poster builds the `L` line and writes it on UART2 TX; native test against `GOLDEN_LIMITS_LINE`. Satisfies **AC-6**.
4. Uno: range constants in `limits.h`; the active limits become a value in `main.cpp` passed to `stepFaults` and `buildConfigLine` in place of the `LIMITS` constant; `SoftwareSerial` on pin 9; the `L` line parser (pure, in `limits_line.cpp`) with native tests; apply and send a `C` line at once. Wire GPIO 17 to D9, then prove the thread with `curl -X PUT` and watch the LCD fault at the new limit. Satisfies **AC-7**.

**Slice 2: the screen**
5. Shared `limitStatus`; the SSE `limits` event in `SseEventSchema` and its publish on save; the app's `['limits']` query, SSE cache write and reconnect refetch. Satisfies **AC-11**, **AC-13**.
6. App: gear button in the Live header, the `/limits` route inside `LiveLayout`, the four fields with steppers, range and clear point text, badges, "Use board defaults", the admin key flow, save results and toasts. Satisfies **AC-10**, **AC-11**, **AC-12**, **AC-13**.

**Slice 3: thicken**
7. Uno EEPROM record: save on apply, load at boot, native tests for a bad record. Satisfies **AC-8**.
8. Offline time live: `OfflineTimerDeps.offlineAfterS` becomes a getter on `settings-state.ts`; update the tests that pass a number; test a save with the fake clock. Satisfies **AC-9**.
9. The drift test that reads `limits.h`; locale strings in English and Arabic; the `/ui` showcase states. Satisfies **AC-2**, **AC-15**.
10. Docs: the new wire in `docs/hardware/README.md` and `firmware/AGENTS.md`; the `L` line in the protocol comments of both `protocol.h` files. Satisfies **AC-6**, **AC-7**.

**Slice 4: prove it**
11. Deploy, set `ADMIN_KEY` on the phone, and run the AC-16 desk run on the real board (`/check verify`). Satisfies **AC-16**.

## Consequences

**Positive**:
- No reflashing to tune a limit; the desk calibration (spec 0008) and the defense demo get faster.
- The board still works alone: LED, LCD and buzzer stay instant and right with no WiFi, even after a power cut.
- "Applied" is proven by the board itself, so the app never claims a limit the Uno isn't using, and fault history and push texts show the real limit.
- The thread heals itself: a lost line, a reflash or an EEPROM wipe is fixed by the next post.

**Negative / tradeoffs**:
- A second wire and a new line type: more to wire, flash and explain, close to the defense.
- `SoftwareSerial` turns interrupts off for about 1 ms per received byte, so about 30 ms per `L` line. While it does, the Uno's own outgoing `R` or `C` line can lose or garble a byte. The checksum drops that line, so the cost is one reading. The `L` line also repeats every 5 s until confirmed, so this happens a few times per change, never in normal running.
- A second `L` line arriving during the 50 ms EEPROM write can overflow the 64 byte `SoftwareSerial` buffer. It is dropped by its checksum and resent on the next post.
- The three limits and their ranges now live in two languages (TypeScript and C++). The drift test guards the defaults and ranges, but only when CI runs.
- EEPROM survives a reflash, so a new `limits.h` default doesn't take effect on a board that has app limits until you press "Use board defaults".
- The admin key in `localStorage` is only as safe as the unlocked phone.
- The EEPROM write blocks the loop for about 50 ms once per change.

**Neutral**:
- Spec 0001's open question (where limits live) is settled: on the board, as it already was. Spec 0002's open item (how desired limits reach the board) is settled by AC-5.
- `settings.offline_after_s` no longer needs SQL and a restart to change.
- The evaluation (spec 0012) already flags sessions whose limits differ (`limits_changed`), so changing limits between runs is visible there without new work.
- `PROTOCOL_VERSION` stays 1.

## Follow-up

- [ ] Spec 0001 and spec 0002 carry open follow ups for feature 13. Mark them settled by this spec when it is accepted (spec 0001: "Feature 13 revisits where fault limits live…"; spec 0002: "Feature 13 decides how desired limits reach the board…").
- [ ] Spec 0003's consequence "feature 13 would need a second wire, on pin 0" is superseded by the pin 9 `SoftwareSerial` choice here. Note it there.
- [ ] `/sync` after the build: `firmware/AGENTS.md` (the new wire, the `L` line, EEPROM), `apps/server/AGENTS.md` (`ADMIN_KEY`, the settings state module), `apps/web/AGENTS.md` (the `/limits` route).
- [ ] Report: one paragraph on why the board keeps the decision (offline LED and LCD) and how the "Applied" badge proves the board took the limit. It's good material for the design chapter.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
