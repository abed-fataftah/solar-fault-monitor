# Firmware (Uno and ESP32)

## Overview

Two PlatformIO projects. The Uno reads the sensors, decides faults against its limits, drives the fault LED and LCD, and sends one line per reading over serial. The ESP32 only handles WiFi: it reads that line and posts it to the server over HTTPS with the device key. The board keeps working (LED, LCD) with no WiFi.

## Wiring (Uno)

LM35 temperature on A0, panel voltage on A1, LDR light on A2, ACS712 current on A3, dust knob (potentiometer) on A4, fault LED on pin 8, buzzer on pin 7, demo fault button on pin 6 (to GND, `INPUT_PULLUP`), 16x2 LCD on pins 12, 11, 5, 4, 3, 2. The ESP32 reads the Uno's lines on Serial2 (GPIO 16) and sends limits back from GPIO 17 to Uno pin 9 (receive only SoftwareSerial; pin 10 is its unused TX). `uno/include/pins.h` is the source of truth.

## Key files

| File | Owns |
|---|---|
| `uno/src/main.cpp` | Uno sketch (serial at 9600) |
| `uno/include/pins.h`, `limits.h`, `calibration.h`, `protocol.h` | Pins and timing, default fault limits, sensor calibration, the `R` line format |
| `uno/src/faults.*` | `stepFaults()`: the pure fault rules (open after a hold, clear with hysteresis and a minimum open time) |
| `uno/src/fault_text.*`, `lcd_view.*`, `buzzer.h`, `demo.*` | LCD fault text, LCD screen, buzzer, demo button cycle |
| `uno/src/limits_line.*`, `limit_store.*` | The `L` line from the ESP32 and the limits kept in EEPROM |
| `uno/src/selftest.*` | Desk self test (`uno_selftest` env only, never for the defense) |
| `esp32/src/reader.*`, `body.*`, `poster.*`, `network.*` | Read and check Uno lines, build the JSON body, HTTPS post, WiFi and SNTP |
| `esp32/src/limits_line.*` | Turn the post answer's limits into the `L` line for the Uno |
| `esp32/tools/update_cert_bundle.py` | Rebuild `data/cert/x509_crt_bundle.bin` when roots change |
| `uno/platformio.ini` | Uno env, pinned libraries |
| `esp32/src/main.cpp` | ESP32 sketch (monitor at 115200) |
| `esp32/platformio.ini` | ESP32 env, pinned libraries, TLS bundle |
| `esp32/include/secrets.example.h` | Template for the git ignored `secrets.h` |

## Commands

Run inside `firmware/uno` or `firmware/esp32` (PlatformIO CLI or the VS Code extension):

```bash
pio run                  # build
pio run -t upload        # flash the connected board
pio device monitor       # serial log (9600 Uno, 115200 ESP32)
pio test -e native       # Unity tests of the pure code on your PC (needs gcc; CI runs them)
pio run -e uno_selftest -t upload   # Uno only: desk self test with golden lines
```

First time on the ESP32: copy `include/secrets.example.h` to `include/secrets.h` and fill in WiFi, `API_URL`, and the same `DEVICE_KEY` as the server. Up to three networks can be set (`WIFI_SSID_1` to `WIFI_SSID_3`; leave 2 and 3 as `""` to skip them). The ESP32 joins whichever one is in range (`WiFiMulti`), so set the venue WiFi and one or two phone hotspots (2.4 GHz only).

## Conventions

- Non blocking `loop()`: no `delay()`; use `millis()` timers so serial, sensors and the LCD never stall.
- Pins, limits and intervals are named `constexpr` values in one header per board; no magic numbers in logic.
- Pin every library version in `platformio.ini` (`lib_deps = owner/name@^x.y.z`).
- Uno: wrap string literals in `F()` and avoid `String` (2 KB of RAM).
- Keep fault decisions in small pure functions (readings in, fault state out) so they mirror the server's logic and can be reasoned about in the report.
- The serial and JSON message format must match the schema in `packages/shared` exactly.

## Gotchas

- ESP32 TLS uses the certificate bundle, never `setInsecure()` (only allowed for the first tracer bullet, removed before demo day). Sync time over SNTP before the first HTTPS call.
- First post after boot uses a long timeout (about 65 s, the server may be cold); later posts about 10 s. On failure keep only the latest reading; on 401 or 422 log and drop it.
- The board has no real clock; the server stamps every reading time.
- The Uno runs a 4 s hardware watchdog (`wdt_enable(WDTO_4S)`, reset once per `loop()`): a mains spike that freezes the chip reboots it. Never add a blocking wait longer than that.
- The ESP32 retries WiFi every 5 s and restarts itself after 5 minutes without a connection (`config.h`).
- Never commit `secrets.h`.

## Agent skills

- [build-platformio](../.claude/skills/build-platformio/): `leokemp223/embed-ai-tool`, builds and firmware artifacts
- [esp32-firmware-engineer](../.claude/skills/esp32-firmware-engineer/): `adamlipecz/esp32-firmware-engineer-skill`, ESP32 WiFi, TLS, serial, debugging

## Related specs

- [Hardware architecture](../docs/hardware/README.md) (full parts list with have / to-buy status, every connection, build steps; part photos in `docs/hardware/photos/`)

- [0001 Stack and architecture](../docs/specs/0001-stack-architecture/index.md) (board to server, board TLS, ESP32 posting rules)
- [0003 Uno to ESP32 link](../docs/specs/0003-uno-esp32-link/index.md) (wiring, `R` line, posting), [0005 Overheat alert](../docs/specs/0005-overheat-alert-end-to-end/index.md) (overheat rule), [0008 Low output, shading and offline](../docs/specs/0008-low-output-shading-offline/index.md), [0009 Demo button](../docs/specs/0009-demo-fault-button/index.md), [0014 Adjustable limits](../docs/specs/0014-adjustable-limits/index.md) (`L` line, pin 9, EEPROM)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
