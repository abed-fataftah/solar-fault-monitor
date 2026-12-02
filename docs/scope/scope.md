# Scope: Solar Panel Fault Monitor

A solar panel board (Arduino Uno + sensors + LCD) paired with an ESP32 that sends live readings online, and a mobile web app with a 3D panel view. When something goes wrong (overheating, low output, panel cut, shading, board offline) the phone gets a push notification and the 3D panel lights up the exact part that failed, with the cause. A demo button on the board triggers faults on demand so you can prove the whole chain works in front of the client.

**Build approach:** Tracer Bullet (get one fault working end to end, from the sensor to the phone notification, first; then thicken each part).
**Workflow:** Alpha (after `/develop`, run `/check verify` on the real board and app). The project default level of rigor. `/architect` is the recommended first stop for a feature with a real decision, but skippable when you already know the build. Any feature can carry its own tag (e.g. `· Beta`) to do more or less.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

**What you already have:** the Uno circuit from Tinkercad. TMP36 temperature sensor on A0, solar panel voltage on A1, light sensor (LDR) on A2, current on A3, a knob (potentiometer) standing in for dust on A4, fault LED on pin 8, and a 16x2 LCD on pins 12, 11, 5, 4, 3, 2. The Uno sketch already reads these and shows them on the LCD. The ESP32 is on hand but not wired yet.

**Decided with you:** the Uno keeps reading the sensors and driving the LCD, and the ESP32 sits next to it and only handles WiFi. Readings go through an online server. Alerts are real push notifications plus an in app alert. Faults are proven with real sensor changes plus a physical demo button. The app is Arabic + English. Delivery in 2 to 3 weeks.

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack & architecture | Foundation | in-progress |
| 2 | Coding standards & tooling | Foundation | planned |
| 3 | Data model & message format | Foundation | planned |
| 4 | Design system & UI foundation | Foundation | planned |
| 5 | Uno to ESP32 link | Foundation | planned |
| 6 | Overheat alert, end to end | Slice 1 | planned |
| 7 | Live readings on the phone | Slice 2 | planned |
| 8 | 3D panel with fault highlight | Slice 3 | planned |
| 9 | Low output, shading and offline faults | Slice 4 | planned |
| 10 | Demo fault button | Slice 5 | planned |
| 11 | Fault history log | Slice 6 | planned |
| 12 | Reading charts | Slice 7 | planned |
| 13 | Adjustable limits | Slice 8 | planned |
| 14 | Arabic and English | Slice 9 | planned |

## Foundations

### 1. Stack & architecture
Choose the online server and hosting, how push notifications reach the phone, the 3D library for the app, and how the web app gets installed to the home screen (needed for push, especially on iPhone).
**Done when:** the choices are recorded in a spec, and an empty app and server run locally and deploy to a public HTTPS address.
spec [0001](../specs/0001-stack-architecture/index.md) · code in `apps/`, `packages/shared/`, `firmware/`, `render.yaml`
- [x] Decide the stack (spec): `/architect stack & architecture`
- [ ] Scaffold from the decision: `/develop stack & architecture`
- [ ] Verify it: `/check verify stack & architecture`

### 2. Coding standards & tooling
Capture conventions for the web app, the server, and the two board sketches (Uno and ESP32), then set up formatting and linting.
**Done when:** root `AGENTS.md` reflects the real stack and how to flash each board, and lint/format run clean.
- [ ] Capture conventions + tooling choices: `/audit`

### 3. Data model & message format · needs a decision
What a reading is (voltage, current, wattage, temperature, light, time), what a fault is (type, cause, start, cleared), the saved settings and phone subscriptions, and the exact message format from Uno to ESP32 and from ESP32 to the server.
**Done when:** every later slice (history, charts, limits) fits without changing the format, and one message carries all readings plus the current fault state.
- [ ] Design it (spec): `/architect data model & message format`

### 4. Design system & UI foundation · needs a decision
The visual language: dark, glowing, 3D friendly look, fault colors (ok, warning, critical), alert cards, and a layout that works both left to right and right to left.
**Done when:** `design.md` covers color, type, spacing, alert cards and the 3D scene style, and base components work in both directions on a phone screen.
- [ ] Design it (spec): `/architect design system & UI foundation`

### 5. Uno to ESP32 link · needs a decision
Wire the ESP32 to the Uno so the Uno sends its readings over serial and the ESP32 puts them on WiFi. The Uno runs at 5V and the ESP32 at 3.3V, so the wiring needs a safe level shift (for example a voltage divider) on the line going into the ESP32.
**Done when:** the ESP32 receives every reading the Uno sends, prints it correctly, connects to WiFi, and reconnects on its own after WiFi drops.
- [ ] Design it (spec): `/architect uno to esp32 link`

## Slice 1: Overheat alert, end to end

### 6. Overheat alert, end to end · needs a decision
The thinnest real thread through everything: the temperature goes over the limit, the Uno lights the LED and shows it on the LCD, the ESP32 sends it, the server saves it, and the phone gets a push notification and opens to a simple alert card. This slice is the walking skeleton.
**Done when:** heating the TMP36 past the limit sends a push to the installed app within a few seconds with the cause, and cooling it down clears the fault and sends a "back to normal" notice.
- [ ] Design it (spec): `/architect overheat alert, end to end`

## Slice 2: Live readings

### 7. Live readings on the phone
Show voltage, current, wattage (voltage times current), temperature and light on the phone, updating live, plus a clear online or offline badge for the board.
**Done when:** turning a knob or covering the light sensor changes the number on the phone within a few seconds, and the badge shows when the board stops reporting.
- [ ] Build it: `/develop live readings on the phone`

## Slice 3: 3D panel

### 8. 3D panel with fault highlight · needs a decision
A 3D solar panel you can rotate with your finger. The part tied to the fault glows (cells for shading, junction box for overheat, wiring for panel cut), with a card explaining the cause, and live numbers floating around it.
**Done when:** each fault type lights its own part, the cause card matches the push text, and it runs smoothly on a mid range phone.
- [ ] Design it (spec): `/architect 3D panel with fault highlight`

## Slice 4: More faults

### 9. Low output, shading and offline faults · needs a decision
Add the remaining fault rules: low output or panel cut (little or no voltage or wattage while there is plenty of light), shading (light sensor shows the panel is covered or it is night), and board offline (no reading for a while). The light sensor is what tells a broken panel apart from a shaded one.
**Done when:** each fault is detected on its own with the right cause, shading never shows as "broken", and each one pushes, shows on the 3D panel, and clears.
- [ ] Design it (spec): `/architect low output, shading and offline faults`

## Slice 5: Demo button

### 10. Demo fault button · needs a decision
A push button on the breadboard that cycles through the fault types on demand, so you can show every alert to the client without heating or breaking anything. The app marks these as test faults.
**Done when:** each press triggers the next fault type through the full chain (LCD, LED, push, 3D highlight), a long press returns to normal, and the app labels it as a demo.
- [ ] Design it (spec): `/architect demo fault button`

## Slice 6: Fault history

### 11. Fault history log
A list of past faults with type, cause, when it started, and when it cleared.
**Done when:** every fault (real or demo) appears with start and clear times, newest first, and tapping one shows its details.
- [ ] Build it: `/develop fault history log`

## Slice 7: Charts

### 12. Reading charts · needs a decision
Charts of voltage, wattage, temperature and light over recent hours, with fault moments marked.
**Done when:** you can pick a time range, the charts load on a phone without lag, and faults show as marks on the lines.
- [ ] Design it (spec): `/architect reading charts`

## Slice 8: Adjustable limits

### 13. Adjustable limits · needs a decision
Change the fault limits (overheat temperature, low output level, shading light level, offline time) from the app instead of in code. The open decision is where the check runs: on the board (so the LCD and LED stay right) or on the server, and how new limits reach the board.
**Done when:** changing a limit in the app takes effect on the next reading, the board and phone agree on the fault, and limits survive a restart.
- [ ] Design it (spec): `/architect adjustable limits`

## Slice 9: Languages

### 14. Arabic and English
A language switch for every screen and notification, with Arabic shown right to left.
**Done when:** every label, fault cause and push text exists in both languages, the choice is remembered, and Arabic lays out right to left with no broken spacing.
- [ ] Build it: `/develop arabic and english`

## Deferred
Out of scope for the current build pass, kept so the plan stays honest.
- **Dust and overcurrent faults**: the A3 and A4 sensors are wired; add their fault rules later · needs a decision
- **Login**: only the owner can open the app · needs a decision
- **More than one board**: several panels in one app · needs a decision

## Legend

**The decision box.** Every feature carries exactly one, the sub-task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

**Feature lifecycle**: the scope updates as a feature moves; each row is what it shows and who sets it:

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | **`/architect` at spec capture** | `Design it` ticked; spec linked; `Build it: /develop <feature>` + **2 to 5 milestones**; the tier's closing boxes (`Verify it` Alpha+, `Test it` Beta+, `Review it` + `Document it` GA); any surfaced follow-up enrolled |
| `in-progress` (building) | `/develop` | milestone sub-boxes tick one by one; code pointer filled |
| `in-progress` (verified) | `/check verify` | `Build it` + milestones ticked; `Verify it` ticked |
| `done` | **you, when you decide it is** (any skill sets it when you say so); `/sync` reconciles | boxes you ran ticked, skipped ones marked skipped; the tier's last stage (`Prototype` → after `/develop`; `Alpha` → after `/check verify`; `Beta`/`GA` → after `/test`) is the suggested point to call it done; `/sync` captures conventions |

- **Next step** = the first unticked box (always a command or a tracked milestone).
- **needs a decision** = run `/architect` first; otherwise straight to `/develop` (or `/audit` for standards & tooling). The tag drops once the spec is captured.
- **Atomic build tasks live in the spec's `## Build plan`, not here**: the scope carries only the milestone rollup.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (pre-workflow) and `dropped` (de-scoped, kept for history).
- **Approach tag** beside a heading (e.g. `· Facade`) overrides the project default for that feature; no tag = inherits it.
- **Workflow tier tag** beside a heading (e.g. `· GA`, `· Prototype`) sets that one feature's rigor above or below the project default; no tag inherits the default. It decides the feature's check boxes and each skill's next suggestion.
- **Workflow** (header line) is the project default, what runs after `/develop`: **Prototype** = nothing (trust develop's own build time self check); **Alpha** = `/check verify`; **Beta** = `/check verify` then `/test`; **GA** = adds a fresh model `/check review` then `/document`. A feature built on an unratified decision (an `Assumed` spec) stays flagged, but that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
