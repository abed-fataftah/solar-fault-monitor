# 0009. Demo fault button: rationale

## Context

The defense has to show every fault going through the whole chain (LCD, LED, buzzer, push, 3D highlight) in front of the committee, in a few minutes, in a room you do not control. Raising real faults on demand is slow or risky: heating the LM35 takes time and cools slowly, shading needs the lamp and a sudden drop, panel cut needs a lead pulled, and low output needs the panel covered while the light sensor stays bright. Any of these can misfire under venue lighting. A physical button that shows faults on demand removes that risk, but it must never weaken the evidence the project rests on.

Most of the path already exists. Spec 0002 reserved `flags` bit 1 for demo, gave every fault row a `demo` column read from the opening reading, and said demo faults keep normal sensor values and use the `causeDemo` text. Specs 0004 to 0007 draw demo faults with a dashed card, a demo prefix and a Demo badge. What is missing is the Uno behaviour: the button, how presses map to faults, how long each lasts, how demo mode ends, and how real faults behave meanwhile.

The forces are mostly about honesty and reliability. The demo flag is per reading, so anything sent with it is saved as demo; a real fault sent during demo mode would vanish from the evaluation, and a demo fault without the flag would pollute it. Spec 0002 also fixes two rules every fault obeys: a fault stays open at least 10 s (the server has no debounce), and shading never opens at night. The link is one way (Uno to ESP32), so the Uno cannot pause the ESP32 to show offline. The Uno has 2 KB of RAM and a non blocking loop, and the build is solo with two to three weeks in total.

Leaving it undecided means the defense depends on live sensor tricks, and the "Done when" of scope row 10 cannot be met.

## Options considered

### Option 1: Demo state machine on the Uno that replaces what is sent (chosen)

A small pure state machine owns the demo step and timing. At each reading its output replaces the real fault state for sending and for the board outputs, while the real rules keep running underneath on real values. Offline is shown by unplugging the ESP32.

**Pros**:
- Exactly one clearly labelled demo fault at a time, with the same 10 s minimum as real faults.
- No server, app, database, ESP32 or protocol change; it uses the path specs 0002 to 0007 prepared.
- Real faults are never saved as demo, and they return with their true ages when demo ends.
- Pure and testable in `native`, like the fault rules.

**Cons**:
- Real faults are hidden while demo mode is on (capped by the 5 minute auto exit).
- Needs a handover reading so a fault row never changes from real to demo, which is one more rule to test.

### Option 2: Inject fake sensor values into the real rules

The button pushes fake values (a high temperature, a light drop, zero volts) into `stepFaults`, so the real rules detect the fault.

**Pros**:
- Exercises the real rules, including the 3 reading confirm and the shading drop check.
- No separate demo logic for outputs: everything flows through the normal path.

**Cons**:
- The sent values are fake, so the saved readings carry invented numbers next to real ones, which muddies the evaluation data.
- Each fault needs a believable value story (shading needs a bright reading then a drop within 10 s; low output needs bright light with weak power), which is as much code as Option 1 and easier to get wrong.
- Real readings must be replaced, which hides real faults just the same.

### Option 3: Real and demo faults sent together

The demo step is ORed onto the real mask; real rules keep reporting.

**Pros**:
- Simplest code: one OR and the demo flag.
- Real faults are never hidden.

**Cons**:
- The demo flag is per reading, so a real fault that opens during demo mode is saved as demo and leaves the evaluation.
- The LCD, 3D panel and pushes can show real and demo faults mixed, which confuses the committee.

### Option 4: Demo from the app instead of a button

A button in the app (or a server endpoint) opens demo faults directly on the server.

**Pros**:
- No wiring and no firmware change.
- Works even when the board is offline.

**Cons**:
- The LCD, LED and buzzer never react, so the full chain is not proven, which is the point of the scope row.
- Adds a write endpoint that must be protected, where today only the board writes.

For offline specifically, three sub options were weighed: unplug the ESP32 (chosen), a second button on the ESP32 that pauses posting, and a new `flags` bit telling the ESP32 to pause (a protocol `v` bump across four workspaces). All three take the same 35 s on the server.

## Rationale

Option 1 is the only one that keeps the evidence clean in both directions. Because the demo flag is per reading, mixing real and demo faults (Option 3) would silently move real detections out of the evaluation, and injecting values (Option 2) would put invented numbers into the saved readings. Replacing what is sent, while the real rules keep running, means every demo bit carries the flag, no real bit ever does, and real faults return with true ages. The handover reading closes the last gap, a fault row that would otherwise continue across the switch and change meaning. The cost, hidden real faults during a demo, is bounded by the 5 minute auto exit and is acceptable for a supervised defense.

The timing choices follow rules the project already trusts instead of inventing new ones. Each demo step lasts at least 10 s like any fault (spec 0002 "No flapping"), and a quick press is remembered rather than lost, so the demo never floods the phone with pushes and you never have to press twice. Demo shading skips night to keep spec 0002's "no shading at night" true for every reading. One step at a time, in the order overheat, shading, low output, panel cut, gives one clear 3D highlight per press and tells a simple story, starting with the fault the committee understands first. A demo fault opens on the next reading, not after 3, because the 3 reading confirm filters sensor noise and a press is not noise.

Offline stays the real gesture because it is real proof, costs nothing, and spec 0008 already uses it; a protocol bump or a second button would add work in a two to three week build for the same 35 s wait. Option 4 fails the core requirement, since the board's own outputs would never react.
