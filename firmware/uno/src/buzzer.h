// Non blocking 3 beep pattern (spec 0003, AC-5): 150 ms on, 150 ms off, three
// times, started whenever a fault bit is newly set. Pure: the caller keeps the
// state and drives the pin from buzzerIsOn().
#pragma once

#include <stdint.h>

constexpr uint32_t BEEP_ON_MS = 150;
constexpr uint32_t BEEP_PERIOD_MS = 300;
constexpr uint8_t BEEP_COUNT = 3;

struct BuzzerState {
  bool active;
  uint32_t startMs;
};

constexpr BuzzerState BUZZER_IDLE = {false, 0};

// A new bit in `mask` (compared with `previousMask`) starts the pattern again
// from the beginning, even partway through one.
inline BuzzerState buzzerNext(BuzzerState state, uint8_t previousMask, uint8_t mask, uint32_t nowMs) {
  if ((mask & ~previousMask) != 0) return {true, nowMs};
  if (state.active && nowMs - state.startMs >= BEEP_PERIOD_MS * BEEP_COUNT) return BUZZER_IDLE;
  return state;
}

inline bool buzzerIsOn(BuzzerState state, uint32_t nowMs) {
  if (!state.active) return false;
  const uint32_t elapsed = nowMs - state.startMs;
  return elapsed < BEEP_PERIOD_MS * BEEP_COUNT && elapsed % BEEP_PERIOD_MS < BEEP_ON_MS;
}
