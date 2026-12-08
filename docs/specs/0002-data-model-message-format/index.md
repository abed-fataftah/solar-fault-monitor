# 0002. Data model and message format

**Date**: 2026-12-02
**Status**: In Progress

## Summary

This spec fixes the exact shape of every message and every table: the line the Uno prints on serial each second, the JSON the ESP32 posts every 5 seconds (and right away when a fault changes), the five database tables, and the payloads the app reads live. One message carries all five sensor values in real units plus their raw counts, the set of active faults with how long ago each was detected, and the dark and demo flags. Faults are saved as one row per occurrence (opened, worst value, cleared) with the timestamps your evaluation needs. Building this first means the boards, the server and the app all code against one contract that the later slices (history, charts, limits) fit without a format change.

## Requirements

**User stories**:
- As the panel owner, I want every reading and every fault saved with its real values and times, so that the history, charts and evaluation all come from one truthful record.
- As the developer of the boards, I want one short, checkable serial line and one JSON body, so that the Uno, the ESP32 and the server can never quietly disagree.
- As the person defending the project, I want each fault to carry when the board detected it, when the server got it, and when the push went out, so that the alert timing table has real numbers.

**Acceptance criteria**:
- **AC-1**: One Uno reading line (format `R` version 1) carries all five values in real units, the five raw ADC counts, the dark and demo flags, the active fault set and each active fault's age. The shared reference parser turns each golden example line into a body that passes `ReadingPostSchema` and matches its expected JSON exactly.
- **AC-2**: The reference parser rejects, as a typed error (no throw), a line with a wrong checksum, an unknown type or version, the wrong field count, a non numeric field (an empty `ages` field is valid when the mask is 0), or more than 160 characters. A trailing `\r` is stripped first.
- **AC-3**: `ReadingPostSchema` rejects a body with any value outside its bounds, a raw count outside 0 to 1023, a reserved fault bit set (bits 4 to 7), a number of ages different from the number of set fault bits, or `v` other than 1. The route answers such a body with 422.
- **AC-4**: The config line (`C` version 1, `key=value` pairs) parses into a limits map. Known keys (`ot`, `pc`, `lo`, `sh`, `dk`) must be numbers, and unknown keys are ignored without error.
- **AC-5**: One migration creates `readings`, `faults`, `push_subscriptions`, `board_state` and `settings` with every constraint in the data model below, and seeds exactly one `board_state` row and one `settings` row (`offline_after_s = 30`, `retention_days = 30`).
- **AC-6**: Saving the same `(session_id, seq)` twice stores one row. Opening a second fault of a type that already has an open fault is refused by the database. Deleting a reading that a fault links to is refused by the database.
- **AC-7**: The shared pure helpers are correct and exhaustive over the fault types (a `never` check): mask to fault types, wattage (V × A), severity, the metric and unit each fault watches, the "worse" comparison for `worst_value`, `detectedAt` from the receive time minus the age, online status (a reading seen and no open `offline` fault), and `formatValue`.
- **AC-8**: Shared Zod schemas exist for the app facing payloads (`LiveSnapshot`, the three SSE events `reading`, `fault` and `board`, `FaultPage`, `FaultDetail`, and the push subscribe body), and both the server and the app typecheck against them.
- **AC-9**: The daily prune deletes readings older than `settings.retention_days` and keeps every reading a fault links to.

## Decision

**Chosen option**: Option 1: Checksummed CSV on serial, versioned JSON over HTTPS, fault occurrences as rows

The Uno prints a short versioned CSV line with an XOR checksum. The ESP32 checks it and forwards the same fields as versioned JSON, without needing to know the fault names. The server decodes and stores readings and fault occurrences in five Postgres tables. Every shape is defined once as a Zod schema in `packages/shared`.

**Implementation skills**: `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `hono` (`honojs/skills`, `.claude/skills/hono/`) · `esp32-firmware-engineer` (`adamlipecz/esp32-firmware-engineer-skill`, `.claude/skills/esp32-firmware-engineer/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Fault table (shared, version 1)

The single source of truth is `packages/shared/src/faults/`. `firmware/uno/include/protocol.h` mirrors the bits and the limit keys, and nothing else does.

| Bit | Value | Type | Source | Metric (unit) | Worse means | Limit key | Severity |
|---|---|---|---|---|---|---|---|
| 0 | 1 | `overheat` | Uno | `temp_c` (°C) | higher | `ot` | critical |
| 1 | 2 | `low_output` | Uno | wattage (W) | lower | `lo` | warning |
| 2 | 4 | `panel_cut` | Uno | `voltage_v` (V) | lower | `pc` | critical |
| 3 | 8 | `shading` | Uno | `light_pct` (%) | lower | `sh` | warning |
| none | none | `offline` | server | seconds since last reading (s) | higher | `settings.offline_after_s` | critical |
| 4 to 7 | | reserved (dust, overcurrent later) | | | | | |

Flags byte: bit 0 = `dark` (night, a normal state, never a fault), bit 1 = `demo` (the demo button cycle is running). The rule for each fault and for `dark` belongs to features 6 and 9. This spec fixes only how they are carried, plus these rules every fault rule must follow:

- **No shading at night**: the Uno never sets the `shading` bit while `dark` is set (scope row 9 is updated to match).
- **No flapping**: the Uno owns hysteresis (two thresholds, one to open a fault and a lower one to clear it) and a minimum time a fault stays open before it can clear. The server adds no debounce of its own, so features 6 and 9 must choose both values.
- **Clamped values**: the Uno clamps every converted value into the bounds below before sending, so one noisy channel can never cause a 422 for the whole reading. The server's bounds are only a sanity check.
- **Demo faults**: in demo mode the Uno sets fault bits while the sensor values stay normal. A demo fault's values are therefore not evidence, so they use the `causeDemo` text and the evaluation leaves them out of the value checks.
- **Offline is never on the wire**: the demo button cannot raise it. Feature 10 demonstrates offline by pausing the ESP32's posts.

### Serial line, Uno to ESP32 (9600 baud, ASCII, one line per message, `\n` ending; a `\r` before it is stripped before any check)

**Reading line**, every 1 s:

```
R,<v>,<seq>,<flags>,<mask>,<voltageV>,<currentA>,<tempC>,<lightPct>,<dustPct>,<rawV>,<rawA>,<rawT>,<rawL>,<rawD>,<ages>*<CS>
```

| Field | Format | Notes |
|---|---|---|
| `v` | `1` | protocol version |
| `seq` | decimal, uint32 | starts at 1 on Uno boot, +1 per reading line |
| `flags`, `mask` | decimal byte | see the fault table |
| `voltageV` | 2 decimals | `dtostrf` (Uno `printf` has no `%f`) |
| `currentA` | 3 decimals | |
| `tempC` | 1 decimal | |
| `lightPct`, `dustPct` | integer 0 to 100 | |
| raw counts | integer 0 to 1023 | A1, A3, A0, A2, A4 in that order (V, A, T, L, D) |
| `ages` | ms per set bit, lowest bit first, joined by `:`; an empty field (valid) when no fault | `millis()` minus the moment the Uno detected that fault, with unsigned subtraction (survives the `millis()` wrap) and capped at 86399999 so a fault longer than a day never breaks posting |
| `CS` | 2 uppercase hex digits | XOR of every byte after the line start up to (not including) `*` |

**Config line**, every 5 s for the first minute after Uno boot, then every 60 s: `C,1,<key>=<value>,...*<CS>`, with known keys `ot` (overheat °C), `pc` (panel cut V), `lo` (low output W), `sh` (shading light %) and `dk` (dark light %). The values in the examples are placeholders; features 6 and 9 set the real ones.

**Golden examples** (also the test fixtures in `packages/shared`; the checksums are real):

```
R,1,1234,0,0,12.41,0.832,31.5,78,12,512,300,180,800,120,*66          normal
R,1,1240,0,1,12.38,0.815,64.2,80,12,511,295,215,820,120,1840*61      overheat, detected 1.84 s ago
R,1,1300,2,9,0.42,0.010,61.0,24,12,17,4,212,240,120,5200:900*6F      demo, overheat (5.2 s) + shading (0.9 s)
C,1,ot=60.0,pc=1.00,lo=2.50,sh=30,dk=10*4C
```

A typical line is about 70 characters (under 0.1 s at 9600 baud). The worst case (a 10 digit `seq` and four long ages) is about 118, so any line over 160 characters is dropped.

### HTTPS body, ESP32 to server (`POST /api/readings`, `ReadingPostSchema`, version 1)

```json
{
  "v": 1,
  "sessionId": "9f3c2a1b",
  "seq": 1240,
  "flags": 0,
  "faultMask": 1,
  "faultAgesMs": [1890],
  "voltageV": 12.38, "currentA": 0.815, "tempC": 64.2, "lightPct": 80, "dustPct": 12,
  "raw": { "voltage": 511, "current": 295, "temp": 215, "light": 820, "dust": 120 },
  "limits": { "ot": 60, "pc": 1, "lo": 2.5, "sh": 30, "dk": 10 }
}
```

- The ESP32 checks the checksum and version, then copies the fields across. It never decodes fault names. **Numbers are copied as the exact text from the line** (it never parses and prints a float again), so `12.38` stays `12.38`.
- **`sessionId`**: 8 lowercase hex characters from `esp_random()`, made fresh when the ESP32 boots **and** whenever the Uno's `seq` goes down (the Uno restarted). Together with `seq` it makes each reading unique.
- **`faultAgesMs`**: the ESP32 adds how long it held the line (`millis()` at post minus `millis()` when the line arrived) to each age. That is why the example says 1890, not 1840.
- **`limits`**: every `key=value` pair from the latest config line, forwarded as is (unknown keys included). The server schema keeps the known keys and strips the rest. It is left out until the first config line arrives, and **an omitted `limits` never overwrites the saved `board_state.limits`**.
- **Posting**: every 5 s, and right away when `faultMask` or `flags` differ from the last values the **server accepted** (a 2xx answer). A failed post then can't hide a change. Only the newest reading is kept on failure (spec 0001).
- **Serial never waits on HTTP**: the ESP32 reads the serial line in its own FreeRTOS task (or a ring buffer drained every loop), so a POST that takes up to 65 s never overflows the 256 byte UART buffer. While a POST is in flight, "right away" means "as soon as it returns". Feature 5 builds this.
- **Bounds** (outside → 422): `voltageV` 0 to 30, `currentA` 0 to 10, `tempC` −40 to 125, `lightPct` and `dustPct` 0 to 100, raw counts integers 0 to 1023, `seq` integer 1 to 4294967295, `flags` 0 to 3, `faultMask` 0 to 15, `faultAgesMs` length equal to the set bits in `faultMask`, each age 0 to 86400000, limit values finite numbers.
- **Response**: the ESP32 v1 reads only the status code and ignores any body fields it doesn't know. This leaves room for feature 13 to send desired limits back in the response without breaking the board.

### Data model

| Table | Column | Type | Null | Notes |
|---|---|---|---|---|
| **readings** | `id` | bigint identity | no | PK |
| | `received_at` | timestamptz | no | no DB default: the request's one Node `Date` (see the clock rule below) |
| | `session_id` | text | no | |
| | `seq` | bigint (`mode: 'number'`) | no | up to 2^32 − 1 |
| | `voltage_v`, `current_a`, `temp_c`, `light_pct`, `dust_pct` | real | no | |
| | `raw_voltage`, `raw_current`, `raw_temp`, `raw_light`, `raw_dust` | smallint | no | check 0 to 1023 |
| | `fault_mask` | smallint | no | check 0 to 15 |
| | `dark`, `demo` | boolean | no | decoded from `flags` |
| | | | | **unique** `(session_id, seq)` · index `received_at desc` · wattage is not stored |
| **faults** | `id` | bigint identity | no | PK |
| | `type` | enum `fault_type` | no | `overheat`, `low_output`, `panel_cut`, `shading`, `offline` |
| | `demo` | boolean | no | the opening reading's demo flag; offline: the last reading's demo flag |
| | `trigger_value` | real | no | the metric's value in the opening reading, which can be a few seconds after detection (offline: whole seconds since last reading) |
| | `limit_value` | real | yes | the limit from `board_state.limits` at opening; null if no config line arrived yet |
| | `worst_value` | real | no | starts at `trigger_value`, updated while open |
| | `detected_at` | timestamptz | no | `received_at` minus the fault's age; offline: `last_seen_at + offline_after_s` |
| | `opened_at` | timestamptz | no | server receive time of the opening reading; offline: the timer tick time |
| | `push_sent_at` | timestamptz | yes | first successful "fault started" push to any subscriber; null means no successful delivery |
| | `cleared_at` | timestamptz | yes | null while open |
| | `open_reading_id` | bigint FK `readings.id` | yes | `on delete restrict`; null for offline |
| | `clear_reading_id` | bigint FK `readings.id` | yes | `on delete restrict`; null while open |
| | | | | **partial unique** `(type) where cleared_at is null` · index `opened_at desc` · check `cleared_at >= opened_at` |
| **push_subscriptions** | `id` | bigint identity | no | PK |
| | `endpoint` | text | no | **unique** |
| | `p256dh`, `auth` | text | no | subscription keys |
| | `locale` | enum `locale` (`ar`, `en`) | no | |
| | `created_at`, `last_seen_at` | timestamptz | no | default `now()`; at most 50 rows, the oldest `last_seen_at` dropped |
| **board_state** | `id` | smallint | no | PK, check `id = 1`, seeded |
| | `last_seen_at` | timestamptz | yes | last valid POST, duplicates included (the board is alive) |
| | `last_demo` | boolean | no | default false; the last reading's demo flag (source of `offline.demo`) |
| | `limits` | jsonb | yes | the latest `limits` map, known keys only |
| | `limits_updated_at` | timestamptz | yes | |
| **settings** | `id` | smallint | no | PK, check `id = 1`, seeded |
| | `offline_after_s` | integer | no | default 30, check 10 to 600 |
| | `retention_days` | integer | no | default 30, check 1 to 365 |

Relations: `faults` N:1 `readings` twice (opening and clearing reading). `board_state` and `settings` stand alone, one row each. No table carries a board id: one board, implicit (more boards is deferred in scope).

### State transitions (per fault type, applied by feature 6's pure transition function)

```
closed ──bit set in reading──▶ open      insert row: trigger = worst = metric, detected_at, opened_at, limit_value, demo, open_reading_id
open   ──bit still set───────▶ open      worst_value updated if the new metric is worse (no event, no push)
open   ──bit clear───────────▶ cleared   cleared_at = received_at, clear_reading_id
offline: closed ──tick: last_seen_at not null and now − last_seen_at > offline_after_s (and server up ≥ one window)──▶ open
         open   ──next stored reading──▶ cleared (clear_reading_id = that reading)
```

- **One clock**: each request (and each offline timer tick) takes one Node `new Date()` and uses it for `received_at`, `opened_at`, `cleared_at`, `last_seen_at` and the SSE payload. Postgres `now()` is never used for these, so the timings come from a single clock.
- **Locking**: the POST transaction and the offline tick transaction both start with `SELECT … FROM board_state WHERE id = 1 FOR UPDATE`, so a reading and the timer can never race to open the same fault. A unique violation (`23505`) on the partial index is retried once.
- **Duplicates**: insert with `on conflict (session_id, seq) do nothing`. A duplicate still updates `last_seen_at`, and runs no transitions (they depend only on the mask compared with the open faults, so they are idempotent anyway).
- **Offline timer**: ticks every 5 s. `trigger_value = floor((now − last_seen_at) / 1000)`, `limit_value = offline_after_s`, `demo = board_state.last_demo`. It emits a `fault` event and a `board` event and sends the push, like any other transition. When `last_seen_at` is null (no reading yet), no fault is ever opened.
- **Push**: the "fault started" and "back to normal" pushes are sent after the commit. On a push failure, retry once after 5 s, then log and stop. `push_sent_at` is set by the first success to any subscriber, so null means "no successful delivery" (the evaluation is run with at least one phone subscribed, so null then counts as a missed alert).
- **Push after a restart**: on boot, any fault opened in the last 5 minutes that has a null `push_sent_at` is pushed again. This covers a crash between the commit and the push.
- **Text**: the locale keys are `faults.<type>.title`, `.cause`, `.causeNoLimit`, `.causeDemo` and `.cleared`. Numbers go through a shared `formatValue(value, unit, locale)` (unit decimals as on the serial line, Western digits in both languages). The push `url` is `/faults/<id>`.

### API surface

The routes and auth come from spec 0001. This spec fixes their payloads. The history routes are fixed now so feature 11 can build without a design step. The charts route belongs to feature 12.

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/readings` | POST | `ReadingPostSchema` body | `{ ok: true, duplicate: boolean }` | `X-Device-Key` | 401 bad key · 422 `{ ok: false, error: 'invalid_reading', issues }` |
| `/api/readings/latest` | GET | none | `LiveSnapshot { board: BoardStatus, reading: ReadingDto \| null, openFaults: FaultDto[] }` | none | none (empty DB → `reading: null`) |
| `/api/stream` | GET (SSE) | none | events `reading` (`ReadingDto`), `fault` (`FaultDto`, on open and on clear), `board` (`BoardStatus`, on a change to online, dark, demo or limits) | none | none |
| `/api/faults` | GET | `cursor?: number` (a fault id), `limit?: 1 to 100` (default 30), `demo?: boolean` (left out = real and demo faults) | `FaultPage { items: FaultDto[], nextCursor: number \| null }`, newest first by id | none | 422 bad query |
| `/api/faults/:id` | GET | `id: number` | `FaultDetail { fault: FaultDto, openReading: ReadingDto \| null, clearReading: ReadingDto \| null }` | none | 404 |
| `/api/push/subscribe` | POST | `{ endpoint, keys: { p256dh, auth }, locale: 'ar' \| 'en' }` | `{ ok: true }`; upsert on `endpoint` that updates keys, `locale` and `last_seen_at` (sent on every app open, spec 0001) | none | 422 |
| `/api/push/unsubscribe` | POST | `{ endpoint }` | `{ ok: true }` (also when unknown) | none | 422 |

DTO shapes (Zod, in `packages/shared`):
- `ReadingDto`: `id, receivedAt (ISO), voltageV, currentA, wattageW, tempC, lightPct, dustPct, dark, demo, faultTypes: FaultType[]` (raw counts stay in the DB for the evaluation and are not sent to the app).
- `FaultDto`: `id, type, demo, severity, metricUnit, triggerValue, limitValue | null, worstValue, detectedAt, openedAt, pushSentAt | null, clearedAt | null`.
- `BoardStatus`: `online, lastSeenAt | null, dark, demo, limits | null`.
- `faultTypes` on `ReadingDto` holds only the board's faults and never includes `offline`. **`openFaults` (snapshot) plus `fault` events are the only source for showing faults.**

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| POST reading | `received_at`, `opened_at`, `cleared_at`, `last_seen_at` | one Node `new Date()` taken when the request arrives (spec 0001: the server is the time authority) |
| POST reading | `dark`, `demo` | decoded from `flags` (shared `decodeFlags`) |
| POST reading | active fault types | decoded from `faultMask` (shared `decodeFaultMask`) |
| POST reading | duplicate or not | unique `(session_id, seq)` with `on conflict do nothing` (no row back means a duplicate) |
| POST reading | `board_state.limits` | the body's `limits` when present (known keys); left unchanged when it is left out |
| Open fault | `trigger_value`, `worst_value` | the fault's metric in this reading (fault table); wattage = `voltageV × currentA` |
| Open fault | `limit_value` | `board_state.limits[<limit key>]` at that moment, else null; offline: `settings.offline_after_s` |
| Open fault | `detected_at` | `received_at − faultAgesMs[i]`, i = the fault's position among the set bits; offline: `last_seen_at + offline_after_s` |
| Open fault | `demo` | the opening reading's `demo` flag; offline: `board_state.last_demo` |
| Offline tick | `trigger_value` | `floor((tick time − last_seen_at) / 1000)` |
| Push sent | `push_sent_at` | Node `new Date()` after the first subscriber's push is accepted |
| Push | click URL | `/faults/<id>` |
| Live view | `wattageW` | derived, `voltage_v × current_a`, rounded to 2 decimals in the DTO; informational (the Uno's own `lo` decision is the authority near the limit) |
| Live view | `online` | derived: a reading has been seen (`last_seen_at` not null) **and** no `offline` fault is open. One definition for the badge and the fault, so they can never disagree |
| Alert card, push, history | title, cause and "back to normal" text | locale keys `faults.<type>.title`, `.cause`, `.causeNoLimit` (when `limitValue` is null), `.causeDemo` (when `demo`) and `.cleared` in `packages/shared/locales/{ar,en}.json`, filled through `formatValue(value, unit, locale)` with `triggerValue`, `limitValue`, `metricUnit` (the strings land with features 6 and 14) |
| Alert card, 3D | `severity` | fixed map in the shared fault table |
| Offline timer | `offline_after_s` | `settings` row, read at server boot (change it with SQL, then restart) |
| Prune | `retention_days` | `settings` row, read at each prune run |
| Evaluation | time inside the board (detection to post), server to push service | `opened_at − detected_at` (this equals the age the board sent, so it covers the Uno and ESP32 but **not** the HTTP trip), `push_sent_at − opened_at` |
| Evaluation | physical change time, phone receipt time, which trial a fault belongs to, the expected fault | **not in this schema**: feature 15 owns a trial log (manual or its own table) and the phone side timing |

### Key invariants

- At most one open fault per type (DB partial unique index).
- A reading is stored at most once per `(session_id, seq)` (DB unique).
- A reading that a fault links to is never deleted (FK `restrict`; the prune also skips these rows).
- `faultAgesMs.length` equals the number of set bits in `faultMask`; reserved bits are never set (Zod).
- Every timestamp comes from the server's Node clock, in UTC; the board only sends relative ages.
- The POST and the offline tick both hold the `board_state` row lock for their whole transaction.
- An omitted `limits` never erases the saved limits.
- Wattage, severity, online status and cause text are always derived, never stored.
- The fault bit table and the limit keys exist only in `packages/shared` and `firmware/uno/include/protocol.h`; changing either one bumps `v`.
- `board_state` and `settings` always hold exactly one row (`id = 1`).

### Security model

Unchanged from spec 0001. Only the ESP32, with `X-Device-Key`, can write readings. Snapshot, stream and history are public to anyone with the link (login is deferred). The tables hold no personal data except push endpoints. Raw counts and limits are not sensitive. `settings` has no API in this spec, so only someone with database access can change it.

### Configuration required

No new environment variables. The migration runs with `DATABASE_URL_DIRECT` and the server reads with `DATABASE_URL` (spec 0001).

### Observability

- ESP32: `Serial` logs each dropped line with its reason (checksum, version, length, fields) and a running count of drops.
- Server (`pino`): one log line per 422 with the Zod issue paths, one per duplicate at `debug`, one per fault transition at `info` (type, id, demo), one per prune (rows deleted).

### Critical test scenarios

- Happy path: each golden line parses, passes `ReadingPostSchema`, and matches its expected JSON. Verifies **AC-1**, **AC-4**.
- Failure case: a line with one changed character fails the checksum. A body with mask 1 and two ages, or with mask 16, is rejected. A line ending in `\r\n` and a line with an empty `ages` field both parse. Verifies **AC-2**, **AC-3**.
- Failure case: inserting the same `(session_id, seq)` twice, or a second open `overheat`, is refused by the DB on the Neon dev branch. Verifies **AC-5**, **AC-6**.
- Pure helpers: a mask of 9 decodes to `overheat` and `shading`; worse means higher for overheat and lower for shading; `detectedAt` is the receive time minus the age. The `never` check fails to compile when a type is missing. Verifies **AC-7**.
- Prune: a reading 31 days old with no fault link is deleted; one that a fault links to is kept. Verifies **AC-9**.
- Auth/permission: a body posted without `X-Device-Key` gets 401 before the schema runs (built in feature 6; listed here because the schema sits behind it). Verifies **AC-3**.

## Build plan

Under Tracer Bullet, this feature lays down the contract the first thread (feature 6, overheat end to end) runs on. It builds schemas, tables and pure helpers, not routes. The routes are built by the slices that use them: feature 6 builds `POST /api/readings`, the transitions and push; feature 7 builds the snapshot and stream; feature 11 builds the history routes. The ESP32 parser is built in feature 5. The board contract comes first, so feature 5 can start on the boards right away.

1. `packages/shared/src/faults/`: fault types, bit table, flags, limit keys, severity, metric and unit, "worse" comparison, `decodeFaultMask`, `decodeFlags`, with a `never` check. Satisfies **AC-7**.
2. `packages/shared/src/readings/`: `ReadingPostSchema` (bounds, ages refine), `wattage`, `detectedAt`, and the typed result helper. Satisfies **AC-3**, **AC-7**.
3. `packages/shared/src/serial/`: reference parser `parseSerialLine(line) → Result<ReadingLine | ConfigLine>`, checksum, `toReadingPost(line, sessionId, holdMs, limits?)` (numbers copied as text, the same rules as the ESP32), and the golden fixtures with their expected JSON. Satisfies **AC-1**, **AC-2**, **AC-4**.
4. `packages/shared/src/` app facing schemas: `ReadingDto`, `FaultDto`, `BoardStatus`, `LiveSnapshot`, the SSE event union, `FaultPage`, `FaultDetail`, `PushSubscribeBody`, `PushUnsubscribeBody`, `isOnline` and `formatValue`. Export from `src/index.ts`. Satisfies **AC-7**, **AC-8**.
5. Vitest suites for steps 1 to 4 (golden fixtures, every rejection case, the helpers). Satisfies **AC-1** to **AC-4**, **AC-7**.
6. `apps/server/src/db/schema.ts` (Drizzle: two enums, five tables, every check, unique and partial index, FK `restrict`) plus `drizzle.config.ts`. Generate one migration, add the seed inserts for `board_state` and `settings`, and apply it to the Neon dev branch. Satisfies **AC-5**, **AC-6**.
7. `apps/server/src/readings/prune.ts`: the pure SQL builder plus a timer edge (5 min after boot, then every 24 h) that reads `retention_days` and deletes old readings no fault links to, then logs the count. Satisfies **AC-9**.
8. `firmware/uno/include/protocol.h` (version, fault bits, flag bits, limit keys, max line length) and `firmware/esp32/include/protocol.h` (version, max line length), both pointing back at this spec. Satisfies **AC-1**.

## Consequences

**Positive**:
- One contract from the Uno to the phone: the bit table and limit keys live in two files, and the ESP32 never needs updating when a fault type is added.
- The evaluation gets the time inside the board and the server to push time from the saved data, recomputable at any time. The trial log and the phone side timing come from feature 15.
- Retries, timeouts and an Uno restart can't create duplicate readings or ghost faults.
- History, charts (raw and real values, indexed by time) and adjustable limits (`settings`, the `limits` jsonb, `key=value` config, a response body the ESP32 ignores) fit without a format change.

**Negative / tradeoffs**:
- Any new fault bit (dust, overcurrent) is a protocol `v` bump on the Uno and the server (not the ESP32), because v1 rejects reserved bits on purpose.
- Raw counts take about 10 bytes per reading and five fields that nobody uses live; they're kept only for calibration and the report.
- Changing `settings` needs SQL and a server restart until feature 13 adds an API.
- 30 day retention means charts never go back further than that; old faults keep their two linked readings forever.
- The protocol checksum is a simple XOR, which catches noise but not every two byte swap; that's fine on a short wire.

**Neutral**:
- The first migration (`0000`) creates the whole schema; later features add migrations on top of it.
- Feature 9 defines the actual `low_output`, `shading` and `dark` rules and limit values; feature 6 does the same for `overheat`.

## Follow-up

- [ ] Feature 5 builds the ESP32 line parser and the Uno line printer against the golden fixtures in `packages/shared/src/serial/`.
- [ ] Feature 6 builds the pure transition function (closed, open, cleared, worst value) from the state machine above, with Vitest at its Beta tier.
- [ ] Locale strings `faults.<type>.title`, `.cause`, `.causeNoLimit`, `.causeDemo` and `.cleared` in both languages, started in feature 6, completed in feature 14.
- [ ] Features 6 and 9 choose the hysteresis thresholds and the minimum open time for each fault (the Uno owns them).
- [ ] Feature 15 decides the trial log (which trial, the expected fault, when the physical change happened) and how to measure the phone side receipt time.
- [ ] Feature 5 builds the serial reading as its own task or ring buffer, so a slow POST never drops lines.
- [ ] Check Neon free compute hours: a POST every 5 s keeps the compute awake while the board runs (an open item from spec 0001).
- [ ] A small fake board script (posts golden bodies to the local server) would let you develop features 6 and 7 without the hardware on the desk. Consider it when starting feature 6.
- [ ] Spec 0001 has no rate limit on the public `POST /api/push/subscribe`; the 50 row cap limits the damage, but a simple per IP limit is about an hour of work if you want it.
- [ ] Feature 13 decides how desired limits reach the board (likely an optional field in the `POST /api/readings` response) and adds its columns to `settings`.
