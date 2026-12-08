# 0009. Demo fault button

**Date**: 2026-12-04
**Status**: In Progress

## Summary

A push button on Uno pin 6 lets you show every board fault to the committee on demand, without heating or breaking anything. A short press shows the next fault (overheat, shading, low output, panel cut, then around again), one at a time, each held at least 10 s; a 2 s hold ends demo mode, and it also ends on its own after 5 minutes with no press. While demo mode is on, the board sends only the demo fault with the demo flag, so the app, push and history label it as a test and the evaluation leaves it out. The server and app already handle demo faults, so the work is on the Uno, plus one fake board scenario; offline is shown with the real gesture, unplugging the ESP32.

## Requirements

**User stories**:
- As the person defending the project, I want one button press to show the next fault through the whole chain (LCD, LED, buzzer, push, 3D highlight), so that I can prove every alert works without heating, covering or cutting anything.
- As the person defending the project, I want a long press to return the board to normal, and demo mode to end on its own if I forget, so that real monitoring never stays hidden.
- As the author of the results chapter, I want every demo fault clearly marked as a test, and no real fault ever saved as a demo, so that the evaluation counts only real detections.
- As anyone watching, I want the board and the app to say "demo" plainly, so that nobody mistakes a test fault for a real one.

**Acceptance criteria** (proven by Unity tests in the `native` env unless the line says otherwise; "reading" means one 1 s Uno reading; "held" means the current step's bit has been on the wire at least `DEMO_MIN_STEP_MS` (10 s), counted from the first reading that carried it; "the 10 s mark" is the first reading at which the step is held):

- **AC-1**: Button input. The button on pin 6 (to GND, `INPUT_PULLUP`, LOW when pressed) is debounced: a level change counts only once it has held 30 ms, so a bounce never counts. The press time is the raw edge that started the debounced press. A press released before 2 s is a **short press**, fired on release. A press held 2 s fires a **long press** at the 2 s mark while still held; the release after it fires nothing. A button already held when the Uno boots is ignored until it is released.
- **AC-2**: Entering demo. A short press with demo off turns demo on at the overheat step. From the next reading (one reading later when a handover applies, **AC-6**), the `R` line sets `flags` bit 1 (`demo`) and only the overheat fault bit, with its age counted from the press. A long press with demo off does nothing.
- **AC-3**: Stepping. A short press with demo on asks for the next step in the order overheat, shading, low output, panel cut, then overheat again. If the current step is held, the switch happens on the next reading; otherwise the press is remembered and the switch happens at the 10 s mark. Only one switch can be remembered: more short presses while one waits change nothing. On the switch reading, the old bit is cleared and the new bit is set, with the new age counted from the switch (or from the press, when the switch was immediate). Every demo reading carries exactly one fault bit, except a handover reading (**AC-6**), which carries none.
- **AC-4**: Ending demo. A long press with demo on ends demo, on the next reading if the current step is held, otherwise at the 10 s mark; a remembered next step is dropped. Demo also ends on the next reading once 5 minutes pass with no accepted press (the step is long held by then, so this end is immediate and `DEMO END` does not show). The first reading after demo ends has `flags` bit 1 off. While a handover is still owed (demo was turned on or off but no reading has gone out since), presses are ignored with no click, so an end can never be undone before it reaches the wire.
- **AC-5**: Real faults while in demo. The real fault rules keep stepping every reading on the real sensor values while demo is on, but what is sent (mask, ages), and what the LCD, fault LED and buzzer show, come from the demo step only. The `dark` flag (bit 0) is always the real one. When demo ends, the board sends the real fault state from the still running rules, with their true ages, so a real fault still present shows at once.
- **AC-6**: Handover. On the first reading after demo starts, and on the first reading after it ends, any fault bit that was set on the previous sent reading is sent cleared for that one reading, then the normal rule applies from the next reading. So a fault row never changes from real to demo or back on the server: a real overheat open when demo starts closes, and the demo overheat opens one reading later; a real fault that matches the last demo step reopens as a real row one reading after demo ends.
- **AC-7**: Dark and shading. A switch into the shading step while the real `dark` flag is on skips straight to low output, so demo shading never opens at night (spec 0002's rule). If `dark` turns on while the shading step is being sent, the board behaves as if a short press were remembered: it moves to low output at the 10 s mark (at once if already held). Until then demo shading stays on the wire with the `dark` flag set, for at most 10 s, exactly like the real shading rule (spec 0008 AC-4); spec 0002 bans only opening shading at night.
- **AC-8**: LCD line 2 while demo is on shows `DEMO OVERHEAT`, `DEMO SHADED`, `DEMO LOW OUT` or `DEMO PANEL CUT` for the current step, padded to 16 characters, with `>` in the 16th column while a next step is remembered, and `DEMO END` while an end is remembered. Line 2 comes from the demo state, so it shows the step even on a handover reading. Line 1 stays the normal reading line. The LCD redraws only on readings, so a press shows on it within 1 s (the click is the instant feedback). After demo ends, line 2 follows spec 0008 again.
- **AC-9**: Feedback. Every accepted press (one that starts demo, switches, remembers a switch, ends or remembers an end) gives a 40 ms buzzer click; a press that changes nothing gives no click. The click sounds only while the 3 beep pattern is not running, so it never adds a blip between beeps. The fault LED is on while a demo fault bit is sent (so it stays off on a handover reading). The 3 beep pattern follows spec 0008 AC-10 on the sent mask, so demo overheat and demo panel cut beep (one reading later when a handover applies) and demo shading and demo low output do not.
- **AC-10**: Server and app (no code change, proven with the fake board and on the real board). Each demo step opens a fault row with `demo = true` and clears it on the switch with a "back to normal" push. The push and the card use the `faults.<type>.causeDemo` text, the card is dashed with the demo prefix, the 3D panel lights the step's part, the Demo badge shows while online, and `GET /api/faults?demo=false` leaves demo faults out.
- **AC-11**: `corepack pnpm fake-board --scenario demo` runs: normal for 10 s; then overheat, shading, low output and panel cut for 15 s each with `flags = 2` throughout, one bit at a time, each age counted from the first frame its bit was set; then normal with `flags = 0` for 10 s. Every frame uses the script's existing `NORMAL` values (31 °C, 12.41 V, 0.832 A, light 80 %). The script has no handover frames: the board starts with no fault open, so the mask goes straight from 0 to overheat and from panel cut to 0. Every frame passes `ReadingPostSchema`, it posts every 5 s and right away when `{mask, flags}` changes, and Vitest checks the frames and timeline like the spec 0008 scenarios.
- **AC-12** (real board, `/check verify`): with the button wired on pin 6 and no real fault open, four short presses at least 10 s apart show each fault through the full chain: LCD `DEMO ...` text, LED, beep for overheat and panel cut, a push within 10 s marked as a demo, the 3D part lit and the dashed demo card, on a real iPhone and a real Android phone. A long press returns everything to normal with a "back to normal" push. With a real overheat open (warm the LM35), a short press closes the real overheat row and opens a separate demo row, and after a long press the real overheat comes back as a new real row; no row in `GET /api/faults` is both. With demo off, unplugging the ESP32 raises a real (not demo) offline fault after about 35 s.

## Decision

**Chosen option**: A demo state machine on the Uno that replaces what is sent, with real rules still running hidden underneath.

The button drives a small pure state machine (`demo.cpp`) that owns the demo step, the 10 s minimum per step, the long press end and the 5 minute auto exit; at each reading its output replaces the real fault state for sending and for the LCD, LED and buzzer, while `stepFaults` keeps running on the real sensor values. Offline is shown by unplugging the ESP32, so the protocol stays at `v` 1.

**Implementation skills**: `build-platformio` (`leokemp223/embed-ai-tool`, `.claude/skills/build-platformio/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Where it lives**: `firmware/uno/` (new pure `src/demo.h` and `src/demo.cpp`, LCD text in `fault_text`, the edge wiring in `main.cpp`, the pin and constants in `include/pins.h`, Unity tests in `test/test_demo/`) and `apps/server/scripts/fake-board.ts` (the `demo` scenario). No change to the server routes, the database, the app, the ESP32, the locale strings or the protocol version: spec 0002 already carries the `demo` flag (bit 1), the `demo` fault column and `causeDemo`; spec 0005 opens, clears and pushes any bit and reads `demo` from the opening reading; spec 0004 and 0006 already draw the demo card, chip and badge.

**Wiring**: one 6×6 mm push button across the breadboard gap, one leg to Uno pin 6, the diagonal leg to GND. No resistor (`INPUT_PULLUP`). Until the button arrives, a jumper from pin 6 touched to GND does the same.

**Data model sketch**: no database change. The new state lives on the Uno, kept by `main.cpp` (the edge) and passed through pure functions:

| Struct | Field | Type | Meaning |
|---|---|---|---|
| `ButtonState` | `rawPressed` | `bool` | last raw pin level, true when LOW |
| | `rawChangedMs` | `uint32_t` | `nowMs` of the last raw change (debounce clock) |
| | `pressed` | `bool` | debounced level |
| | `pressStartMs` | `uint32_t` | the raw edge time (`rawChangedMs`) of the change that became the debounced press; the 2 s long press counts from here |
| | `longFired` | `bool` | the long press already fired for this hold |
| `DemoState` | `active` | `bool` | demo mode on |
| | `step` | `DemoStep` (`uint8_t` enum: `DEMO_OVERHEAT`, `DEMO_SHADING`, `DEMO_LOW_OUTPUT`, `DEMO_PANEL_CUT`) | current fault |
| | `stepStartMs` | `uint32_t` | when the current step started (press or switch), the age origin only |
| | `sentStartMs` | `uint32_t` | `nowMs` of the first reading that carried the current step's bit, the origin of `held` |
| | `sentStarted` | `bool` | false until that first reading (the step is never `held` before it) |
| | `lastPressMs` | `uint32_t` | last accepted press, for the 5 minute auto exit |
| | `pending` | `DemoPending` (`PENDING_NONE`, `PENDING_NEXT`, `PENDING_END`) | a remembered press |
| | `sentActive` | `bool` | the previous sent reading carried the demo flag (for the handover) |

`BUTTON_START = {false, 0, false, 0, false}`, `DEMO_START` has `active` false and `pending` none. Boot: `setup()` reads pin 6 once; if it is LOW, the button starts as `{true, nowMs, true, nowMs, true}` (pressed, long already fired), so a button held at power up fires nothing until it is released. `main.cpp` also keeps `previousSentMask` (today's `previousMask`, now the mask actually sent) and `clickUntilMs`.

**Pure functions** (`demo.h`, Arduino free, built in `native`):

```
ButtonStep buttonNext(ButtonState prev, bool rawPressed, uint32_t nowMs)
  -> { next, event: BUTTON_NONE | BUTTON_SHORT | BUTTON_LONG }
DemoPress demoOnPress(DemoState prev, ButtonEvent event, bool dark, uint32_t nowMs)
  -> { next, accepted }                      // accepted -> 40 ms click; dark = last reading's real flag
DemoState demoOnReading(DemoState prev, bool dark, uint32_t nowMs)
  // applies a pending switch or end at the 10 s mark, the dark skip, the auto exit
FaultState demoSent(const FaultState &real, const DemoState &demo, uint8_t previousSentMask, uint32_t nowMs)
  // what to send; it does not touch DemoState
DemoState demoAfterSend(DemoState demo, uint8_t sentMask, uint32_t nowMs)
  // sentActive = active; if the step's bit is in sentMask and !sentStarted -> sentStarted, sentStartMs = nowMs
DemoStep nextStep(DemoStep step, bool dark)  // the cycle order, skipping shading while dark
bool formatDemoLine2(char *out, const DemoState &demo)   // in fault_text; false when demo is off
```

**State transitions** (`DemoState`, with `held = sentStarted && nowMs − sentStartMs >= DEMO_MIN_STEP_MS`, and `owed = active != sentActive`, a handover not yet sent). Every step change (enter or switch) sets `sentStarted = false`.

| From | Event | Result |
|---|---|---|
| any, `owed` | any press | nothing, not accepted |
| off | short press | on, step overheat, `stepStartMs = lastPressMs = nowMs`, accepted |
| off | long press | nothing, not accepted |
| on, pending none | short press, `held` | step = next (skip shading if the last reading was dark, see below), `stepStartMs = lastPressMs = nowMs`, accepted |
| on, pending none | short press, not `held` | `pending = NEXT`, `lastPressMs = nowMs`, accepted |
| on, pending NEXT | short press | nothing, not accepted |
| on, pending none or NEXT | long press, `held` | off, `pending = NONE`, accepted |
| on, pending none or NEXT | long press, not `held` | `pending = END`, `lastPressMs = nowMs`, accepted |
| on, pending END | any press | nothing, not accepted |
| on | reading, `pending = NEXT` and `held` | step = next, `stepStartMs = nowMs`, `pending = NONE` |
| on | reading, `pending = END` and `held` | off |
| on, step shading | reading, `dark` and pending none | `pending = NEXT` |
| on | reading, `nowMs − lastPressMs >= DEMO_IDLE_EXIT_MS` and pending none | `pending = END` |

`demoOnReading` checks its rows in this order: the dark row, the idle row, then the pending rows, so a pending set by the first two can resolve on the same reading when `held`. The press rows are checked top to bottom, so the `owed` row wins.

"Next" is always `nextStep(step, dark)`: overheat → shading → low output → panel cut → overheat, and when the next is shading while `dark` is on, it goes straight to low output. Both `demoOnPress` and `demoOnReading` call it; the press handler gets the last reading's real `dark` flag, which `main.cpp` keeps, so a switch never lands on shading at night.

**Sent state** (`demoSent`):

```
handover  = demo.active != demo.sentActive
demo off  -> mask = real.mask, ages = real ages, flags = real.flags (demo bit clear)
demo on   -> mask = bit(step), ages[step] = nowMs − stepStartMs (others 0), flags = real.flags | FLAG_BIT_DEMO
handover  -> mask &= ~previousSentMask (that bit's age is dropped too), for this reading only
```

**Edge wiring** (`main.cpp`): every loop, read pin 6 into `buttonNext`; on an event call `demoOnPress`, and when accepted set `clickUntilMs = nowMs + DEMO_CLICK_MS`. At each reading, in this order:

1. `stepFaults` as now (the real tracker always advances); keep the real `dark` for the next press.
2. `demo = demoOnReading(demo, real dark, nowMs)`.
3. `sent = demoSent(real, demo, previousSentMask, nowMs)`.
4. Self test build only: apply the existing `selftestDemoOverlay` to `sent` only when `!demo.active && demo.sentActive == demo.active` (demo off and no handover owed), so the overlay never mixes with the button.
5. Build the `R` line, the LED and `buzzerNext` from `sent` (after the overlay, since that is what goes on the wire); the LCD line 2 from `demo` when it is on, else from `sent` as spec 0008.
6. `previousSentMask = sent.mask`; `demo = demoAfterSend(demo, sent.mask, nowMs)`.

`driveBuzzer` turns the pin on when `buzzerIsOn(...)`, or when the pattern is not running (`!buzzer.active`, or `nowMs − buzzer.startMs >= BEEP_PERIOD_MS × BEEP_COUNT`) and the click is still due (`static_cast<int32_t>(clickUntilMs − nowMs) > 0`), so a click is dropped while the 3 beeps run. `showLcd` calls `formatDemoLine2` first, then spec 0008's order. A Uno reset during demo restarts with demo off: the demo bit simply stops, the server closes its row, and the first readings are normal.

**Constants** (`firmware/uno/include/pins.h`):

| Constant | Value | Notes |
|---|---|---|
| `PIN_DEMO_BUTTON` | 6 | `INPUT_PULLUP`, LOW when pressed |
| `BUTTON_DEBOUNCE_MS` | 30 | |
| `DEMO_LONG_PRESS_MS` | 2000 | |
| `DEMO_MIN_STEP_MS` | `FAULT_MIN_OPEN_MS` (10000) | the same 10 s rule as real faults |
| `DEMO_IDLE_EXIT_MS` | 300000 | 5 minutes with no accepted press |
| `DEMO_CLICK_MS` | 40 | |

**LCD text** (`fault_text`): `DEMO OVERHEAT`, `DEMO SHADED`, `DEMO LOW OUT`, `DEMO PANEL CUT` (14 characters, the longest), padded to 16, with `>` written in column 16 while `pending = NEXT`; `DEMO END` padded to 16 while `pending = END`. Strings live in flash (`F()` / `PROGMEM`).

**API surface**: no new or changed endpoint. The new surfaces are the button and the command line:

| Surface | Input | Output | Errors |
|---|---|---|---|
| Demo button (pin 6) | short press, long press (2 s) | next demo step, demo end, a 40 ms click when accepted | bounces under 30 ms ignored; presses that change nothing get no click |
| `corepack pnpm fake-board` | `--scenario demo` (new value, others unchanged), `--loop` | posts the demo timeline to `FAKE_BOARD_URL` with `DEVICE_KEY` | unknown scenario: prints the list (now including `demo`) and exits 1 |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Button | short or long press | `buttonNext` from pin 6 (`digitalRead == LOW`), `millis()`, `BUTTON_DEBOUNCE_MS`, `DEMO_LONG_PRESS_MS` |
| Demo reading | current step, its fault bit | `DemoState.step`, mapped to `FAULT_BIT_*` and `FAULT_INDEX_*` (spec 0008 slots) |
| Demo reading | the step's age | derived: `nowMs − DemoState.stepStartMs` |
| Demo reading | `demo` flag | `DemoState.active` → `FLAG_BIT_DEMO` (spec 0002 bit 1) |
| Demo reading | `dark` flag | the real `FaultTracker.dark`, untouched |
| Demo reading | the five sensor values and raw counts | the real readings, unchanged (spec 0002: demo values are not evidence) |
| Handover | which bit to hold back | `previousSentMask` kept by `main.cpp` |
| Auto exit | idle time | derived: `nowMs − DemoState.lastPressMs` against `DEMO_IDLE_EXIT_MS` |
| Dark skip | whether night is on | the last reading's real `dark` flag, kept by `main.cpp` |
| LCD line 2 | `DEMO ...`, `>` and `DEMO END` | `formatDemoLine2` from `DemoState.step` and `pending` |
| Click | when to sound | `accepted` from `demoOnPress`, `DEMO_CLICK_MS` |
| Server fault row | `demo`, `trigger_value`, `worst_value`, `limit_value`, `detected_at` | unchanged, spec 0002 (the opening reading's `demo` flag; values from the real readings) |
| Push, card, chip | demo title and cause text | unchanged: `faults.<type>.title` and `.causeDemo` (spec 0005), demo prefix and dashed style (spec 0004) |
| Demo badge | `BoardStatus.demo` | unchanged, last reading's `demo` flag (spec 0006) |
| 3D highlight | the part | unchanged, `faultPart` (spec 0007) |
| Fake board | each frame's values, mask, flags, ages | the `demo` scenario script |

**Key invariants**:
- In demo mode exactly one fault bit is sent, except on a handover reading, which sends none; the demo flag is set on every reading that carries a demo bit; no real fault bit is ever sent with the demo flag, so no real fault is saved as demo.
- No fault row changes owner: the handover reading always clears a bit before it is reused by the other side (as long as that reading reaches the server, see Consequences).
- Every demo step is on the wire at least 10 s, counted from the first reading that carried it, like every real fault (spec 0002 "No flapping").
- Once demo is turned on or off, that change reaches the wire before any press can change it again.
- Demo shading never opens while `dark` is on.
- Demo mode can hide real faults for at most 5 minutes plus 10 s after the last press.
- The real rules never pause: `stepFaults` runs on every reading in and out of demo mode, and only `main.cpp` touches pins.
- The protocol does not change: same bits, same keys, `v` stays 1.

**Security model**: unchanged from specs 0001 and 0002. The button is physical, so only someone at the board can start demo mode. Only the ESP32 (or the fake board, with `DEVICE_KEY`) writes readings. No new data, no personal data.

**Configuration required**: none new.

**Critical test scenarios** (Unity `native` for the Uno, Vitest for the script):
- Happy path: short press, readings for 12 s, short press: overheat bit with age from the press, then shading with age 0 at the switch; demo flag on all of them, verifies **AC-2**, **AC-3**
- Quick press: a press at 4 s remembers the next step, switches at the 10 s mark counted from the first sent reading (not the press), a third press at 6 s adds nothing and is not accepted; every demo bit stays on the wire at least 10 readings, verifies **AC-3**, **AC-9**
- Owed handover: a long press ends demo, then a short press before the next reading is not accepted; the next reading has the demo flag off, verifies **AC-4**
- Boot held: pin 6 LOW at boot, released after 1 s: no event, demo stays off, verifies **AC-1**
- Wrap: four switches go overheat, shading, low output, panel cut, overheat, verifies **AC-3**
- Long press: held 2 s fires at the 2 s mark while held, its release fires nothing; a 1.9 s hold is a short press; a 20 ms bounce is ignored, verifies **AC-1**
- End early and late: a long press at 3 s shows `DEMO END` and ends at the 10 s mark with the demo flag off; a long press at 12 s ends on the next reading; a long press with demo off is not accepted, verifies **AC-4**, **AC-8**
- Auto exit: no press for 5 minutes ends demo on the next reading, verifies **AC-4**
- Real hidden, then back: a real shading opens during demo overheat, is never sent with the demo flag, and is sent with its true age on the reading after the handover, verifies **AC-5**, **AC-6**
- Handover: real overheat open, then a short press: the first demo reading sends mask 0 with the demo flag, the next sends overheat; on end with real overheat still open, one reading sends mask 0, the next sends real overheat, verifies **AC-6**
- Night: next step is shading while dark: it goes to low output; dark turning on during demo shading moves to low output at the 10 s mark, and on the very same reading when shading is already held; the `dark` flag is the real one throughout, verifies **AC-5**, **AC-7**
- Outputs: `DEMO PANEL CUT` with `>` fits in 16; on a handover reading line 2 shows the step while the LED is off; demo shading opening starts no beep, demo panel cut does; an accepted press sets the click, and a click due during the 3 beeps is not sounded, verifies **AC-8**, **AC-9**
- Self test overlay: in the `uno_selftest` build the overlay is skipped while demo is on or a handover is owed, verifies **AC-5**
- Wrap of `millis()` mid step keeps the right age and the 10 s rule, verifies **AC-3**
- Script: every `demo` frame passes `ReadingPostSchema`, matches the timeline, one bit at a time, ages match the mask, verifies **AC-11**
- Auth: the fake board with a wrong `DEVICE_KEY` gets 401 and opens nothing (unchanged route behaviour), verifies **AC-10**

## Build plan

Tracer Bullet: the first slice takes one demo fault (overheat) from a real press to a demo push on the phone, so the whole chain is proven before the full cycle is filled in.

1. **Thin thread: one press, one demo overheat, end to end.** Wire the button on pin 6 (or a jumper to GND until it arrives); `buttonNext` with debounce, short and long press; `DemoState` with enter and long press end (no 10 s rule yet, one step only); `demoSent` with the demo flag and the handover; `main.cpp` sends from `sent` and keeps `previousSentMask`; `DEMO OVERHEAT` on the LCD; the 40 ms click; Unity tests for the button and enter or end. Prove it: press, see the LCD, LED and beep, a demo overheat push and the dashed card on the phone; long press, "back to normal". Satisfies **AC-1**, **AC-2**, part of **AC-4**, **AC-5**, **AC-6**, part of **AC-8**, **AC-9**, part of **AC-10**.
2. **Full cycle.** The four steps in order with the wrap; the 10 s minimum with the remembered press and remembered end; the 5 minute auto exit; the dark skip; `>` and `DEMO END` on the LCD; Unity tests for every row of the state table, night, real faults hidden and returning, and the `millis()` wrap. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**.
3. **Fake board `demo` scenario.** The timeline in **AC-11**, the scenario list and error message, Vitest over its frames; run it against the local server and check each demo row, push text, card, badge, 3D part and `GET /api/faults?demo=false`. Satisfies **AC-10**, **AC-11**.
4. **Prove on the real board.** Add the button row to `docs/hardware/README.md`; write `verify.md` (wiring, each press through the full chain, quick press, long press, auto exit by waiting, offline by unplugging the ESP32 with demo off); run it with an iPhone and an Android phone. Satisfies **AC-10**, **AC-12**.

## Consequences

**Positive**:
- Every board fault can be shown in under a minute, the same way every time, which makes the defense and the rehearsal repeatable.
- No server, app, database, ESP32 or protocol change, so nothing already built can break; the demo path that specs 0002 to 0007 prepared is finally used.
- Real faults are never saved as demo and demo faults never as real, so the evaluation stays honest.
- The demo logic is pure and tested in `native`, like the fault rules, which gives the testing chapter more evidence.

**Negative / tradeoffs**:
- While demo mode is on, a real fault is not reported (for up to 5 minutes plus 10 s after the last press). A real overheat during a demo is caught only when demo ends.
- Starting demo while a real fault is open sends a "back to normal" push for a fault that is still there, and it reopens as a new row when demo ends. Start the demo with no real fault open.
- Each press sends two pushes (the old fault back to normal, then the new one), so the committee sees a pair per press.
- A quick press waits up to 10 s, which can feel slow; the `>` on the LCD shows it was taken.
- The demo flag is per reading, so an offline fault that starts while demo is on is saved as demo (`board_state.last_demo`). Show offline with demo off.
- Demo values are the real normal sensor values, so a demo fault's `trigger_value` means nothing; the evaluation must filter on `demo`.
- The handover adds one reading (1 s) of delay when a bit changes from real to demo or back.
- The handover rests on that one blank reading reaching the server. The ESP32 posts right away on a `{mask, flags}` change, but after a failed or slow post it keeps only the latest reading, so a lost blank leaves one row that spans real and demo. The real board check in **AC-12** covers the common case; on a bad network, start demo with no real fault open.
- A real fault hidden by demo can end up as two rows (the real row closed at demo start, and a new real row after demo with its true, earlier age), so the two overlap in time.
- A Uno reset during demo silently ends it (state is not kept), which is the safe direction.

**Neutral**:
- The self test build keeps its periodic demo overheat overlay, applied after the demo button logic and skipped while demo is on or a handover is owed; it stays desk only.
- Pin 6 is used; 9, 10 and 13 stay free.
- Offline stays a real gesture (unplug the ESP32), as spec 0008 AC-13 already does; spec 0003's open question is closed without a protocol bump.

## Follow-up

- [ ] Spec 0003 follow-up "Feature 10: offline ... decide between a new `flags` bit and a separate button" is settled here (unplug the ESP32); tick it there when building.
- [ ] Spec 0008 follow-up "Feature 10: the demo overlay must also feed shading, low output and panel cut bits with the demo flag, and must not disturb the `dark` flag" is covered by **AC-3**, **AC-5**, **AC-7**; tick it there when building.
- [ ] `firmware/AGENTS.md` Wiring still says "Demo fault button arrives with feature 10"; it should name the button on pin 6 to GND with `INPUT_PULLUP` (`/sync` owns AGENTS.md).
- [ ] Feature 16 (defense demo run): the demo script should start demo mode with no real fault open, and show offline with demo mode off.
- [ ] Feature 15 (evaluation): leave demo faults out with `demo = false`. A real fault hidden by demo can appear as two overlapping real rows of the same type, so count a detection by its earliest `detected_at` and merge overlapping rows of one type.
- [ ] Feature 11 (fault history): demo rows should keep the dashed demo look in the list, like the card.
