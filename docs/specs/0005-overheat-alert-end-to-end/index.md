# 0005. Overheat alert, end to end

**Date**: 2026-12-03
**Status**: In Progress

## Summary

This is the first full thread through the whole system: you heat the LM35 with a hair dryer, and your phone gets a push notification that opens to an alert card. The Uno opens the overheat fault after 3 seconds at 50 °C or more, and clears it at 46 °C or less once it has been open for at least 10 s. The server gains its readings route, the fault open and clear logic (written once for every board fault), and Web Push. The app gains an alerts switch, the service worker's push handling, and an alert card page. A fake board script and native tests on the Uno rule let you build and prove most of it without the hardware on your desk.

## Requirements

**User stories**:
- As the panel owner, I want a push on my phone within seconds when the panel overheats, and another when it is back to normal, so that I know about a fault without watching the app.
- As the person defending the project, I want to heat the sensor with a hair dryer in front of the committee and show the alert arrive on both an iPhone and an Android phone, with timing numbers for the report.
- As the developer, I want the fault rule and the server logic covered by automated tests and a fake board, so that I can change code without reflashing and rewiring for every check.

**Acceptance criteria**:
- **AC-1**: Uno open rule. The overheat bit (bit 0) is set on the third reading in a row (1 s averages) with `tempC >= ot`, where `ot = 50.0`. Any reading below `ot` before the third one resets the count. The age the Uno sends counts from the first of those three readings (the first second at or above the limit), so `detected_at` on the server is that moment.
- **AC-2**: Uno clear rule. An open overheat fault clears on the first reading with `tempC <= ot − 4.0` (46.0 °C) once it has been open for at least 10 s. A reading between 46.0 and 50.0 keeps it open. A fault that cools below 46.0 before 10 s clears on the first reading at or after the 10 s mark that is still at or below 46.0. AC-1 and AC-2 are proven by Unity tests in a PlatformIO `native` env that run on a PC and in CI.
- **AC-3**: Uno outputs. `limits.h` sets `ot` to 50.0, so the `C` line carries `ot=50.0`. While overheat is open, LCD line 2 reads `OVERHEAT <t>C` with one decimal (for example `OVERHEAT 64.2C`), at most 15 characters for any clamped value (−40.0 to 125.0). Otherwise it shows the normal line 2. The LED and the 3 beep buzzer follow the mask as spec 0003 already builds.
- **AC-4**: `POST /api/readings` answers 401 `{ ok: false, error: 'unauthorized' }` when `X-Device-Key` is missing or wrong, before the body is parsed. A body over 8 KB gets 413, and a body that fails `ReadingPostSchema` gets 422 `{ ok: false, error: 'invalid_reading', issues }`. A valid body gets 200 `{ ok: true, duplicate }`.
- **AC-5**: A valid reading is stored once per `(sessionId, seq)` with the request's one server time, and `board_state` gets `last_seen_at`, `last_demo` and (only when the body has `limits`) `limits`, replaced as a whole map of the known keys, and `limits_updated_at` set to the receive time. `last_demo` is the body's demo flag. A duplicate stores no new reading, still updates `last_seen_at`, answers `duplicate: true`, and runs no transitions.
- **AC-6**: Transitions for every board fault bit (overheat, low output, panel cut, shading), applied inside the transaction that holds the `board_state` row lock. A newly set bit opens a `faults` row with `trigger_value`, `worst_value`, `limit_value`, `detected_at`, `opened_at`, `demo` and `open_reading_id` as spec 0002 defines (every fault one reading opens takes that reading's demo flag). A bit still set updates `worst_value` only when the new value is worse. A bit now clear sets `cleared_at` and `clear_reading_id`. The pure `planTransitions` function has Vitest cases for each branch, a mixed mask (overheat plus shading), and a null limit.
- **AC-7**: Push on transitions only. Each opened fault sends one "fault started" push, and each cleared fault sends one "back to normal" push, to every stored subscription in its own locale. The payload is `{ title, body, tag, url, lang, dir }`, where `tag` is the fault type and `url` is `/faults/<id>`, sent with urgency `high` and a TTL of 3600 s. A reading with no transition sends nothing. A send counts as accepted when the push service answers 2xx. The first accepted "started" push sets `push_sent_at` (only while it is null). The "back to normal" push is always sent, even when the "started" one never got through. A 404 or 410 from the push service deletes that subscription. Any other failure (or a send timing out after 10 s) is retried once after 5 s by an in process timer, for the subscribers that failed, then logged. A "started" retry is skipped when the fault has cleared in the meantime. The push runs after the commit and never delays the 200 to the ESP32.
- **AC-8**: Once the server is listening after boot, every fault opened in the last 5 minutes that is still open with a null `push_sent_at` gets its "started" push. A fault that has already cleared gets nothing.
- **AC-9**: `POST /api/push/subscribe` upserts on `endpoint` (updating keys, `locale` and `last_seen_at`) with `last_seen_at` from the server clock, and keeps at most 50 rows by dropping the oldest `last_seen_at` (ties by lowest id), all in one transaction. The `endpoint` must be `https` on a known push service host (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, `*.push.apple.com`, `*.notify.windows.com`), else 422. `POST /api/push/unsubscribe` deletes by `endpoint` and answers `{ ok: true }` even when it is unknown. A bad body on either gets 422.
- **AC-10**: `GET /api/faults/:id` returns `FaultDetail` (the fault plus its opening and clearing readings). An unknown id gets 404 `{ ok: false, error: 'not_found' }`, and a non numeric id gets 422.
- **AC-11**: Alerts switch on the root screen. Running installed (`display-mode: standalone`), it shows the `Switch`. Turning it on asks for notification permission inside the tap, subscribes with `VITE_VAPID_PUBLIC_KEY`, and posts the subscription with the current language. Turning it off calls `unsubscribe()` and posts to `/api/push/unsubscribe`. In a browser tab it shows a one line hint to add the app to the Home Screen instead of the switch. With permission denied, it shows a "blocked in settings" hint. Without push support, it shows an "alerts not supported" hint. With permission granted but no browser subscription left, it shows off and you tap again. It stays hidden in an Android browser tab on purpose, so one rule covers both phones. While subscribed, the app posts the subscription again on every open and on every language change.
- **AC-12**: The service worker shows a notification for every push it receives, with the payload's title, body, `tag`, `lang`, `dir`, the `pwa-192.png` icon and `renotify: true`. A payload it cannot parse, or whose `url` does not match `^/faults/\d+$`, still shows a fixed generic notification in English (constants in `sw.ts`) that opens `/`. Tapping a notification focuses an open app window and posts it a `{ type: 'navigate', url }` message that the router follows, or opens a new window at that `url` when none is open.
- **AC-13**: The alert card page at `/faults/:id` shows the large `FaultCard` (title, cause with the trigger and the limit, severity, demo label, and its existing time line). While the fault is open it refetches every 5 s and stops once `clearedAt` is set, showing the "Back to normal" state. It shows the connecting state while the server wakes (up to 65 s), a not found message for a 404 and for a non numeric id, and a link back to the root screen. It works in Arabic (right to left) and English.
- **AC-14**: End to end on the real hardware, server awake: heating the LM35 with a hair dryer brings the "started" push to an installed iPhone (iOS 16.4 or later) and an installed Android phone, with `push_sent_at − detected_at` under 10 s. Cooling it back to 46 °C or less brings the "back to normal" push to both.
- **AC-15**: `corepack pnpm fake-board` posts readings built from the shared serial helpers to `FAKE_BOARD_URL` with `DEVICE_KEY`. It sends a normal reading every 5 s, then a scripted overheat (warming, fault open, holding, cooling, cleared) with the posts on change right away, like the ESP32. Running it against the local server opens and clears one overheat fault and triggers both pushes.
- **AC-16**: CI runs the Uno native tests (`pio test -e native` in `firmware/uno`) next to the existing `pio run` builds, and the job fails if they fail.

## Decision

**Chosen option**: Option 1: One full thread, generic server transitions, minimal app surface

The Uno decides overheat with a 3 reading confirm, a 4 °C hysteresis and a 10 s minimum open time. The server stores, opens and clears faults for every board bit and pushes on each transition after the commit. The app adds only what the thread needs: an alerts switch, the service worker push handlers, and a polling alert card page.

**Implementation skills**: `hono` (`honojs/skills`, `.claude/skills/hono/`) · `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-query/`) · `vite` (`antfu/skills`, `.claude/skills/vite/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.claude/skills/vercel-react-best-practices/`) · `i18next-localization` (`i18next/i18next-cli`, `.claude/skills/i18next-localization/`) · `build-platformio` (`leokemp223/embed-ai-tool`, `.claude/skills/build-platformio/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### What this slice builds, and what it leaves

| In this slice | Left for later |
|---|---|
| Uno overheat rule, `ot = 50.0`, LCD fault text, native tests | Low output, panel cut, shading and dark rules (feature 9) |
| `POST /api/readings`, transitions for all four board bits, push | Offline timer and the `offline` fault (feature 9) |
| `POST /api/push/subscribe`, `/unsubscribe`, `GET /api/faults/:id` | `GET /api/readings/latest`, `GET /api/stream` (SSE), `GET /api/faults` list (features 7, 11) |
| Alerts switch with a one line install hint, root screen otherwise unchanged | The full guided install screen (iPhone steps, Android prompt) |
| Service worker `push` and `notificationclick` | Live tiles, 3D panel (features 7, 8) |
| React Router and TanStack Query wired in, routes `/` and `/faults/:id` | Routes `/panel`, `/history` |
| Fake board script | |

The ESP32 needs no change: spec 0003 already posts on every fault change.

### Uno overheat rule (`firmware/uno/src/faults.*`)

Today `faultMask(readings, limits, nowMs)` has no memory, but a confirm count, hysteresis and a minimum open time all need the previous state. It becomes a pure step function, called once per 1 s reading from `main.cpp`, which keeps the tracker (the edge):

```cpp
struct OverheatTracker {
  uint8_t aboveCount;   // readings in a row with tempC >= ot, while closed
  uint32_t firstAboveMs; // nowMs of the first of them; the detection moment
  bool open;
  uint32_t openedMs;    // nowMs when the 3rd reading opened it
};
struct FaultTracker { OverheatTracker overheat; };   // features 9, 10 add theirs
constexpr FaultTracker FAULT_TRACKER_START = {{0, 0, false, 0}};

struct FaultStep { FaultTracker next; FaultState state; };
FaultStep stepFaults(const FaultTracker &prev, const Readings &r, const Limits &l, uint32_t nowMs);
```

Rule per reading (all time arithmetic is unsigned subtraction, so it survives the `millis()` wrap):

| Tracker | Reading | Next |
|---|---|---|
| closed | `tempC >= ot`, count becomes 1 | `firstAboveMs = nowMs`, count 1 |
| closed | `tempC >= ot`, count becomes 3 (`FAULT_CONFIRM_READINGS`) | open, `openedMs = nowMs` |
| closed | `tempC < ot` | count 0 |
| open | `tempC <= ot − OVERHEAT_CLEAR_GAP_C` and `nowMs − openedMs >= FAULT_MIN_OPEN_MS` | closed, count 0 |
| open | anything else | stays open |

`state.agesMs[0] = nowMs − firstAboveMs` while open (the line builder's cap of 86399999 still applies). `state.flags` stays 0: this rule never sets `dark` or `demo`. `main.cpp` keeps `FaultTracker tracker = FAULT_TRACKER_START` as module state, runs `const FaultStep step = stepFaults(tracker, values, LIMITS, nowMs); tracker = step.next;` once per reading, and in the `uno_selftest` env applies `selftestDemoOverlay` to `step.state` afterwards (the overlay never touches the tracker). An Uno reboot while hot sends mask 0, so the server clears the fault and reopens it about 3 s later, giving a second pair of pushes. This is known and accepted.

New constants in `firmware/uno/include/limits.h`: `LIMITS.overheatC = 50.0f`, `OVERHEAT_CLEAR_GAP_C = 4.0f`, `FAULT_CONFIRM_READINGS = 3`, `FAULT_MIN_OPEN_MS = 10000`. The clear threshold is derived (`ot − 4.0`), so feature 13 only moves one number.

**LCD**: a pure `formatFaultLine2(char *out, uint8_t mask, float tempC) → bool` in `firmware/uno/src/fault_text.cpp` (no Arduino includes, its own one decimal formatter instead of `dtostrf`) writes `OVERHEAT <t>C` (for example `OVERHEAT 64.2C`, at most 15 characters at −40.0 or 125.0) and returns true while bit 0 is set. `showLcd(values, mask)` calls it and falls back to the existing `formatLcdLine2` when it returns false. No golden test reads `LIMITS` (the self test prints a fixed `C` string), so moving `ot` to 50.0 breaks no fixture.

**Native tests**: a `[env:native]` in `firmware/uno/platformio.ini` (`platform = native`, `test_framework = unity`, `test_build_src = yes`, `build_src_filter = +<faults.cpp> +<fault_text.cpp>`) and `firmware/uno/test/test_faults/test_faults.cpp`. Both files include nothing from Arduino, so they compile on a PC. `default_envs = uno` keeps `pio run` from building `native`, and the tests always run as `pio test -e native`.

### State transitions (server, per board fault type)

Unchanged from spec 0002. This slice builds them as the pure function `planTransitions` in `apps/server/src/readings/transitions.ts`:

```ts
planTransitions(input: {
  openFaults: readonly OpenFault[]      // open rows of board types, from the locked transaction
  post: ReadingPost
  readingId: number
  receivedAt: Date
  limits: Limits | null                  // board_state.limits after this body's limits are saved
}): { open: readonly NewFault[]; worse: readonly { id: number; worstValue: number }[]; clear: readonly { id: number }[] }
```

It loops over `decodeFaultMask` and the board types with an exhaustive `switch` (`never` check) through the existing shared helpers (`metricValue`, `isWorse`, `detectedAt`, `faultSpec`). `offline` rows are never touched here.

### Server request flow (`POST /api/readings`)

1. `bodyLimit` 8 KB, then the device key check (SHA-256 of the header and of `DEVICE_KEY`, compared with `crypto.timingSafeEqual`), then `zValidator` with `ReadingPostSchema`.
2. `const receivedAt = deps.now()` (one clock for the whole request).
3. `store.ingestReading({ post, receivedAt })` runs one transaction: `SELECT … FROM board_state WHERE id = 1 FOR UPDATE` (row 1 is seeded by migration `0000`), insert the reading `on conflict (session_id, seq) do nothing`, update `board_state`, and if not a duplicate (the insert's `RETURNING id` gives the reading id; a duplicate returns no row and skips the rest), load the open board faults, call `planTransitions`, and write its result. A `23505` on the partial index retries the whole transaction once.
4. Answer `{ ok: true, duplicate }`.
5. After answering, `void deps.push.dispatch(events)` with one event per opened fault (`started`) and per cleared fault (`cleared`). Errors are logged, never thrown to the route.

`createApp(deps)` takes `{ appOrigin, deviceKey, store, push, now, log }`, so tests build it without env vars. `index.ts` builds the real `store` and `push` from the validated env, where `DEVICE_KEY` and the VAPID keys are required (the server refuses to boot without them, locally too). The real `store` (Drizzle) lives in `apps/server/src/readings/store.ts` and the push sender in `apps/server/src/push/`. Route tests pass an in memory `store` that calls the same `planTransitions`, a recording `push`, and a fixed clock.

### Push (`apps/server/src/push/`)

- `pushText(fault: FaultDto, kind: 'started' | 'cleared', locale) → { title, body }` is pure and reads `packages/shared/locales/{ar,en}.json`:
  - started: title `faults.<type>.title`. Body `faults.<type>.cause` with `trigger` and `limit` from `formatValue(value, metricUnit, locale)`, or `.causeNoLimit` when `limitValue` is null, or `.causeDemo` when `demo`.
  - cleared: title `faults.<type>.cleared`, body `fault.lasted` with the duration `clearedAt − openedAt` (the same measure the card's `useFaultText` uses, both from the server clock), formatted by a new shared pure `formatDuration(ms, strings)` that moves `durationParts` and the join from `apps/web/src/ui/format.ts` and `useFaultText` into `packages/shared`, filling the `time.h`, `time.min` and `time.s` strings (no plural forms exist in either language). The card switches to the same helper.
  - A shared pure `interpolate(template, values)` first fills the `{{name}}` placeholders, then every `<bdi>` becomes `\u2068` and every `</bdi>` becomes `\u2069` (first strong isolate), because notifications are plain text. `<bdi>` is the only tag in the strings, and a test checks that no `<` is left in any push text. The server does not run i18next.
- `lang` is the subscription's locale, and `dir` is `rtl` for `ar` and `ltr` for `en`.
- `dispatch(events)` loads every subscription once, then sends each event to all of them with `Promise.allSettled` through `web-push` (`sendNotification` with `TTL: 3600`, `urgency: 'high'`, `timeout: 10000`). `tag` is the fault type for both kinds, so the "back to normal" notice replaces the "started" one on the phone. 404 or 410 deletes that subscription. Other failures retry once after 5 s, for those subscribers only. Before a "started" retry, the dispatcher reads the fault again and skips it when `cleared_at` is set. The first accepted "started" send runs `UPDATE faults SET push_sent_at = $now WHERE id = $id AND push_sent_at IS NULL`.
- Boot (`index.ts`, once the server is listening): `store.faultsAwaitingPush(now − 5 min)` returns open faults with a null `push_sent_at`, and dispatches a `started` event for each.

### App (`apps/web/src/`)

- `env.ts`: Zod parses `import.meta.env` at boot (`VITE_API_URL` optional, `VITE_VAPID_PUBLIC_KEY` required), so a missing key fails fast. `api.ts` reads from it.
- `main.tsx`: `QueryClientProvider` plus a `BrowserRouter` with routes `/` (the current `App` screen) and `/faults/:id` (`alerts/fault-page.tsx`). The dev only `/ui` showcase stays as it is.
- `alerts/use-alerts.ts`: one hook with the states `unsupported`, `not_installed`, `off`, `on`, `blocked`, `busy`. It is derived from `'PushManager' in window`, `matchMedia('(display-mode: standalone)')` (or `navigator.standalone` on iOS), `Notification.permission` and `registration.pushManager.getSubscription()`. Errors show a `Toast`. A listener on `i18n.on('languageChanged')` posts the subscription again with the new language while the state is `on`.
- `alerts/alerts-control.tsx`: the `Switch` with the `alerts.label` text, or the matching one line hint, placed on the root screen below the header.
- `alerts/fault-page.tsx`: `useQuery(['fault', id])` with a 65 s abort on the first fetch (the server may be asleep), `refetchInterval: (q) => q.state.data?.fault.clearedAt ? false : 5000`, and the large `FaultCard`.
- `sw.ts`: `push` (parse with `PushPayloadSchema` from shared, else the generic English fallback constants; always `event.waitUntil(showNotification(...))`) and `notificationclick` (`clients.matchAll({ type: 'window', includeUncontrolled: true })`, then `focus()` and `postMessage({ type: 'navigate', url })`, else `openWindow(url)`). `main.tsx` listens for that message and calls the router's `navigate`.
- New locale keys, in both `en.json` and `ar.json` (the parity test checks this): `alerts.installHint`, `alerts.blocked`, `alerts.unsupported`, `alerts.failed`, `fault.notFound`, `actions.backToLive`. The service worker reads no locale file.

### Fake board (`apps/server/scripts/fake-board.ts`)

Run with `corepack pnpm fake-board` (a root script running the `@solar/server` script under `tsx`, which loads `apps/server/.env`). It builds `R` lines with `checksum` and turns them into bodies with `parseSerialLine` and `toReadingPost`, so it exercises the same contract as the ESP32. Timeline: normal at 31 °C for 15 s, warming 1 °C per second to 58 °C, the overheat bit from the third second at 50 °C or more, holding 20 s, cooling to 44 °C, cleared, normal. Posts every 5 s, and right away when the mask changes. Each fault age counts in 1 s steps from the first second at or above 50 °C, and `holdMs` is 0. It sends `ot=50.0` limits, a fresh `sessionId` per run, `seq` from 1, and runs the timeline once (`--loop` repeats it).

### Data model sketch

No change. This slice writes `readings`, `faults`, `push_subscriptions` and `board_state` exactly as spec 0002 defines (migration `0000`). No migration.

### API surface

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/readings` | POST | `ReadingPostSchema` body (≤ 8 KB) | `{ ok: true, duplicate: boolean }` | `X-Device-Key` | 401 `unauthorized` · 413 · 422 `invalid_reading` with `issues` |
| `/api/push/subscribe` | POST | `PushSubscribeBody { endpoint, keys: { p256dh, auth }, locale }` | `{ ok: true }` | none | 422 |
| `/api/push/unsubscribe` | POST | `PushUnsubscribeBody { endpoint }` | `{ ok: true }` (also when unknown) | none | 422 |
| `/api/faults/:id` | GET | `id` (positive integer) | `FaultDetail { fault, openReading, clearReading }` | none | 404 `not_found` · 422 |

Push payload (new shared `PushPayloadSchema`): `{ title: string, body: string, tag: FaultType, url: string matching ^/faults/\d+$, lang: 'ar' | 'en', dir: 'rtl' | 'ltr' }`. `PushSubscribeBodySchema` gains the `https` and push host check.

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| Uno reading | overheat bit, its age | `stepFaults` from `tempC`, `LIMITS.overheatC`, the tracker and `millis()` |
| Uno reading | clear threshold | derived: `LIMITS.overheatC − OVERHEAT_CLEAR_GAP_C` |
| Uno `C` line | `ot` | `LIMITS.overheatC` in `limits.h` (50.0) |
| LCD | `OVERHEAT 64.2C` | bit 0 of the mask, and `tempC` |
| POST reading | `received_at`, `opened_at`, `cleared_at`, `last_seen_at` | one `deps.now()` per request (spec 0002 one clock rule) |
| POST reading | `board_state.limits`, `limits_updated_at`, `last_demo` | the body's `limits` replacing the saved map (left unchanged when omitted), the receive time, the body's demo flag |
| Open fault | `limit_value` | `board_state.limits[ot]` after this body's `limits` are saved, else null |
| Open fault | `trigger_value`, `worst_value`, `detected_at`, `demo` | as spec 0002's value sourcing, through `planTransitions` |
| Push started | title, body | `faults.<type>.title` and `.cause`, `.causeNoLimit` or `.causeDemo` in the subscription's `locale`, with `formatValue(triggerValue, metricUnit, locale)` and `formatValue(limitValue, metricUnit, locale)` |
| Push cleared | title, body | `faults.<type>.cleared` and `fault.lasted` with `formatDuration(clearedAt − openedAt, time strings)` |
| Push | `tag`, `url`, `lang`, `dir` | the fault type, `/faults/<id>`, the subscription's `locale`, derived from `locale` |
| Push | `push_sent_at` | `deps.now()` when the first subscriber's send gets a 2xx |
| Subscribe | `last_seen_at` | `deps.now()` (never the column default) |
| Subscribe | `locale` | the app's current i18next language at subscribe time and on every language change |
| Subscribe | `applicationServerKey` | `VITE_VAPID_PUBLIC_KEY` |
| Alert card | everything on the card | `GET /api/faults/:id` (`FaultDto`), text through the existing `useFaultText` |
| Alert card | open or cleared | `fault.clearedAt` (null means open, and polling continues) |
| Alerts switch | which state to show | the browser APIs listed under *App* (no server value) |
| Evaluation | alert time | `push_sent_at − detected_at` from the `faults` row (AC-14) |

### Key invariants

- A push goes out only for a transition, never for a steady reading or a duplicate.
- The push never runs inside the transaction and never delays the ESP32's response.
- `push_sent_at` is written at most once per fault.
- The Uno rule is a pure function: the tracker lives only in `main.cpp`, and `faults.cpp` builds without Arduino headers.
- The overheat clear threshold is always `ot − 4.0`, so it can never be above the open threshold.
- The service worker shows a notification for every push, including one it cannot parse.
- The fault limit lives on the Uno. The server records the limit it is told and never compares temperatures itself.

### Security model

Unchanged from specs 0001 and 0002. Only a request with the right `X-Device-Key` over HTTPS can write readings, checked in constant time before the body is read. The subscribe, unsubscribe and fault detail routes are public, like the rest of the read API. The only personal data is the push endpoint. Subscription endpoints must be `https` on a known push service host, so the server can never be made to call an internal address. The 50 row cap limits abuse of the open subscribe route, and there is still no per IP rate limit (see Consequences). The VAPID private key and the device key live only in env vars.

### Configuration required

- `DEVICE_KEY` (server, at least 32 characters, also in `firmware/esp32/include/secrets.h`): the shared board secret.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (server, `VAPID_SUBJECT` a `mailto:` or `https:` URL): generated once with `npx web-push generate-vapid-keys`, never rotated (spec 0001).
- `VITE_VAPID_PUBLIC_KEY` (app build): the same public key.
- `FAKE_BOARD_URL` (fake board only, default `http://localhost:8787`).
- All are added to the server's `EnvSchema`, the app's new `env.ts`, both `.env.example` files, and `render.yaml` (`sync: false` for the secrets).
- New dependencies: `web-push` (server), `react-router` and `@tanstack/react-query` (app).

### Critical test scenarios

- Happy path, Uno: a sequence of 49.5, 50.0, 50.5, 51.0 °C opens on the 51.0 reading (the third at or above 50) with an age measured from the 50.0 reading. Verifies **AC-1**.
- Hysteresis, Uno: open at 52 °C, then 47 °C for 30 s stays open, then 46.0 °C clears. Cooling to 40 °C 4 s after opening clears only at the 10 s mark. 49.5 °C between two readings at 50 resets the count. A `millis()` wrap in the middle still gives the right age. Verifies **AC-1**, **AC-2**.
- LCD: `formatFaultLine2` at −40.0, 64.2 and 125.0 °C produces lines of at most 15 characters, and returns false with bit 0 clear. Verifies **AC-3**.
- Happy path, server: fake store, a normal reading, then mask 1, then mask 1 hotter, then mask 0. Exactly one fault opens with the right `limit_value` and `detected_at`, `worst_value` rises, it clears, and the recording push sees one `started` and one `cleared`. Verifies **AC-5**, **AC-6**, **AC-7**.
- Failure case: posting the same `(sessionId, seq)` twice gives `duplicate: true` and no second push. A body with mask 1 and two ages gives 422. A push service 410 deletes the subscription, and a 500 is retried once after 5 s (fake timers). Verifies **AC-4**, **AC-5**, **AC-7**.
- Concurrency (Neon dev branch DB test): two concurrent posts that both open overheat end with one open row, because the row lock and the single retry on `23505` hold. Verifies **AC-6**.
- Boot: an open fault from 2 minutes ago with null `push_sent_at` is pushed, and a cleared one is not. Verifies **AC-8**.
- Push text: `pushText` in `en` and `ar`, for a normal cause, a null limit, a demo fault and a clear, has the isolates in place of `<bdi>` and no `<` left, and its "Lasted" duration matches the card's. A "started" retry for a fault cleared in between sends nothing. Verifies **AC-7**.
- Subscriptions: the 51st subscribe drops the oldest, an `http://` or unknown host endpoint gets 422, and unsubscribing an unknown endpoint gives `{ ok: true }`. Verifies **AC-9**.
- Auth/permission: no `X-Device-Key`, or a wrong one, gets 401 even with an invalid body, and nothing is written. Verifies **AC-4**.
- Fault page: an unknown id gives 404, and `abc` gives 422. Verifies **AC-10**.
- Manual (on the deployed URL with both phones): switch on, fake board overheat, push on both, tap opens the card, card turns to Back to normal, switch off, no more pushes. Then the hair dryer on the real board with timing. Verifies **AC-11**, **AC-12**, **AC-13**, **AC-14**, **AC-15**.

## Build plan

Tracer Bullet: first one overheat travels from a fake board through the real server to a real phone notification, then the real Uno rule replaces the fake, then each layer thickens, and last the whole chain is proven on both phones with timing.

1. **Thin thread, server to phone.** Server env (`DEVICE_KEY`, VAPID), the device key check, `POST /api/readings` with the Drizzle `store.ingestReading` and a first `planTransitions` (open and clear), `POST /api/push/subscribe`, a basic `dispatch` with `pushText` in English. App: `env.ts`, the alerts switch's on path, the service worker `push` handler. Fake board script. Check: on the deployed URL, the fake board's overheat shows a notification on one installed phone. Satisfies **AC-15**, and partly **AC-4**, **AC-6**, **AC-7**, **AC-9**, **AC-11**, **AC-12** (completed in steps 3 and 4).
2. **Real board in the thread.** `stepFaults` with its tracker in `main.cpp`, `formatFaultLine2` and `showLcd(values, mask)`, `limits.h` constants and `ot = 50.0`, the LCD fault text, the `native` env with Unity tests, and the CI step (`pio test -e native`, Uno matrix entry only). Check: the hair dryer on the real board brings the push. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-16**.
3. **Thicken the server.** Body limit and 413, the 422 shape, duplicate handling and `board_state` updates, `worst_value`, the `23505` retry, push to every subscriber with `allSettled`, 404 and 410 cleanup, the 5 s retry, `push_sent_at`, Arabic push text with isolates, `interpolate` and `formatDuration` in shared (the card switches to it), send timeouts, the push host check, the boot push, unsubscribe and the 50 cap, `GET /api/faults/:id`. Vitest unit and route suites with the fake store, plus one Neon dev branch DB test. Satisfies **AC-4** to **AC-10**.
4. **Thicken the app.** React Router and TanStack Query in `main.tsx`, the alert card page with polling and its loading, connecting and not found states, `notificationclick`, every alerts switch state (install hint, blocked, unsupported, off with unsubscribe, posting the subscription again on open and on language change), and the new locale keys in both languages. Satisfies **AC-11**, **AC-12**, **AC-13**.
5. **Prove it.** On the deployed URL, install on an iPhone (iOS 16.4 or later) and an Android phone, run the fake board, then the hair dryer on the real board, and read `push_sent_at − detected_at` from the `faults` rows. Satisfies **AC-14**.

## Consequences

**Positive**:
- The walking skeleton exists: every later slice adds a rule or a screen to a thread that already works from the sensor to the phone.
- Feature 9 only adds Uno rules and the offline timer. The route, transitions, push and alert card already handle every board fault.
- The fault rule and the server logic both have automated tests, which gives the testing chapter real evidence from the board and the server.
- The fake board lets you work on the server and app, and rehearse push on your phone, with no hardware on the desk.

**Negative / tradeoffs**:
- The 3 reading confirm adds about 2 s to every overheat alert. The timing table shows it, because detection counts from the first second over the limit.
- The alert card polls every 5 s while a fault is open: a little extra traffic and Neon wakeups until feature 7's stream replaces it.
- The install guidance is one line. A committee member opening the link in iPhone Safari still has to know how to add it to the Home Screen.
- Push runs in the background after the response, so a crash or a Render deploy in that gap loses it, along with any pending 5 s retry. The boot push covers only "started" pushes, only for 5 minutes and only while the fault is still open. A lost "back to normal" push is never sent again.
- An Uno reboot while hot clears and reopens the fault, sending a second pair of pushes.
- The subscribe route has no per IP rate limit. The 50 row cap bounds the damage, but someone with the link can push real phones out of the list.
- `faultMask()` changes signature, so `main.cpp` and the spec 0003 references to it need updating.

**Neutral**:
- No migration. The tables from spec 0002 are used as they are.
- The overheat limit changes from the 60.0 placeholder to 50.0 on the real `C` line. The golden fixtures and `uno_selftest` keep 60.0, because they test the format, not the limit.
- Three new dependencies: `web-push`, `react-router`, `@tanstack/react-query`, all already chosen in spec 0001.

## Follow-up

- [ ] Prerequisite: feature 5 (Uno to ESP32 link) is built and posting. Step 2 needs the real board, but step 1 runs on the fake board alone.
- [ ] Generate the VAPID keys and a 32+ character `DEVICE_KEY` before step 1. Set them on Render and in `firmware/esp32/include/secrets.h`.
- [ ] `/sync` after the build: add `web-push`, React Router, TanStack Query, the fake board command and the Uno `native` test env to the root, server, web and firmware `AGENTS.md` files. Spec 0003, `firmware/AGENTS.md` and the comments in `faults.h` and `faults.cpp` say `faultMask()`, and it is now `stepFaults()`.
- [ ] Spec 0002 says the boot push covers "any fault opened in the last 5 minutes with a null `push_sent_at`". This spec narrows it to faults still open, so a stale "started" notice never arrives after the fault has cleared.
- [ ] Feature 9 adds its rules to `FaultTracker` and `stepFaults`, and decides LCD line 2 when several faults are open at once.
- [ ] Feature 15 uses `push_sent_at − detected_at` from this slice and adds the phone receipt time.
- [ ] Consider a simple per IP limit on `/api/push/subscribe` before the app link is shared widely (open since spec 0002).
- [ ] The full guided install screen (iPhone Share steps, Android native prompt) still has no scope row. Add one with `/scope` if you want it before the defense.
