# 0012. Fault detection evaluation: rationale

## Context

Feature 15 must produce the numbers for the results chapter of a solo graduation project: detection rate per fault type (real and demo), false alarms (above all shading read as broken), and typical and worst alert time from the sensor change to the push on the phone. They must be rerunnable from saved history. The committee judges this evidence, so every number has to be defensible: how each trial was caused, what counted as correct, and what was left out and why.

The system already records most of the alert chain on each fault row: `detected_at` (the Uno's decision, backdated by the age it reports; for offline, the server's last seen plus the window), `opened_at` (server receipt), `push_sent_at` (first push accepted by the push service) and `cleared_at`, plus the `demo` flag. Faults are never pruned. Three facts are missing. The first is the ground truth: what you meant to cause. Without it, detection rate and false alarms cannot be computed. The second is when you caused it. The third is when a phone actually showed the alert.

Forces:
- One person runs every trial, often holding a hair dryer or a sheet, so recording must take a single key press.
- Times from different clocks (laptop, phone, server) do not line up reliably; the fault times use the server's Node clock.
- The demo button always starts at overheat and hands over from step to step (spec 0009), so demo faults cannot start from a clean state one type at a time.
- Overheat detection includes heat up physics (seconds of hair dryer) that says nothing about the software.
- The evaluation runs against the deployed Render free service and Neon, the system you will defend, in a 2 to 3 week window.
- Root `AGENTS.md`: functional core, Zod at every edge, typed results, env validated at boot, folder by feature.

## Options considered

### Option 1: Spreadsheet plus a join script

You log expected type and wall clock time per trial in a spreadsheet; a script reads the fault history and joins by time. Phone delivery is stopped at `push_sent_at`.

**Pros**:
- Almost no new code; no schema change.

**Cons**:
- Wall clock and typing errors move the stimulus time by seconds, larger than the system's own latency.
- The last hop (Apple or Google delivery) is not measured, and false alarm windows are hand drawn.

### Option 2: Server scored evaluation log, laptop runner, phone receipts (chosen)

Sessions and runs are stored with server stamped marks; each phone posts a receipt when it shows a push; one pure scorer computes everything on read; a readline runner guides the trials and a report script writes the tables.

**Pros**:
- One clock for every mark; one tested scoring function for the live view and the report; true end to end per phone.
- Guided runs keep about 70 trials consistent and counted.

**Cons**:
- The most code: four tables, twelve routes, two scripts, dispatcher and service worker changes.
- A public receipt route, and a dependency on the service worker being allowed to fetch during a push.

### Option 3: Hidden evaluation page in the app

The same data model, but trials are marked from a page in the PWA instead of a laptop script.

**Pros**:
- No laptop needed at the board; the phone already has the app open.

**Cons**:
- The UI needs both languages, RTL and the design system, which is extra work for a page no user sees.
- Tapping a phone while handling the stimulus is awkward, and the phone under test would also be the marking device.

### Option 4: Video stopwatch

Film the board and the phones together for every trial and read times frame by frame.

**Pros**:
- Very convincing visually; it measures what the human sees.

**Cons**:
- Hours of manual frame reading for 70 trials; it is not rerunnable from saved history, which the done line requires.

## Rationale

The done line requires results rerunnable from saved history, and the committee will question the measurement method. Both point to raw facts on one clock plus deterministic scoring, which is Option 2. Option 1 fails on clock trust and leaves out the last hop. Option 4 cannot be rerun. Option 3 puts the marking device in the system under test and costs a bilingual UI.

Choices within Option 2, each confirmed with you:
- **Server marks, not laptop or phone clocks.** All times come from the server's Node clock. The receipt's arrival time is used instead of the phone's clock (this overstates delivery by one small upload), and the stimulus mark carries one laptop to Render hop (about 0.1 to 0.3 s).
- **Headline alert time starts at `detected_at`.** Overheat heat up and the 3 reading confirm would otherwise dominate the totals. Stimulus to detection is still reported in its own column, so nothing is hidden.
- **Computed outcomes.** Stored outcomes would drift from the rules and would not be truly "rerun from history".
- **Sessions with exclusion, and quiet runs in one runs table.** Bad sittings stay visible but out of the numbers. One list feeds the matching and false alarm logic.
- **Demo cycle mode.** It follows the button's real behaviour: handover as the clear, and only the previous demo step allowed at the next start. This avoids special casing an unmarked overheat.
- **Windows** (60 s detect, offline limit + 60 s; clear 60 s, overheat 180 s, offline 120 s). They are sized to the physics (LM35 cooling, ESP32 boot plus WiFi plus TLS) and saved per run, so the report states them.
- **`EVAL_KEY`, off by default.** It keeps the board key off the laptop and leaves a deploy without it unchanged.
- **Receipts only during an open session.** This caps what the public route can write.
- **`node:readline/promises`.** Enter timing is all the runner needs, so it adds no dependency.
- **Markdown and CSV.** These paste straight into the report, and you can chart the CSVs in Excel or Word.

Decided at write time (no input needed):
- **Matching** uses `opened_at` (the server clock, like the marks), not `detected_at`. The board's backdated age can place `detected_at` slightly before a late Enter press, which would wrongly drop a real detection. Runner up: `detected_at`, rejected for that reason.
- **Faults between runs** are listed, not counted. You are moving things between trials, so counting them would blame the system for your setup. Runner up: count them, rejected as unfair to the system.
- **Statistics**: median as "typical", max as "worst", plus n, min and mean. With n = 10 a 95th percentile means nothing.

### Changed after the cross check (2026-12-05)

An independent review on another model found gaps, and you approved every recommended fix:
- **Per phone send records.** `push_sent_at` is one value per fault, set on the first accepted send to any phone, with a retry 5 s later. Per phone delivery and receipt coverage therefore need a `push_sends` row per attempt, plus `platform` on subscriptions.
- **Demo chain rules.** A demo press before the 10 s hold is only remembered (spec 0009 AC-3). The runner therefore enforces 12 s between presses. A chained start ends the previous trial and starts the next one on one mark. A broken chain asks for a fresh cycle. Demo cycles are refused in the dark. Demo clearing is reported as handover time.
- **More outcomes, so no case is counted twice.** New outcomes: `late`, `wrong_mode`, `early`, plus `invalid` runs. Extra faults in trials are kept apart from quiet run false alarms, and a reopen after the clear is counted on its own. Ties are broken by type order.
- **Labels and windows.** Offline stages are relabelled offline timeout and timer delay. The overheat detection window is now 180 s.
- **Report.** It leaves out open data, adds a Wilson 95% interval and a 3 ÷ hours bound for zero false alarms, warns when limits differ, and lists each quiet false alarm with its values.
- **Runner and server.** New `GET /api/eval/state` for resume. Runs start only under the session's limits. The runner watches `/api/health` `bootedAt` for restarts. The service worker receipt has a 5 s timeout, and the payload fields are optional.
