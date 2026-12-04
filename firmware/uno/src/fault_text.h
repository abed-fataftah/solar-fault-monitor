// LCD line 2 while a fault is open or at night (spec 0005, AC-3; spec 0008,
// AC-9). Pure and free of Arduino headers (its own decimal formatter instead
// of dtostrf), so it builds in the `native` test env.
#pragma once

#include <stdint.h>

#include "faults.h"

constexpr uint8_t FAULT_TEXT_COLUMNS = 16;
constexpr uint8_t FAULT_TEXT_SIZE = FAULT_TEXT_COLUMNS + 1;

// Each open fault shows for this long, then the next one in line.
constexpr uint32_t FAULT_TEXT_TURN_MS = 2000;

// With faults open, writes one of them into `out` (at least 17 bytes), padded
// with spaces to 16, and returns true. They take turns every 2 s in the order
// panel cut, overheat, low output, shading:
//   `PANEL CUT 0.12V`, `OVERHEAT 64.2C`, `LOW OUT 1.20W`, `SHADED 22%`
// A NaN value prints `--` in place of its number. Returns false, writing
// nothing, when no fault is open; the caller shows another line.
bool formatFaultLine2(char *out, uint8_t mask, const Readings &readings, uint32_t nowMs);

// Writes `NIGHT L<l>%` (e.g. `NIGHT L4%`), padded to 16. Call it only when no
// fault is open and the dark flag is on.
void formatNightLine2(char *out, const Readings &readings);
