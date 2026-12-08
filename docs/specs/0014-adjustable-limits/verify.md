# Verify: Adjustable limits · spec 0014 · updated 2026-12-05
_Steps derived from spec 0014 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

You need: the server on the Neon dev branch (`corepack pnpm dev`), `ADMIN_KEY` in `apps/server/.env`, and for the board steps both boards flashed with this branch and ESP32 `G17` wired to Uno pin 9. Replace `$KEY` with your admin key. Steps that save change the dev database; finish with "Use board defaults" so it ends where it started.

## Commands
- [x] `corepack pnpm typecheck && corepack pnpm lint && corepack pnpm test` → all green except the Arabic review list in `locales.test.ts` until the new `limits.*` strings are reviewed → AC-2, AC-15
- [x] `pio test -e native` in `firmware/uno` and in `firmware/esp32` (CI, or a PC with gcc) → the `L` line parser, EEPROM record and line builder tests pass against `GOLDEN_LIMITS_LINE` → AC-6, AC-7, AC-8
- [x] On the Neon dev branch: `select overheat_c, low_output_w, shading_pct, updated_at from settings` → four columns exist, all null before the first save; inserting only `overheat_c` fails `settings_board_limits_together` → AC-1
- [x] `curl localhost:8787/api/limits` → `{"set":null,"offlineAfterS":30,"updatedAt":null}` with no key → AC-3
- [x] `curl -X PUT localhost:8787/api/limits -H 'Content-Type: application/json' -d '{"ot":35,"lo":2.5,"sh":30,"offlineAfterS":30}'` (no key) → 401 `unauthorized`, `GET` unchanged → AC-4
- [x] Same with `-H "X-Admin-Key: $KEY"` and `"lo":2.53` → 422 `invalid_body`, issue path `lo`; with `"offlineAfterS":5` → issue path `offlineAfterS` → AC-4
- [x] Same with the key and valid values → 200 `LimitsView` with `updatedAt` set; one `limits` log line with the four values and no key → AC-4
- [x] Save `lo` 2.55, then `GET` → `set.lo` is `2.55`, not `2.5499999` → AC-3
- [x] With the fake board posting `ot=50.0` on its `C` line → the post answer carries `limits: {ot:35, lo:2.5, sh:30}`; after it posts `ot=35.0` → no `limits` field → AC-5
- [x] Boot the server without `ADMIN_KEY`, then with a 10 character one → it stops at once with a clear message both times → AC-14

## UI / manual
- [x] Live → the gear (named "Fault limits") opens `/limits`; there's no tab bar; Back returns to Live → AC-10
- [x] Fields read overheat, low output, shading, offline time, with "30 to 80 °C", "0.5 to 20 W", "15 to 54 %", "10 to 600 s" and the clear points ("Clears below 46.0 °C" for 50) → AC-10
- [x] Press + on overheat at 80 and − on shading at 15 → both buttons are disabled at their ends; + on low output from 2.50 reads 2.55 → AC-10
- [x] Type `2.53` in low output → "Use steps of 0.05" under the field and Save stays disabled → AC-10
- [x] With nothing set → note "Using the board's own limits" and every badge reads Applied → AC-11
- [x] With no key stored, change a value and Save → key field appears; a wrong key → "Wrong admin key", the field again, your edit kept → AC-12
- [ ] The right key → toast "Limits saved"; reload → no key asked; "Forget key" → asked again next save → AC-12, AC-13
- [x] Stop the API server and Save → "Couldn't save. Try again.", edits kept → AC-13
- [x] Two browsers on `/limits`: save in one → the other updates when it has no edits, and keeps yours when it has → AC-13
- [ ] Block site storage in the browser, then save with the key → the save works; reload asks for the key again → AC-12
- [x] Switch to Arabic → the layout mirrors, − stays on the start side and still lowers, each number reads with its unit left to right → AC-15
- [x] `/ui` in `pnpm dev` (and `?lng=ar`) → the limits section shows applied, waiting, offline, not taken yet, invalid and the server field → AC-15

## On the real board
- [ ] Save overheat 35 with the board online → the ESP32 log prints `L sent L,1,ot=35.0,lo=2.50,sh=30*..`, the Uno's next `C` line says `ot=35.0`, and the badge reads Applied within 15 s → AC-6, AC-7, AC-11, AC-16
- [ ] Unplug the pin 9 wire and save 36 → Waiting for the board, then after 2 min Not taken yet with the pin 9 hint; plug it back → Applied → AC-11
- [ ] Unplug the ESP32 → the badge reads Will apply when the board reconnects → AC-11
- [ ] Warm the sensor past 35 °C → LED, LCD and buzzer fault, and the push says "limit 35 °C"; below 31 °C it clears → AC-7, AC-16
- [ ] Power cycle the Uno with the ESP32 unplugged → the LCD still faults at 35, not 50 → AC-8, AC-16
- [ ] Set offline time to 15 s and unplug the ESP32 → `offline` opens about 15 s after the last reading, with no server restart → AC-9, AC-16
- [ ] "Use board defaults" and Save → 50 °C, 2.50 W, 30 %, 30 s, each board limit Applied → AC-10, AC-16

## Value sourcing
- [x] `set.*` comes from `settings` through memory: change a column by SQL on the dev branch, `GET` still shows the old value until a restart (memory, not a read per request) → AC-3
- [x] `updatedAt` is the database's `now()`: compare it with `select now()` right after a save → AC-4
- [x] The post answer compares against `board_state.limits` from this post: post a `C` line with `ot=35.0` and the same post's answer drops `limits` → AC-5
- [x] The form starts from `set`, else the board's report, else the defaults: with nothing set and the board reporting `ot=48.0`, overheat starts at 48.0 → AC-10
- [ ] The 2 minute clock starts at the later of the save and the board coming online: board offline 5 min after a save, back online → Waiting for 2 more minutes, not straight to Not taken yet → AC-11
- [x] The offline window is read on every tick: lower it from 30 to 15 s while the board is silent for 20 s → `offline` opens on the next tick → AC-9

## Acceptance-criteria coverage
- AC-1 database step · AC-2 test run · AC-3 GET, rounding, memory steps · AC-4 PUT steps · AC-5 fake board steps · AC-6 native tests, ESP32 log · AC-7 native tests, `C` line, fault on the board · AC-8 native tests, power cycle · AC-9 offline steps · AC-10 screen steps · AC-11 badge steps · AC-12 key steps · AC-13 save and second browser steps · AC-14 boot step · AC-15 Arabic and `/ui` steps · AC-16 the real board section
