# Scope: Solar Panel Fault Monitor

A solar panel board (Arduino Uno + sensors + LCD) paired with an ESP32 that sends live readings online, and a mobile web app with a 3D panel view. When something goes wrong (overheating, low output, panel cut, shading, board offline) the phone gets a push notification and the 3D panel lights up the exact part that failed, with the cause. A demo button on the board triggers faults on demand so you can prove the whole chain works in front of the graduation committee.

**Context:** this is a graduation project, built solo. Besides a working system, the committee will want evidence that the fault detection is correct and a defense demo that runs reliably, so the plan ends with an evaluation phase whose numbers feed your report.

**Build approach:** Tracer Bullet (get one fault working end to end, from the sensor to the phone notification, first; then thicken each part).
**Workflow:** Alpha (after `/develop`, run `/check verify` on the real board and app). The project default level of rigor. The fault logic features (6, 9, 10) are tagged `· Beta` so they also get automated tests, which give your testing chapter real evidence. `/architect` is the recommended first stop for a feature with a real decision, but skippable when you already know the build. Any feature can carry its own tag (e.g. `· Beta`) to do more or less.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

**What you already have:** the Uno circuit from Tinkercad. TMP36 temperature sensor on A0, solar panel voltage on A1, light sensor (LDR) on A2, current on A3, a knob (potentiometer) standing in for dust on A4, fault LED on pin 8, and a 16x2 LCD on pins 12, 11, 5, 4, 3, 2. The Uno sketch already reads these and shows them on the LCD. The ESP32 is on hand but not wired yet.

**Decided with you:** the Uno keeps reading the sensors and driving the LCD, and the ESP32 sits next to it and only handles WiFi. Readings go through an online server. Alerts are real push notifications plus an in app alert. Faults are proven with real sensor changes plus a physical demo button. The app is Arabic + English. The system must be finished in 2 to 3 weeks, before the report and defense, so charts and adjustable limits are stretch work, built only if the core and the evaluation are done.

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack & architecture | Foundation | in-progress |
| 2 | Coding standards & tooling | Foundation | done |
| 3 | Data model & message format | Foundation | in-progress |
| 4 | Design system & UI foundation | Foundation | in-progress |
| 5 | Uno to ESP32 link | Foundation | in-progress |
| 6 | Overheat alert, end to end | Slice 1 | in-progress |
| 7 | Live readings on the phone | Slice 2 | in-progress |
| 8 | 3D panel with fault highlight | Slice 3 | in-progress |
| 9 | Low output, shading and offline faults | Slice 4 | in-progress |
| 10 | Demo fault button | Slice 5 | in-progress |
| 11 | Fault history log | Slice 6 | in-progress |
| 14 | Arabic and English | Slice 7 | in-progress |
| 15 | Fault detection evaluation | Evaluation | in-progress |
| 16 | Defense demo run | Evaluation | planned |
| 12 | Reading charts | Stretch | in-progress |
| 13 | Adjustable limits | Stretch | in-progress |

## Foundations

### 1. Stack & architecture
Choose the online server and hosting, how push notifications reach the phone, the 3D library for the app, and how the web app gets installed to the home screen (needed for push, especially on iPhone).
**Done when:** the choices are recorded in a spec, and an empty app and server run locally and deploy to a public HTTPS address.
spec [0001](../specs/0001-stack-architecture/index.md) · code in `apps/`, `packages/shared/`, `firmware/`, `render.yaml`
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Scaffold from the decision: `/develop stack & architecture`
- [ ] Verify it: `/check verify stack & architecture`

### 2. Coding standards & tooling
Capture conventions for the web app, the server, and the two board sketches (Uno and ESP32), then set up formatting and linting.
**Done when:** root `AGENTS.md` reflects the real stack and how to flash each board, and lint/format run clean.
code in `.oxlintrc.json`, `.prettierrc.json`, `.github/workflows/ci.yml`, root `package.json`
- [x] Capture conventions + tooling choices: `/audit`
- [x] Install the tooling: `/develop tooling`

### 3. Data model & message format
What a reading is (voltage, current, wattage, temperature, light, time), what a fault is (type, cause, start, cleared), the saved settings and phone subscriptions, and the exact message format from Uno to ESP32 and from ESP32 to the server.
**Done when:** every later slice (history, charts, limits) fits without changing the format, and one message carries all readings plus the current fault state.
spec [0002](../specs/0002-data-model-message-format/index.md) · code in `packages/shared/src/`, `apps/server/src/db/`, `apps/server/drizzle/`, `apps/server/src/readings/prune.ts`, `firmware/*/include/protocol.h`
- [x] Design it (spec): `/architect data model & message format`
- [x] Build it: `/develop data model & message format`
  - [x] Board contract in `packages/shared`: fault table, `ReadingPostSchema`, serial reference parser, golden fixtures, tests (AC-1 to AC-4, AC-7)
  - [x] App contract in `packages/shared`: DTOs, SSE events, history and push bodies, `isOnline`, `formatValue` (AC-7, AC-8)
  - [x] Database: Drizzle schema, first migration with seeds, applied to the Neon dev branch (AC-5, AC-6)
  - [x] Daily prune job and both firmware `protocol.h` headers (AC-9, AC-1)
- [x] Verify it: `/check verify data model & message format`

### 4. Design system & UI foundation
The visual language: dark, glowing, 3D friendly look, fault colors (ok, warning, critical), alert cards, and a layout that works both left to right and right to left.
**Done when:** `design.md` covers color, type, spacing, alert cards and the 3D scene style, and base components work in both directions on a phone screen.
spec [0004](../specs/0004-design-system-ui-foundation/index.md) · code in `apps/web/src/ui/`, `apps/web/src/i18n/`, `apps/web/design.md`, `packages/shared/locales/`
- [x] Design it (spec): `/architect design system & UI foundation`
- [x] Build it: `/develop design system & UI foundation`
  - [x] Thin thread: Tailwind v4, shadcn on Radix, theme colours, bundled Rubik, synchronous i18next, `Button` and `LanguageButton` on the dev only `/ui` showcase in both directions (AC-2, AC-8, AC-9)
  - [x] Full tokens and guards: type, layout, radii, glow, motion and keyframes, `tokens.ts`, `motion.ts`, icons; Vitest drift, contrast, locale parity and source scan tests (AC-1, AC-3, AC-4, AC-6)
  - [x] Components: `AppShell`, badges, switch, value tiles, skeleton, tab bar, fault card with `faultPart`, cause sheet, toast, every state in both directions (AC-5, AC-6, AC-7, AC-8, AC-10)
  - [x] Record and wire in: `apps/web/design.md`, manifest and `theme-color`, font precache, root screen on the theme (AC-2, AC-9, AC-11, AC-12)
- [ ] Verify it: `/check verify design system & UI foundation`

### 5. Uno to ESP32 link
Wire the ESP32 to the Uno so the Uno sends its readings over serial and the ESP32 puts them on WiFi. The Uno runs at 5V and the ESP32 at 3.3V, so the wiring needs a safe level shift (for example a voltage divider) on the line going into the ESP32.
**Done when:** the ESP32 receives every reading the Uno sends, prints it correctly, connects to WiFi, and reconnects on its own after WiFi drops.
spec [0003](../specs/0003-uno-esp32-link/index.md) · code in `firmware/uno/`, `firmware/esp32/`
- [x] Design it (spec): `/architect uno to esp32 link`
- [ ] Build it: `/develop uno to esp32 link`
  - [ ] Wire and thin thread: divider and power, Uno `R` line from the real sensors, ESP32 reader task, first HTTPS post over TLS (404 until feature 6) (AC-1, AC-2, AC-6, AC-7, AC-10)
  - [ ] ESP32 hardening: posting rules, sessions and counters, WiFi retry and restart, status LED (AC-6 to AC-11)
  - [ ] Uno complete: calibration, config line, LCD, LED and buzzer, `uno_selftest` build, 10 minute soak (AC-2 to AC-7)
- [ ] Verify it: `/check verify uno to esp32 link`

## Slice 1: Overheat alert, end to end

### 6. Overheat alert, end to end · Beta
The thinnest real thread through everything: the temperature goes over the limit, the Uno lights the LED and shows it on the LCD, the ESP32 sends it, the server saves it, and the phone gets a push notification and opens to a simple alert card. This slice is the walking skeleton.
**Done when:** heating the TMP36 past the limit sends a push to the installed app within a few seconds with the cause, and cooling it down clears the fault and sends a "back to normal" notice.
spec [0005](../specs/0005-overheat-alert-end-to-end/index.md) · code in `firmware/uno/`, `apps/server/src/readings/`, `apps/server/src/push/`, `apps/server/src/faults/`, `apps/server/scripts/`, `apps/web/src/alerts/`, `apps/web/src/sw.ts`, `packages/shared/src/`
- [x] Design it (spec): `/architect overheat alert, end to end`
- [ ] Build it: `/develop overheat alert, end to end`
  - [x] Thin thread: fake board posts, readings route opens and clears faults, first push to one installed phone (AC-15, partly AC-4, AC-6, AC-7, AC-9, AC-11, AC-12)
  - [x] Real board: `stepFaults` overheat rule at 50 °C, LCD fault text, native Unity tests in CI (AC-1, AC-2, AC-3, AC-16)
  - [x] Server complete: duplicates, worst value, push to every subscriber with retry and cleanup, Arabic text, boot push, unsubscribe, fault detail route, Vitest and DB tests (AC-4 to AC-10)
  - [x] App complete: router and query, alert card page with polling, notification tap, every alerts switch state, locale keys (AC-11, AC-12, AC-13)
  - [ ] Prove it: hair dryer on the real board to an iPhone and an Android phone, timing under 10 s (AC-14)
- [ ] Verify it: `/check verify overheat alert, end to end`
- [x] Test it: `/test overheat alert, end to end`

## Slice 2: Live readings

### 7. Live readings on the phone
Show voltage, current, wattage (voltage times current), temperature and light on the phone, updating live, plus a clear online or offline badge for the board.
**Done when:** turning a knob or covering the light sensor changes the number on the phone within a few seconds, and the badge shows when the board stops reporting.
spec [0006](../specs/0006-live-readings-on-the-phone/index.md) · code in `apps/server/src/live/`, `apps/server/src/offline/`, `apps/web/src/live/`, `packages/shared/locales/`
- [x] Design it (spec): `/architect live readings on the phone` (ratified 2026-12-04)
- [x] Build it: `/develop live readings on the phone`
  - [x] Server: snapshot route, SSE stream with heartbeat, reading and fault fan out (AC-1, AC-2, AC-4)
  - [x] Offline timer: boot grace window, open on silence, clear on next reading, push and events (AC-3, AC-5)
  - [x] App: Live screen on the snapshot, stream into the query cache, badges, stale tiles, status line (AC-1 to AC-4, AC-7)
  - [x] Reconnecting: `ping` event, 45 s watchdog, Reconnecting badge and stale tiles while the phone's link is down (AC-6)
- [ ] Verify it: `/check verify live readings on the phone`

## Slice 3: 3D panel

### 8. 3D panel with fault highlight
A 3D solar panel you can rotate with your finger. The part tied to the fault glows (cells for shading, junction box for overheat, wiring for panel cut), with a card explaining the cause, and live numbers floating around it.
**Done when:** each fault type lights its own part, the cause card matches the push text, and it runs smoothly on a mid range phone.
spec [0007](../specs/0007-3d-panel-fault-highlight/index.md) · code in `apps/web/src/panel3d/`, `apps/web/src/live/`, `apps/web/src/ui/fault-chip.tsx`, `apps/web/src/alerts/fault-page.tsx`, `apps/web/vite.config.ts`, `packages/shared/locales/`
- [x] Design it (spec): `/architect 3D panel with fault highlight`
- [ ] Build it: `/develop 3D panel with fault highlight`
  - [x] Thin thread: one stream for Live and 3D panel (layout route), the lazy scene on `/panel` with the junction box lit from a fake board overheat (AC-1, AC-9, AC-10)
  - [x] Focus and labels: chips, focused card and cause sheet, spherical camera moves, controls and buttons, auto focus, `?fault` and "Show on 3D panel", pinned live labels with stale rules (AC-2 to AC-7, AC-12)
  - [x] Robust and wide: WebGL fallback and context loss recovery, precache limit and chunk budget, laptop split on Live (AC-7, AC-8, AC-10, AC-11)
  - [ ] Finish and prove: strings in both languages, showcase states, Vitest for the panel model and camera, tuning on the phones and projector recorded in `design.md`, `verify.md` steps (AC-1, AC-3 to AC-6, AC-11, AC-12)
- [ ] Verify it: `/check verify 3D panel with fault highlight`

## Slice 4: More faults

### 9. Low output, shading and offline faults · Beta
Add the remaining fault rules: low output or panel cut (little or no voltage or wattage while there is plenty of light), shading (light sensor shows the panel is covered while it is not night; night is a normal "dark" state, never a fault, per spec 0002), and board offline (no reading for a while). The light sensor is what tells a broken panel apart from a shaded one.
**Done when:** each fault is detected on its own with the right cause, shading never shows as "broken", and each one pushes, shows on the 3D panel, and clears.
spec [0008](../specs/0008-low-output-shading-offline/index.md) · code in `firmware/uno/`, `apps/server/scripts/fake-board.ts`
- [x] Design it (spec): `/architect low output, shading and offline faults`
- [ ] Build it: `/develop low output, shading and offline faults`
  - [ ] Thin thread: shared rule helper, dark flag, shading with the sudden drop check, `SHADED` and `NIGHT` on the LCD, `shading` and `night` fake board scenarios, proven with a sheet and a cup on the real board (AC-1 to AC-4, AC-7, AC-12, AC-13)
  - [x] Panel cut and low output: bright gate, cut and shade precedence, night clear, LCD text, Unity tests (AC-5 to AC-9)
  - [x] Board outputs and fake board: LCD rotation, buzzer on critical faults only, `low`, `cut`, `mixed` and `offline` scenarios with Vitest (AC-9, AC-10, AC-12)
  - [ ] Calibrate and prove: desk calibration with the panel and load, real limits in `limits.h`, `verify.md`, all five faults end to end on iPhone and Android (AC-11, AC-13)
- [ ] Verify it: `/check verify low output, shading and offline faults`
- [x] Test it: `/test low output, shading and offline faults`

## Slice 5: Demo button

### 10. Demo fault button · Beta
A push button on the breadboard that cycles through the fault types on demand, so you can show every alert to the committee without heating or breaking anything. The app marks these as test faults.
**Done when:** each press triggers the next fault type through the full chain (LCD, LED, push, 3D highlight), a long press returns to normal, and the app labels it as a demo.
spec [0009](../specs/0009-demo-fault-button/index.md) · code in `firmware/uno/`, `apps/server/scripts/fake-board.ts`
- [x] Design it (spec): `/architect demo fault button`
- [ ] Build it: `/develop demo fault button`
  - [x] Thin thread: button on pin 6, one press to a demo overheat push and back, handover, click (AC-1, AC-2, AC-4 to AC-6, AC-8 to AC-10)
  - [x] Full cycle: four steps with wrap, 10 s minimum with remembered presses, auto exit, night skip, `>` and `DEMO END` on the LCD, Unity tests (AC-3 to AC-8)
  - [x] Fake board `demo` scenario with Vitest, checked against the local server and app (AC-10, AC-11)
  - [ ] Prove on the real board: hardware README row, `verify.md`, iPhone and Android, offline by unplug with demo off (AC-10, AC-12)
- [ ] Verify it: `/check verify demo fault button`
- [x] Test it: `/test demo fault button`

## Slice 6: Fault history

### 11. Fault history log
A list of past faults with type, cause, when it started, and when it cleared.
**Done when:** every fault (real or demo) appears with start and clear times, newest first, and tapping one shows its details.
spec [0010](../specs/0010-fault-history-log/index.md) · code in `apps/web/src/history/`, `apps/server/src/faults/`
- [x] Design it (spec): `/architect fault history log`
- [x] Build it: `/develop fault history log`
  - [x] Thin thread: `GET /api/faults` with store `listFaults` and Vitest route tests, `/history` under the live layout showing the first page as tappable rows (AC-1, AC-2)
  - [x] Rows and days: `HistoryRow` tones and meta line, day groups with sticky headers, day unit in `formatDuration`, `/ui` showcase (AC-3, AC-4, AC-11, AC-12)
  - [x] Paging, states and demo switch: "Load more", empty, loading and error states, remembered switch with `demo=false` (AC-5, AC-6, AC-8, AC-9)
  - [x] Live and detail: refetch on each fault event ahead of the snapshot check, fault page details list and "Back to history", both locales, proven with the fake board `demo` scenario (AC-7, AC-10, AC-12)
- [ ] Verify it: `/check verify fault history log`

## Slice 7: Languages

### 14. Arabic and English
A language switch for every screen and notification, with Arabic shown right to left.
**Done when:** every label, fault cause and push text exists in both languages, the choice is remembered, and Arabic lays out right to left with no broken spacing.
spec [0011](../specs/0011-remembered-language-arabic-review/index.md) · code in `apps/web/src/i18n/`, `packages/shared/locales/`
- [x] Design it (spec): `/architect arabic and english`
- [x] Build it: `/develop arabic and english`
  - [x] Remembered choice: `solar.lang` in `localStorage`, saved on tap only, read before first render, push follows it (AC-1 to AC-4)
  - [x] Leftover English and the guard: `app.title` tab title, bilingual service worker fallback, wider right to left source scan (AC-5, AC-6, AC-10)
  - [x] Arabic review: you approve the table in spec 0011's `rationale.md`, then apply it, drop `_draft`, add `ar.reviewed.json` and its test (AC-7 to AC-9)
  - [x] Right to left pass on every screen at 390 px and the projector, `verify.md` steps (AC-11)
- [ ] Verify it: `/check verify arabic and english`

## Evaluation (for the report and defense)

### 15. Fault detection evaluation
Measure how well the system works, so your results chapter has real numbers: run each fault type (real and demo) several times, record whether it was caught with the right cause, count false alarms (especially shading read as broken), and time each alert from the sensor change to the push on the phone.
**Done when:** a results table shows detection rate per fault type, false alarm count, and typical and worst alert time, and you can rerun it from the saved fault history.
spec [0012](../specs/0012-fault-detection-evaluation/index.md) · code in `apps/server/src/eval/`, `apps/server/scripts/eval.ts`, `apps/server/scripts/eval-report.ts`
- [x] Design it (spec): `/architect fault detection evaluation`
- [ ] Build it: `/develop fault detection evaluation`
  - [x] Thin thread: migration, eval key, state, session and run routes, `score.ts` detection and clearing, bare runner on the fake board (AC-1 to AC-3, AC-6, AC-7, AC-11, AC-12)
  - [x] Per phone sends and receipts: subscription platform, `push_sends` in the dispatcher, receipt route, service worker receipt, per phone stages and coverage (AC-9 to AC-12)
  - [x] Every run kind: start guards, chained demo cycle, invalidate, extra faults and false alarms, full runner with quiet runs and the demo countdown (AC-3 to AC-6, AC-8, AC-12)
  - [ ] Report: report route and `eval:report` writing `docs/evaluation/`, deploy with `EVAL_KEY`, dry run on iPhone and Android (AC-1, AC-10, AC-11, AC-13)
  - [ ] Run the evaluation: sessions until the plan is met, commit the results and the methods note (AC-13, AC-14)
- [ ] Verify it: `/check verify fault detection evaluation`

### 16. Defense demo run
A rehearsed demo that shows every fault through the full chain (LCD, LED, push, 3D highlight) and survives a bad venue network.
**Done when:** the demo runs start to finish twice in a row in under about 10 minutes, push works on a real iPhone (iOS 16.4 or later, installed to the Home Screen) and a real Android phone, and a backup video plus a phone hotspot plan are ready.
- [ ] Write the demo script (which fault, in what order, what to say)
- [ ] Rehearse on real iPhone and Android with the deployed app
- [ ] Record the backup video and test the hotspot plan

## Stretch (only if time allows)

### 12. Reading charts
Charts of voltage, wattage, temperature and light over recent hours, with fault moments marked. Stretch: build only after the evaluation phase is done.
**Done when:** you can pick a time range, the charts load on a phone without lag, and faults show as marks on the lines.
spec [0013](../specs/0013-reading-charts/index.md) · code in `apps/server/src/charts/`, `apps/web/src/charts/`, `packages/shared/src/api/series.ts`
- [x] Design it (spec): `/architect reading charts`
- [ ] Build it: `/develop reading charts`
  - [x] Thin thread: shared series types, `GET /api/readings/series` with Vitest route tests, Charts tab with one live temperature chart on 1 h (AC-1, AC-3)
  - [x] Four charts: all four metrics, min to max area, gaps, y domains and ticks, range picker with the remembered range (AC-3, AC-4, AC-5)
  - [x] Faults, limits and night: tappable fault bands, "Back to charts", limit lines, night shading (AC-2, AC-6, AC-7, AC-8)
  - [x] Live and crosshair: 1 h fold with exact sums, 15 s tick, refetch rules, crosshair readout with touch and keyboard (AC-9, AC-10)
  - [ ] States and polish: loading, empty, error, both locales, `/ui` showcase, payload and timing measured on a real phone (AC-11, AC-12, AC-13)
- [ ] Verify it: `/check verify reading charts`

### 13. Adjustable limits
Change the fault limits (overheat temperature, low output level, shading light level, offline time) from the app instead of in code. Stretch: if skipped, limits stay in the Uno sketch (spec 0001 already plans for that), which is fine to explain in your report. Decided: the board keeps the check; limits ride back in the post response, over a new ESP32 → Uno wire on pin 9, and the Uno keeps them in EEPROM. Build it after the evaluation runs (feature 15), since it reflashes both boards.
**Done when:** changing a limit in the app takes effect on the next reading, the board and phone agree on the fault, and limits survive a restart.
spec [0014](../specs/0014-adjustable-limits/index.md) · code in `packages/shared/src/limits/`, `apps/server/src/limits/`, `apps/web/src/limits/`, `firmware/uno/`, `firmware/esp32/src/poster.cpp`
- [x] Design it (spec): `/architect adjustable limits`
- [ ] Build it: `/develop adjustable limits`
  - [ ] Thin thread: shared limits contract and `L` line, migration, `GET`/`PUT /api/limits` with the admin key, limits in the post response, ESP32 forward, Uno applies on pin 9 (proven with `curl` and the LCD) (AC-1 to AC-7, AC-14) · code built, waiting on the wire and the `curl` plus LCD proof
  - [x] Limits screen: gear on Live, `/limits` form with steppers, applied/waiting badges, admin key flow, SSE `limits` event (AC-10 to AC-13)
  - [x] Thicken: Uno EEPROM, live offline time, drift test against `limits.h`, both locales and `/ui` showcase, wiring docs (AC-2, AC-8, AC-9, AC-15)
  - [ ] Prove it on the real board: deploy, the AC-16 desk run (AC-16)
- [ ] Verify it: `/check verify adjustable limits`

## Deferred
Out of scope for the current build pass, kept so the plan stays honest.
- **Dust and overcurrent faults**: the A3 and A4 sensors are wired; add their fault rules later · needs a decision
- **Login**: only the owner can open the app · needs a decision
- **More than one board**: several panels in one app · needs a decision
- **Guided install screen**: iPhone Share then "Add to Home Screen" steps and Android's native install prompt; feature 6 ships only a one line hint · from spec 0005
- **Rate limiting the public read routes**: snapshot, stream and fault history are open to anyone with the link; `limit` is capped at 100 but nothing limits request rate · from spec 0010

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
