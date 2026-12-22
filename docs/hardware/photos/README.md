# Part photos

Photos of the real parts, taken 2026-12-03. Specs and wiring guides refer to these.

| Photo | Part | Pin labels on the board |
|---|---|---|
| [arduino-uno.jpg](arduino-uno.jpg) | Arduino Uno R3 (clone) with USB-B cable | Standard Uno headers |
| [esp32-devkit.jpg](esp32-devkit.jpg) | ESP32 DevKit, 38 pin, WROOM, CH340C, USB-C | Serial2 RX is labelled `G16`, TX is `G17`; GND at top right and on the left |
| [lcd-16x2.jpg](lcd-16x2.jpg) | 16x2 LCD (HD44780), blue backlight. Replaced on 2026-12-17 by the 1602A below | `GND VDD VO RS RW E D0–D7 BLA BLK` |
| [lcd-16x2-1602a.jpg](lcd-16x2-1602a.jpg), [lcd-16x2-1602a-back.jpg](lcd-16x2-1602a-back.jpg) | 16x2 LCD 1602A (HD44780), blue backlight, the one in use. No I2C backpack; 100Ω backlight resistor R8 (`101`) on board | `VSS VDD V0 RS RW E D0–D7 A K` |
| [buzzer.jpg](buzzer.jpg) | Piezo buzzer with flange, red and black leads | Red +, black − |
| [ldr-module.jpg](ldr-module.jpg) | LDR light module, LM393 | `VCC GND DO AO` |
| [acs712-module.jpg](acs712-module.jpg) | ACS712 current module | `GND OUT VCC` |
| [voltage-sensor-module.jpg](voltage-sensor-module.jpg) | Voltage sensor, 0 to 25V | `S + −`, screw terminal `GND VCC` |
| [jumpers-female-male.jpg](jumpers-female-male.jpg) | 10 female-to-male jumper wires | |
| [jumpers-male-male.jpg](jumpers-male-male.jpg) | 8 male-to-male jumper wires | |
| [resistors-divider-1.jpg](resistors-divider-1.jpg), [resistors-divider-2.jpg](resistors-divider-2.jpg) | The two resistors for the old 1k + 2.2k divider. No longer used, see resistors-final-set.jpg | Values never measured |
| [breadboard-current.jpg](breadboard-current.jpg) | Breadboard as wired so far: LED with resistor, LM35 | |

Added 2026-12-05, the power side:

| Photo | Part | Labels |
|---|---|---|
| [solar-panel.jpg](solar-panel.jpg), [solar-panel-label.jpg](solar-panel-label.jpg) | Sunpro SP30-36P, 30W poly panel, 650 × 350 mm | Vmp 17.3V, Imp 1.74A, Voc 21.7V, Isc 1.89A |
| [charge-controller.jpg](charge-controller.jpg) | PWM solar charge controller with LCD and 2 USB ports | Screws left to right: panel `+ −`, battery `+ −`, load `+ −` |
| [battery-label.jpg](battery-label.jpg), [battery-terminals.jpg](battery-terminals.jpg) | Ultracell UL5-12 sealed lead-acid battery, 12V 5Ah | 4.8 mm flat tabs, red `+`, black `−` |
| [disconnect-switch.jpg](disconnect-switch.jpg) | Hager SBB216 2-pole switch, 16A | Inputs `1 3` on top, outputs `2 4` below |

Added 2026-12-06, the small parts and the lamp:

| Photo | Part | Labels |
|---|---|---|
| [resistors-assorted.jpg](resistors-assorted.jpg) | About 10 loose resistors, mixed values | Bands unread; measure each before use |
| [buttons-transistors.jpg](buttons-transistors.jpg) | 4 tactile push buttons, 6x6 mm, and 2 TO-92 transistors | Transistor marking not readable in the photo; should be 2N2222 |
| [potentiometer-b10k.jpg](potentiometer-b10k.jpg) | 10k linear potentiometer, the dust knob | `B10K`, 3 legs |
| [led-lamp-mr16.jpg](led-lamp-mr16.jpg) | 12V LED spot lamp | `MR16b 4.2W 4500K 38° 12V GU5.3`, two pins |
| [multimeter-cem-dt12t.jpg](multimeter-cem-dt12t.jpg) | CEM DT-12T multimeter, the one in use | Autoranging, fixed leads (no sockets). DC volts is the straight line V, second dial position right of OFF; the screen shows V or mV by itself |

Added 2026-12-18, the resistors used in the build (the board was cleared and started again):

| Photo | Part | Labels |
|---|---|---|
| [resistors-final-set.jpg](resistors-final-set.jpg) | The 6 resistors the build uses, all of them: 3 blue metal film, 3 beige carbon | Blue: red red black black brown = 220Ω 1% (×3, the ESP32 divider). Beige: red red brown gold = 220Ω (×2, backlight and LED); brown black red gold = 1kΩ (×1, LCD contrast) |
