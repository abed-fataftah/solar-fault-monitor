# Verify: Live readings on the phone · spec 0006 · updated 2026-12-04

_Steps derived from spec 0006 acceptance criteria and its assumptions. `/check verify` runs these; `/test` locks the durable ones. Spec 0006 is Assumed: these check the assumption as built._

## UI / manual (real board, phone on the deployed URL)

- [ ] Open the app with the board running → the screen shows the five tiles (Power as the wide hero, then Voltage, Current, Temperature, Light), the status line "All normal", and the Online badge → AC-2
- [ ] Turn the voltage knob → the Voltage and Power tiles change within about 5 s, with no reload → AC-1
- [ ] Cover the light sensor → the Light tile drops within about 5 s → AC-1
- [ ] Power equals Voltage × Current to 2 decimals (for example 12.41 V × 0.832 A = 10.33 W) → AC-2
- [ ] Unplug the ESP32 → within about 35 s the badge turns "Offline · N s" and the seconds count up each second, the status line reads "Board is offline", every tile turns grey with "at HH:MM:SS" (the last reading's time), and the phone gets an offline push → AC-3, assumptions 2, 3
- [ ] Plug the ESP32 back in → on the first reading the badge returns to Online, the tiles turn normal, and a "Board is back online" push arrives → AC-3
- [ ] Heat the TMP36 past 50 °C → the Temperature tile glows critical, an overheat card appears above the tiles, the status line shows the fault title; cooling clears the card → assumptions 5, 6
- [ ] Two faults open at once (for example overheat plus shading) → the status line reads "2 problems", both cards show, critical first → assumption 3
- [ ] At night (board `dark` flag) the header shows a Night badge beside Online; with the demo flag a Demo badge shows instead → assumption 4
- [ ] Lock the phone for a minute, change a knob, unlock → the screen shows the current value right away (snapshot refetch on return) → AC-4
- [ ] Switch to Arabic → the status line and badges are Arabic, the layout mirrors, numbers stay `12.38 V` left to right → spec 0004 AC-6
- [ ] No "Show on 3D panel" button appears on the Live screen until feature 8 → assumption 5

## Commands

- [ ] `corepack pnpm test` → all suites pass, including `apps/server/src/live/live.test.ts`, `apps/server/src/offline/offline.test.ts`, `apps/web/src/live/live.test.ts` → AC-1 to AC-5
- [ ] With `DATABASE_URL_DIRECT` in `apps/server/.env`: `corepack pnpm --filter @solar/server test` runs the Neon suite, whose spec 0006 case opens offline once, sees it in the snapshot, and clears it on the next reading → AC-3
- [ ] `curl -N <server>/api/stream` while `corepack pnpm fake-board` runs → `event: reading` about every 5 s, `event: fault` on open and clear, `event: board` only on a change, and `: heartbeat` every 20 s → AC-1
- [ ] Restart the server while the board is off → no offline fault and no push in the first 30 s; after that, one offline fault → AC-5
- [ ] Leave the board off for 10 minutes with the server up → the server log shows no database activity after the offline fault (Neon may suspend) → assumption 1
- [ ] `curl <server>/api/readings/latest` → a `LiveSnapshot` with `Cache-Control: no-store`; with an empty database, `reading: null` → AC-4

## Value sourcing

- [ ] `wattageW` comes from V × A on the server, not from the board → vary the knob and check Power = V × A
- [ ] `online` follows the one rule (a reading seen and no open `offline` fault): with the board off and offline open, `/api/readings/latest` says `online: false` even right after a duplicate post → assumption 1
- [ ] `BoardStatus.dark` comes from the last stored reading's flag → cover the light sensor past the dark limit and check the Night badge
- [ ] Offline seconds come from the phone's clock minus `lastSeenAt` → set the phone clock a minute off and see the count jump by that much (expected, a known limit)

## Acceptance criteria coverage

- AC-1 · knob and light sensor steps, stream curl step, tests
- AC-2 · five tiles step, power step
- AC-3 · unplug and plug back steps, Neon suite step
- AC-4 · lock and unlock step, snapshot curl step
- AC-5 · restart step, `planOffline` tests
