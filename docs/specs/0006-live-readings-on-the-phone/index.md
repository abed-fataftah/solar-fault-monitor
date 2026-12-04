# 0006 · Live readings on the phone

**Status**: Assumed
**Date**: 2026-12-03
**Authorized by**: Abed Fataftah, during /develop

## Owed decision

Specs 0001, 0002 and 0004 already fix the snapshot and stream payloads, the `online` rule, the badge kinds, which tile glows, and the Live screen layout. Five points had no source:

1. Who builds the server's offline timer. It is the only thing that can make `online` false (spec 0002), and the scope lists "board offline" under feature 9, which still needs its own decision.
2. When a value tile shows as stale.
3. The text of the status line above the tiles (no locale key exists).
4. How the Online or Offline badge combines with Night and Demo.
5. What "Show on 3D panel" does before feature 8 exists.

## Assumption built on

1. **Offline timer is built now, in feature 7**, exactly as spec 0002 describes it, so feature 9 only adds low output, panel cut and shading:
   - Ticks every 5 s. `offline_after_s` is read from the `settings` row at boot.
   - It may declare offline only after the server has been up for one full `offline_after_s` window (spec 0001).
   - Each tick locks `board_state` (`FOR UPDATE`). It opens an `offline` fault when `last_seen_at` is not null, no `offline` fault is open, and `now − last_seen_at > offline_after_s`. Row values come from spec 0002's Value sourcing table (`trigger_value`, `limit_value`, `detected_at`, `opened_at`, `demo`, `open_reading_id` null).
   - The next stored reading (not a duplicate) clears it (`cleared_at`, `clear_reading_id`), in the same transaction as the POST.
   - Opening or clearing emits a `fault` and a `board` SSE event and sends the push through the existing dispatcher, like any other transition.
   - The timer keeps `last_seen_at` and "offline open" in memory (read from the database at boot, moved by every POST, duplicates included) and calls the database only when that memory says the board has gone silent. So Neon can still suspend while the board is off, instead of being woken every 5 s.
2. **Stale tiles**: while a reading exists and the board is not online, every tile is `stale` with `staleAt` = that reading's `receivedAt`. Stale wins over the fault glow, since the numbers are old.
3. **Status line** (title role), from new locale keys under `live.*`:
   - before the first snapshot: `common.loading` ("Connecting…")
   - no reading yet: `live.waiting` ("Waiting for the first reading")
   - board offline: the `offline` fault's title (`faults.offline.title`)
   - one open fault: that fault's title
   - two or more open faults: `live.faults` ("{{count}} problems", plural)
   - otherwise: `live.allNormal` ("All normal")
4. **Badges** in the header: one main badge, `connecting` before the first snapshot, else `online` or `offline` (seconds = now − `lastSeenAt`, ticking each second). While online, a `night` badge is added when `board.dark`, and a `demo` badge when `board.demo`. On a phone the main badge and at most one extra badge fit; demo wins over night.
5. **"Show on 3D panel"** is hidden until feature 8 builds the 3D screen. Fault cards on the Live screen show the open faults (critical first, then newest), without that button.
6. **Cleared faults** leave the Live screen when their `fault` event arrives with `clearedAt` set (the push carries the "back to normal" notice). A newly opened fault is announced through the live region.
7. **Stream mechanics** (from spec 0001, restated): `GET /api/stream` sends `reading`, `fault` and `board` events from an in memory client set, plus a heartbeat comment every 20 s, with no replay. The app keeps the snapshot in TanStack Query under one key, writes each event into it, and refetches `/api/readings/latest` when the stream reconnects and when the page becomes visible again.
8. **`BoardStatus.dark`** comes from the last stored reading's `dark` flag (`board_state` has no dark column).

## Code area

- `packages/shared/locales/{en,ar}.json` (`live.*` keys)
- `apps/server/src/live/` (SSE hub, stream and snapshot routes), `apps/server/src/offline/` (timer and its pure decision), `apps/server/src/readings/` (store returns the stored reading and clears `offline`), `apps/server/src/index.ts`, `apps/server/src/app.ts`, `apps/server/src/db/client.ts` (error handler on checked out clients)
- `apps/web/src/live/` (Live screen, pure model, stream hook), `apps/web/src/main.tsx` (the old placeholder `App.tsx` is removed)

## Requirements

Seeds from the scope's Done when:

- **AC-1**: Turning a knob or covering the light sensor changes the matching number on the phone within a few seconds, with no page reload.
- **AC-2**: The Live screen shows voltage, current, power (V × A, the hero tile), temperature and light from the latest reading.
- **AC-3**: When the board stops reporting, the badge turns Offline with a rising seconds count within about `offline_after_s` + 5 s, the tiles go stale with the last reading's time, and an offline push is sent. The next reading brings Online back and clears the fault.
- **AC-4**: Opening the app, or bringing it back to the front, shows the latest snapshot right away (from `/api/readings/latest`), then keeps updating over the stream.
- **AC-5**: A server restart never declares the board offline during its first `offline_after_s` window.

## Ratify

This decision was recorded by /develop, not deliberated. Run `/architect live readings on the phone`
to deliberate and ratify it. Until then it stays flagged as an owed decision; it does not block marking the feature `done`.
