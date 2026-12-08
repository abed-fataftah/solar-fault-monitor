// Demo fault button (spec 0009). A button on pin 6 cycles the board through
// demo faults: a short press shows the next one (overheat, shading, low
// output, panel cut, then around again), each on the wire at least 10 s; a
// 2 s hold ends demo mode, and so do 5 minutes with no press.
//
// While demo mode is on, what is sent (and shown on the LCD, LED and buzzer)
// is the demo step only, with the demo flag; the real fault rules keep running
// underneath in `stepFaults`. One reading with the old bit cleared (the
// handover) separates real rows from demo rows on the server.
//
// Pure and free of Arduino headers, so it builds in the `native` test env.
// `main.cpp` keeps the state (the edge) and reads the pin.
#pragma once

#include <stdint.h>

#include "faults.h"
#include "limits.h"
#include "protocol.h"

// --- Button ------------------------------------------------------------------

enum ButtonEvent : uint8_t { BUTTON_NONE, BUTTON_SHORT, BUTTON_LONG };

struct ButtonState {
  bool rawPressed;        // last raw pin level, true when LOW
  uint32_t rawChangedMs;  // nowMs of the last raw change (debounce clock)
  bool pressed;           // debounced level
  uint32_t pressStartMs;  // raw edge that became the debounced press
  bool longFired;         // the long press already fired for this hold
};

struct ButtonStep {
  ButtonState next;
  ButtonEvent event;
};

constexpr ButtonState BUTTON_START = {false, 0, false, 0, false};

// A button already held at boot: it fires nothing until it is released (AC-1).
inline ButtonState buttonHeldAtBoot(uint32_t nowMs) { return {true, nowMs, true, nowMs, true}; }

// Call every loop with the raw pin level. A level counts once it has held
// 30 ms. A short press fires on release (before 2 s); a long press fires at the
// 2 s mark while still held, and its release fires nothing.
ButtonStep buttonNext(ButtonState prev, bool rawPressed, uint32_t nowMs);

// --- Demo state --------------------------------------------------------------

enum DemoStep : uint8_t { DEMO_OVERHEAT, DEMO_SHADING, DEMO_LOW_OUTPUT, DEMO_PANEL_CUT };
constexpr uint8_t DEMO_STEP_COUNT = 4;

enum DemoPending : uint8_t { PENDING_NONE, PENDING_NEXT, PENDING_END };

struct DemoState {
  bool active;           // demo mode on
  DemoStep step;         // current fault
  uint32_t stepStartMs;  // when the current step started: the age origin
  uint32_t sentStartMs;  // first reading that carried the step's bit: the origin of `held`
  bool sentStarted;      // false until that first reading
  uint32_t lastPressMs;  // last accepted press, for the auto exit
  DemoPending pending;   // a remembered press
  bool sentActive;       // the previous sent reading carried the demo flag
};

constexpr DemoState DEMO_START = {false, DEMO_OVERHEAT, 0, 0, false, 0, PENDING_NONE, false};

struct DemoPress {
  DemoState next;
  bool accepted;  // true -> a 40 ms click
};

// The fault bit and age slot of a step.
uint8_t demoStepBit(DemoStep step);
uint8_t demoStepIndex(DemoStep step);

// The cycle order, skipping shading while `dark` is on (spec 0002: no shading at night).
DemoStep nextStep(DemoStep step, bool dark);

// The current step has been on the wire at least DEMO_MIN_STEP_MS.
bool demoHeld(const DemoState &demo, uint32_t nowMs);

// Demo was turned on or off and no reading has carried that change yet.
inline bool demoHandoverOwed(const DemoState &demo) { return demo.active != demo.sentActive; }

// A button event. `dark` is the last reading's real dark flag.
DemoPress demoOnPress(DemoState prev, ButtonEvent event, bool dark, uint32_t nowMs);

// At each reading, before sending: the dark skip, the auto exit, then a
// remembered switch or end once the step is held.
DemoState demoOnReading(DemoState prev, bool dark, uint32_t nowMs);

// What to send: the real state with demo off, else the demo step alone with
// the demo flag; on a handover reading, the previous sent bits are held back.
// The dark flag is always the real one.
FaultState demoSent(const FaultState &real, const DemoState &demo, uint8_t previousSentMask,
                    uint32_t nowMs);

// After sending: records the handover as done and when the step first went out.
DemoState demoAfterSend(DemoState demo, uint8_t sentMask, uint32_t nowMs);

// The self test build's periodic overlay only runs with demo off and no
// handover owed, so it never mixes with the button.
inline bool demoAllowsSelftestOverlay(const DemoState &demo) {
  return !demo.active && !demoHandoverOwed(demo);
}
