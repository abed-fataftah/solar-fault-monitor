# 0006 · Live readings on the phone

**Status**: In Progress
**Date**: 2026-12-03 (assumed by /develop) · ratified 2026-12-04
**Authorized by**: Abed Fataftah

## Summary

The Live screen shows the board's five numbers updating every few seconds, plus a badge that says whether the board is online. This spec ratifies the rules /develop assumed while building it: the server's offline timer lives in this feature (30 s of silence turns the board Offline), tiles go grey only while the board is Offline, one status line follows a fixed priority, and Demo beats Night for the one extra badge. Ratifying added one thing the build missed: when **your phone's own** stream drops, the badge says "Reconnecting…" and the tiles go grey, so old numbers never look live. That needs a small server change (a named `ping` event replaces the invisible heartbeat comment) and a watchdog in the app.

## Requirements

**User stories**:
- As the panel owner, I want to see the live numbers on my phone so that I know the panel is working without walking to the board.
- As the panel owner, I want a clear badge when the board or my own connection stops, so that I never trust old numbers.
- As the presenter at the defense, I want unplugging the board to visibly turn it Offline within about half a minute, so that the committee sees the chain work.

**Acceptance criteria**:
- **AC-1**: Turning a knob or covering the light sensor changes the matching number on the phone within a few seconds, with no page reload.
- **AC-2**: The Live screen shows voltage, current, power (V × A, the hero tile), temperature and light from the latest reading.
- **AC-3**: When the board stops reporting, the badge turns Offline with a rising seconds count within about `offline_after_s` + 5 s (35 s at the default 30 s), the tiles go stale with the last reading's time, and an offline push is sent. The next reading brings Online back and clears the fault.
- **AC-4**: Opening the app, or bringing it back to the front, shows the latest snapshot right away (from `/api/readings/latest`), then keeps updating over the stream.
- **AC-5**: A server restart never declares the board offline during its first `offline_after_s` window.
- **AC-6**: When the phone's stream drops (an error, or no event of any kind for 45 s) while the board may still be reporting, the main badge shows "Reconnecting…", the extra badge hides, and the tiles go stale with the last reading's time. When the stream opens again, the snapshot is refetched and the badge follows the board again.
- **AC-7**: The status line and badges follow the priority rules in *Feature design* (Offline first in the status line, Reconnecting over Offline in the badge, Demo over Night, stale over fault glow), in English and Arabic.

## Decision

**Chosen**: keep the built design as the decision (fix in place), and add a link state for the phone's own stream, detected by the EventSource error plus a 45 s watchdog fed by a named `ping` event.

1. **Offline timer is owned by feature 7**, as built. Feature 9 adds only low output, panel cut and shading.
2. **`offline_after_s` stays 30 s** (settings row default, allowed 10 to 600), ticked every 5 s.
3. **Tiles go stale only while the board is Offline, or while the phone is Reconnecting.** No age based staleness on the phone.
4. **Stale wins over the fault glow.** Fault cards still show above the tiles.
5. **Status line**: Offline first, then one fault's title, then "N problems", using the label form `live.faults` with `{{number}}` (no plural forms).
6. **Badges**: one main badge plus at most one extra; Demo wins over Night; the extra shows only while Online and the link is open.
7. **Reconnecting** is a new main badge (`badge.reconnecting`), and it wins over Offline, because while the link is down the phone cannot know the board's state.
8. **"Show on 3D panel"** stays hidden until feature 8.
9. **Offline seconds** use the phone clock minus `lastSeenAt`. A wrong phone clock skews the count (a known limit).

**Implementation skills**: `hono` (`honojs/skills`, `.claude/skills/hono/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-query/`) · `i18next-localization` (`i18next/i18next-cli`, `.claude/skills/i18next-localization/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model**: no change. Uses spec 0002's `readings`, `faults`, `board_state` and `settings.offline_after_s`. `BoardStatus.dark` comes from the last stored reading's `dark` flag (`board_state` has no dark column).

**Offline timer** (server, `apps/server/src/offline/`, built):
- Ticks every 5 s (`OFFLINE_TICK_MS`). `offline_after_s` is read from the `settings` row once at boot.
- Never declares offline before the process has been up for one full `offline_after_s` window (AC-5).
- Keeps `lastSeenAt` and "offline open" in memory (read at boot, moved by every board event, duplicates included). It calls the database only when memory says the board has gone silent, so Neon can suspend while the board is off.
- Then `tickOffline` locks `board_state` (`FOR UPDATE`, the same lock as a POST), checks again with `planOffline`, and inserts the `offline` row with spec 0002's values (`trigger_value` = silent seconds, `limit_value` = `offline_after_s`, `detected_at` = `last_seen_at + offline_after_s`, `opened_at` = now, `demo` = last reading's demo flag, `open_reading_id` null).
- The next stored reading (not a duplicate) clears it (`cleared_at`, `clear_reading_id`) in the POST's transaction.
- Open and clear each emit a `fault` and a `board` SSE event and go through the existing push dispatcher.

**Stream** (`GET /api/stream`): events `reading`, `fault`, `board`, and **`ping`** (new), from the in memory client set, no replay.
- `ping` replaces the `: heartbeat` comment: `event: ping` with `data: {}` whenever the stream has sent nothing for 20 s (`PING_MS`). The 20 s wait starts over after every event, so while the board posts every few seconds no ping goes out at all; pings show up only when the stream is otherwise quiet. Either way the stream is never silent for more than 20 s while the link is up, which is what the 45 s watchdog relies on. It is a member of `SseEventSchema` in `packages/shared` (`{ event: 'ping', data: z.object({}).strict() }`) so the shared union stays the single source; `applyLiveEvent` returns the snapshot unchanged for it.

**Link state** (app, `use-live.ts`): `link: 'connecting' | 'open' | 'reconnecting'`, exposed by `useLive` beside the query.
| From | Trigger | To |
|---|---|---|
| `connecting` | EventSource `open` | `open` |
| `open` | EventSource `error` | `reconnecting` |
| `open` | no event of any kind (including `ping`) for 45 s (`STREAM_SILENT_MS`) | `reconnecting`, and the hook closes and reopens the EventSource |
| `reconnecting` | EventSource `open` | `open`, and the snapshot is refetched |
| `connecting` | EventSource `error` | stays `connecting` (first connect, retry as today) |

The watchdog restarts on every received event. A hidden page may throttle timers; on `visibilitychange` to visible the hook refetches (as today) and the watchdog check runs at once.

**Main badge** (first match wins):
1. no snapshot yet, or link `connecting` → `connecting` ("Connecting…")
2. link `reconnecting` → `reconnecting` ("Reconnecting…")
3. board `online` → `online`
4. `lastSeenAt` is null → `connecting` (no reading ever)
5. else → `offline`, "Offline · N s", N = phone now − `lastSeenAt`, ticking each second, never negative

**Extra badge**: only when the main badge is `online`: `demo` if `board.demo`, else `night` if `board.dark`, else none.

**Status line** (title role, first match wins):
1. no snapshot → `common.loading` ("Connecting…")
2. no reading → `live.waiting`
3. an open `offline` fault → `faults.offline.title`
4. exactly one open fault → that fault's title
5. two or more → `live.faults` ("{{number}} problems" / "عدد المشاكل: {{number}}")
6. else → `live.allNormal`

While Reconnecting the status line keeps the last known snapshot's line; the badge carries the link problem.

**Tiles**: Power (hero), Voltage, Current, Temperature, Light.
1. no reading → `loading`
2. link `reconnecting`, or board not online → `stale`, `staleAt` = the reading's `receivedAt`, no glow
3. a fault whose metric maps to this tile (`tileForMetric`) → `fault` with its severity
4. else → `normal`

**Fault cards**: open faults, critical first then newest. No "Show on 3D panel" button until feature 8. A fault leaves when its `fault` event arrives with `clearedAt` set; a newly opened fault is announced in the live region.

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/readings/latest` | GET | none | `LiveSnapshot` (`reading` or null, `openFaults`, `board`), `Cache-Control: no-store` | none (spec 0001) | 500 via central `onError` |
| `/api/stream` | GET | none | SSE: `reading`, `fault`, `board`, `ping` | none (spec 0001) | 503 at the client cap |

**Value sourcing**:
| Action | Value | Source |
|---|---|---|
| Tiles | voltage, current, temperature, light | latest `readings` row (snapshot, then `reading` events) |
| Tiles | power | `wattageW`, computed V × A on the server (spec 0002) |
| Tiles | `staleAt` | the shown reading's `receivedAt` |
| Main badge | online | `BoardStatus.online` (spec 0002 rule: a reading seen and no open `offline` fault) |
| Main badge | offline seconds | phone `Date.now()` − `BoardStatus.lastSeenAt` |
| Main badge | reconnecting | `link` from `useLive` (EventSource events + 45 s watchdog) |
| Extra badge | demo, night | `BoardStatus.demo`, `BoardStatus.dark` (last stored reading's flags) |
| Status line | fault title, count | `openFaults` in the snapshot; titles from `faults.<type>.title` |
| Offline timer | `offline_after_s` | `settings` row, read at boot |
| Offline timer | boot time | process start (`bootAt` in `index.ts`) |
| Offline fault row | all columns | spec 0002 Value sourcing table, via `planOffline` |

**Key invariants**:
- At most one open `offline` fault; opening and clearing happen under the `board_state` lock.
- No offline fault inside the first `offline_after_s` after boot.
- A tile never shows a fault glow and stale at once.
- The screen never shows Online while the link is `reconnecting`.
- `applyLiveEvent` never mutates and ignores a `reading` older than the one shown.

**Security model**: no change. Public read of the snapshot and stream, single board, no personal data (spec 0001).

**Configuration required**: none new. `offline_after_s` stays a settings column (spec 0002).

**Critical test scenarios**:
- `planOffline`: silent past the limit opens with the right values; inside the boot window never opens; already open never opens again. Verifies **AC-3**, **AC-5**
- Server stream: a `ping` event after 20 s with no other event (none before), `fault` and `board` events on open and clear. Verifies **AC-1**, **AC-6**
- Live model: board offline → every tile stale, badge `offline`, status line the offline title even with another fault open. Verifies **AC-3**, **AC-7**
- Live model: link `reconnecting` with the board online → badge `reconnecting`, no extra badge, tiles stale. Verifies **AC-6**
- Live model: Demo and Night both set → only `demo`. Two faults → `faults` with the count. Verifies **AC-7**
- Hook: no event for 45 s (fake timers) → link `reconnecting` and the EventSource is reopened; `open` → link `open` and one refetch. Verifies **AC-6**, **AC-4**

## Build plan

Tracer Bullet: the thread already runs end to end. The remaining work adds the link state as one thin thread, server first, then the app.

1. ~~Server: snapshot route, SSE stream, reading and fault fan out~~ (built), satisfies **AC-1**, **AC-2**, **AC-4**
2. ~~Offline timer: boot grace window, open on silence, clear on next reading, push and events~~ (built), satisfies **AC-3**, **AC-5**
3. ~~App: Live screen on the snapshot, stream into the query cache, Offline badge, stale tiles, status line, Demo over Night~~ (built), satisfies **AC-1** to **AC-4**, **AC-7**
4. ~~Shared: add `ping` to `SseEventSchema` and its test; add `badge.reconnecting` to `en.json` ("Reconnecting…") and `ar.json` ("جارٍ إعادة الاتصال…")~~ (built), satisfies **AC-6**
5. ~~Server: send `event: ping` / `data: {}` after 20 s with no other event instead of the `: heartbeat` comment; update `apps/server/src/live/live.test.ts`~~ (built), satisfies **AC-6**
6. ~~App model: `applyLiveEvent` handles `ping` (no change); `liveView` takes `link` and applies the badge and tile rules above, with tests in `apps/web/src/live/live.test.ts`~~ (built), satisfies **AC-6**, **AC-7**
7. ~~App hook and page: `useLive` tracks `link` with the 45 s watchdog (closes and reopens on silence) and returns it; the page renders the `reconnecting` badge~~ (built), satisfies **AC-6**, **AC-4**
8. ~~Verify: add the Reconnecting steps to `verify.md` (airplane mode with the board on; kill the server)~~ (built), satisfies **AC-6**

## Consequences

**Positive**:
- The phone never shows frozen numbers as live, whether the board or the phone's link is the one that broke.
- Neon still suspends while the board is off, because the timer works from memory until the board goes silent.
- One rule per state keeps the badge, tiles and status line in agreement.

**Negative / tradeoffs**:
- The heartbeat moves from a comment to a named event, a small change to spec 0001's stream contract and one more event the app parses every 20 s.
- Tiles can show numbers up to 35 s old as normal while the server waits to declare Offline.
- The offline seconds count is off by however wrong the phone clock is.
- While Reconnecting, the status line can still say "All normal" from the last snapshot; the badge is what warns you.

**Neutral**:
- Feature 9's scope no longer includes board offline.
- No migration: an older cached app never registers a `ping` listener, so EventSource drops the event, and the server and app can deploy in any order.
- `live.faults` uses a label form rather than i18next plurals; adding plural keys later is a strings only change.

## Follow-up

- [ ] Scope: feature 9's description and Done when still list "board offline", now owned by feature 7. Run `/scope` to reword it.
- [x] Spec 0001's SSE line now says a named `ping` event every 20 s (updated by this ratify).
- [ ] `apps/web/AGENTS.md` gotcha on SSE reconnect should mention the 45 s watchdog after it is built (/sync).
