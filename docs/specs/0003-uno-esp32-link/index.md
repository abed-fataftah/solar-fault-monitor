# 0003. Uno to ESP32 link

**Date**: 2026-12-02
**Status**: In Progress

## Summary

This spec wires the Uno to the ESP32 and builds both board sketches up to the point where real readings reach the server over HTTPS. The Uno sends one checked line per second from its hardware serial pin, through a two resistor divider (5V down to 3.3V), into the ESP32's second serial port. A separate reader task on the ESP32 catches every line, even while a slow HTTPS post is running. The ESP32 joins your home WiFi or your phone hotspot, recovers on its own when WiFi drops, and shows its state on the onboard LED. The Uno also gets its sensor conversions (calibrated for your real LM35, voltage module and ACS712), the LCD layout, and the LED and buzzer drivers. Feature 6 then only has to add the overheat rule and the server route.

## Requirements

**User stories**:
- As the panel owner, I want every reading the Uno takes to reach the ESP32 and then the server, so that the phone always shows what the board really measured.
- As the person defending the project, I want the board to keep working (LCD, LED, buzzer) when WiFi fails, and to recover WiFi on its own or fall back to my phone hotspot, so that a bad venue network cannot sink the demo.
- As the developer, I want to see at a glance (the ESP32 LED) and in the logs (drop counts, sequence gaps, post results) whether the link, WiFi or the server is the problem.

**Acceptance criteria**:
- **AC-1**: Wiring: Uno pin 1 (TX) goes through 1kΩ to a node, and the node goes through 2kΩ to GND. The node feeds ESP32 GPIO16 (RX2). Both boards share GND, and the ESP32 is powered from its own USB cable. No wire runs from the ESP32 back to the Uno. With the Uno idle, a multimeter reads 3.0 to 3.4V on GPIO16.
- **AC-2**: The Uno prints one `R` line (spec 0002 format, version 1) every 1 s, with `seq` starting at 1. Each value is the unrounded average of the samples actually taken across that second (about 16), converted with the formulas in *Sensor conversions*. Each raw count is that average rounded, and every value is clamped into spec 0002's bounds (NaN becomes the lower bound). In the normal build `flags` and `mask` are 0 and `ages` is empty. Every line passes the shared `parseSerialLine` and, after `toReadingPost`, `ReadingPostSchema`. On the desk: the temperature reads within ±2 °C of a room thermometer, the voltage within ±0.2V of a multimeter on the same source, and the current shows 0.000 with nothing flowing.
- **AC-3**: The Uno prints the `C` config line with the placeholder limits from `limits.h` on spec 0002's schedule (every 5 s for the first 60 s after boot, then every 60 s), with a valid checksum.
- **AC-4**: The LCD shows `Solar monitor` / `starting` until the first reading, then two fixed lines refreshed every second without flicker. Line 1 is `<V>V <A>A <W>W`, line 2 is `<T>C L<l>% D<d>%`, in the formats of *LCD layout*, and no line ever goes past 16 characters for any clamped value. The LCD, LED and buzzer keep working with the ESP32 unplugged or WiFi off (the Uno never waits on the link).
- **AC-5**: The fault LED on pin 8 is on while `mask` is not 0. The buzzer on pin 7 gives 3 beeps (150 ms on, 150 ms off) whenever any fault bit is newly set, demo faults included. It stays silent otherwise, and neither driver blocks `loop()`. Verified with the `uno_selftest` build.
- **AC-6**: In the normal Uno build, during a 10 minute run that includes a cold server post (up to 65 s blocked), the ESP32 log shows a gap count of 0 and, within the session, `rx == lastSeq − firstSeq + 1`. The gap count is the sum of `seq − lastSeq − 1` over consecutive valid lines in one session. A line dropped for corruption also shows up as a gap. Each valid line is logged.
- **AC-7**: When the reader task starts it throws bytes away until the first `\n`, so a partial first line is not counted. After that the ESP32 drops a line with a bad checksum, an unknown type or version, the wrong field count, or more than 160 characters. It also drops an `R` line with a number field not matching `-?\d+(\.\d+)?`, an `ages` field that isn't empty or `\d+(:\d+)*`, or an age count different from the set bits in `mask` (reason `field`), and a `C` line with a value that is not such a number (reason `config`). It logs the reason with a running count per reason and never crashes or reboots. Lines starting with `#` are ignored and counted separately (not as drops). The golden lines from spec 0002, sent by `uno_selftest`, produce JSON equal to the shared expected JSON, except that each `faultAgesMs` value is at least the expected one (the hold time is added).
- **AC-8**: `sessionId` (8 lowercase hex characters from `esp_random()`) is created fresh with the first valid `R` line after the ESP32 boots, and again whenever a line arrives with `seq <= lastSeq` (pressing the Uno's reset button). The new session is logged.
- **AC-9**: The ESP32 joins whichever of the two configured networks it can see. When WiFi is lost it retries every 5 s and is back within 30 s of a network becoming available. With home WiFi off and the hotspot on, it joins the hotspot without a reflash. After 5 minutes continuously without WiFi it restarts itself. The sequence gap count stays 0 through an outage.
- **AC-10**: Posting: SNTP time is synced before the first HTTPS call. An `https://` `API_URL` uses the certificate bundle (no `setInsecure` anywhere), and an `http://` URL uses a plain client for local development. Every post carries `X-Device-Key` and the spec 0002 JSON body. The ESP32 posts the newest reading not yet finished every 5 s, and right away (on the next pass of `loop()` once no post is in flight) when `faultMask` or `flags` differ from the last values the server accepted. It never reposts a finished reading, and it does not post when no new reading has arrived. The timeout is 65 s for the first post after boot or after a failure, and 10 s otherwise. A 2xx finishes the reading as accepted, and a 401 or 422 is logged and finishes it as dropped. A 404, 5xx or network error keeps the newest reading for the next try. Against the deployed server before feature 6 exists, the TLS handshake succeeds and the log shows status 404.
- **AC-11**: The onboard LED (GPIO2) is off with no WiFi. It is solid when the last post got a 2xx less than 15 s ago. Otherwise, with WiFi up, it blinks at 1 Hz (last post not 2xx, no post yet, or no fresh 2xx because the Uno went silent). The LED keeps blinking during a long post.

## Decision

**Chosen option**: Option 1: Hardware serial TX through a resistor divider, one way, into an ESP32 reader task with a one slot mailbox

The Uno's hardware `Serial` (pin 1) drives a 1k + 2k divider into ESP32 GPIO16. A FreeRTOS reader task (a small independent thread on the ESP32) validates each line and overwrites a one slot mailbox with the newest reading and newest config. The main loop posts from that mailbox with WiFiMulti, SNTP and the certificate bundle on the official PlatformIO `espressif32` platform (Arduino core 2.0.x).

**Implementation skills**: `esp32-firmware-engineer` (`adamlipecz/esp32-firmware-engineer-skill`, `.claude/skills/esp32-firmware-engineer/`) · `build-platformio` (`leokemp223/embed-ai-tool`, `.claude/skills/build-platformio/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

Specs 0001 and 0002 stay the authority for the line format, checksum, JSON body, posting cadence, timeouts and TLS. This spec adds the hardware, the conversions, and how each board implements those rules. It changes no message format.

### Hardware and wiring

| Part (from your photos) | Connection | Notes |
|---|---|---|
| Arduino Uno R3 | USB to laptop or charger | Its USB serial monitor shows exactly the lines the ESP32 gets |
| ESP32 DevKit, 38 pin, WROOM, CH340C, USB C | Own USB cable | `board = esp32dev` |
| Link | Uno pin 1 (TX) → 1kΩ → node → 2kΩ → GND; node → ESP32 GPIO16 (RX2) | 5V × 2/3 = 3.33V. Two 1k in series make the 2k. ESP32 TX (GPIO17) stays unconnected |
| Common ground | Uno GND ↔ ESP32 GND | Required, or the serial levels float |
| LM35 temperature (TO-92) | A0 | Replaces the TMP36 named in the scope. °C = mV / 10 |
| Voltage Sensor module (30k + 7.5k) | S → A1, − → GND | Divides by 5, measures 0 to 25V. The panel goes on its screw terminal |
| LDR module, LM393 (MH Sensor Series) | AO → A2, VCC 5V, GND | AO rises as it gets darker. DO is not used |
| ACS712 20A module (100 mV/A) | OUT → A3, VCC 5V, GND | In series with the panel output via its screw terminal |
| Dust knob (potentiometer) | Wiper → A4 | Unchanged |
| Fault LED | Pin 8 (through its resistor) | Unchanged |
| Active buzzer | Red → pin 7, black → GND | If it draws more than about 30 mA, drive it through an NPN (2N2222 with 1kΩ base resistor) |
| 16x2 LCD, parallel (HD44780) | RS 12, E 11, D4 5, D5 4, D6 3, D7 2, RW → GND, VO → contrast pot or resistor | Unchanged, 4 bit mode |

Free Uno pins after this feature: 6, 9, 10, 13 (and 0, kept free because it is the USB receive line).

### Sensor conversions (Uno, pure functions over the averaged raw count `r`)

| Value | Formula | Clamp |
|---|---|---|
| `tempC` | `r × ADC_VREF_V × 100 / 1023` (LM35, 10 mV per °C) | −40 to 125 |
| `voltageV` | `r × ADC_VREF_V / 1023 × VOLT_DIVIDER` (`VOLT_DIVIDER = 5.0`) | 0 to 30 |
| `currentA` | `(r − ACS_ZERO_RAW) × ADC_VREF_V / 1023 / ACS_V_PER_A` (`ACS_V_PER_A = 0.100`); 0 when `abs(r − ACS_ZERO_RAW) ≤ 1.5` | 0 to 10 |
| `lightPct` | `round((LIGHT_RAW_DARK − r) × 100 / (LIGHT_RAW_DARK − LIGHT_RAW_BRIGHT))` | 0 to 100 |
| `dustPct` | `round(r × 100 / 1023)` | 0 to 100 |
| wattage (LCD only) | `voltageV × currentA` | none |

Sampling: every 62 ms (catch up timer, `nextSample += 62`, so it never drifts) the Uno reads all five channels (one throwaway `analogRead` after switching channel, then the real one) and adds to a `uint16_t` sum per channel plus a shared sample count `n`. On the 1 s tick it computes `r = sum / n` as a float (16 or 17 samples; fewer for the very first line), converts from that unrounded `r`, prints the raw count as `(sum + n/2) / n`, then resets the sums and `n`. The clamp functions treat NaN as the lower bound, so `dtostrf` can never print `nan` or `inf`.

### Calibration constants (`firmware/uno/include/calibration.h`, measured once on the desk)

| Constant | Default | How to measure |
|---|---|---|
| `ADC_VREF_V` | 5.00 | Multimeter on the Uno's 5V pin while on its normal USB supply |
| `ACS_ZERO_RAW` | 512 | Raw A3 average with no current flowing (panel disconnected) |
| `LIGHT_RAW_DARK` | 1000 | Raw A2 with the LDR fully covered |
| `LIGHT_RAW_BRIGHT` | 100 | Raw A2 under the desk lamp or bright room light you will demo in |
| `VOLT_DIVIDER` | 5.0 | Only change if the module's resistors are not 30k and 7.5k |

A `static_assert(LIGHT_RAW_DARK > LIGHT_RAW_BRIGHT)` in the header stops a swapped pair (and a divide by zero) at compile time.

First, confirm it is an LM35: about 250 mV (raw about 51) at room temperature means LM35, about 750 mV means TMP36.

### Uno loop (non blocking, `millis()` timers)

| Every | Does |
|---|---|
| 62 ms | Sample the five channels into the sums |
| 1000 ms | Average, convert, build the `R` line in the one shared `char[161]` line buffer (`dtostrf` for decimals), compute the checksum over the buffer, then append `*CS`, print with `\n`; update the LCD; set the LED from `mask` |
| 5 s for the first 60 s, then 60 s | Build the `C` line from `limits.h` in the same shared buffer (never two line buffers at once) and print it |
| each loop | Advance the buzzer pattern; start a new 3 beep pattern when `mask & ~previousMask` is not 0 (a new bit during a pattern restarts it) |

The fault mask comes from one pure function `faultMask(readings, limits, now) → { mask, ages }`. Feature 5 ships it returning `{0, empty}`; features 6, 9 and 10 fill it in. The LED and buzzer react only to its output.

The release Uno build prints nothing on `Serial` except `R` and `C` lines. Any debug output must start with `#`.

### LCD layout

| Line | Format | Example | Widest case |
|---|---|---|---|
| 1 | voltage 1 decimal + `V`; current 2 decimals under 10 A, 1 decimal from 10 A, + `A`; wattage 1 decimal under 10 W, none from 10 W, + `W` | `12.4V 0.83A 10W` | `30.0V 10.0A 300W` (16) |
| 2 | `<t>C L<l>% D<d>%`, temperature with `lround`, light and dust integers | `31C L78% D12%` | `-40C L100% D100%` (16) |

Numbers are formatted with `dtostrf` into a small buffer (Uno `printf` has no `%f`). Each line is built in a `char[17]`, padded with spaces to 16 and cut at 16 if ever longer, then written with `setCursor` (no `clear()`, so no flicker). At boot the LCD shows `Solar monitor` / `starting` until the first reading. Feature 6 replaces line 2 with the fault name while a fault is active.

### Self test build (`uno_selftest` env, `-D LINK_SELF_TEST`)

- At boot, before any normal line, it prints the three golden `R` lines and the golden `C` line from spec 0002, 1 s apart, then one golden line with one character changed (bad checksum) and one `#` comment line. The golden `seq` jumps (1234, 1240, 1300) count as gaps on purpose, and the first normal line (`seq` 1) starts a new session; AC-6's zero gap rule applies to the normal build only.
- After that it runs normally (normal `R` lines start at `seq` 1), but every 60 s it sets the overheat bit plus the demo flag (`flags = 2`) for 10 s, with a real age, so the LED, buzzer and the ESP32's "post right away on change" rule can be seen.
- It is only for the desk. Never flash it for the defense (the golden lines carry a non demo overheat).

### ESP32 structure

| Part | Runs in | Does |
|---|---|---|
| Reader task | FreeRTOS task, core 1, priority 2, 6 KB stack | Reads `Serial2` (9600, 8N1, RX GPIO16, `setRxBufferSize(1024)` before `begin`). On start it throws bytes away until the first `\n`. It builds lines up to 160 characters (longer: drop until the next `\n`), strips `\r`, ignores `#` lines, and validates (length, checksum, type, version, field count, number fields, `ages` format and count, `C` values; see AC-7). It tracks `seq` gaps and resets, assigns `sessionId`, then `xQueueOverwrite`s into the reading box or the config box. It logs with one `Serial.printf` per line (lines from the two tasks may interleave, never mix inside a line) |
| Reading box | FreeRTOS queue, length 1 | `{ text[161], arrivedMs, seq, flags, mask, sessionId[9] }` |
| Config box | FreeRTOS queue, length 1 | `{ text[161] }` (the latest valid `C` line) |
| Main loop | Arduino `loop()` | WiFi upkeep, SNTP check, posting, 60 s stats line (may print late while a post blocks). It reads the boxes with `xQueuePeek` and publishes the LED state (an atomic: no WiFi, ok, not ok) plus the time of the last 2xx |
| LED timer | FreeRTOS software timer, every 500 ms | Sets GPIO2 from the published state, so the blink keeps going during a 65 s post; "solid" only while the last 2xx is under 15 s old |

### Posting state machine (main loop)

```
state per reading: new ──post 2xx──▶ accepted (lastAccepted = {mask, flags})
                   new ──post 401/422──▶ dropped (logged)
                   new ──404, 5xx, network error──▶ new (kept, retried; long timeout next time)
                   new ──a newer reading arrives──▶ replaced (only the newest is ever posted)
```

- **When to post**: a reading is `new` (its `seq` and `sessionId` differ from the last finished one), WiFi is up, time is synced, no post is in flight, and either 5 s have passed since the last attempt or its `{mask, flags}` differ from `lastAccepted` (none before the first success, so the first reading posts right away). The check runs on every pass of `loop()`, so a change goes out on the first pass after any post in flight returns.
- **Short faults**: because only the newest reading is posted, a fault that opens and clears entirely between two posts would never reach the server. Spec 0002 gives the Uno a minimum time a fault stays open; features 6 and 9 must set it to at least 10 s (two post intervals), which guarantees every fault is in at least one post.
- **Body**: built with ArduinoJson v7. Numeric fields are copied from the line text with `serialized(...)`, so `12.38` stays `12.38`. `faultAgesMs[i]` = the line's age + (`millis()` at post − `arrivedMs`), capped at 86400000. `limits` holds every `key=value` from the config box, values as text, and is omitted until the first `C` line.
- **HTTP**: `POST {API_URL}/api/readings` with `Content-Type: application/json` and `X-Device-Key: {DEVICE_KEY}`. Timeouts are set with `HTTPClient::setConnectTimeout(ms)` and `HTTPClient::setTimeout(ms)`: 65000 for the first post after boot and after any failed post, 10000 otherwise (per phase, so a post can take somewhat longer in total; accepted). `http.setReuse(true)` keeps the TLS connection open between posts, so a handshake is not paid every 5 s. Only the status code is read.
- **Client**: `WiFiClientSecure` with `setCACertBundle` on the embedded bundle when `API_URL` starts with `https://`; plain `WiFiClient` for `http://` (local dev server on your network).

### WiFi and time

- `WiFi.persistent(false)` (no WiFi credentials rewritten to flash on each connect), `WiFi.mode(WIFI_STA)` and `WiFiMulti` with network 1, plus network 2 when its SSID is not empty. When multiple are visible, WiFiMulti picks the strongest.
- Every 5 s while disconnected: `wifiMulti.run(5000)`. Once 5 minutes pass with no connection, the ESP32 calls `ESP.restart()`.
- `configTime(0, 0, "pool.ntp.org", "time.google.com")` once WiFi is first up. HTTPS posting waits until `time(nullptr)` is past 2024-01-01. SNTP keeps itself updated after that.

### Status LED (GPIO2) and logs (USB, 115200)

| LED | Meaning |
|---|---|
| off | no WiFi |
| 1 Hz blink | WiFi up, and no 2xx in the last 15 s: last post failed, no post yet, or the Uno went silent (expected before feature 6: the server answers 404) |
| solid | last post got 2xx less than 15 s ago |

Log lines (plain text, one per event): `RX <line>` for each valid line; `DROP <reason> count=<n>`; `SESSION <id> (boot|uno reset)`; `WIFI up <ssid> <ip>` / `WIFI down`; `TIME synced`; `POST seq=<n> status=<code> ms=<duration>` plus the JSON body; and every 60 s `STATS rx=<n> gaps=<n> drops=<by reason> comments=<n> posts ok=<n> fail=<n> heap=<free bytes>`.

### Data model sketch

No database or message format change. Device side state only:

| Board | State | Lives in |
|---|---|---|
| Uno | `seq` (uint32, from 1), the 62 ms sample sums, previous mask, buzzer pattern step, timers | module level in `main.cpp` (the edge) |
| ESP32 | `sessionId`, last `seq`, gap and drop counters, the two mailboxes, `lastAccepted {mask, flags}`, last finished `{sessionId, seq}`, `postFailedSinceSuccess`, WiFi down since, last post status | reader task (its own) and main loop (its own); counters shared as atomics |

### API surface

No new route. The ESP32 calls the existing contract:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `{API_URL}/api/readings` | POST | `ReadingPostSchema` body (spec 0002) | status code only | `X-Device-Key` | 401 → drop · 422 → drop · 404/5xx/timeout → keep and retry |

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| Uno `R` line | `tempC`, `voltageV`, `currentA`, `lightPct`, `dustPct` | 16 sample average of A0, A1, A3, A2, A4 through *Sensor conversions*, with constants from `calibration.h` |
| Uno `R` line | raw counts | the same averages, rounded |
| Uno `R` line | `seq` | Uno counter, 1 at boot, +1 per `R` line |
| Uno `R` line | `flags`, `mask`, `ages` | `faultMask()`: 0, 0, empty in feature 5; features 6, 9, 10 fill it; `uno_selftest` sets overheat + demo |
| Uno `C` line | limit values | `firmware/uno/include/limits.h`, placeholders from spec 0002 (`ot=60.0, pc=1.00, lo=2.50, sh=30, dk=10`) until features 6 and 9 |
| LCD | wattage | derived, `voltageV × currentA` |
| LED pin 8, buzzer pin 7 | on/off, beep start | `mask`, and `mask & ~previousMask` |
| ESP32 body | `sessionId` | `esp_random()` as 8 hex at boot and on each `seq` decrease |
| ESP32 body | `faultAgesMs` | line ages + (`millis()` at post − `arrivedMs`) |
| ESP32 body | `limits` | the config box, omitted until the first `C` line |
| ESP32 post | URL, `X-Device-Key` | `API_URL`, `DEVICE_KEY` in `secrets.h` |
| ESP32 post | which reading, when | posting state machine above; `lastAccepted` from the last 2xx |
| ESP32 post | timeout | 65 s if first after boot or `postFailedSinceSuccess`, else 10 s |
| ESP32 WiFi | networks | `WIFI_SSID_1/2`, `WIFI_PASSWORD_1/2` in `secrets.h` |
| ESP32 TLS | trusted roots | embedded `data/cert/x509_crt_bundle.bin` |
| Status LED | state | WiFi status + last post status |

### Key invariants

- Only the Uno's TX touches the ESP32, always through the divider. Nothing at 5V ever reaches an ESP32 pin.
- The ESP32's serial reading never waits on WiFi or HTTP (it runs in its own task).
- Only the newest reading is ever posted, and a finished reading (accepted or dropped) is never posted again, so a silent Uno never keeps the board looking online.
- The ESP32 never decodes fault names and never changes a number's text, and it never forwards a field that is not a plain decimal number.
- Every fault stays open on the Uno at least 10 s, so it is always in at least one post (features 6 and 9 honour this).
- The Uno's LCD, LED and buzzer never depend on the ESP32.
- `setInsecure()` does not appear in the firmware.
- The release Uno build prints only `R`, `C` and `#` lines.

### Security model

Unchanged from spec 0001. The ESP32 is the only writer and proves itself with `X-Device-Key` over TLS checked against the certificate bundle. WiFi passwords, `API_URL` and `DEVICE_KEY` live only in the git ignored `firmware/esp32/include/secrets.h`. The serial link is a wire on your desk and carries no secret. The certificate bundle is public data and is committed.

### Configuration required

`firmware/esp32/include/secrets.h` (git ignored; update `secrets.example.h` to match):
- `WIFI_SSID_1`, `WIFI_PASSWORD_1`: home or lab network
- `WIFI_SSID_2`, `WIFI_PASSWORD_2`: phone hotspot (empty SSID = not used)
- `API_URL`: `https://<server>.onrender.com`, or `http://<laptop-ip>:8787` for local development
- `DEVICE_KEY`: same value as the server's `DEVICE_KEY`

`platformio.ini`:
- ESP32: `platform = espressif32` pinned to an exact 6.x release (Arduino core 2.0.x), `lib_deps = bblanchon/ArduinoJson@^7`, `board_build.embed_files = data/cert/x509_crt_bundle.bin`, `monitor_speed = 115200`
- Uno: `lib_deps = arduino-libraries/LiquidCrystal@^1.0.7`; a second env `uno_selftest` extending `uno` with `build_flags = -D LINK_SELF_TEST`

No server environment variables change.

### Critical test scenarios

- Happy path: Uno and ESP32 wired and powered, ESP32 on WiFi with the deployed `API_URL`. The Uno LCD shows values, the ESP32 logs `RX` each second and `POST … status=404` every 5 s, and the LED blinks. Verifies **AC-1**, **AC-2**, **AC-4**, **AC-6**, **AC-10**, **AC-11**.
- Golden lines: flash `uno_selftest`. The ESP32 logs the three golden bodies matching `packages/shared` expected JSON (ages greater or equal), one `DROP checksum`, one comment, then a demo overheat every 60 s that beeps 3 times, lights the LED, and posts right away. Verifies **AC-3**, **AC-5**, **AC-7**.
- Failure case, slow server: the first post to a sleeping Render server blocks up to 65 s, and the `STATS` gap count stays 0. Verifies **AC-6**, **AC-10**.
- Failure case, WiFi: switch the home network off. The LED goes off, the ESP32 joins the hotspot within 30 s, and the gaps stay 0. With both off for over 5 minutes, the log shows a restart. Verifies **AC-9**, **AC-11**.
- Failure case, Uno reset: press the Uno's reset button. The ESP32 logs a new `SESSION … (uno reset)`, and posting continues. Verifies **AC-8**.
- Board alone: unplug the ESP32. The LCD keeps updating, and the self test fault still lights the LED and beeps. Verifies **AC-4**, **AC-5**.
- Auth/permission: set a wrong `DEVICE_KEY` once feature 6's route exists. The log shows `status=401`, and that reading is dropped, not retried. Verifies **AC-10**.

## Build plan

Tracer Bullet: first one real line travels from the Uno's sensors over the wire, through the ESP32 and over TLS to the deployed server (which answers 404 until feature 6). Then each board thickens.

1. Wire the link and power: the 1k + 2k divider from Uno pin 1 to ESP32 GPIO16, common GND, the ESP32 on its own USB, the buzzer on pin 7. Measure 3.0 to 3.4V on GPIO16. Satisfies **AC-1**.
2. Uno thin thread: `pins.h`, `calibration.h` (defaults), 62 ms catch up sampling with a sample count and unrounded averages, pure conversion and NaN safe clamp functions, the `R` line builder with checksum, printed every 1 s with `faultMask()` returning 0. Satisfies **AC-2**.
3. ESP32 thin thread: `secrets.h` with two networks, `Serial2` on GPIO16, the reader task with validation and the two mailboxes, an `RX` log per line. Satisfies **AC-6**, **AC-7**.
4. ESP32 first post: WiFiMulti connect, SNTP, the embedded certificate bundle, the JSON body (text copy, ages plus hold time, `sessionId`), and one post every 5 s to `API_URL`. Confirm the TLS handshake and a 404 from the deployed server. Satisfies **AC-10**.
5. ESP32 posting rules: the full state machine (post right away on a change, no reposts, 65 s and 10 s timeouts, status handling) and the `http://` and `https://` client switch. Satisfies **AC-10**.
6. ESP32 bookkeeping: session reset on a `seq` decrease, drop and comment counters, gap counter, the 60 s `STATS` line. Satisfies **AC-6**, **AC-7**, **AC-8**.
7. ESP32 resilience: 5 s WiFi retries, restart after 5 minutes down, the status LED driven by a software timer with the 15 s freshness rule. Satisfies **AC-9**, **AC-11**.
8. Uno calibration on the desk: confirm the LM35 (about 250 mV at room temperature), measure `ADC_VREF_V`, `ACS_ZERO_RAW`, `LIGHT_RAW_DARK` and `LIGHT_RAW_BRIGHT`, and check against a thermometer and multimeter. Satisfies **AC-2**.
9. Uno config line: `limits.h` with the spec 0002 placeholders and the `C` line schedule. Satisfies **AC-3**.
10. Uno outputs: the two line LCD view, the LED from `mask`, and the non blocking 3 beep buzzer (first a 2 s desk test: a steady tone means active, otherwise switch the driver to `tone(7, 2700)`). Satisfies **AC-4**, **AC-5**.
11. `uno_selftest` env: golden lines, a bad checksum line, a `#` line, then the periodic demo overheat. Satisfies **AC-5**, **AC-7**.
12. Soak: a 10 minute run with a cold server start, a WiFi off and on, and a Uno reset, reading the `STATS` lines. Satisfies **AC-6**, **AC-8**, **AC-9**.

## Consequences

**Positive**:
- The serial path is the simplest one possible (no extra library on the Uno, two resistors), and your laptop sees exactly what the ESP32 sees.
- A slow or sleeping server can never cost a reading, and a silent Uno can never look online, because only fresh readings are posted.
- The board keeps showing and sounding faults with no WiFi at all, and the hotspot fallback plus self restart cover the venue network risk.
- Feature 6 only adds the overheat rule (`faultMask`), the LCD fault text and the server route; the boards' plumbing is done.
- `uno_selftest` and the golden lines give your report a repeatable check that both boards agree with the shared parser.

**Negative / tradeoffs**:
- One way only: the Uno (and its LCD) cannot show WiFi or server status, and feature 13 (adjustable limits) would need a second wire, ESP32 TX to Uno RX, on pin 0, which shares the USB upload line.
- Hardware `Serial` is shared with USB, so any stray debug print reaches the ESP32 (it is dropped and counted), and the Uno's USB monitor is no longer free for debugging.
- With the 20A ACS712, each ADC step is about 49 mA, so a small panel's current shows in coarse steps even after averaging. The LM35 on the 5V reference moves in steps of about 0.5 °C.
- If the ESP32 is unpowered while the Uno runs, a few mA leak into its RX pin through the 1k resistor. That's harmless for short periods, but power the ESP32 or unplug the link wire if the Uno runs alone for long.
- Calibration constants are per board and per room light; moving to a different venue light means checking `LIGHT_RAW_BRIGHT` again.
- The Arduino core 2.0.x line is in maintenance; moving to core 3 later changes the certificate bundle setup.

**Neutral**:
- Spec 0001's "first post after boot uses 65 s" is applied also after any failed post (the server may have slept during an outage).
- The `#` comment line rule is ESP32 behaviour only; the shared reference parser still rejects such lines as an unknown type.
- No database migration, server code or app code changes in this feature.

## Follow-up

- [ ] The scope ("What you already have") and `firmware/AGENTS.md` (Wiring) still say TMP36 on A0; the part is an LM35. Also add to the firmware wiring: the voltage module on A1, ACS712 20A on A3, LDR module AO on A2, buzzer on pin 7, link pin 1 → divider → GPIO16, ESP32 on its own USB. (`/sync` owns AGENTS.md.)
- [ ] Feature 6: implement `faultMask()` for overheat with its hysteresis, real `ot` in `limits.h`, and the LCD line 2 fault text. With LM35 steps of 0.5 °C, set the clear threshold at least 2 °C below the open threshold. Features 6 and 9: the minimum open time for every fault is at least 10 s (see *Short faults*).
- [ ] Feature 10: spec 0002 says offline is demonstrated by pausing the ESP32's posts, but the link is one way, so the Uno's demo button cannot tell the ESP32 directly. Decide between a new `flags` bit (a protocol `v` bump) and a separate button on the ESP32.
- [ ] Feature 13 (stretch): limits flowing back to the Uno need the ESP32 TX → Uno RX wire (no divider needed) and a new line type.
- [ ] Feature 16: put the phone hotspot name and password in `secrets.h` before the defense, and rehearse the home WiFi off → hotspot switch. Open the app about 2 minutes before you start, so the free server is awake and the first post doesn't block for up to 65 s.
- [ ] Check the exact latest `espressif32` 6.x release and how to produce `x509_crt_bundle.bin` for core 2.0.x at build time (this moves; verify current docs).
- [ ] The Neon free compute hours item from spec 0002 still stands, now with a real post every 5 s.
