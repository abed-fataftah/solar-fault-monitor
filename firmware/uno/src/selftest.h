// Desk only self test (`uno_selftest` env, -D LINK_SELF_TEST; spec 0003,
// "Self test build"). Never flash it for the defense: the golden lines carry a
// non demo overheat.
#pragma once

#include <stdint.h>

#include "faults.h"

// Lines printed at boot, 1 s apart, before any normal line: the golden lines
// from spec 0002 (config before the overheat line, so the two lines whose
// expected JSON has limits get them), a bad checksum line and a comment line.
constexpr uint8_t SELFTEST_LINE_COUNT = 6;

// Copies line `index` (0 based) into `out` (at least 161 bytes); returns its length.
uint8_t selftestLine(char *out, uint8_t index);

// Every 60 s after the normal run starts: overheat plus the demo flag for 10 s,
// with a real age.
FaultState selftestDemoOverlay(FaultState faults, uint32_t runMs);
