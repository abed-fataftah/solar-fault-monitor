// Fault decision for the Uno (spec 0005, "Uno overheat rule"; spec 0008,
// "State transitions"). One pure step function: the previous tracker, a
// reading and the limits in, the next tracker and the fault state out.
// `main.cpp` keeps the tracker (the edge); the LED, buzzer, LCD and `R` line
// react only to the state. Includes nothing from Arduino, so it also builds in
// the `native` test env.
#pragma once

#include <stdint.h>

#include "limits.h"
#include "protocol.h"

constexpr uint8_t FAULT_BIT_COUNT = 4;  // bits 0 to 3 in protocol v1

// Each fault's slot in agesMs, by bit number (spec 0002).
constexpr uint8_t FAULT_INDEX_OVERHEAT = 0;    // FAULT_BIT_OVERHEAT
constexpr uint8_t FAULT_INDEX_LOW_OUTPUT = 1;  // FAULT_BIT_LOW_OUTPUT
constexpr uint8_t FAULT_INDEX_PANEL_CUT = 2;   // FAULT_BIT_PANEL_CUT
constexpr uint8_t FAULT_INDEX_SHADING = 3;     // FAULT_BIT_SHADING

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

// One per fault, driven by the shared rule step.
struct RuleTracker {
  uint8_t count;      // readings in a row meeting the open condition, while closed
  uint32_t firstMs;   // nowMs of the first of them: the detection moment
  bool open;
  uint32_t openedMs;  // nowMs when it opened
};

// The night flag (spec 0008, AC-1): 3 readings in a row flip it either way.
struct DarkTracker {
  uint8_t count;  // readings in a row toward the other state
  bool dark;      // sent in `flags` bit 0
};

// Memory for the shading rule's sudden drop check (spec 0008, AC-7).
struct LightTracker {
  bool everBright;        // false until the first bright reading since boot
  uint32_t lastBrightMs;  // nowMs of the last bright reading
};

struct FaultTracker {
  RuleTracker overheat;
  RuleTracker lowOutput;
  RuleTracker panelCut;
  RuleTracker shading;
  DarkTracker dark;
  LightTracker light;
};

constexpr RuleTracker RULE_CLOSED = {0, 0, false, 0};

constexpr FaultTracker FAULT_TRACKER_START = {
    RULE_CLOSED, RULE_CLOSED, RULE_CLOSED, RULE_CLOSED, {0, false}, {false, 0},
};

struct FaultStep {
  FaultTracker next;
  FaultState state;
};

// Call once per 1 s reading. All time arithmetic is unsigned subtraction, so
// it survives the millis() wrap. A NaN value never counts toward opening and
// never clears.
FaultStep stepFaults(const FaultTracker &prev, const Readings &readings, const Limits &limits,
                     uint32_t nowMs);
