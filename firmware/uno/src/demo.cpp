#include "demo.h"

namespace {

DemoState startStep(DemoState demo, DemoStep step, uint32_t nowMs) {
  DemoState next = demo;
  next.step = step;
  next.stepStartMs = nowMs;
  next.sentStarted = false;
  next.pending = PENDING_NONE;
  return next;
}

}  // namespace

// --- Button ------------------------------------------------------------------

ButtonStep buttonNext(ButtonState prev, bool rawPressed, uint32_t nowMs) {
  ButtonState next = prev;
  ButtonEvent event = BUTTON_NONE;

  if (rawPressed != next.rawPressed) {
    next.rawPressed = rawPressed;
    next.rawChangedMs = nowMs;
  }

  if (next.rawPressed != next.pressed && nowMs - next.rawChangedMs >= BUTTON_DEBOUNCE_MS) {
    next.pressed = next.rawPressed;
    if (next.pressed) {
      next.pressStartMs = next.rawChangedMs;
      next.longFired = false;
    } else if (!next.longFired) {
      event = BUTTON_SHORT;
    }
  }

  if (next.pressed && !next.longFired && nowMs - next.pressStartMs >= DEMO_LONG_PRESS_MS) {
    next.longFired = true;
    event = BUTTON_LONG;
  }

  return {next, event};
}

// --- Demo state --------------------------------------------------------------

uint8_t demoStepBit(DemoStep step) {
  switch (step) {
    case DEMO_OVERHEAT:
      return FAULT_BIT_OVERHEAT;
    case DEMO_SHADING:
      return FAULT_BIT_SHADING;
    case DEMO_LOW_OUTPUT:
      return FAULT_BIT_LOW_OUTPUT;
    case DEMO_PANEL_CUT:
      return FAULT_BIT_PANEL_CUT;
  }
  return 0;
}

uint8_t demoStepIndex(DemoStep step) {
  switch (step) {
    case DEMO_OVERHEAT:
      return FAULT_INDEX_OVERHEAT;
    case DEMO_SHADING:
      return FAULT_INDEX_SHADING;
    case DEMO_LOW_OUTPUT:
      return FAULT_INDEX_LOW_OUTPUT;
    case DEMO_PANEL_CUT:
      return FAULT_INDEX_PANEL_CUT;
  }
  return 0;
}

DemoStep nextStep(DemoStep step, bool dark) {
  const DemoStep next = static_cast<DemoStep>((step + 1) % DEMO_STEP_COUNT);
  if (next == DEMO_SHADING && dark) return DEMO_LOW_OUTPUT;
  return next;
}

bool demoHeld(const DemoState &demo, uint32_t nowMs) {
  return demo.sentStarted && nowMs - demo.sentStartMs >= DEMO_MIN_STEP_MS;
}

DemoPress demoOnPress(DemoState prev, ButtonEvent event, bool dark, uint32_t nowMs) {
  const DemoPress ignored = {prev, false};
  if (event == BUTTON_NONE || demoHandoverOwed(prev)) return ignored;

  if (!prev.active) {
    if (event != BUTTON_SHORT) return ignored;
    DemoState next = startStep(prev, DEMO_OVERHEAT, nowMs);
    next.active = true;
    next.lastPressMs = nowMs;
    return {next, true};
  }

  if (prev.pending == PENDING_END) return ignored;
  const bool held = demoHeld(prev, nowMs);

  if (event == BUTTON_SHORT) {
    if (prev.pending == PENDING_NEXT) return ignored;
    DemoState next = held ? startStep(prev, nextStep(prev.step, dark), nowMs) : prev;
    if (!held) next.pending = PENDING_NEXT;
    next.lastPressMs = nowMs;
    return {next, true};
  }

  // BUTTON_LONG
  DemoState next = prev;
  if (held) {
    next.active = false;
    next.pending = PENDING_NONE;
  } else {
    next.pending = PENDING_END;
    next.lastPressMs = nowMs;
  }
  return {next, true};
}

DemoState demoOnReading(DemoState prev, bool dark, uint32_t nowMs) {
  if (!prev.active) return prev;
  DemoState next = prev;

  if (next.step == DEMO_SHADING && dark && next.pending == PENDING_NONE) next.pending = PENDING_NEXT;
  if (nowMs - next.lastPressMs >= DEMO_IDLE_EXIT_MS && next.pending == PENDING_NONE) {
    next.pending = PENDING_END;
  }

  if (!demoHeld(next, nowMs)) return next;
  if (next.pending == PENDING_NEXT) return startStep(next, nextStep(next.step, dark), nowMs);
  if (next.pending == PENDING_END) {
    next.active = false;
    next.pending = PENDING_NONE;
  }
  return next;
}

FaultState demoSent(const FaultState &real, const DemoState &demo, uint8_t previousSentMask,
                    uint32_t nowMs) {
  FaultState sent = real;
  sent.flags = static_cast<uint8_t>(real.flags & ~FLAG_BIT_DEMO);

  if (demo.active) {
    sent = NO_FAULTS;
    sent.mask = demoStepBit(demo.step);
    sent.agesMs[demoStepIndex(demo.step)] = nowMs - demo.stepStartMs;
    sent.flags = static_cast<uint8_t>(real.flags | FLAG_BIT_DEMO);
  }

  if (demoHandoverOwed(demo)) {
    sent.mask = static_cast<uint8_t>(sent.mask & ~previousSentMask);
    for (uint8_t i = 0; i < FAULT_BIT_COUNT; i++) {
      if ((sent.mask & (1u << i)) == 0) sent.agesMs[i] = 0;
    }
  }
  return sent;
}

DemoState demoAfterSend(DemoState demo, uint8_t sentMask, uint32_t nowMs) {
  DemoState next = demo;
  next.sentActive = next.active;
  if (next.active && !next.sentStarted && (sentMask & demoStepBit(next.step)) != 0) {
    next.sentStarted = true;
    next.sentStartMs = nowMs;
  }
  return next;
}
