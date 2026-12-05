# Firmware (Uno and ESP32)

## Overview

Two PlatformIO projects. The Uno reads the sensors, decides faults against its limits, drives the fault LED and LCD, and sends one line per reading over serial. The ESP32 only handles WiFi: it reads that line and posts it to the server over HTTPS with the device key. The board keeps working (LED, LCD) with no WiFi.

## Wiring (Uno)

TMP36 temperature on A0, panel voltage on A1, LDR light on A2, current on A3, dust knob (potentiometer) on A4, fault LED on pin 8, 16x2 LCD on pins 12, 11, 5, 4, 3, 2. Demo fault button arrives with feature 10.

## Key files

| File | Owns |
|---|---|
| `uno/src/main.cpp` | Uno sketch (serial at 9600) |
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
```

First time on the ESP32: copy `include/secrets.example.h` to `include/secrets.h` and fill in WiFi, `API_URL`, and the same `DEVICE_KEY` as the server.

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
- Never commit `secrets.h`.

## Agent skills

- [build-platformio](../.claude/skills/build-platformio/): `leokemp223/embed-ai-tool`, builds and firmware artifacts
- [esp32-firmware-engineer](../.claude/skills/esp32-firmware-engineer/): `adamlipecz/esp32-firmware-engineer-skill`, ESP32 WiFi, TLS, serial, debugging

## Related specs

- [Hardware architecture](../docs/hardware/README.md) (full parts list with have / to-buy status, every connection, build steps; part photos in `docs/hardware/photos/`)

- [0001 Stack and architecture](../docs/specs/0001-stack-architecture/index.md) (board to server, board TLS, ESP32 posting rules)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
