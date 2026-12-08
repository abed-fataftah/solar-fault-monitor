# Verify: Overheat alert, end to end · spec 0005 · updated 2026-12-03
_Steps derived from spec 0005 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Before you start: `apps/server/.env` has `DEVICE_KEY` (32+ characters) and the VAPID keys, `apps/web/.env.local` has `VITE_VAPID_PUBLIC_KEY` (the same public key), and the same values are set on Render. The ESP32 `secrets.h` has the same `DEVICE_KEY`.

## Commands
- [x] `cd firmware/uno && pio test -e native` (needs gcc, or let CI run it) → 9 tests pass: open on the 3rd reading with the age from the 1st, reset below 50, millis wrap, stays open 46 to 50, clears at 46 only after 10 s, LCD text at −40.0, 64.2, 125.0 → AC-1, AC-2, AC-3
- [ ] `cd firmware/uno && pio run && pio run -e uno_selftest` → both build → AC-3
- [x] Push a branch → the CI firmware job for `uno` runs `pio test -e native` and fails if a test fails → AC-16
- [x] `corepack pnpm test` → server, shared and web suites pass, including `store.db.test.ts` on the Neon dev branch (two concurrent posts leave one open overheat) → AC-4 to AC-10
- [x] Start the server, then `corepack pnpm fake-board` → posts every 5 s and right away on change; one overheat opens (age 2000 ms on the first hot post) and clears at 46.0 °C; server log shows one `push sent` started and one cleared → AC-15
- [x] `curl -X POST localhost:8787/api/readings -d '{}'` with no `X-Device-Key` → 401 `{"ok":false,"error":"unauthorized"}`; with the key and `{}` → 422 `invalid_reading` with `issues`; a 9 KB body → 413 → AC-4
- [x] Post the same `(sessionId, seq)` twice with the key → second answer `{"ok":true,"duplicate":true}`, no second push in the log → AC-5
- [x] `GET /api/faults/<id of the fake board fault>` → fault with `openReading` and `clearReading`; `/api/faults/999999` → 404 `not_found`; `/api/faults/abc` → 422 → AC-10
- [x] Subscribe with an `http://` endpoint or a non push host → 422; unsubscribe an unknown endpoint → `{"ok":true}` → AC-9

## Real board
- [ ] Flash the Uno (`pio run -t upload`) and watch `pio device monitor`: the `C` line reads `ot=50.0` → AC-3
- [ ] Heat the LM35 with a hair dryer: LED on and 3 beeps on the 3rd second at 50 °C or more, LCD line 2 reads `OVERHEAT 5x.xC` → AC-1, AC-3
- [ ] Let it cool: it stays open between 46 and 50 °C and clears at 46.0 °C or less once open 10 s; LCD back to the normal line → AC-2, AC-3

## UI / manual (deployed HTTPS URL, both phones)
- [ ] Open the app in a phone browser tab → one line "Add Solar to your Home Screen to get alerts", no switch (same on Android on purpose) → AC-11
- [ ] Install to the Home Screen (iPhone iOS 16.4+ and Android), open it → the Alerts switch shows off → AC-11
- [ ] Tap the switch → permission prompt inside the tap; allow → switch on; a `push_subscriptions` row appears with the app language → AC-9, AC-11
- [ ] Deny permission instead (or turn it off in settings) → "Alerts are blocked in your phone settings" → AC-11
- [ ] Switch the language to Arabic while on → the row's `locale` becomes `ar`; the next push arrives in Arabic, right to left, with the numbers readable → AC-7, AC-11
- [ ] Run the fake board against the deployed server → a "Junction box is overheating" push with `<trigger>, limit 50.0 °C` arrives; later "Overheating cleared, Lasted …" replaces it (same tag) → AC-7, AC-12
- [ ] Tap the push with the app closed → it opens at `/faults/<id>`; tap with the app open → the open app moves to that card → AC-12
- [ ] On the card while the fault is open → it refetches every 5 s and turns to "Back to normal" once cleared, then stops polling → AC-13
- [ ] Open `/faults/abc` and `/faults/999999` → "This alert was not found" and a Back to live link → AC-13
- [ ] Let the server sleep (15 min), then tap a push → the card shows Connecting… and loads once the server wakes (under 65 s) → AC-13
- [ ] Turn the switch off → `/api/push/unsubscribe` is called and no more pushes arrive → AC-11
- [ ] Send a push the worker cannot parse (for example `npx web-push send-notification` with a plain text payload) → the generic English "Solar" notification still shows and opens `/` → AC-12

## End to end timing
- [ ] Server awake, hair dryer on the real board → "started" push on both installed phones; `select push_sent_at - detected_at from faults order by id desc limit 1` is under 10 s → AC-14
- [ ] Cool to 46 °C or less → "back to normal" push on both phones → AC-14

## Value sourcing checks
- [ ] Overheat bit and age: feed 49.5, 50.0, 50.5, 51.0 (native test or fake board) → opens on 51.0, age counts from the 50.0 reading
- [ ] Clear threshold: change `LIMITS.overheatC` to 45 in a scratch build → clears at 41.0, not 46 (derived from `ot − 4`)
- [ ] `C` line `ot`: monitor shows `ot=50.0`, matching `limits.h`
- [ ] LCD text: at 64.2 °C line 2 reads `OVERHEAT 64.2C`, from bit 0 and `tempC`
- [x] One clock per request: on a fault row, `opened_at` equals the opening reading's `received_at`, and `cleared_at` equals the clearing reading's `received_at`
- [ ] Limits: post once with `limits`, once without → `board_state.limits` keeps the first map; `limits_updated_at` only moves on the first; `last_demo` follows each body's demo flag
- [ ] `limit_value`: post an overheat body with no limits saved ever (fresh DB) → `limit_value` null and the push uses `causeNoLimit`; with `ot=50.0` saved → 50
- [ ] `trigger_value`, `worst_value`, `detected_at`, `demo`: hotter readings raise `worst_value` only upward; `detected_at` = `received_at − age`; a demo flagged body opens a fault with `demo = true` and the push says "Started from the demo button"
- [ ] Push started text: in `en` and `ar` the body shows the trigger and the limit with the unit, from the subscription's locale
- [x] Push cleared text: "Lasted" equals `cleared_at − opened_at`, and matches the "Lasted" line on the card
- [ ] Push `tag`, `url`, `lang`, `dir`: `overheat`, `/faults/<id>`, the subscription locale, `rtl` for `ar`
- [x] `push_sent_at`: set once, at the first accepted send; a later accepted retry does not move it
- [ ] Subscribe `last_seen_at`: set from the server clock on every subscribe (compare with the server log time, not the column default)
- [ ] Subscribe `locale`: equals the app language at subscribe time and after each switch
- [ ] `applicationServerKey`: a build with a different `VITE_VAPID_PUBLIC_KEY` than the server's gets 403 from the push service (log shows `push send failed`)
- [ ] Alert card: everything on it comes from `GET /api/faults/:id`; open vs cleared follows `fault.clearedAt`
- [ ] Alerts switch state: comes only from the browser APIs (tab vs installed, permission, subscription), never from the server
- [ ] Evaluation: `push_sent_at − detected_at` read from the `faults` row is the number in the timing table

## Acceptance-criteria coverage
- AC-1 … native tests, real board heat, value check "overheat bit and age"
- AC-2 … native tests, real board cool, value check "clear threshold"
- AC-3 … native tests, `pio run`, monitor `C` line, LCD
- AC-4 … `app.test.ts` (401, 413, 422), curl steps
- AC-5 … `app.test.ts` duplicate and limits cases, duplicate curl step
- AC-6 … `transitions.test.ts`, `store.db.test.ts` concurrency
- AC-7 … `dispatch.test.ts`, `text.test.ts`, phone push steps
- AC-8 … `store.db.test.ts` boot query, boot push in `index.ts`
- AC-9 … `app.test.ts` subscription cases, `api.test.ts` host check, subscribe steps
- AC-10 … `app.test.ts` fault detail cases, curl step
- AC-11 … `alerts.test.ts` state rules, phone switch steps
- AC-12 … `alerts.test.ts` message guard, notification tap and fallback steps
- AC-13 … `alerts.test.ts` polling, card steps
- AC-14 … end to end timing on both phones
- AC-15 … fake board command step
- AC-16 … CI step
