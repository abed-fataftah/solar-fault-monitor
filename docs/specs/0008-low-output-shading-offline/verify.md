# Verify: Low output, shading and offline faults · spec 0008 · updated 2026-12-04
_Steps derived from spec 0008 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

These are recommendations: run the ones that fit where you are. The commands work today with no hardware. The real board steps need the panel, load and LDR mounted side by side under the demo lamp, and the desk calibration (build plan task 5) done first.

## Commands
- [x] `pio test -e native` in `firmware/uno` (needs gcc; CI runs it, or use a Linux container) → 55 tests pass across `test_faults`, `test_light_faults`, `test_board_outputs`, and the spec 0005 overheat tests still pass → AC-1 to AC-10
- [ ] `pio run -e uno` and `pio run -e uno_selftest` in `firmware/uno` → both build; the `limits.h` compile time checks hold → AC-11 (order checks)
- [x] `corepack pnpm --filter @solar/server exec vitest run scripts` → 38 tests pass: every frame of every scenario is a valid body, each story matches its timeline, and played through the app each one opens and clears the expected faults → AC-12
- [x] `corepack pnpm fake-board --scenario bogus` → prints the scenario list and exits 1 → AC-12

## Fake board against the local server (`corepack pnpm dev` running, app open on your phone or browser)
- [x] `corepack pnpm fake-board --scenario shading` → about 17 s in, a shading push; the 3D cells glow with the shading cause; it clears with a "back to normal" push when light returns to 80 % → AC-12
- [x] `--scenario night` → the Night badge shows about 12 s in and goes away about 3 s after the light comes back; no push at all → AC-1, AC-12
- [x] `--scenario low` → a low output push, the 3D part lights, then clears → AC-12
- [x] `--scenario cut` → a panel cut push, the wiring glows, then clears → AC-12
- [x] `--scenario mixed` → overheat and shading together (two pushes, two parts lit), both clear; then low output; then the cut opens and low output clears on the same reading, so only one cause stays → AC-6, AC-8, AC-12
- [x] `--scenario offline` → posts stop for 40 s; offline opens on the server at about 30 s with a push; it clears when posts come back → AC-12
- [x] Any scenario with a wrong `DEVICE_KEY` in `apps/server/.env` → every post logs 401 and nothing opens → AC-12

## Real board (after the desk calibration)
- [ ] Desk calibration per the spec's table; write the measured `pc`, `lo`, `sh`, `dk`, `BRIGHT_PCT` into `firmware/uno/include/limits.h` with the readings in a comment; the `C` line on `pio device monitor` shows the new `pc`, `lo`, `sh`, `dk` → AC-11
- [ ] Sheet over the panel and the LDR → LCD line 2 shows `SHADED <l>%`, no beep; push within 10 s; the 3D cells glow; never shown as panel cut or low output; lift it → "back to normal" push → AC-2, AC-10, AC-13
- [ ] Cover over the panel only → `LOW OUT <w>W`, no beep, low output push, clears when uncovered → AC-6, AC-10, AC-13
- [ ] Unplug the panel `+` lead → `PANEL CUT <v>V`, 3 beeps, panel cut push, clears when plugged back → AC-5, AC-10, AC-13
- [ ] Cup over the LDR → `NIGHT L<l>%` on the LCD, Night badge in the app, no push, no LED → AC-1, AC-3, AC-13
- [ ] Dim the lamp slowly (over more than 10 s) through the shading band → no shading ever opens → AC-3
- [ ] Heat the sensor and put the sheet on at the same time → LCD alternates `OVERHEAT` and `SHADED` every 2 s, beeps once → AC-8, AC-9, AC-10
- [ ] Unplug the ESP32 → offline push after about 35 s; plug it back → clears → AC-13
- [ ] Repeat the gestures on an iPhone and an Android phone → each push arrives and opens the right fault card → AC-13

## Value sourcing
- [ ] `lightPct`, `voltageV`, `currentA` → compare the LCD and `R` line with a multimeter on the panel and the lamp on and off → spec 0003 conversions
- [ ] `W` for low output → the `LOW OUT` value on the LCD equals V × A on line 1 of the LCD
- [ ] `dark` flag → bit 0 of `flags` on the `R` line flips 3 s after the cup goes on and 3 s after it lifts
- [ ] Bright state and last bright time → with the lamp below `BRIGHT_PCT`, unplugging the panel lead raises nothing; above it, panel cut opens
- [ ] Each fault bit and its age → the `R` line's age for a fault starts about 2000 ms when its bit first appears
- [ ] Clear thresholds → light at `sh + 1` to `sh + 4` keeps shading open; `sh + 5` clears it after 10 s
- [ ] `C` line → the values match `limits.h` after the calibration
- [x] Server fault row, push, card, 3D, Night badge → unchanged paths; the fault detail shows the trigger value and limit for each new fault type
- [ ] LCD line 2 turn → with two faults open, each shows for 2 s in the order panel cut, overheat, low output, shading
- [x] Fake board values → each scenario's log line shows values that match its fault (light 22 for shading, 0 V for cut, 1.2 W for low)

## Acceptance criteria coverage
- AC-1 dark flag: Unity, `night` scenario, cup on the real board
- AC-2 shading opens: Unity, `shading` scenario, sheet
- AC-3 never for night, dusk or dim boot: Unity, cup and slow dimming
- AC-4 shading clears: Unity, lifting the sheet
- AC-5 panel cut: Unity, unplugged lead
- AC-6 low output and precedence: Unity, `mixed` scenario, panel cover
- AC-7 bright gate: Unity, dimmed lamp with the lead unplugged
- AC-8 independence, NaN, wrap, overheat unchanged: Unity, heat plus sheet
- AC-9 LCD line 2: Unity, real LCD
- AC-10 buzzer on critical faults only: Unity, real buzzer
- AC-11 calibrated limits: desk calibration, `C` line, compile checks
- AC-12 fake board scenarios: Vitest, each scenario against the local server
- AC-13 real board end to end: the real board section on both phones
