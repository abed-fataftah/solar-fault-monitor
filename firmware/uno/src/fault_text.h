// LCD line 2 while a fault is open (spec 0005, AC-3). Pure and free of
// Arduino headers (its own one decimal formatter instead of dtostrf), so it
// builds in the `native` test env.
#pragma once

#include <stdint.h>

constexpr uint8_t FAULT_TEXT_COLUMNS = 16;
constexpr uint8_t FAULT_TEXT_SIZE = FAULT_TEXT_COLUMNS + 1;

// Writes `OVERHEAT <t>C` (e.g. `OVERHEAT 64.2C`, at most 15 characters for
// -40.0 to 125.0), padded with spaces to 16, into `out` (at least 17 bytes),
// and returns true while bit 0 of `mask` is set. Returns false, writing
// nothing, when no fault it knows is set; the caller shows the normal line.
bool formatFaultLine2(char *out, uint8_t mask, float tempC);
