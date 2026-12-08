# 0003. Uno to ESP32 link: rationale

Decision record for [index.md](index.md). `/develop` builds from the index; this file explains why.

## Context

The board is split in two on purpose (spec 0001): an Arduino Uno reads the sensors, decides faults and drives the LCD and LED, and an ESP32 next to it only handles WiFi and HTTPS. Spec 0002 already fixed what travels between them: a 9600 baud ASCII line with an XOR checksum every second, a config line on a slow schedule, and a JSON body the ESP32 posts every 5 s (and right away on a fault change), keeping only the newest reading when a post fails. What is not decided is the physical link, how each board implements those rules, and the sensor conversions that turn raw counts into the real units the line carries.

The forces are mostly electrical and timing. The Uno runs at 5V and the ESP32's pins tolerate 3.3V, so anything the Uno drives into the ESP32 must be brought down. The Uno has pins 2, 3, 4, 5, 11, 12 (LCD) and 8 (LED) taken, 2 KB of RAM, and one hardware serial port shared with USB. The ESP32's HTTPS post can block for up to 65 s while Render's free server wakes up, and at one 70 byte line per second that is far more than the default 256 byte receive buffer holds. The demo will run on an unknown venue network.

The real hardware differs from the Tinkercad plan, as the photos showed: the temperature sensor is an LM35 (no 500 mV offset, unlike the TMP36), panel voltage comes through a 30k/7.5k "Voltage Sensor" module (÷5), current through an ACS712 20A module (100 mV/A, coarse for a small panel), light through an LM393 LDR module whose output rises as it gets darker, and a buzzer was added that should sound when the board has a fault.

The scope's bar is: "the ESP32 receives every reading the Uno sends, prints it correctly, connects to WiFi, and reconnects on its own after WiFi drops." If this is left open, feature 6 (the first end to end thread) would have to design the wire, the conversions and the ESP32 plumbing in the middle of the tracer bullet, and a lost line or wrong formula would look like a fault detection bug.

## Options considered

### Option 1: Hardware serial TX through a resistor divider, one way, into an ESP32 reader task with a mailbox

Uno `Serial` (pin 1) at 9600 → 1k/2k divider → ESP32 `Serial2` RX on GPIO16. A FreeRTOS task reads and validates lines and overwrites a one slot queue with the newest reading; the main loop posts from it.

**Pros**:
- No Uno library, no extra parts beyond two resistors; the USB monitor mirrors the link exactly.
- Uploading to the Uno still works with the ESP32 attached (only Uno TX is wired).
- Reading can never be starved by a blocking post, and "keep only the newest" is the queue's natural behaviour.

**Cons**:
- Debug prints on the Uno go to the ESP32 as well.
- One way: no status back to the Uno, and feature 13 needs another wire later.
- A FreeRTOS task and queues are more concepts than a single `loop()`.

### Option 2: SoftwareSerial on a spare pin, a level shifter module, and a large receive buffer drained in `loop()`

Uno pin 9 via SoftwareSerial → BSS138 level shifter → ESP32 GPIO16 with `setRxBufferSize(8192)`; `loop()` drains the backlog after each post and keeps the last line.

**Pros**:
- USB serial stays free for Uno debugging.
- The level shifter is bidirectional, ready for a return path.
- No RTOS task: one loop on the ESP32.

**Cons**:
- SoftwareSerial blocks interrupts while sending and adds a library on a 2 KB RAM board.
- One more part to buy and wire.
- After a 65 s post the loop parses a backlog of about 65 lines, and each line's hold time (added to the fault ages) becomes inaccurate.

### Option 3: Two way link with status back to the Uno

As Option 1, plus ESP32 TX (GPIO17) → Uno RX (pin 0), carrying a short status line so the LCD shows WiFi and server state.

**Pros**:
- The LCD tells the committee the board is online without a phone.
- Prepares the path feature 13 needs.

**Cons**:
- Pin 0 is the USB upload line: the wire must be unplugged to flash the Uno.
- A new message type, a protocol version bump, and parsing on the 2 KB Uno.
- More code in a 2 to 3 week project for a nice to have.

## Rationale

Option 1 fits the two hardest forces with the fewest parts. The 65 s blocking post is handled by structure, not by buffer size: the reader task is always running, so no line is lost, and the one slot mailbox makes "post only the newest" a property of the code rather than a rule to remember. Option 2's big buffer would also survive, but it turns every slow post into a backlog with wrong hold times, which feeds straight into the alert timing numbers the evaluation reports. Hardware serial over SoftwareSerial keeps the Uno lean and makes the link visible on the laptop for free, and the divider is two resistors you already have and can draw in the report. The return path (Option 3) solves a display problem the ESP32's own status LED solves more cheaply, and costs flashing friction every day of development; it stays available for feature 13.

The ESP32 side follows boring, current Arduino practice: `WiFiMulti` for the home plus hotspot fallback that feature 16's demo plan depends on, a 5 s retry with a last resort restart after 5 minutes (a wedged WiFi stack is a known ESP32 failure and a reset is the reliable cure), SNTP before TLS because certificate dates need real time, and the official PlatformIO `espressif32` platform with Arduino core 2.0.x, where tutorials, the installed ESP32 skill and the certificate bundle API all line up. Core 3 through the community pioarduino platform was the runner up; it is newer but offers nothing this feature needs.

On the Uno, the conversions follow the parts you actually have, and every constant that varies by board or room (reference voltage, ACS712 zero, light dark and bright points) is measured once and kept in one header. A calibrated constant beat auto zeroing at boot because the panel may already be producing current when the Uno starts on demo day. Averaging 16 samples each second smooths the coarse ACS712 and LM35 steps without delaying a fault by more than the one second cadence spec 0002 already set; a 5 s moving average was the runner up and would add directly to alert time.

Calls made in this spec without a separate question (each with its runner up):
- **Post only unfinished readings.** A reading is posted until it is accepted or dropped, and never again; runner up: repost the latest every 5 s and let the server deduplicate. Reposting would refresh `last_seen_at` and hide a dead Uno from the offline fault.
- **Long timeout after any failure, not only after boot.** During a long outage the free server can fall asleep, and a 10 s timeout would then fail forever; runner up: spec 0001's literal "first post after boot" only.
- **`#` comment lines ignored by the ESP32.** Gives the self test (and any future debugging) a safe channel without inflating drop counts; runner up: no debug output at all.
- **`http://` support for `API_URL`.** Lets features 6 and 7 run against the local dev server on your network; runner up: always HTTPS, deploying for every test.
- **`uno_selftest` build with the golden lines and a periodic demo overheat.** Proves the ESP32 parser matches the shared reference parser and exercises the LED, buzzer and "post right away" rule before any fault rule exists; runner up: wait for feature 6 to see any of it.
- **Throwaway ADC read after each channel switch.** The module outputs are a few kΩ and the AVR's sample capacitor needs settling between channels; runner up: a single read, which bleeds one channel into the next.
- **`ADC_VREF_V` as a measured constant.** USB 5V is often 4.8 to 5.1V, which skews every reading by up to 4%; runner up: assume 5.00.
- **LCD formats** sized so the widest values still fit 16 characters; runner up: rotating pages, which hide values from the committee.
- **Beep timing 150 ms on, 150 ms off, restarted by a new fault bit**; runner up: one long beep, which is easy to miss.
- **Status LED on a software timer with a 15 s freshness rule.** The main loop blocks during a post, and a silent Uno produces no posts, so a loop driven LED would freeze or stay falsely solid; runner up: drive it from `loop()` and accept the freeze.
- **At least 10 s minimum open time for every fault (owed by features 6 and 9).** Posting only the newest reading could otherwise skip a fault shorter than the post interval; runner up: a second mailbox that latches fault edges, which adds state to the ESP32 for a case the Uno can rule out.
- **Strict number check on the ESP32.** Because numbers are copied as text, one `nan` from `dtostrf` would make the whole body invalid JSON; the ESP32 drops such a line and the Uno clamps NaN anyway.
- **Not adopted from the cross check:** capacitors on A0 and A1 (a capacitor straight on the LM35 output can make it oscillate, and averaging already smooths the noise); an NPN transistor for the buzzer by default (measure first, add it only above about 20 mA); a single pinned root certificate (breaks when Render's certificate authority rotates).
- **Reader task on core 1 at priority 2** (above Arduino `loop()`, away from the WiFi stack on core 0); runner up: core 0, which competes with WiFi.
