# 0005. Overheat alert, end to end: rationale

## Context

This is Slice 1 of the scope (feature 6, tagged Beta) and the project's walking skeleton under the Tracer Bullet approach. The foundations already fix almost everything around it. Spec 0001 sets the transport (HTTPS POST with a device key, VAPID Web Push, SSE later) and says the Uno decides board faults. Spec 0002 sets the serial line, the JSON body, the five tables and the fault state machine. Spec 0003 sets the wiring, the ESP32 posting rules (post right away on a fault change), the LED and the 3 beep buzzer. What is missing is the overheat rule itself, everything on the server between "a body arrives" and "a phone buzzes", and enough app to receive and open an alert.

The forces are practical. This is a solo graduation project with a 2 to 3 week build, a committee defense where the demo must work live, and an evaluation chapter that needs real timing numbers and real test evidence. The demo heats the sensor with a hair dryer, so the limit must trip within seconds of hot air yet never on a warm day. The LM35 moves in 0.5 °C steps, and spec 0003 requires at least 2 °C of hysteresis and at least 10 s of minimum open time so a short fault still lands in a 5 s post. The demo must reach both an iPhone (push only when installed, permission only after a tap) and an Android phone.

Two parts of the system are not ready yet. There is no live stream until feature 7, so anything on screen must get fresh data some other way. And hardware is not always on the desk, so the server and app need a way to be exercised without it. If this slice is not designed carefully, every later slice either inherits a thread that does not quite connect, or reopens the route, the push code and the alert screen.

## Options considered

### Option 1: One full thread, generic server transitions, minimal app surface

The Uno owns a stateful overheat rule (3 reading confirm, 4 °C hysteresis, 10 s minimum open). The server builds the readings route with transitions for all four board fault bits, because the code reads only the mask, and pushes after the commit. The app adds an alerts switch with a one line install hint, the service worker handlers, and an alert card page that polls while the fault is open. A fake board script and native Unity tests cover the hardware gap.

**Pros**:
- One thread from the sensor to the phone that every later slice extends instead of reopening.
- Feature 9 reduces to Uno rules plus the offline timer.
- Automated evidence for the board rule and the server logic, which the Beta tier and the report need.

**Cons**:
- More surface than "overheat only": the transitions handle bits that nothing real sets yet (only `uno_selftest` and the fake board do).
- Polling the alert card is a stopgap that feature 7 makes redundant.
- Changes the Uno fault function's signature, touching code feature 5 just built.

### Option 2: The server decides overheat from the temperature

The Uno sends temperatures, and the server compares them with a limit stored in `settings`, opening and clearing faults itself. The LED and LCD would follow a flag the server can't send back (the link is one way).

**Pros**:
- The limit could change without reflashing.
- One place for the rule, in TypeScript, tested with Vitest.

**Cons**:
- Contradicts spec 0001's decision that the Uno decides, so the LED, LCD and buzzer would go dark with no WiFi.
- The link has no return wire (spec 0003), so the board could not show a fault the server decided.
- Pulls feature 13's open question (where limits live) into the first slice.

### Option 3: Thinnest possible thread, push only

The Uno rule, the readings route and push for overheat only. The notification opens the root screen, with no alert card page, no fault detail route, and no unsubscribe.

**Pros**:
- The fewest lines of code to a first buzzing phone.
- Nothing is built that a later feature might reshape.

**Cons**:
- Misses the scope's "Done when": the phone must open to an alert card with the cause.
- Feature 9 would reopen the route and its tests for the other bits.
- No way to stop alerts on stage except clearing the site data.

### Option 4: Build the live stream in this slice

Add `GET /api/readings/latest` and SSE now, so the root screen shows the open fault live and the alert card updates through the stream instead of polling.

**Pros**:
- No polling stopgap. The card and the root screen update instantly.
- Feature 7 becomes smaller.

**Cons**:
- Roughly doubles the slice, delaying the first end to end push, which is the whole point of a tracer bullet.
- iOS suspends the stream in the background anyway, so push is still the alert path (spec 0001), and the stream adds nothing to the scope's "Done when".

## Rationale

Option 1 is the only one that meets the scope's "Done when" (push with the cause, an alert card, a "back to normal" notice) while keeping the thread thin. Option 3 is thinner but stops short of the alert card, and Option 4 meets it with twice the work before the first push lands. Option 2 is ruled out by two settled facts: spec 0001 put fault decisions on the Uno so the board works without WiFi, and spec 0003 built a one way link, so the board could never show a server decided fault.

Within Option 1, the numbers come from the demo. A hair dryer reaches 50 °C at the sensor in about 10 s, while no room the board will sit in reaches it, so 50 °C trips fast without false alarms. A 4 °C gap (8 ADC steps) keeps noise from reopening the fault and still clears within half a minute of cooling. The 3 reading confirm costs 2 s but stops one noisy average or a quick puff of air from paging the committee's phones, and counting detection from the first second over the limit keeps that cost visible in the timing table instead of hiding it. Making the server transitions generic costs nothing, because the code only reads the mask, and it removes a whole reopening of the route from feature 9.

The testing choices follow the Beta tier and the hardware gap. A pure `stepFaults` on the Uno is testable on a PC with PlatformIO's native env, which tests the real C++ rather than a TypeScript copy. An injected store lets the route tests run fast and offline, and one test on the Neon dev branch proves the row lock and the partial unique index that a fake can't. The fake board reuses the shared serial helpers, so it exercises the same contract as the ESP32 and doubles as a rehearsal tool on the deployed URL.
