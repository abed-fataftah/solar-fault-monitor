# 0008. Low output, shading and offline faults

**Date**: 2026-12-04
**Status**: In Progress

## Summary

This spec adds the three remaining board fault rules to the Uno: panel cut, low output and shading, plus the `dark` (night) flag that keeps night from ever looking like a fault. The light sensor sits beside the panel and is the referee: a covered sensor that is not fully dark is shading, a bright sensor with no panel voltage is a cut cable, and a bright sensor with weak output is low output. Shading also needs the light to have dropped suddenly, so a slow dusk or a dim room never raises it. The server, push, 3D panel and the offline fault already handle all of this, so the work is the Uno rules, its LCD and buzzer, the fake board scenarios, a desk calibration once the panel arrives, and proving all five faults end to end.

## Requirements

**User stories**:
- As the panel owner, I want a cut cable, weak output and shade each reported with their own cause, so that I know what to fix without going to the roof.
- As the panel owner, I want night to be a normal state, so that I never get a fault push at sunset.
- As the person defending the project, I want each fault triggered by one clear gesture (a sheet, a cover over the panel only, an unplugged lead, a cup, an unplugged ESP32), so that the committee sees every fault go through the whole chain.
- As the author of the results chapter, I want shading never read as a broken panel and no false shading at dusk, so that the false alarm count is honest and low.

**Acceptance criteria** (proven by Unity tests in the `native` env unless the line says otherwise; "reading" means one 1 s Uno reading; `W` is `voltageV × currentA` on the Uno):

- **AC-1**: Dark flag. While off, it turns on at the 3rd reading in a row with `lightPct <= dk`; a reading above `dk` resets the count. While on, it turns off at the 3rd reading in a row with `lightPct >= dk + 5`; any other reading resets that count. It sets bit 0 of `flags` on the `R` line and never sets a fault bit.
- **AC-2**: Shading opens on the 3rd reading in a row where the dark flag is off and `dk < lightPct <= sh`, and the first of those readings came at most 10 s after the last reading in the bright state (AC-7). Its age counts from the first of the three readings. Any reading outside the band resets the count.
- **AC-3**: Shading never opens for night, a slow dusk or a dim room: a cup dropping the light from bright to at or below `dk` within a second turns on `dark` with no shading; light falling from bright into the band more than 10 s after the last bright reading never opens shading; a board that boots in light between `dk` and `sh` and has never been bright never opens shading.
- **AC-4**: An open shading fault clears on a reading with `lightPct >= sh + 5`, or with the dark flag on, once it has been open at least 10 s. A reading between `sh` and `sh + 5` keeps it open.
- **AC-5**: Panel cut opens on the 3rd reading in a row in the bright state with `voltageV <= pc`, its age from the first of them. It clears on a reading with `voltageV >= pc + 0.5` or the dark flag on, once open at least 10 s. Leaving the bright state while open does not clear it.
- **AC-6**: Low output opens on the 3rd reading in a row in the bright state with `voltageV > pc`, `W <= lo` and no open panel cut, its age from the first of them. It clears on a reading with `W >= lo × 1.2`, the dark flag on, an open panel cut, or an open shading fault, once open at least 10 s. A cut cable never opens low output, and a low output that is open when a panel cut or shading opens clears at its 10 s mark, so one cause stays.
- **AC-7**: Bright state (Uno only, not on the wire): a reading is bright when `lightPct >= BRIGHT_PCT` (60), decided per reading with no gap. No panel cut or low output starts counting outside it, so a dim room never reads as a broken panel.
- **AC-8**: The rules are independent where the spec does not tie them: overheat behaves exactly as spec 0005 at night and in any light; a mixed state (for example overheat plus shading) sets both bits with each age in its own slot; a `NaN` value never counts toward opening and never clears. The existing spec 0005 overheat tests pass with only the tracker field renames (`aboveCount` to `count`, `firstAboveMs` to `firstMs`, the new `FAULT_TRACKER_START` shape) and no change in what they assert.
- **AC-9**: LCD line 2. With faults open it shows one at a time, changing every 2 s, in the order panel cut, overheat, low output, shading: `PANEL CUT 0.12V`, `OVERHEAT 64.2C`, `LOW OUT 1.20W`, `SHADED 22%` (light rounded to the nearest whole number), each padded to 16 characters and never longer; a `NaN` value prints `--` in place of the number. With no fault and the dark flag on it shows `NIGHT L4%`. Otherwise the normal line from spec 0003.
- **AC-10**: The buzzer beeps its 3 beep pattern only when panel cut or overheat newly opens; shading and low output open silently; overheat and shading opening on the same reading still beeps. This replaces spec 0003 AC-5's "any new fault bit beeps". The fault LED is on while any fault is open, as before.
- **AC-11**: After the desk calibration, `limits.h` holds the measured `pc`, `lo`, `sh`, `dk` and `BRIGHT_PCT` with the measurements in a comment, the `C` line carries the real `pc`, `lo`, `sh` and `dk`, and compile time checks hold `dk + 5 <= sh` and `sh + 5 < BRIGHT_PCT`.
- **AC-12**: `corepack pnpm fake-board --scenario <name>` runs one scripted story per fault: `overheat` (the default, unchanged), `shading`, `night`, `low`, `cut`, `mixed` (overheat plus shading, then a cut while low output is open) and `offline` (silent for 40 s, then back). Each scenario follows the exact timeline in *Feature design*, each age counts from the first frame its bit was set, each body passes `ReadingPostSchema`, and it posts every 5 s and right away when `{mask, flags}` changes, and against the local server opens and clears the expected faults with their pushes (`night` sends none). Vitest checks each scenario's frames.
- **AC-13** (real board, `/check verify`): with the panel, load and LDR mounted side by side under the demo lamp, a sheet over both raises shading, a cover over the panel only raises low output, unplugging the panel `+` lead raises panel cut, a cup over the LDR shows the Night badge with no push, and unplugging the ESP32 raises offline after about 35 s. Each fault pushes within 10 s of its gesture (offline within its window), lights its 3D part, shows its cause in the card, and clears with a "back to normal" push when undone. Shading is never shown as panel cut or low output.

## Decision

**Chosen option**: Two light bands plus a sudden drop check, with a bright gate for the output faults, all decided on the Uno.

Night is light at or below `dk`, shading is light between `dk` and `sh` reached by a sudden drop from bright, panel cut and low output are judged only in the bright state with panel cut taking precedence, and every rule uses the overheat timing (3 readings to open, 10 s minimum open, a clear gap).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Where it lives**: `firmware/uno/` (rules, LCD, buzzer, limits, tests) and `apps/server/scripts/fake-board.ts` (scenarios). No change to the server routes, the database, the app, the ESP32, the locale strings or the protocol version: spec 0002 already carries the four fault bits, the `dark` flag and the `pc`, `lo`, `sh`, `dk` keys; spec 0005 opens, clears and pushes any bit; spec 0006 owns the offline timer and the Night badge; spec 0007 lights every part.

**Data model sketch**: no database change. The new state is the Uno tracker, kept by `main.cpp` (the edge) and passed through the pure step:

| Struct | Field | Type | Meaning |
|---|---|---|---|
| `RuleTracker` (one per fault; replaces `OverheatTracker`, same fields) | `count` | `uint8_t` | readings in a row meeting the open condition, while closed |
| | `firstMs` | `uint32_t` | `nowMs` of the first of them, the detection moment |
| | `open` | `bool` | |
| | `openedMs` | `uint32_t` | `nowMs` when it opened |
| `DarkTracker` | `count` | `uint8_t` | readings in a row toward the other state |
| | `dark` | `bool` | the flag sent in `flags` bit 0 |
| `LightTracker` | `everBright` | `bool` | false until the first bright reading since boot |
| | `lastBrightMs` | `uint32_t` | `nowMs` of the last reading in the bright state |
| `FaultTracker` | `overheat`, `lowOutput`, `panelCut`, `shading` | `RuleTracker` | |
| | `dark` | `DarkTracker` | |
| | `light` | `LightTracker` | |

`FAULT_TRACKER_START` has every rule closed with count 0, `dark` off, `everBright` false. `W` is computed from the already clamped `voltageV` and `currentA` (spec 0003 conversions). Ages go in `FaultState.agesMs` by bit number: overheat 0, low output 1, panel cut 2, shading 3 (add `FAULT_INDEX_*` for each).

**State transitions** (the pure `stepFaults(prev, readings, limits, nowMs)`, steps run in this order each reading, each later step seeing the earlier steps' new values):

1. `dark` (AC-1) from `lightPct`.
2. `light` (AC-7): `bright = lightPct >= BRIGHT_PCT` for this reading (not stored, no gap); when `bright`, `everBright = true` and `lastBrightMs = nowMs`. The shading step reads the **previous** reading's `lastBrightMs` and `everBright`.
3. `panelCut`: counts when `bright && voltageV <= pc`; clears when `voltageV >= pc + PANEL_CUT_CLEAR_GAP_V || dark`.
4. `lowOutput`: counts when `bright && voltageV > pc && W <= lo && !panelCut.open`; clears when `W >= lo × LOW_OUTPUT_CLEAR_FACTOR || dark || panelCut.open || prev.shading.open` (shading is stepped after, so this reads the previous reading's shading; one reading late is fine under the 10 s minimum).
5. `shading`: counts when `!dark && lightPct > dk && lightPct <= sh && (count > 0 || (prev.everBright && nowMs − prev.lastBrightMs <= SHADE_DROP_WINDOW_MS))`; clears when `lightPct >= sh + SHADING_CLEAR_GAP_PCT || dark`.
6. `overheat`: unchanged from spec 0005 (counts at `tempC >= ot`, clears at `tempC <= ot − 4`).

One shared pure helper drives every fault, so the timing is written once:

```
closed, counts      -> count + 1 (the 1st sets firstMs); at FAULT_CONFIRM_READINGS -> open, openedMs = nowMs
closed, not counts  -> count 0
open, clears and nowMs − openedMs >= FAULT_MIN_OPEN_MS -> closed, count 0
open, otherwise     -> stays open
```

All comparisons are written so `NaN` fails them (`!(x <= limit)` style): it resets a count and never clears. All time arithmetic is unsigned subtraction, so it survives the `millis()` wrap. `state.agesMs[i] = nowMs − firstMs` while open; `state.flags = dark ? FLAG_BIT_DARK : 0` (the demo bit stays for feature 10).

**Constants** (`firmware/uno/include/limits.h`; values marked "placeholder" are replaced by the desk calibration):

| Constant | Value | Notes |
|---|---|---|
| `LIMITS.panelCutV` (`pc`) | 1.00 | kept unless calibration says otherwise |
| `LIMITS.lowOutputW` (`lo`) | 2.50, placeholder | |
| `LIMITS.shadingPct` (`sh`) | 30 | confirmed by calibration; whole number (printed with 0 decimals) |
| `LIMITS.darkPct` (`dk`) | 10 | confirmed by calibration; whole number |
| `BRIGHT_PCT` | 60, placeholder | Uno only, not on the `C` line |
| `DARK_CLEAR_GAP_PCT` | 5 | |
| `SHADING_CLEAR_GAP_PCT` | 5 | |
| `PANEL_CUT_CLEAR_GAP_V` | 0.5 | |
| `LOW_OUTPUT_CLEAR_FACTOR` | 1.2 | |
| `SHADE_DROP_WINDOW_MS` | 10000 | |
| `FAULT_CONFIRM_READINGS`, `FAULT_MIN_OPEN_MS` | 3, 10000 | existing, shared by all rules |

Compile time checks (`static_assert`): `dk + DARK_CLEAR_GAP_PCT <= sh`, `sh + SHADING_CLEAR_GAP_PCT < BRIGHT_PCT`, `pc > 0`, `lo > 0`, `LOW_OUTPUT_CLEAR_FACTOR > 1`. Every clear threshold is derived from its limit, so feature 13 moves one number per fault.

**Desk calibration** (once the panel and load arrive; the result goes in `limits.h` with the readings in a comment, and the steps in this spec's `verify.md`): panel, load and LDR mounted side by side, facing the demo lamp. Read the LCD and the `R` line for each situation:

| Situation | Measure | Sets |
|---|---|---|
| Lamp on, nothing covered | `L_n`, `V_n`, `W_n` | `BRIGHT_PCT = min(L_n − 15, 80)`, kept at least `sh + 15` (stricter than the compile check on purpose, for margin) |
| Sheet over panel and LDR | `L_s` | must land in `dk + 5 < L_s <= sh − 5`; if not, move `sh` (and `dk`), keeping both whole numbers |
| Lamp partly covered until light reads `BRIGHT_PCT` | `W_b` | must be `> lo × 1.2`, so a slow dimming never raises low output while still bright; if not, raise `BRIGHT_PCT` |
| Cover over the panel only | `V_c`, `W_c` | `lo` halfway between `W_c` and `W_n`, rounded to 2 decimals; check `W_c <= lo`, `lo × 1.2 < W_n`, `V_c >= pc + 0.5` (else lower `pc` to half of `V_c`) |
| Cup over the LDR | `L_d` | must be `<= dk − 3` |
| Panel `+` lead unplugged | `V_u` | must be `<= pc − 0.3`; if the A1 input floats instead of reading near 0, add a 10 kΩ pulldown from A1 to GND |

**LCD** (`fault_text.h`, pure, `native` testable): `main.cpp`'s `showLcd` takes the whole `FaultState` (mask and flags) instead of the mask alone. `formatFaultLine2(out, mask, readings, nowMs)` picks the open fault at position `(nowMs / 2000) % openCount` in the order panel cut, overheat, low output, shading, and writes `PANEL CUT <v>V` (2 decimals, clamped 0 to 30), `OVERHEAT <t>C` (as now), `LOW OUT <w>W` (2 decimals, clamped 0 to 300), `SHADED <l>%` (rounded to a whole number, 0 to 100); a `NaN` value prints `--` in place of its number. `formatNightLine2(out, readings)` writes `NIGHT L<l>%` and is called only when `mask == 0` and `flags & FLAG_BIT_DARK`. The 2 s turn uses `nowMs / 2000` over the open set in the fixed order; a jump when the open set changes is accepted. `main.cpp` calls the LCD on every reading as now, so a 2 s turn shows within a second of its time.

**Buzzer** (`buzzer.h`): `buzzerNext` starts the pattern only when `(mask & ~previousMask & BUZZER_FAULT_BITS) != 0`, with `BUZZER_FAULT_BITS = FAULT_BIT_OVERHEAT | FAULT_BIT_PANEL_CUT` (the critical faults in spec 0002's severity column; a comment points there). This replaces spec 0003 AC-5's "any new bit" rule; the selftest overlay's demo overheat still beeps.

**Fake board** (`apps/server/scripts/fake-board.ts`): a `--scenario` flag (default `overheat`, `--loop` still repeats). Each scenario is a pure list of 1 s frames `{ tempC, voltageV, currentA, lightPct, mask, flags, ages }` written as a script, not a copy of the Uno rules (Unity proves the rules; the script proves the server and app). Frames follow the rules so the values match the bits (for example shading frames have light 22 with `sh = 30`). It sends `ot`, `pc`, `lo`, `sh`, `dk` limits, posts every 5 s and right away when `{mask, flags}` changes (spec 0003's ESP32 rule), and `offline` stops posting for 40 s.

| Scenario | Story |
|---|---|
| `shading` | bright 80 % for 15 s, drops to 22 % (bit from the 3rd s), holds 20 s, back to 80 %, cleared |
| `night` | bright 80 %, a cup to 4 % (dark from the 3rd s, no fault), 20 s, back to 80 % (dark off after 3 s) |
| `low` | bright, 9 V and 0.6 A, the panel covered to 6 V and 0.2 A (bit from the 3rd s), 20 s, uncovered, cleared |
| `cut` | bright, normal, voltage to 0 (bit from the 3rd s), 20 s, back, cleared |
| `mixed` | normal 10 s; 55 °C and light 22 % for 20 s (overheat and shading both from the 3rd s); back to 31 °C and 80 % for 15 s (both clear); bright at 9 V and 0.2 A for 15 s (low output from the 3rd s); 0 V for 15 s (cut from the 3rd s, low output clears 10 s after it opened); back to normal (cut clears) |
| `offline` | normal for 15 s; 40 s with no posts at all, not even the 5 s ones (offline opens on the server at about 30 s); normal again (offline clears) |

**API surface**: no new or changed endpoint. The new surface is the command line:

| Command | Inputs | Output | Errors |
|---|---|---|---|
| `corepack pnpm fake-board` | `--scenario overheat\|shading\|night\|low\|cut\|mixed\|offline` (optional, default `overheat`), `--loop` (optional) | posts to `FAKE_BOARD_URL` with `DEVICE_KEY`, logs each post's status | unknown scenario: prints the list and exits 1 |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Uno reading | `lightPct`, `voltageV`, `currentA` | spec 0003 conversions from the averaged raw counts |
| Uno reading | `W` for low output | derived: `voltageV × currentA` on the Uno (the Uno's decision is the authority, spec 0002) |
| Uno reading | `dark` flag | `DarkTracker` from `lightPct` and `LIMITS.darkPct` |
| Uno reading | bright state, last bright time | `LightTracker` from `lightPct`, `BRIGHT_PCT`, `millis()` |
| Uno reading | each fault bit and its age | `stepFaults` from the readings, `LIMITS`, the tracker and `millis()` |
| Uno reading | clear thresholds | derived: `sh + 5`, `pc + 0.5`, `lo × 1.2`, `dk + 5` |
| `C` line | `pc`, `lo`, `sh`, `dk` | `LIMITS` in `limits.h`, set by the desk calibration |
| Server fault row | `trigger_value`, `worst_value`, `limit_value`, `detected_at` | unchanged, spec 0002 (wattage on the server is `voltageV × currentA` from the body) |
| Push, card, 3D | title, cause, part, severity | unchanged: `faults.<type>.*` locale keys (spec 0005), `faultPart` (spec 0007), the shared severity map (spec 0002) |
| Night badge | `BoardStatus.dark` | unchanged, last reading's `dark` flag (spec 0006) |
| LCD line 2 | which fault shows | derived: `(millis() / 2000) % openCount` over the fixed order |
| Fake board | each frame's values, mask, flags, ages | the scenario script; limits from the same constants as the placeholder `limits.h` |

**Key invariants**:
- Shading needs light above `dk`, so a fully covered sensor is night, never shading; and shading needs a drop from bright within 10 s, so a slow dusk or a dim boot is never shading.
- Panel cut and low output are never both opening from the same cause: low output counts only above `pc` and with no open cut; an open cut forces low output to clear.
- No light fault (shading, low output, panel cut) stays open at night; overheat ignores light.
- Every fault opens after 3 readings and stays open at least 10 s; every clear threshold sits past its open threshold.
- The rules stay pure and Arduino free (`faults.cpp`, `fault_text.cpp` build in `native`); only `main.cpp` keeps the tracker and touches pins.
- The protocol does not change: same bits, same keys, `v` stays 1.

**Security model**: unchanged from specs 0001 and 0002. Only the ESP32 (or the fake board, with `DEVICE_KEY`) writes readings. No new data, no personal data.

**Configuration required**: none new. The fake board keeps `FAKE_BOARD_URL` and `DEVICE_KEY`.

**Critical test scenarios** (Unity `native` for the Uno, Vitest for the script):
- Happy path: light 80 → 22 → 22 → 22 opens shading with its age from the first 22, and 40 after 10 s clears it, verifies **AC-2**, **AC-4**
- Night, not shade: 80 → 4 sets `dark` on the 3rd reading with no shading count left; 80 falling 1 % per second through the band never opens shading; booting at 25 % never opens it, verifies **AC-1**, **AC-3**
- Shade wins: low output open, then a sheet drops light to 22; shading opens and low output clears at its 10 s mark, verifies **AC-6**
- Cut wins: bright, low output open, then voltage 0 for 3 readings opens the cut, low output clears at its 10 s mark and never reopens while the cut is open, verifies **AC-5**, **AC-6**
- Dim room: light 50 with 0 V never opens panel cut or low output; light drops to 40 while a cut is open and the cut stays, verifies **AC-5**, **AC-7**
- Night clears: shading, cut and low output open, then `dark` turns on, all three clear once 10 s open; overheat stays, verifies **AC-4** to **AC-6**, **AC-8**
- Bad value: `NaN` light or voltage never opens and never clears anything; a `millis()` wrap mid fault keeps the right age; spec 0005 overheat tests pass, verifies **AC-8**
- LCD: overheat plus shading alternate every 2 s; `PANEL CUT 30.00V` and `LOW OUT 300.00W` fit in 16; night line with no fault, verifies **AC-9**
- Buzzer: shading opening starts nothing; panel cut opening starts the pattern; overheat and shading opening together starts it, verifies **AC-10**
- Script: every frame of every scenario passes `ReadingPostSchema`, matches its fixed timeline table, ages match the mask, `night` never sets a fault bit, verifies **AC-12**
- Auth: the fake board with a wrong `DEVICE_KEY` gets 401 and opens nothing (unchanged route behaviour), verifies **AC-12**

## Build plan

Tracer Bullet: the first slice proves the hardest rule (night is never shading) on the real board using only the LDR you already have, end to end to the phone; panel cut and low output follow once the panel and load arrive.

1. **Thin thread: shading and night on the real board.** Generalise `OverheatTracker` to `RuleTracker` with the shared step helper (overheat tests take only the field renames); `showLcd` takes the whole fault state; add `DarkTracker`, `LightTracker` and the shading rule with the sudden drop check; set `flags` bit 0; `SHADED <l>%` and `NIGHT L<l>%` on the LCD; Unity tests for dark, bright and shading; the `shading` and `night` fake board scenarios. Prove it: a sheet over the LDR pushes shading and lights the 3D cells, a cup shows the Night badge with no push. Satisfies **AC-1** to **AC-4**, **AC-7**, part of **AC-9**, **AC-12**, **AC-13**.
2. **Panel cut and low output.** Both rules with the bright gate and cut precedence, the night clear, their `FAULT_INDEX_*` slots, `PANEL CUT` and `LOW OUT` LCD text; Unity tests for cut wins, dim room, night clears, `NaN` and wrap. Satisfies **AC-5**, **AC-6**, **AC-7**, **AC-8**, part of **AC-9**.
3. **Board outputs.** LCD rotation every 2 s in severity order; buzzer on critical bits only; Unity tests for both. Satisfies **AC-9**, **AC-10**.
4. **Fake board complete.** `low`, `cut`, `mixed` and `offline` scenarios, the unknown scenario error, Vitest over every scenario's frames; run each against the local server and watch the pushes and the 3D panel. Satisfies **AC-12**.
5. **Calibrate and prove.** When the panel and load arrive: mount panel, load and LDR side by side, run the desk calibration, write the values and measurements into `limits.h` with the compile time checks; write `verify.md` (the calibration table, then each gesture through the full chain, offline included); run it on the real board with an iPhone and an Android phone. Satisfies **AC-11**, **AC-13**.

## Consequences

**Positive**:
- One rule helper for all four faults: the timing is written and tested once, and the overheat code shrinks.
- Every fault has its own physical gesture, which makes the demo and the evaluation repeatable.
- No server, app, database or protocol change, so nothing already built can break.
- The sudden drop check removes the main false shading source (dusk, dim rooms), which keeps the false alarm count in the report honest.

**Negative / tradeoffs**:
- The thresholds depend on one lamp and one room. A different venue light can move the bright level and the shading band; recalibrate at the venue if the LCD shows normal light far from `L_n`.
- A cloud that dims the sky slowly is not shading under this rule; only a fast drop is. Real slow partial shade goes unreported.
- A cut cable or weak output in a dim room (below the bright level) is not reported; the board waits for good light to judge the panel.
- Without a load, current is 0, so low output is raised; the load must stay connected for the demo.
- An unplugged or shorted LDR reads the rail (always dark or always bright), which the rules take as real light; a dead sensor is not detected.
- A value stuck at `NaN` never clears an open fault, so a sensor that dies mid fault leaves it open until the value returns.
- Shading at the moment the sun sets clears with a "back to normal" push, because night clears light faults.
- The fake board scripts its frames by hand, so it can drift from the Uno rules; Unity tests remain the proof of the rules.

**Neutral**:
- `BRIGHT_PCT` is a new Uno only constant, not on the wire; feature 13 (adjustable limits) would need to add it as a key, which is a protocol `v` bump.
- The compile time checks hold only while limits are constants; feature 13 must move them to a runtime check when the board accepts new limits.
- The LCD loses the temperature on line 2 at night (`NIGHT L4%`); line 1 still shows voltage, current and power.

## Follow-up

- [ ] Run the desk calibration when the panel and load arrive (build plan task 5); until then `lo` and `BRIGHT_PCT` are placeholders.
- [ ] Feature 10 (demo button): the demo overlay must also feed shading, low output and panel cut bits with the demo flag, and must not disturb the `dark` flag.
- [ ] Feature 15 (evaluation): count false shading and false panel cut separately, and record the venue light (`L_n`) with each run, since the thresholds depend on it.
- [ ] Feature 13 (adjustable limits): add `BRIGHT_PCT` as a key if it should be adjustable, and replace the `static_assert` order checks with a runtime check.
- [ ] Spec 0003 AC-5 ("any new fault bit beeps") is replaced by this spec's AC-10; mark it there when building.
- [ ] Update the "Done when" seed in scope row 9 if you want the slow dusk rule named there.
