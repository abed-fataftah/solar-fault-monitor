#include "faults.h"

namespace {

constexpr OverheatTracker OVERHEAT_CLOSED = {0, 0, false, 0};

// Spec 0005, "Uno overheat rule":
//   closed, tempC >= ot  -> count up; the 1st sets firstAboveMs, the 3rd opens
//   closed, tempC <  ot  -> count back to 0
//   open, tempC <= ot - gap and open for >= 10 s -> closed
//   open, anything else  -> stays open
OverheatTracker stepOverheat(const OverheatTracker &prev, float tempC, float limitC,
                             uint32_t nowMs) {
  if (prev.open) {
    const bool coolEnough = tempC <= limitC - OVERHEAT_CLEAR_GAP_C;
    const bool openLongEnough = nowMs - prev.openedMs >= FAULT_MIN_OPEN_MS;
    return coolEnough && openLongEnough ? OVERHEAT_CLOSED : prev;
  }
  if (!(tempC >= limitC)) return OVERHEAT_CLOSED;  // also resets on NaN
  const uint8_t count = prev.aboveCount + 1;
  const uint32_t firstAboveMs = count == 1 ? nowMs : prev.firstAboveMs;
  if (count >= FAULT_CONFIRM_READINGS) return {count, firstAboveMs, true, nowMs};
  return {count, firstAboveMs, false, 0};
}

}  // namespace

FaultStep stepFaults(const FaultTracker &prev, const Readings &readings, const Limits &limits,
                     uint32_t nowMs) {
  const OverheatTracker overheat =
      stepOverheat(prev.overheat, readings.tempC, limits.overheatC, nowMs);

  FaultState state = NO_FAULTS;
  if (overheat.open) {
    state.mask |= FAULT_BIT_OVERHEAT;
    state.agesMs[FAULT_INDEX_OVERHEAT] = nowMs - overheat.firstAboveMs;
  }
  return {{overheat}, state};
}
