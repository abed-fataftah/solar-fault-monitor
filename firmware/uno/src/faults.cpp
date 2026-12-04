#include "faults.h"

namespace {

// The one timing rule every fault shares (spec 0008, "State transitions"):
//   closed, counts      -> count + 1 (the 1st sets firstMs); the 3rd opens it
//   closed, not counts  -> count 0
//   open, clears and open for >= 10 s -> closed
//   open, otherwise     -> stays open
RuleTracker stepRule(const RuleTracker &prev, bool counts, bool clears, uint32_t nowMs) {
  if (prev.open) {
    const bool openLongEnough = nowMs - prev.openedMs >= FAULT_MIN_OPEN_MS;
    return clears && openLongEnough ? RULE_CLOSED : prev;
  }
  if (!counts) return RULE_CLOSED;
  const uint8_t count = prev.count + 1;
  const uint32_t firstMs = count == 1 ? nowMs : prev.firstMs;
  if (count >= FAULT_CONFIRM_READINGS) return {count, firstMs, true, nowMs};
  return {count, firstMs, false, 0};
}

// AC-1: on after 3 readings in a row at or below dk, off after 3 in a row at
// or above dk + 5. Any other reading resets the count; NaN never flips it.
DarkTracker stepDark(const DarkTracker &prev, float lightPct, float darkPct) {
  const bool towardOther =
      prev.dark ? lightPct >= darkPct + DARK_CLEAR_GAP_PCT : lightPct <= darkPct;
  if (!towardOther) return {0, prev.dark};
  const uint8_t count = prev.count + 1;
  if (count >= FAULT_CONFIRM_READINGS) return {0, !prev.dark};
  return {count, prev.dark};
}

// AC-7: bright is decided per reading, with no gap.
LightTracker stepLight(const LightTracker &prev, bool bright, uint32_t nowMs) {
  return bright ? LightTracker{true, nowMs} : prev;
}

}  // namespace

FaultStep stepFaults(const FaultTracker &prev, const Readings &readings, const Limits &limits,
                     uint32_t nowMs) {
  const float light = readings.lightPct;
  const float volts = readings.voltageV;
  // The Uno's decision is the authority (spec 0002), from the clamped values.
  const float watts = readings.voltageV * readings.currentA;

  // 1. Night flag.
  const DarkTracker darkNext = stepDark(prev.dark, light, limits.darkPct);
  const bool dark = darkNext.dark;

  // 2. Bright state; shading below reads the previous reading's memory.
  const bool bright = light >= BRIGHT_PCT;
  const LightTracker lightNext = stepLight(prev.light, bright, nowMs);

  // 3. Panel cut: no panel voltage in good light.
  const RuleTracker panelCut =
      stepRule(prev.panelCut, bright && volts <= limits.panelCutV,
               volts >= limits.panelCutV + PANEL_CUT_CLEAR_GAP_V || dark, nowMs);

  // 4. Low output: weak power in good light, never for a cut cable. Shading is
  //    stepped after, so this reads the previous reading's shading.
  const RuleTracker lowOutput = stepRule(
      prev.lowOutput,
      bright && volts > limits.panelCutV && watts <= limits.lowOutputW && !panelCut.open,
      watts >= limits.lowOutputW * LOW_OUTPUT_CLEAR_FACTOR || dark || panelCut.open ||
          prev.shading.open,
      nowMs);

  // 5. Shading: light in the band above night, reached by a sudden drop.
  const bool inShadeBand = !dark && light > limits.darkPct && light <= limits.shadingPct;
  const bool droppedFromBright =
      prev.light.everBright && nowMs - prev.light.lastBrightMs <= SHADE_DROP_WINDOW_MS;
  const RuleTracker shading =
      stepRule(prev.shading, inShadeBand && (prev.shading.count > 0 || droppedFromBright),
               light >= limits.shadingPct + SHADING_CLEAR_GAP_PCT || dark, nowMs);

  // 6. Overheat, unchanged from spec 0005; light never touches it.
  const RuleTracker overheat =
      stepRule(prev.overheat, readings.tempC >= limits.overheatC,
               readings.tempC <= limits.overheatC - OVERHEAT_CLEAR_GAP_C, nowMs);

  FaultState state = NO_FAULTS;
  const RuleTracker *const rules[FAULT_BIT_COUNT] = {&overheat, &lowOutput, &panelCut, &shading};
  for (uint8_t i = 0; i < FAULT_BIT_COUNT; i++) {
    if (!rules[i]->open) continue;
    state.mask |= static_cast<uint8_t>(1u << i);
    state.agesMs[i] = nowMs - rules[i]->firstMs;
  }
  state.flags = dark ? FLAG_BIT_DARK : 0;

  return {{overheat, lowOutput, panelCut, shading, darkNext, lightNext}, state};
}
