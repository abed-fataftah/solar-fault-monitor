// Non blocking 3 beep pattern: 150 ms on, 150 ms off, three times. Started
// only when a critical fault (panel cut or overheat, the "critical" rows of
// spec 0002's severity column) newly opens; shading and low output open
// silently (spec 0008, AC-10, replacing spec 0003 AC-5's "any new bit").
// Pure: the caller keeps the state and drives the pin from buzzerIsOn().
#pragma once

#include <stdint.h>

#include "protocol.h"

constexpr uint32_t BEEP_ON_MS = 150;
constexpr uint32_t BEEP_PERIOD_MS = 300;
constexpr uint8_t BEEP_COUNT = 3;

constexpr uint8_t BUZZER_FAULT_BITS = FAULT_BIT_OVERHEAT | FAULT_BIT_PANEL_CUT;

struct BuzzerState {
  bool active;
  uint32_t startMs;
};

constexpr BuzzerState BUZZER_IDLE = {false, 0};

// A new critical bit in `mask` (compared with `previousMask`) starts the
// pattern again from the beginning, even partway through one.
inline BuzzerState buzzerNext(BuzzerState state, uint8_t previousMask, uint8_t mask, uint32_t nowMs) {
  if ((mask & ~previousMask & BUZZER_FAULT_BITS) != 0) return {true, nowMs};
  if (state.active && nowMs - state.startMs >= BEEP_PERIOD_MS * BEEP_COUNT) return BUZZER_IDLE;
  return state;
}

inline bool buzzerIsOn(BuzzerState state, uint32_t nowMs) {
  if (!state.active) return false;
  const uint32_t elapsed = nowMs - state.startMs;
  return elapsed < BEEP_PERIOD_MS * BEEP_COUNT && elapsed % BEEP_PERIOD_MS < BEEP_ON_MS;
}

inline bool buzzerPatternRunning(BuzzerState state, uint32_t nowMs) {
  return state.active && nowMs - state.startMs < BEEP_PERIOD_MS * BEEP_COUNT;
}

// The pin level with the demo button's click (spec 0009, AC-9): the 3 beeps,
// or the click while it is still due (`clickUntilMs` in the future) and the
// beeps are not running, so a click never adds a blip between beeps.
inline bool buzzerPinOn(BuzzerState state, uint32_t clickUntilMs, uint32_t nowMs) {
  if (buzzerIsOn(state, nowMs)) return true;
  return !buzzerPatternRunning(state, nowMs) && static_cast<int32_t>(clickUntilMs - nowMs) > 0;
}
