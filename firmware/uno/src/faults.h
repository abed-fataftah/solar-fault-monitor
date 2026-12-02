// Fault decision for the Uno (spec 0003, "Uno loop"). One pure function:
// readings and limits in, fault state out. The LED, buzzer and the `R` line
// react only to its output. Feature 5 ships it with no rules; features 6, 9
// and 10 fill it in.
#pragma once

#include <stdint.h>

#include "limits.h"

constexpr uint8_t FAULT_BIT_COUNT = 4;  // bits 0 to 3 in protocol v1

struct Readings {
  float tempC;
  float voltageV;
  float currentA;
  float lightPct;
  float dustPct;
};

struct FaultState {
  uint8_t mask;
  uint8_t flags;
  // Age in ms per fault bit, indexed by bit number; only set bits are sent.
  uint32_t agesMs[FAULT_BIT_COUNT];
};

constexpr FaultState NO_FAULTS = {0, 0, {0, 0, 0, 0}};

FaultState faultMask(const Readings &readings, const Limits &limits, uint32_t nowMs);
