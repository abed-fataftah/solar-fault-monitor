# Verify: Demo fault button · spec 0009 · updated 2026-12-04
_Steps derived from spec 0009 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Before you start: the button on pin 6 to `−` (or a jumper from pin 6 you touch to `−`), the normal `uno` build flashed (`pio run -e uno -t upload`), the ESP32 posting, the app installed on a real iPhone and a real Android phone with alerts on, and no real fault open (LCD line 2 shows the normal reading line). Keep `pio device monitor` (9600) open on the Uno if you can, so you see each `R` line.

## Commands
- [ ] `cd firmware/uno && pio test -e native` (needs a host g++, e.g. `C:\MinGW\bin` on PATH) → all suites pass, `test_demo` included → AC-1 to AC-9
- [ ] `cd firmware/uno && pio run -e uno -e uno_selftest` → both build → AC-5
- [ ] `corepack pnpm --filter @solar/server exec vitest run scripts/fake-board.test.ts` → all pass, the `demo` timeline, frames and app play included → AC-10, AC-11
- [ ] `corepack pnpm fake-board --scenario nope` → prints the scenario list with `demo` in it and exits 1 → AC-11
- [ ] `corepack pnpm dev`, then `corepack pnpm fake-board --scenario demo` → the log shows normal, then `overheat demo`, `shading demo`, `low_output demo`, `panel_cut demo` for 15 s each, then normal; every post `-> 200` → AC-11

## Fake board against the local app (no hardware)
- [ ] With the dev server and app open, run the `demo` scenario → each step shows the dashed demo card with the demo prefix, the cause "Started from the demo button" (Arabic: "بدأ من زر التجربة"), the 3D panel lights the step's part, and the Demo badge shows → AC-10
- [ ] With push on, each step sends a demo push and the old step a "back to normal" push → AC-10

## Real board: button and LCD
- [ ] Press and release the button quickly → a short click at once; within 1 s line 2 shows `DEMO OVERHEAT`, the LED lights and 3 beeps sound; the `R` line has `flags` 2 and `mask` 1 → AC-1, AC-2, AC-8, AC-9
- [ ] Tap the button very lightly (a bounce) → nothing happens, no click → AC-1
- [ ] Hold the button while you plug in the Uno, release after a few seconds → no click, demo stays off → AC-1
- [ ] With demo off, hold the button 2 s → nothing happens, no click → AC-2, AC-9

## Real board: each step through the full chain (iPhone and Android)
- [ ] Wait at least 10 s, press → line 2 `DEMO SHADED`, LED on, **no** beep; phones get "back to normal" for overheat and a demo shading push within 10 s; the 3D panel lights the shading part and the card is dashed with the demo prefix → AC-3, AC-9, AC-10, AC-12
- [ ] Wait 10 s, press → `DEMO LOW OUT`, no beep, demo low output push and card → AC-3, AC-10, AC-12
- [ ] Wait 10 s, press → `DEMO PANEL CUT`, 3 beeps, demo panel cut push and card → AC-3, AC-9, AC-10, AC-12
- [ ] Wait 10 s, press → back to `DEMO OVERHEAT` (the wrap) → AC-3
- [ ] On both phones, the Demo badge shows the whole time demo mode is on → AC-10

## Real board: quick presses and ending
- [ ] Press twice within 3 s of a step change → the first press clicks and line 2 gets `>` in column 16; the second gives no click; the step changes only once the old one has been on for 10 s → AC-3, AC-8, AC-9
- [ ] Hold 2 s less than 10 s after a step change → click at the 2 s mark, line 2 shows `DEMO END`; demo ends at the 10 s mark: "back to normal" push, Demo badge gone, LCD back to the normal line → AC-4, AC-8, AC-12
- [ ] Start demo, wait past 10 s, hold 2 s → demo ends on the next reading (no `DEMO END` shown) → AC-4
- [ ] Hold 2 s to end demo and press again right away (within 1 s) → that press gives no click; the first `R` line after the end has `flags` 0 → AC-4
- [ ] Start demo and leave it alone for 5 minutes → it ends on its own, "back to normal" push → AC-4

## Real board: real faults and night
- [ ] Warm the LM35 until a real overheat opens (not demo), then short press → the real overheat row closes with "back to normal", one reading later a separate demo overheat row opens → AC-5, AC-6, AC-12
- [ ] Keep it warm, wait 10 s, hold 2 s → the demo row closes, one reading later the real overheat opens again as a new real row; in the app no fault is both real and demo → AC-5, AC-6, AC-12
- [ ] Cover the LDR (cup) so `dark` is on, start demo and press after 10 s → it goes overheat → low output, never shading; the `R` lines keep `flags` 3 (dark + demo) → AC-5, AC-7
- [ ] Start demo, step to shading in normal light, then cup the LDR → shading stays at most until its 10 s mark, then low output → AC-7

## Real board: offline
- [ ] With demo off, unplug the ESP32 → a real (not demo) offline fault and push after about 35 s; plug it back → "back to normal" → AC-12

## Value sourcing
- [ ] Step age: on a demo `R` line the age equals the time since the press (or the switch), not since boot → `stepStartMs`
- [ ] Sensor values: during demo the `R` line still shows the real volts, amps, temperature and light (warm the LM35 and see it change) → real readings, unchanged
- [ ] Dark flag: cup the LDR during demo → `flags` goes from 2 to 3, the demo bit stays → real `FaultTracker.dark`
- [ ] Handover: with a real fault open, the first `R` line after a press has `mask` 0 → `previousSentMask`
- [ ] Auto exit counts from the last accepted press, not the last step change: press, wait 4 minutes, press, the demo stays on past 5 minutes from the first press → `lastPressMs`
- [ ] Demo badge follows the last reading's `demo` flag: it disappears with the first reading after the end → `BoardStatus.demo`
- [ ] 3D part follows the fault type: each step lights its own part → `faultPart`

## Owed (not provable yet)
- [ ] `GET /api/faults?demo=false` leaves demo faults out → AC-10. There is no list route yet: it comes with feature 11 (fault history). Run this step once feature 11 is built.

## Acceptance-criteria coverage
- AC-1: native tests (button suite), bounce, boot hold · AC-2: first press, long press with demo off · AC-3: each step, wrap, quick press · AC-4: `DEMO END`, late end, owed handover, auto exit · AC-5: real overheat, night, self test build · AC-6: real overheat handover both ways · AC-7: night skip, cup during shading · AC-8: LCD texts, `>`, `DEMO END` · AC-9: click, beeps, LED · AC-10: fake board app play, each step on the phones, badge (the `?demo=false` part owed to feature 11) · AC-11: fake board commands and Vitest · AC-12: real board steps on iPhone and Android, offline by unplug
