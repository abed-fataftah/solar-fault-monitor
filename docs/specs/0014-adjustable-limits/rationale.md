# 0014. Adjustable limits: rationale

## Context

> ⚠️ Premise note: this is stretch work (scope feature 13), and the fault detection evaluation (feature 15) and the defense demo run (feature 16) aren't done yet. This feature adds a wire and a new serial line, and it reflashes both boards. Every change to the board risks the setup the evaluation numbers come from. The right order is: finish the evaluation runs first, then build this, then run the defense rehearsal on the final firmware. If time runs short, skipping this feature is a legitimate outcome: the limits stay in `limits.h`, which spec 0001 planned for and the report can explain. Slice 1 alone (a `curl` save reaching the LCD) already shows the idea, if the screen has to wait.

The fault limits live in `firmware/uno/include/limits.h`, so changing one means editing C++, rebuilding and flashing the Uno. The Uno is the judge of every board fault (spec 0001): it lights the LED, writes the LCD and sounds the buzzer the moment a fault opens, with or without WiFi, and it reports its limits upward once a minute on the `C` line, which the server stores in `board_state.limits`. The only server side limit, `settings.offline_after_s`, is read at boot and changes only with SQL and a restart.

The forces: the board must stay right on its own (the LED and LCD are the first thing the committee sees, and WiFi in a defense room is not guaranteed); the phone and the board must never disagree about which limit is in force; the serial link is one way today (Uno TX to ESP32 RX, spec 0003), and Uno pin 0, the obvious return wire, is also the USB upload line; the project is a solo build with a fixed date, so every moving part costs real days; and anyone with the app link can read it, so a write needs some guard.

Without a decision, tuning limits during the desk calibration (spec 0008) and the defense keeps needing a laptop and a reflash, and the scope's promise "change the fault limits from the app" stays open.

## Options considered

### Option 1: Board keeps deciding; limits ride back in the post response; Uno saves to EEPROM

The server stores the limits you set in `settings`. While they differ from what the board last reported, every `POST /api/readings` answer carries them. The ESP32 turns them into an `L` line and sends it to the Uno over a new wire (ESP32 GPIO 17 to Uno D9, `SoftwareSerial`). The Uno checks the line, applies it, saves it to EEPROM and confirms on its `C` line. The app shows "Waiting" until that confirmation arrives.

**Pros**:
- The board stays the single judge: LED, LCD and buzzer are instant and work offline, even right after a power cut.
- "Applied" is proven by the board's own report, so the phone and the board can't silently disagree.
- No new channel: it reuses the post the ESP32 already makes every second and the response field spec 0002 left room for.
- Stateless sending heals a lost line or a reflash by itself.

**Cons**:
- One more wire, a new line type, and parsing on both boards.
- The defaults and ranges exist in TypeScript and C++; a drift test is needed to keep them equal.
- `SoftwareSerial` costs a little interrupt time on the Uno.

### Option 2: The server decides board faults

The Uno sends raw values only. The server compares them with the limits in `settings`, opens and clears faults, and the app changes those limits directly.

**Pros**:
- No new wire and no firmware parsing; limits change in one place.
- One copy of the rules, in TypeScript, where testing is easiest.

**Cons**:
- The LED, LCD and buzzer can't know about faults without a return wire anyway, so the board stops showing faults, or shows the wrong ones, whenever WiFi or the server is slow or down.
- It reverses spec 0001 and spec 0005, and rewrites the fault logic, its tests and the evaluation's evidence late in the project.
- Alert timing then depends on the network as well as the sensor.

### Option 3: Only the offline time is adjustable

The app changes `settings.offline_after_s` alone; the board limits stay in `limits.h`.

**Pros**:
- No firmware work, no wire; a day of work at most.
- Zero risk to the evaluated board setup.

**Cons**:
- Doesn't meet the scope row: overheat, low output and shading still need a reflash.
- Little to show the committee.

### Option 4: Board keeps deciding, with a reset line and a source flag instead of default values

Same as Option 1, but "Use board defaults" sends a special `L` reset line that wipes EEPROM, and the `C` line gains `src=app|flash` so the server can tell which limits the board runs.

**Pros**:
- "Defaults" truly means whatever `limits.h` holds, with no copy of the defaults in TypeScript.

**Cons**:
- Changes the `C` line format, the ESP32 pass through and the server parser for one button.
- Adds a second path through the board just to reset.

## Rationale

Option 1 is the only one that keeps the board right on its own, which matters most in a defense room with unknown WiFi. It's also the design spec 0001 already committed to: the Uno judges faults, and the server trusts it. It answers the question spec 0001 left open without undoing anything shipped. It reuses the one channel that already reaches the board (the post response, which spec 0002 deliberately left open for this) instead of adding a command channel. And because the server compares again on every post, there is no queue, no acknowledgement protocol and no retry timer to build: the board's own `C` line is the acknowledgement. That "Applied" proof is also the strongest thing to show the committee.

Option 2 was rejected because it breaks the offline LED and LCD, and because rewriting the fault logic now would also invalidate the evaluation evidence. Option 3 is the honest fallback if time runs out, not a design for the feature. Option 4 buys a purer reset at the price of a protocol change. Sending the defaults as ordinary limits, with a drift test that reads `limits.h`, gives the same result for the user with no protocol change.

Within Option 1, `SoftwareSerial` on pin 9 was chosen over hardware RX on pin 0 because pin 0 would have to be unplugged before every Uno upload, a daily cost during development and a likely cause of a failed flash on demo day. EEPROM was chosen over RAM only so a power cut during the demo can't bring back the old limits until WiFi returns. The admin key on the phone follows the guard spec 0001 promised for write routes. It's the smallest guard that stops someone else with the demo link from changing your limits mid defense.
