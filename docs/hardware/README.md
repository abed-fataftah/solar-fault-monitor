# Hardware architecture

The complete physical build: every part, what we have and what is still to buy, how each part connects, and the order to assemble it when the parts arrive. Pins and conversions come from [spec 0003](../specs/0003-uno-esp32-link/index.md); this page adds the parts list and the build steps. Photos of the real parts are in [photos/](photos/README.md).

Interactive wiring diagram (tap a part to see only its wires): https://claude.ai/artifact/4Ba5pSoKF6oQZAz8bbQKUU

## How it fits together

```
 Solar panel (+) ──► Hager switch 1→2 ──► ACS712 screw 1 → screw 2 ──┬──► controller PV (+)
                                                                     └──► voltage module VCC
 Solar panel (−) ──► Hager switch 3→4 ──────────────────────────────┬──► controller PV (−)
                                                                     └──► voltage module GND

 Controller BAT (+) ──[5A fuse]──► battery (+)      Controller BAT (−) ──► battery (−)
 Controller LOAD (+ −) ──► 12V LED lamp (or a phone on the controller's USB port)

 Sensors ──► Arduino Uno ──► LCD, fault LED, buzzer
                 │
                 │ pin 1 (TX), 5V ──[220Ω]──┬──[220Ω]──[220Ω]── GND
                 │                          │ 3.3V
                 ▼                          ▼
            USB to laptop             ESP32 G16 (RX2) ──WiFi──► server ──► phone
```

- The **Uno** reads the sensors, decides faults, and drives the LCD, LED and buzzer. It works with no WiFi.
- The **ESP32** forwards each reading to the server over WiFi. Readings go Uno → ESP32 (G16); the only thing sent back is the limits line from the app, ESP32 G17 → Uno pin 9 (spec 0014, see the wiring table below).
- Each board has **its own USB cable**. They share **GND** only.
- The sensors measure the **panel side**, between the panel and the charge controller, because the faults are about the panel. The controller charges the battery and feeds the load.
- **Never power the Uno or ESP32 from the controller's USB ports** while the sensors are wired. Cheap PWM controllers usually switch the negative wire, so panel − (tied to Uno GND through the voltage module) and battery − are not the same point. Joining them bypasses the controller's switch. Keep both boards on the laptop's USB.

## Parts list

Status as of 2026-12-06. ✅ have, 🛒 to buy now, ⏳ only if needed. The parts under *Later* are bought now but wired after the core works.

### Boards and tools

| # | Part | Qty | Status | Notes |
|---|---|---|---|---|
| 1 | Arduino Uno R3 + USB-B cable | 1 | ✅ | [photo](photos/arduino-uno.jpg) |
| 2 | ESP32 DevKit, 38 pin, WROOM, CH340C, USB-C | 1 | ✅ | [photo](photos/esp32-devkit.jpg). Serial2 RX is labelled `G16` |
| 3 | USB-C cable that carries **data**, at least 1 m | 1 | ✅ | Charge-only cables are common; if the laptop does not see the ESP32, swap the cable |
| 4 | Breadboard, full size, 2 rail pairs | 1 | ✅ | [photo](photos/breadboard-current.jpg) |
| 5 | Jumper wires, male to male | ~30 | ✅ | [photo](photos/jumpers-male-male.jpg) |
| 6 | Jumper wires, female to male | ~12 | ✅ 10 | [photo](photos/jumpers-female-male.jpg). The 3 sensor modules use 9 |
| 7 | Mixed jumper pack, 120 wires, 20 cm: 40 male-male, 40 female-male, 40 female-female | 1 | ✅ | Covers items 5 and 6 |
| 8 | Digital multimeter (DT-830 or similar), with test leads and a battery | 1 | ✅ | Resistor values, the 3.3V check, sensor calibration. Needed before step 1 of the build |
| 37 | Small flat screwdriver, crimping tool, wire stripper | 1 each | ✅ | Screw terminals, spade connectors, power wire |

### Uno to ESP32 link

| # | Part | Qty | Status | Notes |
|---|---|---|---|---|
| 9 | Resistor 220Ω, blue, 1% (red red black black brown) | 3 | ✅ | [photo](photos/resistors-final-set.jpg). The divider: one on top, two in series below, so the middle sits at 2/3 of 5V ≈ 3.33V |
| 10 | Resistor 220Ω, beige (red red brown gold) | 2 | ✅ | Same photo. LCD backlight and the fault LED |
| 11 | Resistor 1kΩ, beige (brown black red gold) | 1 | ✅ | Same photo. LCD contrast, `V0` to GND |

### Sensors

| # | Part | Qty | Status | Notes |
|---|---|---|---|---|
| 12 | LM35 temperature sensor (TO-92) | 1 | ✅ | On the breadboard |
| 13 | Voltage sensor module, 0 to 25V | 1 | ✅ | [photo](photos/voltage-sensor-module.jpg). Pins `S + −`, screws `GND VCC` |
| 14 | LDR light module, LM393 | 1 | ✅ | [photo](photos/ldr-module.jpg). Pins `VCC GND DO AO` |
| 15 | ACS712 current module | 1 | ✅ | [photo](photos/acs712-module.jpg). Pins `GND OUT VCC` |
| 16 | 10kΩ potentiometer (B10K), the dust knob | 1 | ✅ | [photo](photos/potentiometer-b10k.jpg). Stands in for dust on purpose (decided 2026-12-03) |

### Outputs

| # | Part | Qty | Status | Notes |
|---|---|---|---|---|
| 17 | 16x2 LCD, 1602A (HD44780), blue | 1 | ✅ | [front](photos/lcd-16x2-1602a.jpg), [back](photos/lcd-16x2-1602a-back.jpg). Pins `VSS VDD V0 RS RW E D0–D7 A K`; 100Ω backlight resistor (R8) on board. Replaces the [old screen](photos/lcd-16x2.jpg) (`GND … BLA BLK`, same pin order) |
| 18 | 10kΩ potentiometer, LCD contrast | 1 | ⏳ | Only 1 pot was bought (item 16). Use a ~1kΩ resistor from VO to GND; buy a pot if the text is too faint or too dark |
| 19 | Red LED + 220Ω resistor | 1 | ✅ | On the breadboard |
| 20 | Buzzer, red and black leads | 1 | ✅ | [photo](photos/buzzer.jpg) |

### Later (feature 10)

| # | Part | Qty | Status | Notes |
|---|---|---|---|---|
| 21 | Push button, tactile, 2 legs (the one in use; the photo shows the earlier 4 leg set) | 4 | ✅ | [photo](photos/buttons-transistors.jpg). Demo fault button, feature 10, on pin 6 ([spec 0009](../specs/0009-demo-fault-button/index.md)). 1 in use, 3 spare |
| 24 | 2N2222 transistor (TO-92) + 1kΩ | 2 | ✅ | [photo](photos/buttons-transistors.jpg). Check the marking reads 2N2222, PN2222 or 2N2222A. Bought now, wired only if the buzzer draws more than about 30 mA. 1 spare |
| 25 | Spare 10kΩ potentiometer | 1 | ⏳ | Not bought |

### Power side (panel, controller, battery)

Status as of 2026-12-05. This replaces the earlier plan of a small 6 to 12V panel driving a load directly.

| # | Part | Qty | Status | Notes |
|---|---|---|---|---|
| 22 | Sunpro SP30-36P solar panel, 30W poly | 1 | ✅ | [photo](photos/solar-panel.jpg), [label](photos/solar-panel-label.jpg). Voc 21.7V (under the 25V module limit, about 4.3V on A1), Isc 1.89A (about 39 ADC steps on the 20A ACS712) |
| 26 | PWM solar charge controller, LCD, 2 USB | 1 | ✅ | [photo](photos/charge-controller.jpg). Screws: panel `+ −`, battery `+ −`, load `+ −` |
| 27 | Ultracell UL5-12 battery, 12V 5Ah sealed lead-acid | 1 | ✅ | [photo](photos/battery-label.jpg), [tabs](photos/battery-terminals.jpg). 4.8 mm flat tabs |
| 28 | Hager SBB216 2-pole switch, 16A | 1 | ✅ | [photo](photos/disconnect-switch.jpg). Panel disconnect; switching it to `O` triggers the panel cut fault on cue. Its indicator lamp does not light at 12V |
| 29 | Inline blade fuse holder, car type, with wire leads | 1 | ✅ | On battery `+`, close to the battery. A lead-acid battery can push hundreds of amps into a short |
| 35 | Blade fuse 5A, standard size | 3 | 🛒 | 1 in the holder, 2 spare |
| 30 | Insulated 4.8 mm female spade connectors, crimp type, red or blue | 10 | ✅ | For the battery tabs (4 needed, the rest spare). A wire twisted around a tab can slip off and short |
| 31 | Red and black wire, 1 to 1.5 mm² (16 to 18 AWG), stranded, 3 m each | 1 | ✅ | For panel, controller and battery. The thin jumper wires are for signals only |
| 23 | 12V LED lamp, MR16, 4.2W, 4500K, GU5.3 base | 1 | ✅ | [photo](photos/led-lamp-mr16.jpg). About 0.35A. Pins, not leads: it needs item 36. Most 12V MR16 LEDs run either way round; if it stays dark, swap the wires. Do not solder to the pins. On the controller's load screws, or a phone on the controller's USB port. Keeps the battery from sitting full (see Open points) |
| 36 | GU5.3 (MR16) lamp socket with wire leads | 1 | ✅ | Holds item 23. Fallback: a 2-way screw terminal block |

### Shopping order

**Shopping list: solar monitor project**

| # | Item | Qty | Exact spec |
|---|---|---|---|
| 1 | Digital multimeter | 1 | DT-830 or similar, with test leads and a battery |
| 2 | Inline blade fuse holder | 1 | Car type for standard blade fuses, with wire leads |
| 3 | Blade fuse 5A | 3 | Standard size (1 in use, 2 spare) |
| 4 | GU5.3 (MR16) lamp socket | 1 | With wire leads, for a 12V MR16 bulb |
| 5 | Potentiometer 10kΩ (optional) | 1 | Only if the 1kΩ LCD contrast resistor gives poor text |

## Connections

Rails: the breadboard's bottom `+` rail is Uno 5V, the bottom `−` rail is Uno GND. Two short jumpers join the top rails to the bottom rails.

| Part | Pin | Goes to | Notes |
|---|---|---|---|
| Uno | 5V | bottom `+` rail | |
| Uno | GND | bottom `−` rail | |
| Link | Uno pin 1 (TX) | blue 220Ω → middle row | |
| Link | middle row | blue 220Ω → blue 220Ω → `−` rail | Measure 3.0 to 3.5V here |
| Link | middle row | ESP32 `G16` | Connect only after measuring |
| ESP32 | GND | `−` rail | Shared ground |
| ESP32 | `G17` | Uno pin 9 | The limits line from the app (spec 0014). Straight wire, no divider: the ESP32's 3.3V high is enough for the Uno |
| ESP32 | `V5`, `3V3` | nothing | Powered by its own USB-C |
| LM35 | left / middle / right (flat face toward you) | `+` / A0 / `−` | Backwards it gets hot within seconds |
| Voltage module | `S` / `−` / `+` | A1 / `−` rail / nothing | |
| LDR module | `VCC` / `GND` / `AO` / `DO` | `+` / `−` / A2 / nothing | |
| ACS712 | `VCC` / `GND` / `OUT` | `+` / `−` / A3 | |
| Dust knob | outer / middle / outer | `+` / A4 / `−` | |
| LED | long leg / short leg | 220Ω → pin 8 / `−` | |
| Buzzer | red / black | pin 7 / `−` | |
| LCD | `VSS` `VDD` `V0` | `−` / `+` / ~1kΩ → `−` | Or a contrast pot: middle leg to `VO`, outer legs to `+` and `−` |
| LCD | `RS` `RW` `E` | pin 12 / `−` / pin 11 | |
| LCD | `D4` `D5` `D6` `D7` | pins 5 / 4 / 3 / 2 | `D0`–`D3` stay empty |
| LCD | `A` / `K` | `+` (220Ω if too bright) / `−` | Backlight |
| Panel | `+` lead | Hager switch `1` | Switch `2` → ACS712 screw 1 |
| Panel | `−` lead | Hager switch `3` | Switch `4` → controller panel `−` and voltage module `GND` screw |
| ACS712 | screw 2 | controller panel `+` and voltage module `VCC` screw | If the current stays at 0.00A while charging, swap the two ACS712 screws |
| Controller | battery `+` / `−` | 5A fuse → battery red tab / battery black tab | 4.8 mm spade connectors |
| Controller | load `+` / `−` | 12V MR16 lamp, in its GU5.3 socket | |
| Demo button | one leg / the other leg | pin 6 / `−` | 2 legs, each in its own breadboard row (E24, E22). No resistor (`INPUT_PULLUP`). Until it arrives, a jumper from pin 6 touched to `−` does the same |

Free Uno pins after all of this: 10, 13 (and 0, the USB receive line). Pin 10 stays free but is claimed by the limits reader, so keep it unconnected.

## Build steps when the parts arrive

Do one step at a time, check it, then move on. Wire with both USB cables unplugged.

1. **Measure the resistors.** Multimeter on Ω. Sort them: 3 blue 220Ω (divider), 2 beige 220Ω (backlight, LED), 1 beige 1kΩ (contrast).
2. **Power rails.** Uno 5V and GND to the bottom rails, two jumpers to the top rails. Plug in the Uno; measure about 5V between `+` and `−`.
3. **LCD.** Wire the LCD with a ~1kΩ resistor from `V0` to `−`. Upload the Uno sketch; if the text is too faint or too dark, use a 220Ω for contrast instead (too faint) or borrow the dust knob as a contrast pot (too dark). There are no spare resistors; all six are used.
4. **LED and buzzer.** Wire them; the `uno_selftest` build blinks and beeps them.
5. **Sensors, one at a time.** LM35, then LDR, then the dust knob, then the voltage module, then the ACS712. After each one, open `pio device monitor` (9600) and check that its value changes when you warm it, cover it or turn it.
6. **The link.** Wire the divider, plug in only the Uno, measure 3.0 to 3.5V on the middle row. Then connect ESP32 `G16` and GND.
7. **ESP32.** Fill in `include/secrets.h`, flash, open `pio device monitor` (115200). One `RX R,...` line per second means the link works.
8. **Later: the power side.** Hager switch at `O`, panel face down or covered.
   1. Battery to the controller first, through the fuse. The controller's LCD turns on and shows the battery voltage.
   2. Wire panel → switch → ACS712 → controller panel screws, and the voltage module across the controller's panel screws. Wire the lamp to the load screws.
   3. Uncover the panel and switch the Hager to `I`. Check the LCD shows volts and amps and the controller shows charging.
   4. Switch the Hager back to `O`: the panel cut fault fires.
   To take it apart, the order is reversed: panel off first, battery last. Most cheap controllers can be damaged by a panel with no battery.
9. **The demo button.** Wire it on pin 6 and flash the normal `uno` build. A short press clicks and shows `DEMO OVERHEAT` on the LCD within 1 s; a 2 s hold ends demo mode. The full check is in [spec 0009 verify.md](../specs/0009-demo-fault-button/verify.md).
10. **The limits wire.** Wire ESP32 `G17` to Uno pin 9 and flash both boards. Save a limit in the app: the ESP32 log prints `L sent L,1,...`, and the Uno's next `C` line shows the new value. The full check is in [spec 0014 verify.md](../specs/0014-adjustable-limits/verify.md).

Each step's pass criteria are in [spec 0003 verify.md](../specs/0003-uno-esp32-link/verify.md).

## Open points

- **Full battery looks like low output.** When the battery is full, the PWM controller disconnects the panel. The panel then shows near Voc with almost no current in full sun, and the low output rule (under 2.5W) fires. For the demo, keep a load running or the battery not quite full. Worth one line in the report as a known limit.
- **Indoor light is too weak.** Under room lights a 30W panel gives almost nothing. Run the live demo by a window, outdoors, or under a halogen lamp, and keep the demo button as the fallback.
- **ACS712 direction.** The program shows a backwards current as 0.00A, not a negative number. If the amps stay at zero while the controller charges, swap the two ACS712 screw wires.
- **ACS712 variant.** `calibration.h` assumes the 20A module (100 mV per A); the chip marking is not readable in the photo. Confirm with the multimeter during calibration: about 1.5A of measured current should move A3 by about 31 steps.

- Spec 0003 AC-1 expects 3.0 to 3.4V on `G16`. The divider is now three matched 220Ω (1%), one on top and two in series below, which gives 5V × 2/3 ≈ 3.33V, inside AC-1, and draws about 7.6 mA from Uno pin 1 (well under its 20 mA rating). The ESP32's input limit is 3.6V.
