# Verify: Uno to ESP32 link · spec 0003 · updated 2026-12-03
_Steps derived from spec 0003 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Everything here needs the real boards on your desk._

## Before you start
- [ ] `cp firmware/esp32/include/secrets.example.h firmware/esp32/include/secrets.h` (if missing), then fill in both networks, `API_URL` (the deployed Render URL) and `DEVICE_KEY`
- [ ] Flash the ESP32: `cd firmware/esp32 && pio run -t upload`, then `pio device monitor` (115200)

## Wiring
- [ ] Wire Uno pin 1 → 1kΩ → node → 2kΩ (two 1k in series) → GND, node → ESP32 GPIO16, Uno GND ↔ ESP32 GND, ESP32 on its own USB, nothing from the ESP32 back to the Uno. With the Uno idle, the multimeter reads 3.0 to 3.4V on GPIO16 → AC-1

## Normal Uno build (`pio run -e uno -t upload` in firmware/uno)
- [ ] Uno USB monitor (9600) shows one `R,1,…` line per second with `seq` from 1, `flags` and `mask` 0, empty ages (`…,<rawD>,*CS`), plus a `C,1,ot=60.0,pc=1.00,lo=2.50,sh=30,dk=10*4C` line every 5 s for the first minute, then every 60 s → AC-2, AC-3
- [ ] Paste three captured `R` lines into the shared parser (`parseSerialLine` then `toReadingPost`, then `ReadingPostSchema.parse`): all pass → AC-2
- [ ] Value source, temperature: read raw A0 at room temperature (about 51 means LM35). `tempC` within ±2 °C of a room thermometer; hold the LM35 and it rises → AC-2
- [ ] Value source, voltage: same source on the voltage module and a multimeter, `voltageV` within ±0.2V; disconnect it and it reads 0.00 → AC-2
- [ ] Value source, current: nothing flowing → `currentA` 0.000 and raw A3 near `ACS_ZERO_RAW` → AC-2
- [ ] Value source, light: cover the LDR → `lightPct` drops toward 0; desk lamp → toward 100 (set `LIGHT_RAW_DARK` and `LIGHT_RAW_BRIGHT` in `calibration.h` from the raw A2 values) → AC-2
- [ ] Value source, dust: turn the knob end to end → `dustPct` 0 to 100 → AC-2
- [ ] Measure the Uno 5V pin and set `ADC_VREF_V`; measure raw A3 with no current and set `ACS_ZERO_RAW`; reflash → AC-2
- [ ] LCD shows `Solar monitor` / `starting`, then `<V>V <A>A <W>W` and `<T>C L<l>% D<d>%`, updating each second with no flicker; wattage (LCD line 1) equals V × A → AC-4
- [ ] Unplug the ESP32 (or turn WiFi off): the LCD keeps updating → AC-4

## ESP32 log
- [ ] `RX <line>` once a second, `SESSION <id> (boot)` on the first reading, `WIFI up <ssid> <ip>`, `TIME synced`, then `POST seq=<n> status=404 ms=<..> {…}` every 5 s against the deployed server before feature 6 (TLS handshake works, no `setInsecure`) → AC-10
- [ ] The posted JSON numbers are the line's text unchanged (e.g. `12.41` stays `12.41`), `sessionId` is 8 lowercase hex, `limits` appears only after the first `C` line → AC-10
- [ ] Status LED (GPIO2) blinks at 1 Hz while the server answers 404, and keeps blinking during a long first post → AC-11
- [ ] Point `API_URL` at `http://<laptop-ip>:8787` with `corepack pnpm dev` running: posts go out over plain HTTP → AC-10
- [ ] Every 60 s a `STATS` line: `gaps=0`, and `session rx` equals `last seq − first seq + 1` → AC-6

## Self test build (`pio run -e uno_selftest -t upload`; desk only, never for the defense)
- [ ] ESP32 logs `RX` for the golden normal line, the config line, the overheat and demo lines, then `DROP checksum count=1`, and the `STATS` comment count rises by 1 → AC-7
- [ ] The three golden POST bodies match `packages/shared/src/serial/fixtures.ts` expected JSON, except `sessionId` (random on the board) and each `faultAgesMs` value, which is at least the expected one → AC-7
- [ ] The first normal line (`seq` 1) logs `SESSION <id> (uno reset)` → AC-8
- [ ] Every 60 s: the fault LED on pin 8 lights for 10 s, the buzzer gives 3 short beeps (150 ms on and off), the line shows `flags` 2, `mask` 1 and a growing age, and the ESP32 posts right away instead of waiting for the 5 s tick → AC-5, AC-10
- [ ] With the ESP32 unplugged, the demo fault still lights the LED and beeps → AC-5
- [ ] Buzzer desk test first: a steady tone on 5V means active (keep `BUZZER_IS_PASSIVE = false`); only a click means passive (set it to true) → AC-5

## Failure cases
- [ ] Cold server: wait until Render sleeps (15 min idle), reset the ESP32: the first post may take up to 65 s, `STATS` still shows `gaps=0` → AC-6, AC-10
- [ ] Press the Uno reset button: `SESSION <id> (uno reset)` and posting continues → AC-8
- [ ] Home WiFi off, hotspot on: `WIFI down`, LED off, then `WIFI up <hotspot>` within 30 s with no reflash, `gaps=0` → AC-9, AC-11
- [ ] Both networks off for over 5 minutes: the log shows `WIFI down for 5 minutes, restarting` and the ESP32 reboots → AC-9
- [ ] Once feature 6's route exists, a wrong `DEVICE_KEY` shows `status=401` then `dropped`, and that seq is not posted again → AC-10
- [ ] Soak: 10 minutes including a cold start, a WiFi off and on, and a Uno reset; `STATS` gaps stay 0 → AC-6, AC-8, AC-9

## Commands
- [ ] `cd firmware/uno && pio run -e uno && pio run -e uno_selftest` → both SUCCESS
- [ ] `cd firmware/esp32 && pio run` → SUCCESS
- [ ] `grep -rn setInsecure firmware/` → no hits

## Acceptance-criteria coverage
- AC-1 wiring step · AC-2 normal build and value source steps · AC-3 config line step · AC-4 LCD and unplugged steps · AC-5 self test LED, beep and buzzer steps · AC-6 STATS, cold server and soak · AC-7 self test golden and drop steps · AC-8 session steps · AC-9 WiFi and restart steps · AC-10 ESP32 log, http, 401 steps · AC-11 status LED steps
