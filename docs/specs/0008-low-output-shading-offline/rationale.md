# 0008. Low output, shading and offline faults: rationale

## Context

Feature 9 adds the faults that make this a solar monitor rather than a thermometer: a panel that gives little or no power, and a panel in shade, plus the board going silent. The scope's done line is that each fault is detected on its own with the right cause, shading never shows as "broken", and each one pushes, shows on the 3D panel and clears. The results chapter (feature 15) will count false alarms, especially shade read as a broken panel, so the rules have to be defensible, not just working.

Much is already fixed. Spec 0002 put four fault bits, a `dark` flag (night is a normal state, never a fault) and the `pc`, `lo`, `sh` and `dk` limit keys on the wire, and said the Uno owns each rule's hysteresis (a gap between the open and clear thresholds) and minimum open time. Spec 0005 built the server side for every bit (open, worst value, clear, push) and the Uno overheat rule (3 readings to open, 4 °C gap, 10 s minimum open). Spec 0006 built the offline fault on the server (30 s of silence) and the Night badge. Spec 0007 lights a part for every fault type. So the open question is narrow but load bearing: what exactly the Uno decides, from which sensor, with which numbers.

The forces. The board has one light sensor (an LDR, a resistor whose value changes with light), one voltage sensor and one current sensor; nothing measures the sun directly or knows the time of day. A dark sensor can mean night, shade, or a hand. Little panel voltage can mean a cut cable, night, or a dim room. The real panel and load are not bought yet, so the right numbers are unknown, and the demo runs indoors under a lamp in front of a committee, where each fault has to be triggered on purpose and reliably. The Uno has 2 KB of RAM and the rules must stay pure so they can be tested on a PC.

Not deciding leaves `/develop` to invent where night ends and shade begins, which is exactly where a false "broken panel" or a fault push at every sunset would hide.

## Options considered

### How night is told apart from shading

#### Option 1: Two light bands
At or below `dk` is night, between `dk` and `sh` is shading. Uses the keys already on the wire.

**Pros**: simple, testable, already planned in spec 0002; a cup over the LDR is a clean night gesture.
**Cons**: a slow dusk and a dim room both pass through the shading band and raise false shading.

#### Option 2: Shading needs panel output
Shading is low light while the panel still gives voltage above `pc`; night is very low light or no voltage.

**Pros**: uses both sensors.
**Cons**: couples shading to the panel being connected and loaded; a cut cable in shade looks like night; harder to explain.

#### Option 3: Rate of change only
A fast fall in light is shading, a slow fall is night.

**Pros**: closest to the real world.
**Cons**: night can then only be demonstrated by dimming slowly; the threshold for "slow" is arbitrary; more state and harder tests.

#### Option 4 (chosen): Two bands plus a sudden drop check
Option 1, but shading may only start counting if the light was in the bright state within the last 10 s.

**Pros**: keeps Option 1's simple bands and clean gestures; removes the dusk and dim boot false alarms; one extra time value in the tracker.
**Cons**: a slow real world shade (a cloud drifting in) is not reported; one more constant to explain.

### When panel cut and low output are judged

#### Option A (chosen): A separate bright level, Uno only
Judge the panel only on readings with light at or above `BRIGHT_PCT` (60, calibrated). A gap on this gate was dropped after the cross check: it let a slow dimming between 55 and 60 % raise a false low output, and a per reading gate is simpler.
**Pros**: a dim room never reads as broken; leaves a dead zone between shading and bright where no output fault fires.
**Cons**: one more constant; a fault in dim light is not reported.

#### Option B: Anything not shaded
Judge whenever light is above `sh`.
**Pros**: no new constant.
**Cons**: at 35 % light a small panel gives little power, so low output fires falsely.

#### Option C: A new `br` key on the wire
**Pros**: visible in the app, adjustable by feature 13.
**Cons**: a protocol `v` bump on the Uno and server for a value nobody changes yet.

### Panel cut versus low output
Panel cut taking precedence (chosen) gives one cause, one push and one glowing part for a cut cable. Letting both open is simpler code but sends two pushes and lights both the cables and all cells for one problem.

### Timing and hysteresis
Reusing the overheat timing (chosen: 3 readings, 10 s minimum open, a fixed gap per fault derived from its limit) keeps one timing to explain and fast demos. Slower confirmation for light faults would ignore passing hands but slow the demo; an instant panel cut would let one bad sample raise a critical push. Gaps as a percentage of the limit were rejected because 20 % of 1.0 V is inside the voltage sensor's noise.

### Thresholds before the panel exists
Desk calibration (chosen) fits whichever panel you end up buying and the lamp you demo under. Fixed numbers now would be faster but are likely wrong for a small panel indoors.

### Board outputs
Rotating the LCD fault line every 2 s (chosen) shows every open fault on the board itself; showing only the worst hides the second. Beeping only for critical faults (chosen) matches the severity map and keeps shading quiet; beeping for all keeps spec 0003's rule but beeps at every passing hand.

## Rationale

The light sensor is the referee between a broken panel and a shaded one, and the whole design follows from making its readings unambiguous. Two bands give the simplest rule to build, test and explain to a committee, and they reuse keys spec 0002 already put on the wire. Their one real weakness, a slow dusk or a dim room drifting through the shading band, would directly inflate the false alarm count the evaluation reports, so the sudden drop check is worth its one extra field: a hand, a sheet or a passing object drops the light within a second, while dusk takes minutes. The cost, missing a slowly arriving real shade, is the honest tradeoff of a single sensor and is easy to state in the report.

Judging the panel only in good light follows the same logic from the other side: low voltage in a dim room is expected, not a fault. Keeping `BRIGHT_PCT` on the Uno avoids a protocol bump for a value nothing else needs yet. Panel cut taking precedence keeps the evaluation's "right cause" column clean, since a cut cable is one cause. Night clearing every light fault matches the scope's rule that night is never a fault, and overheat stays independent because heat has nothing to do with light.

Everything else reuses what exists: the overheat timing becomes one shared rule helper, the server, push text, 3D parts and offline fault are already built, and the fake board gains scripted scenarios so every fault can be proven on the server and the phone before the panel arrives. Building shading and night first suits Tracer Bullet: it needs only the LDR you already have, and it proves the hardest rule end to end.
