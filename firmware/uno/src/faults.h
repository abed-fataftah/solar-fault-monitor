// Fault decision for the Uno (spec 0003, "Uno loop"; spec 0005, "Uno overheat
// rule"). One pure step function: the previous tracker, a reading and the
// limits in, the next tracker and the fault state out. `main.cpp` keeps the
// tracker (the edge); the LED, buzzer and `R` line react only to the state.
// Includes nothing from Arduino, so it also builds in the `native` test env.
#pragma once

#include <stdint.h>

#include "limits.h"
#include "protocol.h"

constexpr uint8_t FAULT_BIT_COUNT = 4;  // bits 0 to 3 in protocol v1
constexpr uint8_t FAULT_INDEX_OVERHEAT = 0;  // its slot in agesMs; its mask is FAULT_BIT_OVERHEAT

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

struct OverheatTracker {
  uint8_t aboveCount;     // readings in a row with tempC >= ot, while closed
  uint32_t firstAboveMs;  // nowMs of the first of them: the detection moment
  bool open;
  uint32_t openedMs;      // nowMs when the 3rd reading opened it
};

struct FaultTracker {
  OverheatTracker overheat;  // features 9 and 10 add theirs
};

constexpr FaultTracker FAULT_TRACKER_START = {{0, 0, false, 0}};

struct FaultStep {
  FaultTracker next;
  FaultState state;
};

// Call once per 1 s reading. All time arithmetic is unsigned subtraction, so
// it survives the millis() wrap.
FaultStep stepFaults(const FaultTracker &prev, const Readings &readings, const Limits &limits,
                     uint32_t nowMs);
